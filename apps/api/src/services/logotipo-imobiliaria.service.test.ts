import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(),
  transactionQueryRaw: vi.fn(),
  transactionExecuteRaw: vi.fn(),
  configuracaoFindUnique: vi.fn(),
  configuracaoUpsert: vi.fn(),
  transaction: vi.fn(),
}));

const storageMocks = vi.hoisted(() => ({
  uploadImage: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    $queryRaw: prismaMocks.queryRaw,
    $executeRaw: prismaMocks.executeRaw,
    $transaction: prismaMocks.transaction,
    configuracao: {
      findUnique: prismaMocks.configuracaoFindUnique,
      upsert: prismaMocks.configuracaoUpsert,
    },
  },
}));

vi.mock("./r2-storage.service.js", () => ({
  StorageConfigurationError: class StorageConfigurationError extends Error {},
  StorageHttpError: class StorageHttpError extends Error {},
  StorageOperationError: class StorageOperationError extends Error {},
  uploadImage: storageMocks.uploadImage,
}));

const logoService = await import("./logotipo-imobiliaria.service.js");

const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const CONFIGURATION_ID = "660e8400-e29b-41d4-a716-446655440000";
const RESERVATION_ID = "770e8400-e29b-41d4-a716-446655440000";
const RESERVATION_TOKEN = "880e8400-e29b-41d4-a716-446655440000";
const NEW_KEY =
  "imobiliarias/logotipos/990e8400-e29b-41d4-a716-446655440000.webp";
const OLD_LOGO = {
  storageKey:
    "imobiliarias/logotipos/aa0e8400-e29b-41d4-a716-446655440000.webp",
  url: "https://images.example.com/old.webp",
  format: "webp",
  width: 300,
  height: 150,
};
const NORMALIZED_IMAGE = {
  buffer: Buffer.from("normalized-webp"),
  mimetype: "image/webp" as const,
  format: "webp" as const,
  width: 300,
  height: 150,
};
const STORED_LOGO = {
  storageKey: NEW_KEY,
  url: "https://images.example.com/new.webp",
  format: "webp",
  width: 300,
  height: 150,
};

function configureReservation(): void {
  prismaMocks.queryRaw.mockResolvedValue([
    {
      id: RESERVATION_ID,
      token: RESERVATION_TOKEN,
      storageKey: NEW_KEY,
    },
  ]);
  prismaMocks.transactionQueryRaw.mockResolvedValue([{ id: RESERVATION_ID }]);
  prismaMocks.transactionExecuteRaw.mockResolvedValue(1);
  prismaMocks.configuracaoFindUnique.mockResolvedValue(null);
  prismaMocks.configuracaoUpsert.mockResolvedValue({ id: CONFIGURATION_ID });
  storageMocks.uploadImage.mockResolvedValue({
    storageKey: NEW_KEY,
    url: "https://images.example.com/new.webp",
    width: 300,
    height: 150,
  });
}

beforeEach(() => {
  for (const mock of Object.values(prismaMocks)) {
    mock.mockReset();
  }
  storageMocks.uploadImage.mockReset();

  prismaMocks.transaction.mockImplementation(
    async (callback: (transaction: unknown) => Promise<unknown>) =>
      callback({
        $queryRaw: prismaMocks.transactionQueryRaw,
        $executeRaw: prismaMocks.transactionExecuteRaw,
        configuracao: {
          findUnique: prismaMocks.configuracaoFindUnique,
          upsert: prismaMocks.configuracaoUpsert,
        },
      }),
  );
  configureReservation();
});

describe("salvarLogotipoImobiliaria", () => {
  it("uploads first and commits the reference and reservation together", async () => {
    await expect(
      logoService.salvarLogotipoImobiliaria(ADMIN_ID, NORMALIZED_IMAGE),
    ).resolves.toEqual({
      storageKey: NEW_KEY,
      url: "https://images.example.com/new.webp",
      format: "webp",
      width: 300,
      height: 150,
    });

    expect(storageMocks.uploadImage).toHaveBeenCalledWith(
      NORMALIZED_IMAGE.buffer,
      NEW_KEY,
      "image/webp",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        timeoutMs: expect.any(Number),
      }),
    );
    expect(prismaMocks.configuracaoUpsert).toHaveBeenCalledWith({
      where: { chave: "logotipo_imobiliaria" },
      create: expect.objectContaining({
        chave: "logotipo_imobiliaria",
        atualizadoPorId: ADMIN_ID,
      }),
      update: expect.objectContaining({ atualizadoPorId: ADMIN_ID }),
      select: { id: true },
    });
    const finalizationQuery = prismaMocks.transactionQueryRaw.mock.calls[0]?.[0] as {
      sql: string;
    };
    expect(finalizationQuery.sql).toContain("SET status = 'FINALIZING'");
    expect(prismaMocks.transactionExecuteRaw).toHaveBeenCalledTimes(1);
    const deleteReservationQuery =
      prismaMocks.transactionExecuteRaw.mock.calls[0]?.[0] as { sql: string };
    expect(deleteReservationQuery.sql).toContain(
      "DELETE FROM logo_upload_reservations",
    );
    expect(deleteReservationQuery.sql).toContain("status = 'FINALIZING'");
    expect(prismaMocks.executeRaw).not.toHaveBeenCalled();
  });

  it("queues the previous logo only in the same transaction as the new reference", async () => {
    prismaMocks.configuracaoFindUnique.mockResolvedValue({
      id: CONFIGURATION_ID,
      valor: OLD_LOGO,
    });

    await logoService.salvarLogotipoImobiliaria(ADMIN_ID, NORMALIZED_IMAGE);

    const cleanupQuery = prismaMocks.transactionExecuteRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(cleanupQuery.sql).toContain("INSERT INTO image_cleanup_tasks");
    expect(cleanupQuery.sql).toContain("'LOGOTIPO'");
    expect(cleanupQuery.values).toContain(OLD_LOGO.storageKey);
    expect(prismaMocks.transactionExecuteRaw).toHaveBeenCalledTimes(2);
  });

  it("keeps the previous reference and schedules cleanup after a failed commit", async () => {
    const databaseError = new Error("database unavailable");
    prismaMocks.configuracaoUpsert.mockRejectedValue(databaseError);

    await expect(
      logoService.salvarLogotipoImobiliaria(ADMIN_ID, NORMALIZED_IMAGE),
    ).rejects.toBe(databaseError);

    expect(prismaMocks.executeRaw).toHaveBeenCalledTimes(1);
    const recoveryQuery = prismaMocks.executeRaw.mock.calls[0]?.[0] as {
      sql: string;
    };
    expect(recoveryQuery.sql).toContain("status = 'CLEANUP_PENDING'");
    expect(recoveryQuery.sql).toContain("lease_expires_at");
  });
});

describe("buscarLogotipoImobiliaria", () => {
  it("returns null when no logo has been stored", async () => {
    prismaMocks.configuracaoFindUnique.mockResolvedValue(null);

    await expect(
      logoService.buscarLogotipoImobiliaria(),
    ).resolves.toBeNull();
  });

  it("validates and returns existing logo metadata", async () => {
    prismaMocks.configuracaoFindUnique.mockResolvedValue({
      valor: STORED_LOGO,
    });

    await expect(
      logoService.buscarLogotipoImobiliaria(),
    ).resolves.toEqual(STORED_LOGO);
  });

  it("returns a safe error for Prisma read failures", async () => {
    prismaMocks.configuracaoFindUnique.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("private database detail", {
        code: "P1001",
        clientVersion: "test",
      }),
    );

    await expect(logoService.buscarLogotipoImobiliaria()).rejects.toMatchObject({
      name: "LogotipoPersistenciaError",
      message: "Não foi possível acessar a configuração do logotipo. Tente novamente.",
    });
  });
});

describe("removerLogotipoImobiliaria", () => {
  it("clears the reference and queues the old object transactionally", async () => {
    prismaMocks.configuracaoFindUnique.mockResolvedValue({
      id: CONFIGURATION_ID,
      valor: OLD_LOGO,
    });

    await expect(
      logoService.removerLogotipoImobiliaria(ADMIN_ID),
    ).resolves.toBeUndefined();

    expect(prismaMocks.configuracaoUpsert).toHaveBeenCalledWith({
      where: { chave: "logotipo_imobiliaria" },
      create: expect.objectContaining({
        valor: expect.anything(),
        atualizadoPorId: ADMIN_ID,
      }),
      update: expect.objectContaining({ atualizadoPorId: ADMIN_ID }),
      select: { id: true },
    });
    const cleanupQuery = prismaMocks.transactionExecuteRaw.mock.calls[0]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(cleanupQuery.sql).toContain("INSERT INTO image_cleanup_tasks");
    expect(cleanupQuery.values).toContain(OLD_LOGO.storageKey);
  });
});
