import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
  reservationQueryRaw: vi.fn(),
  transactionExecuteRaw: vi.fn(),
  transaction: vi.fn(),
  taskFindMany: vi.fn(),
}));

const storageMocks = vi.hoisted(() => ({
  deleteImage: vi.fn(),
  isR2Configured: vi.fn(),
  StorageConfigurationError: class StorageConfigurationErrorMock extends Error {
    constructor() {
      super("R2 is not configured.");
      this.name = "StorageConfigurationError";
    }
  },
  StorageHttpError: class StorageHttpErrorMock extends Error {
    readonly retryAfterMs: number | undefined;

    constructor(
      readonly statusCode: number,
      retryAfterMs?: number,
    ) {
      super("Storage HTTP error");
      this.name = "StorageHttpError";
      this.retryAfterMs = retryAfterMs;
    }
  },
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    $queryRaw: prismaMocks.queryRaw,
    $executeRaw: prismaMocks.executeRaw,
    $transaction: prismaMocks.transaction,
    imageCleanupTask: {
      findMany: prismaMocks.taskFindMany,
    },
  },
}));

vi.mock("./r2-storage.service.js", () => ({
  StorageConfigurationError: storageMocks.StorageConfigurationError,
  deleteImage: storageMocks.deleteImage,
  isR2Configured: storageMocks.isR2Configured,
  StorageHttpError: storageMocks.StorageHttpError,
}));

const cleanupWorker = await import("./image-cleanup.worker.js");
const { StorageConfigurationError, StorageHttpError } = await import(
  "./r2-storage.service.js"
);
const {
  STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS,
} = await import("./image-cleanup.constants.js");

const TASK_ID = "880e8400-e29b-41d4-a716-446655440000";
const IMOVEL_ID = "770e8400-e29b-41d4-a716-446655440000";
const LEASE_TOKEN = "990e8400-e29b-41d4-a716-446655440000";
const CLAIMED_TASK = {
  id: TASK_ID,
  imovelId: IMOVEL_ID,
  ownerType: "IMOVEL",
  ownerId: IMOVEL_ID,
  storageKey: "imoveis/fachada",
  leaseToken: LEASE_TOKEN,
  attempts: 1,
};

async function liberarPromises(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
}

beforeEach(() => {
  prismaMocks.queryRaw.mockReset();
  prismaMocks.executeRaw.mockReset();
  prismaMocks.reservationQueryRaw.mockReset();
  prismaMocks.transactionExecuteRaw.mockReset();
  prismaMocks.transaction.mockReset();
  prismaMocks.taskFindMany.mockReset();
  storageMocks.deleteImage.mockReset();
  storageMocks.isR2Configured.mockReset();

  prismaMocks.queryRaw.mockResolvedValue([]);
  prismaMocks.executeRaw.mockResolvedValue(1);
  prismaMocks.reservationQueryRaw.mockResolvedValue([]);
  prismaMocks.transactionExecuteRaw.mockResolvedValue(1);
  prismaMocks.transaction.mockImplementation(
    async (callback: (transaction: unknown) => Promise<unknown>) =>
      callback({
        $queryRaw: prismaMocks.reservationQueryRaw,
        $executeRaw: prismaMocks.transactionExecuteRaw,
      }),
  );
  prismaMocks.taskFindMany.mockResolvedValue([]);
  storageMocks.deleteImage.mockResolvedValue(true);
  storageMocks.isR2Configured.mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("processarTarefasDeLimpezaAgora", () => {
  it("recovers only expired upload reservations after the absolute deadline and grace", async () => {
    prismaMocks.reservationQueryRaw.mockResolvedValue([
      {
        id: TASK_ID,
        storageKey:
          "imobiliarias/logotipos/770e8400-e29b-41d4-a716-446655440000.webp",
      },
    ]);

    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const recoveryQuery = prismaMocks.reservationQueryRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(recoveryQuery.sql).toContain("status = 'UPLOADING'");
    expect(recoveryQuery.sql).toContain("status = 'CLEANUP_PENDING'");
    expect(recoveryQuery.sql).toContain("lease_expires_at <=");
    expect(recoveryQuery.sql).toContain("upload_deadline_at <=");
    expect(recoveryQuery.sql).toContain("FOR UPDATE SKIP LOCKED");
    expect(recoveryQuery.values).toContain(120_000);

    const queuedTask = prismaMocks.transactionExecuteRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(queuedTask.sql).toContain("INSERT INTO image_cleanup_tasks");
    expect(queuedTask.sql).toContain("'LOGOTIPO'");
    expect(queuedTask.values).not.toContain(IMOVEL_ID);
    expect(prismaMocks.transactionExecuteRaw).toHaveBeenCalledTimes(2);
    const deleteReservation = prismaMocks.transactionExecuteRaw.mock.calls[1]?.[0] as {
      sql: string;
    };
    expect(deleteReservation.sql).toContain(
      "DELETE FROM logo_upload_reservations",
    );
    expect(deleteReservation.sql).toContain("status = 'CLEANUP_PENDING'");
  });

  it("keeps image cleanup tasks compatible and protects referenced storage keys", async () => {
    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const claimQuery = prismaMocks.queryRaw.mock.calls[0]?.[0] as {
      sql: string;
    };
    expect(claimQuery.sql).toContain("tarefa.imovel_id::text AS");
    expect(claimQuery.sql).toContain("fotos.storage_key = image_cleanup_tasks.storage_key");
    expect(claimQuery.sql).toContain(
      "configuracoes.valor->>'storageKey' = image_cleanup_tasks.storage_key",
    );
    expect(claimQuery.sql).toContain("FOR UPDATE SKIP LOCKED");
  });

  it("removes the task when R2 reports that the image is already missing", async () => {
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    storageMocks.deleteImage.mockResolvedValue(false);

    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const completionQuery = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
    };
    expect(completionQuery.sql).toContain("DELETE FROM image_cleanup_tasks");
    expect(completionQuery.sql).toContain("AND lease_token =");
    expect(completionQuery.sql).toContain(
      "lease_expires_at > (NOW() AT TIME ZONE 'UTC')",
    );
  });

  it("schedules a temporary failure with exponential backoff", async () => {
    const now = Date.now();
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    storageMocks.deleteImage.mockRejectedValue(new Error("network timeout"));

    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const update = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(update.sql).toContain("next_attempt_at =");
    expect(update.sql).toContain("AND lease_token =");
    expect(update.sql).toContain(
      "lease_expires_at > (NOW() AT TIME ZONE 'UTC')",
    );
    const retryAt = update.values.find(
      (value): value is Date => value instanceof Date,
    );
    expect(retryAt?.getTime()).toBeGreaterThanOrEqual(now + 5_000);
    expect(retryAt?.getTime()).toBeLessThanOrEqual(now + 10_000);
    expect(prismaMocks.queryRaw).toHaveBeenCalledTimes(1);
  });

  it("moves the eighth failed attempt to terminal state", async () => {
    prismaMocks.queryRaw.mockResolvedValue([
      { ...CLAIMED_TASK, attempts: 8 },
    ]);
    storageMocks.deleteImage.mockRejectedValue(new Error("provider unavailable"));

    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const terminalUpdate = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
    };
    expect(terminalUpdate.sql).toContain("dead_lettered_at = GREATEST");
    expect(terminalUpdate.sql).toContain("(NOW() AT TIME ZONE 'UTC')");
    expect(terminalUpdate.sql).toContain("lease_token = NULL");
    expect(terminalUpdate.sql).toContain("AND lease_token =");
    expect(terminalUpdate.sql).toContain(
      "lease_expires_at > (NOW() AT TIME ZONE 'UTC')",
    );
  });

  it.each([400, 401, 403])(
    "marks permanent HTTP %s failures terminal without scheduling retries",
    async (statusCode) => {
      prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
      storageMocks.deleteImage.mockRejectedValue(
        new StorageHttpError(statusCode),
      );

      await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

      const update = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
        sql: string;
        values: unknown[];
      };
      expect(update.sql).toContain("dead_lettered_at =");
      expect(update.sql).not.toContain("next_attempt_at =");
      expect(update.sql).toContain("AND lease_token =");
      expect(update.values).toContain(`StorageHttp${statusCode}`);
    },
  );

  it("uses Retry-After for HTTP 429 instead of exponential backoff", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    storageMocks.deleteImage.mockRejectedValue(
      new StorageHttpError(429, 30_000),
    );

    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const update = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    const retryAt = update.values.find(
      (value): value is Date => value instanceof Date,
    );
    expect(update.sql).toContain("next_attempt_at =");
    expect(update.sql).not.toContain("dead_lettered_at =");
    expect(retryAt?.getTime()).toBe(now + 30_000);
  });

  it("retries HTTP 5xx with exponential backoff and jitter", async () => {
    const now = Date.now();
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    storageMocks.deleteImage.mockRejectedValue(
      new StorageHttpError(503),
    );

    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    const update = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    const retryAt = update.values.find(
      (value): value is Date => value instanceof Date,
    );
    expect(update.sql).toContain("next_attempt_at =");
    expect(update.sql).not.toContain("dead_lettered_at =");
    expect(retryAt?.getTime()).toBeGreaterThanOrEqual(now + 5_000);
    expect(retryAt?.getTime()).toBeLessThanOrEqual(now + 10_000);
  });

  it("does not claim or process cleanup tasks without R2 configuration", async () => {
    storageMocks.isR2Configured.mockReturnValue(false);

    const worker = cleanupWorker.iniciarWorkerDeLimpezaImagens();
    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);
    await worker.parar();

    expect(prismaMocks.queryRaw).not.toHaveBeenCalled();
    expect(prismaMocks.executeRaw).not.toHaveBeenCalled();
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
  });

  it("rearms only explicitly selected terminal tasks and retains their diagnostics", async () => {
    prismaMocks.queryRaw.mockResolvedValue([{ id: TASK_ID }]);

    await expect(
      cleanupWorker.rearmarTarefasTerminaisDeLimpeza([TASK_ID, TASK_ID]),
    ).resolves.toEqual([TASK_ID]);

    const query = prismaMocks.queryRaw.mock.calls[0]?.[0] as { sql: string };
    expect(query.sql).toContain("dead_lettered_at IS NOT NULL");
    expect(query.sql).toContain("last_rearmed_at <= dead_lettered_at");
    expect(query.sql).toContain("rearm_count = rearm_count + 1");
    expect(query.sql).toContain("tentativas = 0");
    expect(query.sql).toContain("(NOW() AT TIME ZONE 'UTC')");
    expect(query.sql).toContain(
      "next_attempt_at = (NOW() AT TIME ZONE 'UTC')",
    );
    expect(query.sql).toContain(
      "lease_expires_at IS NULL OR lease_expires_at <= (NOW() AT TIME ZONE 'UTC')",
    );
    expect(query.sql).not.toContain("last_error_code =");
    expect(query.sql).not.toContain("total_attempts =");
  });

  it("allows only one concurrent rearm of the same terminal task", async () => {
    prismaMocks.queryRaw
      .mockResolvedValueOnce([{ id: TASK_ID }])
      .mockResolvedValueOnce([]);

    await expect(
      cleanupWorker.rearmarTarefasTerminaisDeLimpeza([TASK_ID]),
    ).resolves.toEqual([TASK_ID]);
    await expect(
      cleanupWorker.rearmarTarefasTerminaisDeLimpeza([TASK_ID]),
    ).resolves.toEqual([]);

    const secondQuery = prismaMocks.queryRaw.mock.calls[1]?.[0] as {
      sql: string;
    };
    expect(secondQuery.sql).toContain("last_rearmed_at <= dead_lettered_at");
  });

  it("does not query or mutate tasks when rearming without R2 configuration", async () => {
    storageMocks.isR2Configured.mockReturnValue(false);

    await expect(
      cleanupWorker.rearmarTarefasTerminaisDeLimpeza([TASK_ID]),
    ).rejects.toBeInstanceOf(StorageConfigurationError);

    expect(prismaMocks.queryRaw).not.toHaveBeenCalled();
    expect(prismaMocks.executeRaw).not.toHaveBeenCalled();
  });

  it("does not rearm IDs that are missing, non-terminal, or leased", async () => {
    prismaMocks.queryRaw.mockResolvedValue([]);

    await expect(
      cleanupWorker.rearmarTarefasTerminaisDeLimpeza([TASK_ID]),
    ).resolves.toEqual([]);

    const query = prismaMocks.queryRaw.mock.calls[0]?.[0] as { sql: string };
    expect(query.sql).toContain("dead_lettered_at IS NOT NULL");
    expect(query.sql).toContain("last_rearmed_at <= dead_lettered_at");
    expect(query.sql).toContain(
      "lease_expires_at IS NULL OR lease_expires_at <= (NOW() AT TIME ZONE 'UTC')",
    );
  });

  it("reports terminal tasks separately from tasks rearmed for another attempt", async () => {
    const terminalDate = new Date("2026-01-01T00:00:00.000Z");
    prismaMocks.taskFindMany.mockResolvedValue([
      { falhaTerminalEm: terminalDate, ultimaRearmadaEm: null },
      {
        falhaTerminalEm: terminalDate,
        ultimaRearmadaEm: new Date("2026-01-01T00:00:00.001Z"),
      },
    ]);

    await expect(
      cleanupWorker.consultarEstadoTarefasDeLimpeza([TASK_ID]),
    ).resolves.toEqual({ pendentes: 2, terminais: 1 });
  });

  it("uses an expiring lease and skips a task already claimed by another worker", async () => {
    let finishDelete: ((result: boolean) => void) | undefined;
    prismaMocks.queryRaw
      .mockResolvedValueOnce([CLAIMED_TASK])
      .mockResolvedValueOnce([]);
    storageMocks.deleteImage.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          finishDelete = resolve;
        }),
    );

    const firstWorker = cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);
    await liberarPromises();
    await cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);

    expect(storageMocks.deleteImage).toHaveBeenCalledTimes(1);
    const claimQuery = prismaMocks.queryRaw.mock.calls[0]?.[0] as { sql: string };
    expect(claimQuery.sql).toContain(
      "next_attempt_at <= (NOW() AT TIME ZONE 'UTC')",
    );
    expect(claimQuery.sql).toContain(
      "lease_expires_at <= (NOW() AT TIME ZONE 'UTC')",
    );
    expect(claimQuery.sql).toContain(
      "lease_expires_at = (NOW() AT TIME ZONE 'UTC')",
    );
    expect(claimQuery.sql).toContain(
      "last_attempt_at = (NOW() AT TIME ZONE 'UTC')",
    );
    expect(claimQuery.sql).toContain("FOR UPDATE SKIP LOCKED");

    expect(finishDelete).toBeDefined();
    finishDelete?.(true);
    await firstWorker;
  });

  it("renews the lease during a slow call without claiming another attempt", async () => {
    vi.useFakeTimers();
    let finishDelete: ((result: boolean) => void) | undefined;
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    storageMocks.deleteImage.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          finishDelete = resolve;
        }),
    );

    const processing = cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);
    await liberarPromises();
    await vi.advanceTimersByTimeAsync(STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS);

    expect(prismaMocks.executeRaw).toHaveBeenCalledTimes(1);
    const renewalQuery = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
    };
    expect(renewalQuery.sql).toContain("AND lease_token =");
    expect(renewalQuery.sql).toContain(
      "lease_expires_at > (NOW() AT TIME ZONE 'UTC')",
    );
    expect(renewalQuery.sql).toContain(
      "lease_expires_at = (NOW() AT TIME ZONE 'UTC')",
    );
    expect(prismaMocks.queryRaw).toHaveBeenCalledTimes(1);

    expect(finishDelete).toBeDefined();
    finishDelete?.(true);
    await processing;
    expect(prismaMocks.executeRaw).toHaveBeenCalledTimes(2);
    const completionQuery = prismaMocks.executeRaw.mock.calls[1]?.[0] as {
      sql: string;
    };
    expect(completionQuery.sql).toContain("DELETE FROM image_cleanup_tasks");
  });

  it("aborts the R2 request when renewal returns zero rows", async () => {
    vi.useFakeTimers();
    let activeSignal: AbortSignal | undefined;
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    prismaMocks.executeRaw.mockResolvedValue(0);
    storageMocks.deleteImage.mockImplementation(
      (_storageKey: string, signal: AbortSignal) =>
        new Promise<boolean>((_resolve, reject) => {
          activeSignal = signal;
          signal.addEventListener(
            "abort",
            () => reject(new Error("request aborted after lease loss")),
            { once: true },
          );
        }),
    );

    const processing = cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);
    await liberarPromises();
    await vi.advanceTimersByTimeAsync(STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS);
    await processing;

    expect(activeSignal?.aborted).toBe(true);
    expect(prismaMocks.executeRaw).toHaveBeenCalledTimes(1);
  });

  it("aborts the R2 request when renewal throws", async () => {
    vi.useFakeTimers();
    let activeSignal: AbortSignal | undefined;
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    prismaMocks.executeRaw.mockRejectedValueOnce(new Error("database unavailable"));
    storageMocks.deleteImage.mockImplementation(
      (_storageKey: string, signal: AbortSignal) =>
        new Promise<boolean>((_resolve, reject) => {
          activeSignal = signal;
          signal.addEventListener(
            "abort",
            () => reject(new Error("request aborted after lease renewal error")),
            { once: true },
          );
        }),
    );

    const processing = cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);
    await liberarPromises();
    await vi.advanceTimersByTimeAsync(STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS);
    await processing;

    expect(activeSignal?.aborted).toBe(true);
    expect(prismaMocks.executeRaw).toHaveBeenCalledTimes(1);
  });

  it("does not complete a task when an old request resolves after losing its lease", async () => {
    vi.useFakeTimers();
    let finishDelete: ((result: boolean) => void) | undefined;
    let activeSignal: AbortSignal | undefined;
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    prismaMocks.executeRaw.mockResolvedValue(0);
    storageMocks.deleteImage.mockImplementation(
      (_storageKey: string, signal: AbortSignal) =>
        new Promise<boolean>((resolve) => {
          activeSignal = signal;
          finishDelete = resolve;
        }),
    );

    const processing = cleanupWorker.processarTarefasDeLimpezaAgora([TASK_ID]);
    await liberarPromises();
    await vi.advanceTimersByTimeAsync(STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS);

    expect(activeSignal?.aborted).toBe(true);
    finishDelete?.(true);
    await processing;

    expect(prismaMocks.executeRaw).toHaveBeenCalledTimes(1);
  });

});

describe("iniciarWorkerDeLimpezaImagens", () => {
  it("waits for the active task and does not schedule another cycle when stopping", async () => {
    vi.useFakeTimers();
    let finishDelete: ((result: boolean) => void) | undefined;
    prismaMocks.queryRaw.mockResolvedValue([CLAIMED_TASK]);
    storageMocks.deleteImage.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          finishDelete = resolve;
        }),
    );

    const worker = cleanupWorker.iniciarWorkerDeLimpezaImagens();
    expect(cleanupWorker.getImageCleanupStatus()).toEqual({
      configured: true,
      workerStarted: true,
    });
    await liberarPromises();
    const stopping = worker.parar();
    let stopped = false;
    void stopping.then(() => {
      stopped = true;
    });
    await liberarPromises();

    expect(stopped).toBe(false);
    expect(finishDelete).toBeDefined();
    finishDelete?.(true);
    await stopping;
    expect(stopped).toBe(true);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(prismaMocks.queryRaw).toHaveBeenCalledTimes(1);
    expect(cleanupWorker.getImageCleanupStatus()).toEqual({
      configured: true,
      workerStarted: false,
    });
  });
});
