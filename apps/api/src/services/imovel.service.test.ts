import { FinalidadeImovel, Prisma, PrismaClient } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MAX_IMOVEL_IMAGES,
  type ValidatedImovelImage,
  type ValidatedImovelImageFile,
} from "../lib/imovel-image.validation.js";
import { validarUrlDoBancoDeTeste } from "../test/helpers/database.js";
import type { CriarImovelInput } from "../schemas/imovel.schema.js";
import type {
  StorageUploadOptions,
  StoredImageMetadata,
} from "./r2-storage.service.js";
import { gerarChaveAdvisoryImageCleanup } from "./image-cleanup-locks.js";

const prismaMocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  transactionLock: vi.fn(),
  transactionPhotoFindMany: vi.fn(),
  transactionPhotoCreateMany: vi.fn(),
  transactionCategoryFindUnique: vi.fn(),
  transactionPropertyFindUnique: vi.fn(),
  transactionPropertyCreate: vi.fn(),
  transactionPropertyUpdate: vi.fn(),
  transactionPropertyDelete: vi.fn(),
  transactionCleanupCreateMany: vi.fn(),
  transactionCleanupFindMany: vi.fn(),
  propertyFindUnique: vi.fn(),
  propertyFindMany: vi.fn(),
  propertyCount: vi.fn(),
  photoFindMany: vi.fn(),
  cleanupCreateMany: vi.fn(),
  propertyLockAllowed: true,
  heartbeatResultOverride: null as null | Array<{ id: string }>,
  heartbeatLeaseUpdates: [] as Array<{
    id: string;
    before: Date;
    after: Date;
  }>,
  heartbeatTimeAdvanceOnLockMs: 0,
  stateUpdateRowsLimit: null as number | null,
  cleanupPendingUpdateRowsLimit: null as number | null,
  stateUpdateResultOverride: null as null | {
    status: "CANCEL_REQUESTED" | "CLEANUP_PENDING";
    rows: Array<{ id: string }>;
  },
  transactionCallbackErrors: [] as unknown[],
  reservationDeadlineOverride: null as Date | null,
  cleanupTaskReadCount: 0,
  cleanupTaskRowsOnReservation: [] as Array<{ storageKey: string }>,
  cleanupTaskRowsOnFinalization: [] as Array<{ storageKey: string }>,
  cleanupTaskRowsOnHeartbeat: [] as Array<{ id: string; storageKey: string }>,
  cleanupTaskRowsOnStateTransition: [] as Array<{
    id: string;
    storageKey: string;
  }>,
  heartbeatReservationLockSeen: false,
  stateTransitionReservationLockSeen: false,
  failReservationDelete: false,
  persistedPhotos: [] as Array<Record<string, unknown>>,
  photoReservations: [] as Array<{
    id: string;
    operationId: string;
    imovelId: string;
    storageKey: string;
    reservationToken: string;
    status: string;
    leaseExpiresAt: Date;
    uploadDeadlineAt: Date;
  }>,
  eventLog: [] as string[],
}));

const storageMocks = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  deleteImage: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    $transaction: prismaMocks.transaction,
    foto: {
      findMany: prismaMocks.photoFindMany,
    },
    imageCleanupTask: {
      createMany: prismaMocks.cleanupCreateMany,
    },
    imovel: {
      findUnique: prismaMocks.propertyFindUnique,
      findMany: prismaMocks.propertyFindMany,
      count: prismaMocks.propertyCount,
    },
  },
}));

vi.mock("./r2-storage.service.js", () => {
  class StorageResponseError extends Error {
    constructor() {
      super("Unexpected storage response.");
      this.name = "StorageResponseError";
    }
  }

  class StorageOperationError extends Error {
    constructor() {
      super("Storage operation failed.");
      this.name = "StorageOperationError";
    }
  }

  return {
    StorageResponseError,
    StorageOperationError,
    uploadImage: storageMocks.uploadImage,
    deleteImage: storageMocks.deleteImage,
  };
});

const imovelService = await import("./imovel.service.js");
const { CategoriaNaoEncontradaError } = await import("./categoria.service.js");
const { ImovelNaoEncontradoError } = await import("./imovel-publicacao.service.js");
const { StorageResponseError, StorageOperationError } = await import(
  "./r2-storage.service.js"
);

type TransactionOperation = (
  transaction: Prisma.TransactionClient,
) => Promise<unknown>;

const transactionClient = {
  $queryRaw: prismaMocks.transactionLock,
  foto: {
    findMany: prismaMocks.transactionPhotoFindMany,
    createMany: prismaMocks.transactionPhotoCreateMany,
  },
  categoriaImovel: {
    findUnique: prismaMocks.transactionCategoryFindUnique,
  },
  imovel: {
    findUnique: prismaMocks.transactionPropertyFindUnique,
    create: prismaMocks.transactionPropertyCreate,
    update: prismaMocks.transactionPropertyUpdate,
    delete: prismaMocks.transactionPropertyDelete,
  },
  imageCleanupTask: {
    createMany: prismaMocks.transactionCleanupCreateMany,
    findMany: prismaMocks.transactionCleanupFindMany,
  },
} as unknown as Prisma.TransactionClient;

const CATEGORIA_ID = "550e8400-e29b-41d4-a716-446655440000";
const ADMIN_ID = "660e8400-e29b-41d4-a716-446655440000";
const IMOVEL_ID = "770e8400-e29b-41d4-a716-446655440000";
const SERIALIZABLE_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};
const READ_COMMITTED_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
};

const IMOVEL_VALIDO = {
  titulo: "Imóvel para venda",
  descricao: "Imóvel de teste.",
  categoriaId: CATEGORIA_ID,
  finalidade: FinalidadeImovel.VENDA,
  precoTotal: "250000.00",
  cidade: "São Paulo",
  estado: "SP",
  quartos: 2,
  banheiros: 1,
  vagas: 1,
};

const IMAGENS_VALIDAS: ValidatedImovelImage[] = [
  {
    buffer: Buffer.from("imagem 1"),
    mimetype: "image/jpeg",
    originalname: "fachada.jpg",
    ordem: 0,
    principal: false,
  },
  {
    buffer: Buffer.from("imagem 2"),
    mimetype: "image/png",
    originalname: "sala.png",
    ordem: 1,
    principal: true,
  },
];

const FOTO_EXISTENTE = {
  id: "990e8400-e29b-41d4-a716-446655440000",
  url: "https://images.example.com/imoveis/existing.jpg",
  textoAlternativo: "Foto principal atual",
  ordem: 0,
  principal: true,
  largura: 1200,
  altura: 800,
  criadoEm: new Date("2026-01-02T03:04:05.000Z"),
};

const IMAGENS_ADICIONAIS: ValidatedImovelImageFile[] = [
  {
    buffer: Buffer.from("nova imagem 1"),
    mimetype: "image/jpeg",
    originalname: "nova-fachada.jpg",
  },
  {
    buffer: Buffer.from("nova imagem 2"),
    mimetype: "image/webp",
    originalname: "novo-quintal.webp",
  },
];

function criarImovel(
  dados: CriarImovelInput = IMOVEL_VALIDO,
  imagens: readonly ValidatedImovelImage[] = IMAGENS_VALIDAS,
) {
  return imovelService.criarImovel(dados, ADMIN_ID, imagens);
}

function criarGaleria(quantidade: number) {
  return Array.from({ length: quantidade }, (_, ordem) => ({
    ...FOTO_EXISTENTE,
    id: `990e8400-e29b-41d4-a716-${String(ordem + 1).padStart(12, "0")}`,
    ordem,
    principal: ordem === 0,
  }));
}

function expectSerializableTransactions(count: number) {
  expectTransactions(count, SERIALIZABLE_OPTIONS);
}

function expectReadCommittedTransactions(count: number) {
  expectTransactions(count, READ_COMMITTED_OPTIONS);
}

function expectTransactions(
  count: number,
  expectedOptions: typeof SERIALIZABLE_OPTIONS | typeof READ_COMMITTED_OPTIONS,
) {
  expect(prismaMocks.transaction).toHaveBeenCalledTimes(count);

  for (const [operation, options] of prismaMocks.transaction.mock.calls) {
    expect(operation).toEqual(expect.any(Function));
    expect(options).toMatchObject(expectedOptions);
  }
}

function criarErroPrisma(code: "P2002" | "P2034") {
  return new Prisma.PrismaClientKnownRequestError("property conflict", {
    code,
    clientVersion: "test",
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  prismaMocks.transaction.mockReset();
  prismaMocks.transactionLock.mockReset();
  prismaMocks.transactionPhotoFindMany.mockReset();
  prismaMocks.transactionPhotoCreateMany.mockReset();
  prismaMocks.transactionCategoryFindUnique.mockReset();
  prismaMocks.transactionPropertyFindUnique.mockReset();
  prismaMocks.transactionPropertyCreate.mockReset();
  prismaMocks.transactionPropertyUpdate.mockReset();
  prismaMocks.transactionPropertyDelete.mockReset();
  prismaMocks.transactionCleanupCreateMany.mockReset();
  prismaMocks.transactionCleanupFindMany.mockReset();
  prismaMocks.propertyFindUnique.mockReset();
  prismaMocks.propertyFindMany.mockReset();
  prismaMocks.propertyCount.mockReset();
  prismaMocks.photoFindMany.mockReset();
  prismaMocks.cleanupCreateMany.mockReset();
  prismaMocks.propertyLockAllowed = true;
  prismaMocks.heartbeatResultOverride = null;
  prismaMocks.heartbeatLeaseUpdates.length = 0;
  prismaMocks.heartbeatTimeAdvanceOnLockMs = 0;
  prismaMocks.stateUpdateRowsLimit = null;
  prismaMocks.cleanupPendingUpdateRowsLimit = null;
  prismaMocks.stateUpdateResultOverride = null;
  prismaMocks.transactionCallbackErrors.length = 0;
  prismaMocks.reservationDeadlineOverride = null;
  prismaMocks.cleanupTaskReadCount = 0;
  prismaMocks.cleanupTaskRowsOnReservation = [];
  prismaMocks.cleanupTaskRowsOnFinalization = [];
  prismaMocks.cleanupTaskRowsOnHeartbeat = [];
  prismaMocks.cleanupTaskRowsOnStateTransition = [];
  prismaMocks.heartbeatReservationLockSeen = false;
  prismaMocks.stateTransitionReservationLockSeen = false;
  prismaMocks.failReservationDelete = false;
  prismaMocks.persistedPhotos.length = 0;
  prismaMocks.photoReservations.length = 0;
  prismaMocks.eventLog.length = 0;
  storageMocks.uploadImage.mockReset();
  storageMocks.deleteImage.mockReset();

  prismaMocks.transactionCategoryFindUnique.mockResolvedValue({
    id: CATEGORIA_ID,
    ativa: true,
  });
  prismaMocks.transactionPropertyFindUnique.mockResolvedValue(null);
  prismaMocks.transactionPropertyCreate.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      id: typeof data.id === "string" ? data.id : IMOVEL_ID,
      ...IMOVEL_VALIDO,
      entrada: data.entrada ?? null,
      slug: data.slug,
      criadoPorId: data.criadoPorId,
      publicado: data.publicado,
      publicadoEm: data.publicadoEm,
    }),
  );
  prismaMocks.transactionCleanupCreateMany.mockResolvedValue({ count: 0 });
  prismaMocks.transactionCleanupFindMany.mockResolvedValue([]);
  prismaMocks.transactionLock.mockImplementation(async (query: { sql: string; values: unknown[] }) => {
    if (query.sql.includes("SELECT id") && query.sql.includes("FROM imoveis")) {
      const requestedId = query.values.find(
        (value): value is string => typeof value === "string",
      );
      return requestedId === IMOVEL_ID && prismaMocks.propertyLockAllowed
        ? [{ id: IMOVEL_ID }]
        : [];
    }

    if (
      query.sql.includes('reservation_token::text AS "reservationToken"') &&
      query.sql.includes("FOR UPDATE")
    ) {
      if (/,\s*status\s+FROM imovel_foto_upload_reservations/.test(query.sql)) {
        prismaMocks.stateTransitionReservationLockSeen = true;
      } else {
        if (prismaMocks.heartbeatTimeAdvanceOnLockMs > 0) {
          vi.setSystemTime(
            new Date(Date.now() + prismaMocks.heartbeatTimeAdvanceOnLockMs),
          );
        }

        prismaMocks.heartbeatReservationLockSeen = true;
      }

      const operationId = String(query.values[0]);
      return prismaMocks.photoReservations
        .filter((reserva) => reserva.operationId === operationId)
        .sort((a, b) => a.storageKey.localeCompare(b.storageKey))
        .map(({
          id,
          operationId: reservaOperationId,
          reservationToken,
          imovelId,
          storageKey,
          status,
        }) => ({
          id,
          operationId: reservaOperationId,
          reservationToken,
          imovelId,
          storageKey,
          status,
        }));
    }

    if (
      query.sql.includes("WITH instante AS") &&
      query.sql.includes("lease_expires_at = LEAST")
    ) {
      const operationId = String(query.values[0]);
      const reservationToken = String(query.values[1]);
      const imovelId = String(query.values[2]);
      const expectedCount = Number(query.values.at(-1));
      const expectedIds = query.values
        .slice(3, 3 + expectedCount)
        .map(String);
      const leaseMs = Number(query.values[3 + expectedCount]);
      const agora = Date.now();
      const elegiveis = prismaMocks.photoReservations.filter(
        (reserva) =>
          expectedIds.includes(reserva.id) &&
          reserva.operationId === operationId &&
          reserva.reservationToken === reservationToken &&
          reserva.imovelId === imovelId &&
          reserva.status === "UPLOADING" &&
          reserva.leaseExpiresAt.getTime() > agora &&
          reserva.uploadDeadlineAt.getTime() > agora,
      );
      if (elegiveis.length !== expectedCount) {
        return [];
      }

      elegiveis.forEach((reserva) => {
        const leaseAnterior = new Date(reserva.leaseExpiresAt);
        const leaseRenovada = new Date(
          Math.min(agora + leaseMs, reserva.uploadDeadlineAt.getTime()),
        );
        reserva.leaseExpiresAt = leaseRenovada;
        prismaMocks.heartbeatLeaseUpdates.push({
          id: reserva.id,
          before: leaseAnterior,
          after: leaseRenovada,
        });
      });
      return prismaMocks.heartbeatResultOverride ??
        elegiveis.map(({ id }) => ({ id }));
    }

    if (
      query.sql.includes("UPDATE imovel_foto_upload_reservations") &&
      query.sql.includes("status = 'FINALIZING'")
    ) {
      if (
        prismaMocks.reservationDeadlineOverride &&
        prismaMocks.reservationDeadlineOverride.getTime() <= Date.now()
      ) {
        return [];
      }

      const reservas = prismaMocks.photoReservations.filter(
        (reserva) => reserva.status === "UPLOADING",
      );
      reservas.forEach((reserva) => {
        reserva.status = "FINALIZING";
      });
      return reservas.map(({ id }) => ({ id }));
    }

    if (query.sql.includes("SET status = 'CANCEL_REQUESTED'")) {
      const [operationId, reservationToken, imovelId] =
        query.values.slice(0, 3).map(String);
      const idsEsperados = new Set(
        query.values
          .slice(3)
          .map(String)
          .filter((value) => /^[0-9a-f-]{36}$/i.test(value)),
      );
      const elegiveis = prismaMocks.photoReservations.filter(
        (reserva) =>
          reserva.operationId === operationId &&
          reserva.reservationToken === reservationToken &&
          reserva.imovelId === imovelId &&
          idsEsperados.has(reserva.id) &&
          (reserva.status === "UPLOADING" ||
            reserva.status === "CANCEL_REQUESTED"),
      );
      const reservas = prismaMocks.stateUpdateRowsLimit === null
        ? elegiveis
        : elegiveis.slice(0, prismaMocks.stateUpdateRowsLimit);
      reservas.forEach((reserva) => {
        reserva.status = "CANCEL_REQUESTED";
      });
      return prismaMocks.stateUpdateResultOverride?.status ===
        "CANCEL_REQUESTED"
        ? prismaMocks.stateUpdateResultOverride.rows
        : reservas.map(({ id }) => ({ id }));
    }

    if (query.sql.includes("SET status = 'CLEANUP_PENDING'")) {
      const operationId = String(query.values[1]);
      const reservationToken = String(query.values[2]);
      const imovelId = String(query.values[3]);
      const idsEsperados = new Set(
        query.values
          .slice(4)
          .map(String)
          .filter((value) => /^[0-9a-f-]{36}$/i.test(value)),
      );
      const elegiveis = prismaMocks.photoReservations.filter(
        (reserva) =>
          reserva.operationId === operationId &&
          reserva.reservationToken === reservationToken &&
          reserva.imovelId === imovelId &&
          idsEsperados.has(reserva.id) &&
          reserva.status === "CANCEL_REQUESTED",
      );
      const limite = prismaMocks.cleanupPendingUpdateRowsLimit ??
        prismaMocks.stateUpdateRowsLimit;
      const reservas = limite === null
        ? elegiveis
        : elegiveis.slice(0, limite);
      reservas.forEach((reserva) => {
        reserva.status = "CLEANUP_PENDING";
      });
      return prismaMocks.stateUpdateResultOverride?.status ===
        "CLEANUP_PENDING"
        ? prismaMocks.stateUpdateResultOverride.rows
        : reservas.map(({ id }) => ({ id }));
    }

    if (query.sql.includes("DELETE FROM imovel_foto_upload_reservations")) {
      if (prismaMocks.failReservationDelete) {
        return [];
      }

      const [operationId, reservationToken] = query.values.map(String);
      const imovelId = query.sql.includes("AND imovel_id")
        ? String(query.values[2])
        : undefined;
      const removidas = prismaMocks.photoReservations.filter(
        (reserva) =>
          reserva.operationId === operationId &&
          reserva.reservationToken === reservationToken &&
          (imovelId === undefined || reserva.imovelId === imovelId) &&
          reserva.status === "FINALIZING",
      );
      prismaMocks.photoReservations = prismaMocks.photoReservations.filter(
        (reserva) => !removidas.includes(reserva),
      );
      return removidas.map(({ id }) => ({ id }));
    }

    if (query.sql.includes("COUNT(*)") && query.sql.includes("imovel_foto_upload_reservations")) {
      const quantidade = prismaMocks.photoReservations.filter(
        ({ status }) => status !== "CLEANUP_PENDING",
      ).length;
      return [{ quantidade }];
    }

    if (query.sql.includes("INSERT INTO imovel_foto_upload_reservations")) {
      prismaMocks.eventLog.push("reservations-created");
      const inseridas = [];
      for (let index = 0; index < query.values.length; index += 7) {
        const [reservationId, operationId, imovelId, storageKey, reservationToken] =
          query.values.slice(index, index + 5).map(String);
        const reserva = {
          id: reservationId!,
          operationId: operationId!,
          imovelId: imovelId!,
          storageKey: storageKey!,
          reservationToken: reservationToken!,
          status: "UPLOADING",
          leaseExpiresAt: new Date(
            Date.now() + Number(query.values[index + 5]),
          ),
          uploadDeadlineAt:
            prismaMocks.reservationDeadlineOverride ??
            new Date(Date.now() + Number(query.values[index + 6])),
        };
        prismaMocks.photoReservations.push(reserva);
        inseridas.push({
          id: reserva.id,
          storageKey: reserva.storageKey,
          uploadDeadlineEm: reserva.uploadDeadlineAt,
        });
      }
      return inseridas;
    }

    if (query.sql.includes("FROM image_cleanup_tasks")) {
      if (
        prismaMocks.stateTransitionReservationLockSeen &&
        query.sql.includes("FOR UPDATE")
      ) {
        prismaMocks.stateTransitionReservationLockSeen = false;
        return prismaMocks.cleanupTaskRowsOnStateTransition;
      }

      if (
        prismaMocks.heartbeatReservationLockSeen &&
        query.sql.includes("FOR UPDATE")
      ) {
        prismaMocks.heartbeatReservationLockSeen = false;
        return prismaMocks.cleanupTaskRowsOnHeartbeat;
      }

      prismaMocks.cleanupTaskReadCount += 1;
      return prismaMocks.cleanupTaskReadCount === 1
        ? prismaMocks.cleanupTaskRowsOnReservation
        : prismaMocks.cleanupTaskRowsOnFinalization;
    }

    if (
      query.sql.includes("FROM imovel_foto_upload_reservations") &&
      query.sql.includes("WHERE operation_id") &&
      query.sql.includes('storage_key AS "storageKey"') &&
      !query.sql.includes("FOR UPDATE")
    ) {
      const operationId = String(query.values[0]);
      return prismaMocks.photoReservations
        .filter((reserva) => reserva.operationId === operationId)
        .sort((a, b) => a.storageKey.localeCompare(b.storageKey))
        .map(({ storageKey }) => ({ storageKey }));
    }

    if (
      query.sql.includes("FROM imovel_foto_upload_reservations") &&
      query.sql.includes("FOR UPDATE") &&
      query.sql.includes('reservation_token::text AS "reservationToken"')
    ) {
      const operationId = String(query.values[0]);
      return prismaMocks.photoReservations
        .filter((reserva) => reserva.operationId === operationId)
        .sort((a, b) => a.storageKey.localeCompare(b.storageKey))
        .map(
          ({
            id,
            operationId: reservaOperationId,
            reservationToken,
            imovelId,
            storageKey,
            status,
          }) => ({
            id,
            operationId: reservaOperationId,
            reservationToken,
            imovelId,
            storageKey,
            status,
          }),
        );
    }

    if (
      query.sql.includes("FROM imovel_foto_upload_reservations") &&
      query.sql.includes("operation_id")
    ) {
      const [operationId, reservationToken] = query.values.map(String);
      return prismaMocks.photoReservations
        .filter(
          (reserva) =>
            reserva.operationId === operationId &&
            reserva.reservationToken === reservationToken,
        )
        .sort((a, b) => a.storageKey.localeCompare(b.storageKey))
        .map(({ id, storageKey, status }) => ({ id, storageKey, status }));
    }

    if (query.sql.includes("FROM imovel_foto_upload_reservations")) {
      return [...prismaMocks.photoReservations]
        .sort((a, b) => a.storageKey.localeCompare(b.storageKey))
        .map(({ storageKey }) => ({ storageKey }));
    }

    return [];
  });
  prismaMocks.transactionPhotoFindMany.mockResolvedValue([]);
  prismaMocks.transactionPhotoCreateMany.mockImplementation(
    async ({ data }: { data: Array<Record<string, unknown>> }) => {
      prismaMocks.persistedPhotos.push(...data);
      return { count: data.length };
    },
  );
  prismaMocks.photoFindMany.mockResolvedValue([]);
  prismaMocks.cleanupCreateMany.mockResolvedValue({ count: 0 });
  prismaMocks.propertyFindUnique.mockResolvedValue(null);
  prismaMocks.propertyFindMany.mockResolvedValue([]);
  prismaMocks.propertyCount.mockResolvedValue(0);
  storageMocks.uploadImage.mockImplementation(
    async (_buffer: Buffer, storageKey: string) => {
      prismaMocks.eventLog.push("upload");
      return {
        url: `https://images.example.com/${storageKey}`,
        storageKey,
        width: 1200,
        height: 800,
      };
    },
  );
  storageMocks.deleteImage.mockResolvedValue(true);
  prismaMocks.transaction.mockImplementation(
    async (operation: TransactionOperation) => {
      const reservasAntes = prismaMocks.photoReservations.map((reserva) => ({
        ...reserva,
      }));
      const fotosAntes = prismaMocks.persistedPhotos.map((foto) => ({ ...foto }));
      const atualizacoesHeartbeatAntes =
        prismaMocks.heartbeatLeaseUpdates.length;
      try {
        return await operation(transactionClient);
      } catch (error) {
        prismaMocks.transactionCallbackErrors.push(error);
        prismaMocks.photoReservations = reservasAntes;
        prismaMocks.persistedPhotos = fotosAntes;
        prismaMocks.heartbeatLeaseUpdates.length =
          atualizacoesHeartbeatAntes;
        throw error;
      } finally {
        prismaMocks.heartbeatReservationLockSeen = false;
        prismaMocks.stateTransitionReservationLockSeen = false;
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
});

describe("criarImovel", () => {
  it.runIf(process.env.RUN_POSTGRES_INTEGRATION_TESTS === "1")(
    "preserva o prazo de 25 minutos e rejeita reservas vencidas em America/Sao_Paulo",
    async () => {
      await criarImovel();
      const consultas = prismaMocks.transactionLock.mock.calls.map(([sql]) => sql as Prisma.Sql);
      const inserir = consultas.find(({ sql }) => sql.includes("INSERT INTO imovel_foto_upload_reservations"));
      const finalizar = consultas.find(({ sql }) => sql.includes("status = 'FINALIZING'") && sql.includes("UPDATE"));
      if (!inserir || !finalizar) throw new Error("SQL de cadastro ausente");

      validarUrlDoBancoDeTeste(process.env.DATABASE_URL);
      const banco = new PrismaClient();
      try {
        await banco.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL TIME ZONE 'America/Sao_Paulo'`;
          await tx.$executeRaw`
            CREATE TEMP TABLE imovel_foto_upload_reservations (
              id uuid, operation_id uuid, imovel_id uuid, storage_key text,
              reservation_token uuid, status text, lease_expires_at timestamp(3),
              upload_deadline_at timestamp(3), cancel_requested_at timestamp(3),
              upload_stopped_at timestamp(3), created_at timestamp(3), updated_at timestamp(3)
            ) ON COMMIT DROP
          `;
          const [inicio] = await tx.$queryRaw<Array<{ agora: Date }>>`SELECT clock_timestamp() AS agora`;
          const reservas = await tx.$queryRaw<Array<{ id: string; uploadDeadlineEm: Date }>>(inserir);
          const [fim] = await tx.$queryRaw<Array<{ agora: Date }>>`SELECT clock_timestamp() AS agora`;
          expect(reservas).toHaveLength(2);
          for (const { uploadDeadlineEm } of reservas) {
            const criacao = uploadDeadlineEm.getTime() - 25 * 60_000;
            expect(criacao).toBeGreaterThanOrEqual(inicio!.agora.getTime());
            expect(criacao).toBeLessThanOrEqual(fim!.agora.getTime() + 1);
          }
          const inconsistentes = await tx.$queryRaw`
            SELECT id FROM pg_temp.imovel_foto_upload_reservations
            WHERE lease_expires_at <> upload_deadline_at
               OR created_at <> upload_deadline_at - INTERVAL '25 minutes'
               OR updated_at <> created_at
          `;
          expect(inconsistentes).toEqual([]);
          expect(await tx.$queryRaw(finalizar)).toHaveLength(2);
          expect(await tx.$queryRaw`
            SELECT id FROM pg_temp.imovel_foto_upload_reservations
            WHERE updated_at < created_at OR updated_at > upload_deadline_at
          `).toEqual([]);

          // Expira cada limite isoladamente para exercitar os dois predicados do UPDATE.
          await tx.$executeRaw`
            UPDATE pg_temp.imovel_foto_upload_reservations
            SET status = 'UPLOADING',
                lease_expires_at = CASE WHEN id = ${reservas[0]!.id}::uuid
                  THEN created_at ELSE lease_expires_at END,
                upload_deadline_at = CASE WHEN id = ${reservas[1]!.id}::uuid
                  THEN created_at ELSE upload_deadline_at END
          `;
          expect(await tx.$queryRaw(finalizar)).toHaveLength(0);
        });
      } finally {
        await banco.$disconnect();
      }
    },
  );

  it("persists every reservation before uploading and finalizes ordered photos atomically", async () => {
    const imovel = await criarImovel();
    const uploadCalls = storageMocks.uploadImage.mock.calls;
    const dadosCriacao = prismaMocks.transactionPropertyCreate.mock.calls[0]?.[0].data;
    const fotosCriadas = dadosCriacao?.fotos.create;
    const insercaoReservas = prismaMocks.transactionLock.mock.calls.find(
      ([query]) => query.sql.includes("INSERT INTO imovel_foto_upload_reservations"),
    )?.[0];
    const valoresReservas = insercaoReservas?.values ?? [];

    expect(imovel).toMatchObject({
      publicado: true,
      publicadoEm: expect.any(Date),
    });
    expect(imovel.id).toBe(dadosCriacao?.id);
    expect(imovel.id).toEqual(expect.stringMatching(/^[0-9a-f-]{36}$/i));
    expectReadCommittedTransactions(2);
    expect(uploadCalls).toHaveLength(2);
    expect(uploadCalls.map(([buffer]) => buffer)).toEqual(
      IMAGENS_VALIDAS.map(({ buffer }) => buffer),
    );
    expect(prismaMocks.eventLog.indexOf("reservations-created")).toBeLessThan(
      prismaMocks.eventLog.indexOf("upload"),
    );
    expect(valoresReservas).toHaveLength(IMAGENS_VALIDAS.length * 7);
    expect(new Set(
      Array.from({ length: IMAGENS_VALIDAS.length }, (_, index) =>
        valoresReservas[index * 7],
      ),
    ).size).toBe(IMAGENS_VALIDAS.length);
    expect(new Set(
      Array.from({ length: IMAGENS_VALIDAS.length }, (_, index) =>
        valoresReservas[index * 7 + 3],
      ),
    ).size).toBe(IMAGENS_VALIDAS.length);
    expect(
      Array.from({ length: IMAGENS_VALIDAS.length }, (_, index) =>
        valoresReservas[index * 7 + 2],
      ),
    ).toEqual(Array(IMAGENS_VALIDAS.length).fill(imovel.id));
    expect(
      Array.from({ length: IMAGENS_VALIDAS.length }, (_, index) =>
        valoresReservas[index * 7 + 1],
      ),
    ).toEqual(Array(IMAGENS_VALIDAS.length).fill(valoresReservas[1]));
    expect(
      Array.from({ length: IMAGENS_VALIDAS.length }, (_, index) =>
        valoresReservas[index * 7 + 4],
      ),
    ).toEqual(Array(IMAGENS_VALIDAS.length).fill(valoresReservas[4]));
    expect(uploadCalls.map(([, storageKey]) => storageKey)).toEqual(
      Array.from({ length: IMAGENS_VALIDAS.length }, (_, index) =>
        valoresReservas[index * 7 + 3],
      ),
    );
    expect(fotosCriadas).toEqual([
      expect.objectContaining({
        storageKey: uploadCalls[0]?.[1],
        ordem: 0,
        principal: false,
        largura: 1200,
        altura: 800,
      }),
      expect.objectContaining({
        storageKey: uploadCalls[1]?.[1],
        ordem: 1,
        principal: true,
        largura: 1200,
        altura: 800,
      }),
    ]);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.photoReservations).toHaveLength(0);
  });

  it("rejects a registration without photos before contacting R2 or PostgreSQL", async () => {
    await expect(criarImovel(IMOVEL_VALIDO, [])).rejects.toMatchObject({
      code: "invalid_count",
    });

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects photos without exactly one principal before uploading", async () => {
    const imagesWithoutPrincipal = IMAGENS_VALIDAS.map((image) => ({
      ...image,
      principal: false,
    }));

    await expect(
      criarImovel(IMOVEL_VALIDO, imagesWithoutPrincipal),
    ).rejects.toMatchObject({ code: "invalid_primary" });

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects multiple principal photos before uploading", async () => {
    const imagesWithMultiplePrincipal = IMAGENS_VALIDAS.map((image) => ({
      ...image,
      principal: true,
    }));

    await expect(
      criarImovel(IMOVEL_VALIDO, imagesWithMultiplePrincipal),
    ).rejects.toMatchObject({ code: "invalid_primary" });

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects photos with an invalid order before uploading", async () => {
    const imagesWithInvalidOrder = IMAGENS_VALIDAS.map((image) => ({
      ...image,
      ordem: image.ordem + 1,
    }));

    await expect(
      criarImovel(IMOVEL_VALIDO, imagesWithInvalidOrder),
    ).rejects.toMatchObject({ code: "invalid_multipart" });

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects more than the 20-photo limit before reserving or uploading", async () => {
    const images = Array.from({ length: MAX_IMOVEL_IMAGES + 1 }, (_, ordem) => ({
      ...IMAGENS_VALIDAS[0]!,
      ordem,
      principal: ordem === 0,
    }));

    await expect(criarImovel(IMOVEL_VALIDO, images)).rejects.toMatchObject({
      code: "invalid_count",
    });

    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
  });

  it("accepts exactly 20 photos while preserving their order and single principal", async () => {
    const images = Array.from({ length: MAX_IMOVEL_IMAGES }, (_, ordem) => ({
      ...IMAGENS_VALIDAS[0]!,
      ordem,
      principal: ordem === 7,
    }));

    await criarImovel(IMOVEL_VALIDO, images);

    const fotosCriadas =
      prismaMocks.transactionPropertyCreate.mock.calls[0]?.[0].data.fotos.create;
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(MAX_IMOVEL_IMAGES);
    expect(fotosCriadas).toHaveLength(MAX_IMOVEL_IMAGES);
    expect(fotosCriadas.map(({ ordem }: { ordem: number }) => ordem)).toEqual(
      Array.from({ length: MAX_IMOVEL_IMAGES }, (_, ordem) => ordem),
    );
    expect(
      fotosCriadas.filter(({ principal }: { principal: boolean }) => principal),
    ).toHaveLength(1);
    expect(fotosCriadas[7]).toMatchObject({ principal: true, ordem: 7 });
  });

  it("does not start uploads when reservation creation fails", async () => {
    const error = new Error("reservation database failure");
    prismaMocks.transaction.mockRejectedValueOnce(error);

    await expect(criarImovel()).rejects.toBe(error);

    expectReadCommittedTransactions(1);
    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
  });

  it("does not start an upload when the database cutoff has already expired", async () => {
    prismaMocks.reservationDeadlineOverride = new Date(Date.now() - 1);

    await expect(criarImovel()).rejects.toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_VALIDAS.length);
  });

  it("does not finalize when the cutoff expires during the uploads", async () => {
    storageMocks.uploadImage.mockImplementation(
      async (_buffer: Buffer, storageKey: string) => {
        prismaMocks.reservationDeadlineOverride = new Date(Date.now() - 1);
        return {
          url: `https://images.example.com/${storageKey}`,
          storageKey,
          width: 1200,
          height: 800,
        };
      },
    );

    await expect(criarImovel()).rejects.toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(IMAGENS_VALIDAS.length);
    expect(prismaMocks.transactionCategoryFindUnique).not.toHaveBeenCalled();
    expect(prismaMocks.transactionPropertyCreate).not.toHaveBeenCalled();
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_VALIDAS.length);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
  });

  it("preserves all reservations when the first upload fails", async () => {
    const error = new StorageOperationError("upload");
    storageMocks.uploadImage.mockRejectedValueOnce(error);

    await expect(criarImovel()).rejects.toBe(error);

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_VALIDAS.length);
    expect(prismaMocks.photoReservations.every(({ status }) => status === "UPLOADING")).toBe(true);
  });

  it("preserves reservations and does not delete successful or ambiguous uploads after a later failure", async () => {
    const error = new StorageOperationError("upload");
    storageMocks.uploadImage
      .mockImplementationOnce(async (_buffer: Buffer, storageKey: string) => ({
        url: `https://images.example.com/${storageKey}`,
        storageKey,
        width: 1200,
        height: 800,
      }))
      .mockRejectedValueOnce(error);

    await expect(criarImovel()).rejects.toBe(error);

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(2);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_VALIDAS.length);
  });

  it("preserves reservations after an ambiguous storage response", async () => {
    storageMocks.uploadImage.mockRejectedValueOnce(new StorageResponseError());

    await expect(criarImovel()).rejects.toBeInstanceOf(StorageResponseError);

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_VALIDAS.length);
  });

  it("preserves uploaded objects and reservations when finalization rolls back", async () => {
    const databaseError = new Error("database failure");
    prismaMocks.transactionPropertyCreate.mockRejectedValueOnce(databaseError);

    await expect(criarImovel()).rejects.toBe(databaseError);

    expectReadCommittedTransactions(2);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(IMAGENS_VALIDAS.length);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_VALIDAS.length);
    expect(prismaMocks.photoReservations.every(({ status }) => status === "UPLOADING")).toBe(true);
    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledTimes(1);
  });

  it("does not delete R2 objects when the final commit result is ambiguous", async () => {
    const commitError = new Error("ambiguous commit result");
    prismaMocks.transaction
      .mockImplementationOnce(
        async (operation: TransactionOperation) => operation(transactionClient),
      )
      .mockImplementationOnce(async (operation: TransactionOperation) => {
        await operation(transactionClient);
        throw commitError;
      });

    await expect(criarImovel()).rejects.toBe(commitError);

    expectReadCommittedTransactions(2);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(IMAGENS_VALIDAS.length);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledTimes(1);
  });

  it("creates a cash-sale property without entry and uses the authenticated creator", async () => {
    const dadosSemEntrada = { ...IMOVEL_VALIDO };
    expect(dadosSemEntrada).not.toHaveProperty("entrada");

    const imovel = await criarImovel(dadosSemEntrada);

    expect(imovel).toMatchObject({
      slug: "imovel-para-venda",
      entrada: null,
      criadoPorId: ADMIN_ID,
      publicado: true,
      publicadoEm: expect.any(Date),
    });
    expectReadCommittedTransactions(2);
    expect(prismaMocks.transactionCategoryFindUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      select: { id: true, ativa: true },
    });
    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenCalledWith({
      where: { slug: "imovel-para-venda" },
      select: { id: true },
    });
    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: expect.stringMatching(/^[0-9a-f-]{36}$/i),
          ...dadosSemEntrada,
          slug: "imovel-para-venda",
          criadoPorId: ADMIN_ID,
          publicado: true,
          publicadoEm: expect.any(Date),
          fotos: {
            create: [
              expect.objectContaining({
                url: expect.stringMatching(/^https:\/\/images\.example\.com\//),
                storageKey: expect.any(String),
                ordem: 0,
                principal: false,
                largura: 1200,
                altura: 800,
              }),
              expect.objectContaining({
                url: expect.stringMatching(/^https:\/\/images\.example\.com\//),
                storageKey: expect.any(String),
                ordem: 1,
                principal: true,
                largura: 1200,
                altura: 800,
              }),
            ],
          },
        }),
        select: expect.any(Object),
      }),
    );
    expect(prismaMocks.transactionPropertyCreate.mock.calls[0]?.[0].data.precoTotal).toBe(
      "250000.00",
    );
    expect(prismaMocks.transactionPropertyCreate.mock.calls[0]?.[0].data).not.toHaveProperty(
      "entrada",
    );
  });

  it("preserves a supplied entry as a decimal string", async () => {
    const dados = { ...IMOVEL_VALIDO, entrada: "50000.00" };

    await criarImovel(dados);

    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          precoTotal: "250000.00",
          entrada: "50000.00",
        }),
      }),
    );
  });

  describe("listarImoveis", () => {
    it("lists published and unpublished properties with a null entry and default ordering", async () => {
      const criadoEm = new Date("2026-01-02T03:04:05.000Z");
      const imoveis = [
        {
          id: IMOVEL_ID,
          titulo: "Imóvel à vista",
          slug: "imovel-a-vista",
          finalidade: FinalidadeImovel.VENDA,
          precoTotal: "250000.00",
          entrada: null,
          categoria: { id: CATEGORIA_ID, nome: "Casas", slug: "casas" },
          publicado: false,
          publicadoEm: null,
          criadoEm,
          fotos: [],
        },
        {
          id: "880e8400-e29b-41d4-a716-446655440000",
          titulo: "Imóvel publicado",
          slug: "imovel-publicado",
          finalidade: FinalidadeImovel.ALUGUEL,
          precoTotal: "3000.00",
          entrada: "0.00",
          categoria: { id: CATEGORIA_ID, nome: "Casas", slug: "casas" },
          publicado: true,
          publicadoEm: criadoEm,
          criadoEm,
          fotos: [],
        },
      ];
      prismaMocks.propertyFindMany.mockResolvedValue(imoveis);
      prismaMocks.propertyCount.mockResolvedValue(2);

      const resultado = await imovelService.listarImoveis({
        pagina: 1,
        limite: 20,
      });

      expect(resultado).toEqual({
        imoveis: [
          {
            id: IMOVEL_ID,
            titulo: "Imóvel à vista",
            slug: "imovel-a-vista",
            finalidade: FinalidadeImovel.VENDA,
            precoTotal: "250000.00",
            entrada: null,
            categoria: { id: CATEGORIA_ID, nome: "Casas", slug: "casas" },
            publicado: false,
            publicadoEm: null,
            criadoEm,
            fotoPrincipal: null,
          },
          {
            id: "880e8400-e29b-41d4-a716-446655440000",
            titulo: "Imóvel publicado",
            slug: "imovel-publicado",
            finalidade: FinalidadeImovel.ALUGUEL,
            precoTotal: "3000.00",
            entrada: "0.00",
            categoria: { id: CATEGORIA_ID, nome: "Casas", slug: "casas" },
            publicado: true,
            publicadoEm: criadoEm,
            criadoEm,
            fotoPrincipal: null,
          },
        ],
        paginacao: {
          pagina: 1,
          limite: 20,
          total: 2,
          totalPaginas: 1,
        },
      });
      expect(prismaMocks.propertyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
          skip: 0,
          take: 20,
          orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
          select: expect.objectContaining({
            id: true,
            titulo: true,
            slug: true,
            finalidade: true,
            precoTotal: true,
            entrada: true,
            categoria: {
              select: { id: true, nome: true, slug: true },
            },
            publicado: true,
            publicadoEm: true,
            criadoEm: true,
          }),
        }),
      );
      expect(prismaMocks.propertyCount).toHaveBeenCalledWith({ where: {} });
    });

    it("applies pagination and all supported filters", async () => {
      await imovelService.listarImoveis({
        pagina: 3,
        limite: 10,
        titulo: "casa",
        categoriaId: CATEGORIA_ID,
        finalidade: FinalidadeImovel.VENDA,
        publicado: false,
        cidade: "São Paulo",
        estado: "SP",
      });

      const where = {
        titulo: { contains: "casa", mode: "insensitive" },
        categoriaId: CATEGORIA_ID,
        finalidade: FinalidadeImovel.VENDA,
        publicado: false,
        cidade: { contains: "São Paulo", mode: "insensitive" },
        estado: "SP",
      };
      expect(prismaMocks.propertyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where,
          skip: 20,
          take: 10,
        }),
      );
      expect(prismaMocks.propertyCount).toHaveBeenCalledWith({ where });
    });

    it("returns an empty page with zero total pages when no properties match", async () => {
      await expect(
        imovelService.listarImoveis({ pagina: 1, limite: 20 }),
      ).resolves.toEqual({
        imoveis: [],
        paginacao: {
          pagina: 1,
          limite: 20,
          total: 0,
          totalPaginas: 0,
        },
      });
    });
  });

  it("accepts an entry equal to the total price", async () => {
    const dados = { ...IMOVEL_VALIDO, entrada: "250000.00" };

    await criarImovel(dados);

    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          precoTotal: "250000.00",
          entrada: "250000.00",
        }),
      }),
    );
  });

  it("rejects a category that does not exist", async () => {
    prismaMocks.transactionCategoryFindUnique.mockResolvedValue(null);

    await expect(
      criarImovel(),
    ).rejects.toBeInstanceOf(CategoriaNaoEncontradaError);

    expectReadCommittedTransactions(2);
    expect(prismaMocks.transactionPropertyFindUnique).not.toHaveBeenCalled();
    expect(prismaMocks.transactionPropertyCreate).not.toHaveBeenCalled();
  });

  it("rejects an inactive category", async () => {
    prismaMocks.transactionCategoryFindUnique.mockResolvedValue({
      id: CATEGORIA_ID,
      ativa: false,
    });

    await expect(
      criarImovel(),
    ).rejects.toBeInstanceOf(imovelService.CategoriaImovelInativaError);

    expectReadCommittedTransactions(2);
    expect(prismaMocks.transactionPropertyFindUnique).not.toHaveBeenCalled();
    expect(prismaMocks.transactionPropertyCreate).not.toHaveBeenCalled();
  });

  it("rejects an entry greater than the total price before starting a transaction", async () => {
    await expect(
      criarImovel({ ...IMOVEL_VALIDO, entrada: "250000.01" }),
    ).rejects.toBeInstanceOf(imovelService.DadosFinanceirosImovelInvalidosError);

    expect(prismaMocks.transaction).not.toHaveBeenCalled();
    expect(prismaMocks.transactionPropertyCreate).not.toHaveBeenCalled();
  });

  it("adds a numeric suffix when the title-based slug already exists", async () => {
    prismaMocks.transactionPropertyFindUnique
      .mockResolvedValueOnce({ id: "existing-property" })
      .mockResolvedValueOnce(null);
    prismaMocks.transactionPropertyCreate.mockResolvedValue({
      id: IMOVEL_ID,
      ...IMOVEL_VALIDO,
      slug: "imovel-para-venda-2",
      criadoPorId: ADMIN_ID,
      publicado: false,
      publicadoEm: null,
    });

    await criarImovel();

    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenNthCalledWith(1, {
      where: { slug: "imovel-para-venda" },
      select: { id: true },
    });
    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenNthCalledWith(2, {
      where: { slug: "imovel-para-venda-2" },
      select: { id: true },
    });
    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: "imovel-para-venda-2" }),
      }),
    );
  });

  it("retries a unique-slug race and propagates the successful retry result", async () => {
    const conflict = criarErroPrisma("P2002");
    prismaMocks.transactionPropertyCreate.mockRejectedValueOnce(conflict);

    await criarImovel();

    expectReadCommittedTransactions(3);
    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledTimes(2);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(2);
  });

  it("normalizes accents and punctuation in the generated slug", async () => {
    const dados = { ...IMOVEL_VALIDO, titulo: "  Apartamento & Imóveis! " };

    await criarImovel(dados);

    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenCalledWith({
      where: { slug: "apartamento-imoveis" },
      select: { id: true },
    });
    expect(prismaMocks.transactionPropertyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: "apartamento-imoveis" }),
      }),
    );
  });

  it("maps repeated Prisma conflicts to a domain conflict", async () => {
    prismaMocks.transaction.mockImplementationOnce(
      async (operation: TransactionOperation) => operation(transactionClient),
    );
    prismaMocks.transaction.mockRejectedValue(criarErroPrisma("P2034"));

    await expect(
      criarImovel(),
    ).rejects.toBeInstanceOf(imovelService.ImovelConflitoError);

    expectReadCommittedTransactions(4);
  });

  it("propagates unexpected database errors", async () => {
    const error = new Error("database failure");
    prismaMocks.transaction.mockRejectedValue(error);

    await expect(criarImovel()).rejects.toBe(error);

    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
  });
});

describe("buscarImovelPorId", () => {
  it("returns an unpublished property with a null entry, category, address, and ordered photos", async () => {
    const criadoEm = new Date("2026-01-02T03:04:05.000Z");
    const atualizadoEm = new Date("2026-01-03T03:04:05.000Z");
    const imovel = {
      id: IMOVEL_ID,
      titulo: "Imóvel à vista",
      slug: "imovel-a-vista",
      descricao: "Descrição completa.",
      finalidade: FinalidadeImovel.VENDA,
      precoTotal: "250000.00",
      entrada: null,
      categoria: {
        id: CATEGORIA_ID,
        nome: "Casas",
        slug: "casas",
        ativa: true,
      },
      cep: "01000-000",
      logradouro: "Rua das Flores",
      numero: "10",
      complemento: null,
      bairro: "Centro",
      cidade: "São Paulo",
      estado: "SP",
      quartos: 2,
      banheiros: 1,
      vagas: 1,
      areaPrivativa: "80.00",
      publicado: false,
      publicadoEm: null,
      fotos: [
        {
          id: "990e8400-e29b-41d4-a716-446655440000",
          url: "https://example.test/photo.jpg",
          textoAlternativo: "Fachada",
          ordem: 0,
          principal: true,
          largura: 1200,
          altura: 800,
          criadoEm,
        },
      ],
      criadoEm,
      atualizadoEm,
    };
    prismaMocks.propertyFindUnique.mockResolvedValue(imovel);

    await expect(imovelService.buscarImovelPorId(IMOVEL_ID)).resolves.toBe(imovel);

    expect(prismaMocks.propertyFindUnique).toHaveBeenCalledWith({
      where: { id: IMOVEL_ID },
      select: {
        id: true,
        titulo: true,
        slug: true,
        descricao: true,
        finalidade: true,
        precoTotal: true,
        entrada: true,
        categoria: {
          select: {
            id: true,
            nome: true,
            slug: true,
            ativa: true,
          },
        },
        cep: true,
        logradouro: true,
        numero: true,
        complemento: true,
        bairro: true,
        cidade: true,
        estado: true,
        quartos: true,
        banheiros: true,
        vagas: true,
        areaPrivativa: true,
        publicado: true,
        publicadoEm: true,
        fotos: {
          orderBy: { ordem: "asc" },
          select: {
            id: true,
            url: true,
            textoAlternativo: true,
            ordem: true,
            principal: true,
            largura: true,
            altura: true,
            criadoEm: true,
          },
        },
        criadoEm: true,
        atualizadoEm: true,
      },
    });
  });

  it("throws ImovelNaoEncontradoError when the property does not exist", async () => {
    prismaMocks.propertyFindUnique.mockResolvedValue(null);

    await expect(imovelService.buscarImovelPorId(IMOVEL_ID)).rejects.toBeInstanceOf(
      ImovelNaoEncontradoError,
    );
    expect(prismaMocks.propertyFindUnique).toHaveBeenCalledWith({
      where: { id: IMOVEL_ID },
      select: expect.any(Object),
    });
  });
});

describe("atualizarImovel", () => {
  const imovelAtual: {
    id: string;
    finalidade: FinalidadeImovel;
    precoTotal: string;
    entrada: string | null;
  } = {
    id: IMOVEL_ID,
    finalidade: FinalidadeImovel.VENDA,
    precoTotal: "250000.00",
    entrada: "50000.00",
  };

  function mockImovelAtual(overrides: Partial<typeof imovelAtual> = {}) {
    prismaMocks.transactionPropertyFindUnique.mockResolvedValue({
      ...imovelAtual,
      ...overrides,
    });
  }

  it("applies a partial update without changing omitted fields", async () => {
    const atualizado = {
      id: IMOVEL_ID,
      titulo: "Novo título",
      entrada: "50000.00",
      publicado: false,
      fotos: [],
    };
    mockImovelAtual();
    prismaMocks.transactionPropertyUpdate.mockResolvedValue(atualizado);

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { titulo: "Novo título" }),
    ).resolves.toBe(atualizado);

    expectSerializableTransactions(1);
    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenCalledWith({
      where: { id: IMOVEL_ID },
      select: { id: true, finalidade: true, precoTotal: true, entrada: true },
    });
    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith({
      where: { id: IMOVEL_ID },
      data: { titulo: "Novo título" },
      select: expect.objectContaining({
        entrada: true,
        categoria: expect.any(Object),
        fotos: expect.any(Object),
        publicado: true,
        criadoEm: true,
        atualizadoEm: true,
      }),
    });
    expect(prismaMocks.transactionPropertyUpdate.mock.calls[0]?.[0].data).not.toHaveProperty(
      "entrada",
    );
  });

  it("preserves an existing entry when the entry field is omitted", async () => {
    mockImovelAtual();
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({});

    await imovelService.atualizarImovel(IMOVEL_ID, { precoTotal: "300000.00" });

    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { precoTotal: "300000.00" },
      }),
    );
    expect(prismaMocks.transactionPropertyUpdate.mock.calls[0]?.[0].data).not.toHaveProperty(
      "entrada",
    );
  });

  it("allows clearing the entry with null", async () => {
    mockImovelAtual();
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({ entrada: null });

    await imovelService.atualizarImovel(IMOVEL_ID, { entrada: null });

    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { entrada: null },
      }),
    );
  });

  it("rejects setting an entry on a persisted rental property", async () => {
    mockImovelAtual({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { entrada: "50000.00" }),
    ).rejects.toBeInstanceOf(
      imovelService.FinalidadeEntradaImovelInvalidaError,
    );

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("rejects changing a sale with a supplied entry to rental", async () => {
    mockImovelAtual();

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        finalidade: FinalidadeImovel.ALUGUEL,
        entrada: "50000.00",
      }),
    ).rejects.toBeInstanceOf(
      imovelService.FinalidadeEntradaImovelInvalidaError,
    );

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("rejects changing a sale with a persisted entry to rental when entry is omitted", async () => {
    mockImovelAtual();

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        finalidade: FinalidadeImovel.ALUGUEL,
      }),
    ).rejects.toBeInstanceOf(
      imovelService.FinalidadeEntradaImovelInvalidaError,
    );

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("changes a sale to rental and clears the entry when explicitly set to null", async () => {
    mockImovelAtual();
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        finalidade: FinalidadeImovel.ALUGUEL,
        entrada: null,
      }),
    ).resolves.toMatchObject({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          finalidade: FinalidadeImovel.ALUGUEL,
          entrada: null,
        },
      }),
    );
  });

  it("changes a sale without entry to rental when entry is omitted", async () => {
    mockImovelAtual({ entrada: null });
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        finalidade: FinalidadeImovel.ALUGUEL,
      }),
    ).resolves.toMatchObject({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          finalidade: FinalidadeImovel.ALUGUEL,
          entrada: null,
        },
      }),
    );
  });

  it("allows updating other fields on a rental without an entry", async () => {
    mockImovelAtual({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({
      titulo: "Título atualizado",
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        titulo: "Título atualizado",
      }),
    ).resolves.toMatchObject({
      titulo: "Título atualizado",
      entrada: null,
    });

    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          titulo: "Título atualizado",
          entrada: null,
        },
      }),
    );
  });

  it("allows explicitly clearing the entry on a rental", async () => {
    mockImovelAtual({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { entrada: null }),
    ).resolves.toMatchObject({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: null,
    });
  });

  it("updates the category after confirming it is active", async () => {
    mockImovelAtual();
    prismaMocks.transactionCategoryFindUnique.mockResolvedValue({
      id: CATEGORIA_ID,
      ativa: true,
    });
    prismaMocks.transactionPropertyUpdate.mockResolvedValue({
      categoria: { id: CATEGORIA_ID, ativa: true },
    });

    await imovelService.atualizarImovel(IMOVEL_ID, {
      categoriaId: CATEGORIA_ID,
    });

    expect(prismaMocks.transactionCategoryFindUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      select: { id: true, ativa: true },
    });
    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { categoriaId: CATEGORIA_ID },
      }),
    );
  });

  it("rejects an entry that exceeds the persisted total price", async () => {
    mockImovelAtual();

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { entrada: "250000.01" }),
    ).rejects.toBeInstanceOf(
      imovelService.DadosFinanceirosImovelInvalidosError,
    );

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("rejects a new total price below the persisted entry", async () => {
    mockImovelAtual({ entrada: "150000.00" });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { precoTotal: "100000.00" }),
    ).rejects.toBeInstanceOf(
      imovelService.DadosFinanceirosImovelInvalidosError,
    );

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("rejects an update when the property does not exist", async () => {
    prismaMocks.transactionPropertyFindUnique.mockResolvedValue(null);

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { titulo: "Novo título" }),
    ).rejects.toBeInstanceOf(ImovelNaoEncontradoError);

    expect(prismaMocks.transactionCategoryFindUnique).not.toHaveBeenCalled();
    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("rejects a missing category without updating the property", async () => {
    mockImovelAtual();
    prismaMocks.transactionCategoryFindUnique.mockResolvedValue(null);

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        categoriaId: CATEGORIA_ID,
      }),
    ).rejects.toBeInstanceOf(CategoriaNaoEncontradaError);

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("rejects an inactive category without updating the property", async () => {
    mockImovelAtual();
    prismaMocks.transactionCategoryFindUnique.mockResolvedValue({
      id: CATEGORIA_ID,
      ativa: false,
    });

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        categoriaId: CATEGORIA_ID,
      }),
    ).rejects.toBeInstanceOf(imovelService.CategoriaImovelInativaError);

    expect(prismaMocks.transactionPropertyUpdate).not.toHaveBeenCalled();
  });

  it("retries the complete transaction after P2034 and succeeds on a later attempt", async () => {
    const atualizado = { id: IMOVEL_ID, titulo: "Novo título" };
    mockImovelAtual();
    prismaMocks.transactionPropertyUpdate
      .mockRejectedValueOnce(criarErroPrisma("P2034"))
      .mockResolvedValue(atualizado);

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, {
        categoriaId: CATEGORIA_ID,
        titulo: "Novo título",
      }),
    ).resolves.toBe(atualizado);

    expectSerializableTransactions(2);
    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenCalledTimes(2);
    expect(prismaMocks.transactionCategoryFindUnique).toHaveBeenCalledTimes(2);
    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledTimes(2);
  });

  it("maps P2034 to ImovelConflitoError after exhausting all attempts", async () => {
    mockImovelAtual();
    prismaMocks.transactionPropertyUpdate.mockRejectedValue(
      criarErroPrisma("P2034"),
    );

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { titulo: "Novo título" }),
    ).rejects.toBeInstanceOf(imovelService.ImovelConflitoError);

    expectSerializableTransactions(3);
    expect(prismaMocks.transactionPropertyFindUnique).toHaveBeenCalledTimes(3);
    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledTimes(3);
  });

  it("does not retry Prisma errors other than P2034", async () => {
    mockImovelAtual();
    const error = criarErroPrisma("P2002");
    prismaMocks.transactionPropertyUpdate.mockRejectedValue(error);

    await expect(
      imovelService.atualizarImovel(IMOVEL_ID, { titulo: "Novo título" }),
    ).rejects.toBe(error);

    expectSerializableTransactions(1);
    expect(prismaMocks.transactionPropertyUpdate).toHaveBeenCalledTimes(1);
  });
});

describe("adicionarFotosImovel", () => {
  function configurarLeiturasDaGaleria(
    galeria: ReturnType<typeof criarGaleria>,
  ): void {
    prismaMocks.transactionPhotoFindMany
      .mockResolvedValueOnce(
        galeria.map(({ id, ordem, principal }) => ({ id, ordem, principal })),
      )
      .mockResolvedValueOnce(galeria)
      .mockImplementationOnce(async () => {
        const fotosCriadas = (prismaMocks.transactionPhotoCreateMany.mock.calls[0]?.[0]
          .data ?? []) as Array<{
          imovelId: string;
          url: string;
          storageKey: string;
          ordem: number;
          principal: boolean;
          largura: number;
          altura: number;
        }>;
        return [
          ...galeria,
          ...fotosCriadas.map((foto, index) => ({
            ...foto,
            id: `aa0e8400-e29b-41d4-a716-${String(index + 1).padStart(12, "0")}`,
            textoAlternativo: null,
            criadoEm: new Date("2026-02-01T03:04:05.000Z"),
          })),
        ];
      });
  }

  it("persists every reservation with the absolute deadline before the first R2 upload", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));

    await imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS);

    const insertIndex = prismaMocks.transactionLock.mock.calls.findIndex(
      ([query]) =>
        (query as { sql: string }).sql.includes(
          "INSERT INTO imovel_foto_upload_reservations",
        ),
    );
    const insertQuery = prismaMocks.transactionLock.mock.calls[insertIndex]?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(insertQuery.sql).toContain("updated_at");
    expect(insertQuery.values).toContain(IMOVEL_ID);
    expect(insertQuery.values).toContain(25 * 60_000);
    const reservedKeys = insertQuery.values.filter(
      (value): value is string =>
        typeof value === "string" && value.startsWith("imoveis/"),
    );
    const reservationValues = Array.from(
      { length: IMAGENS_ADICIONAIS.length },
      (_, index) => insertQuery.values.slice(index * 7, index * 7 + 7),
    );
    expect(reservedKeys).toHaveLength(IMAGENS_ADICIONAIS.length);
    expect(new Set(reservedKeys).size).toBe(IMAGENS_ADICIONAIS.length);
    expect(reservationValues.every((values) => values[0] !== undefined)).toBe(true);
    expect(new Set(reservationValues.map((values) => values[1])).size).toBe(1);
    expect(reservationValues.every((values) => values[2] === IMOVEL_ID)).toBe(true);
    expect(new Set(reservationValues.map((values) => values[4])).size).toBe(1);
    expect(reservationValues.every((values) => values[5] === 90_000)).toBe(true);
    expect(reservationValues.every((values) => values[6] === 25 * 60_000)).toBe(true);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(IMAGENS_ADICIONAIS.length);
    expect(
      storageMocks.uploadImage.mock.calls.map(([, storageKey]) => storageKey),
    ).toEqual(reservedKeys);
    expect(
      prismaMocks.transactionLock.mock.invocationCallOrder[insertIndex],
    ).toBeLessThan(storageMocks.uploadImage.mock.invocationCallOrder[0] ?? -1);
    expect(storageMocks.uploadImage.mock.calls[0]?.[3]).toMatchObject({
      timeoutMs: 60_000,
      signal: expect.any(AbortSignal),
    });
    expect(storageMocks.uploadImage.mock.calls[0]?.[3].signal).toBe(
      storageMocks.uploadImage.mock.calls[1]?.[3].signal,
    );
    const transicaoFinalizing = prismaMocks.transactionLock.mock.calls
      .map(([query]) => query as { sql: string })
      .find(({ sql }) => sql.includes("SET status = 'FINALIZING'"));
    const remocaoReservas = prismaMocks.transactionLock.mock.calls
      .map(([query]) => query as { sql: string })
      .find(({ sql }) =>
        sql.includes("DELETE FROM imovel_foto_upload_reservations"),
      );
    expect(transicaoFinalizing?.sql).toContain("lease_expires_at");
    expect(transicaoFinalizing?.sql).toContain("upload_deadline_at");
    expect(remocaoReservas?.sql).toContain("status = 'FINALIZING'");
    expect(remocaoReservas?.sql).toContain("imovel_id");
    const remocaoIndex = prismaMocks.transactionLock.mock.calls.findIndex(
      ([query]) =>
        (query as { sql: string }).sql.includes(
          "DELETE FROM imovel_foto_upload_reservations",
        ),
    );
    expect(
      prismaMocks.transactionPhotoCreateMany.mock.invocationCallOrder[0],
    ).toBeLessThan(
      prismaMocks.transactionLock.mock.invocationCallOrder[remocaoIndex] ?? -1,
    );
    expect(prismaMocks.persistedPhotos).toHaveLength(IMAGENS_ADICIONAIS.length);
    expect(prismaMocks.photoReservations).toHaveLength(0);

    const rawQueries = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => query as { sql: string; values: unknown[] },
    );
    const isAdvisoryOrTimeoutQuery = ({ sql }: { sql: string }) =>
      typeof sql === "string" &&
      (sql.includes("set_config(") || sql.includes("pg_advisory_xact_lock"));
    const reserveQueries = rawQueries
      .slice(0, insertIndex + 1)
      .filter((query) => !isAdvisoryOrTimeoutQuery(query))
      .map(({ sql }) => sql);
    expect(reserveQueries[0]).toContain("FROM imoveis");
    expect(reserveQueries[0]).toContain("FOR UPDATE");
    expect(reserveQueries[1]).toContain("FROM imovel_foto_upload_reservations");
    expect(reserveQueries[1]).not.toContain("FOR UPDATE");
    expect(reserveQueries[1]).toContain("ORDER BY storage_key");
    expect(reserveQueries[2]).toContain("FROM imovel_foto_upload_reservations");
    expect(reserveQueries[2]).toContain("FOR UPDATE");
    expect(reserveQueries[3]).toContain("FROM image_cleanup_tasks");
    expect(reserveQueries[3]).toContain("ORDER BY storage_key, id");
    const finalizationQueries = rawQueries
      .slice(insertIndex + 1)
      .filter((query) => !isAdvisoryOrTimeoutQuery(query))
      .map(({ sql }) => sql);
    expect(finalizationQueries[0]).toContain("FROM imoveis");
    expect(finalizationQueries[1]).toContain("FROM imovel_foto_upload_reservations");
    expect(finalizationQueries[1]).toContain("ORDER BY storage_key");
    expect(finalizationQueries[2]).toContain("FROM image_cleanup_tasks");
    expect(finalizationQueries[2]).toContain("ORDER BY storage_key, id");
    expect(finalizationQueries[3]).toContain("clock_timestamp()");
    expect(finalizationQueries[3]).toContain("WITH instante AS MATERIALIZED");

    const lockQueries = rawQueries
      .map(({ sql, values }, index) => ({ sql, values, index }))
      .filter(
        ({ sql }) =>
          typeof sql === "string" && sql.includes("pg_advisory_xact_lock"),
      );
    const uploadCallOrder = storageMocks.uploadImage.mock.invocationCallOrder[0] ?? -1;
    const reserveLockValues = lockQueries
      .filter(({ index }) =>
        (prismaMocks.transactionLock.mock.invocationCallOrder[index] ?? -1) <
        uploadCallOrder,
      )
      .map(({ values }) => values[0]);
    const finalizationLockValues = lockQueries
      .filter(({ index }) =>
        (prismaMocks.transactionLock.mock.invocationCallOrder[index] ?? -1) >
        uploadCallOrder,
      )
      .map(({ values }) => values[0]);
    const storageKeysOrdenadas = [...reservedKeys].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    const locksEsperados = [
      gerarChaveAdvisoryImageCleanup("imovel", IMOVEL_ID),
      ...storageKeysOrdenadas.map((storageKey) =>
        gerarChaveAdvisoryImageCleanup("storage-key", storageKey),
      ),
    ];
    expect(reserveLockValues).toEqual(locksEsperados);
    expect(finalizationLockValues).toEqual(locksEsperados);
  });

  it("locks existing reservation keys before locking their rows", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.photoReservations.push({
      id: "880e8400-e29b-41d4-a716-446655440000",
      operationId: "880e8400-e29b-41d4-a716-446655440001",
      imovelId: IMOVEL_ID,
      storageKey: "imoveis/existing-reservation",
      reservationToken: "880e8400-e29b-41d4-a716-446655440002",
      status: "CLEANUP_PENDING",
      leaseExpiresAt: new Date(Date.now() + 90_000),
      uploadDeadlineAt: new Date(Date.now() + 25 * 60_000),
    });

    await imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS.slice(0, 1),
    );

    const queries = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => query as { sql: string; values: unknown[] },
    );
    const reservationRowLockIndex = queries.findIndex(
      ({ sql }) =>
        sql.includes("FROM imovel_foto_upload_reservations") &&
        sql.includes("FOR UPDATE"),
    );
    const lockValuesBeforeReservationRows = queries
      .slice(0, reservationRowLockIndex)
      .filter(({ sql }) => sql.includes("pg_advisory_xact_lock"))
      .map(({ values }) => values[0]);

    expect(lockValuesBeforeReservationRows).toContain(
      gerarChaveAdvisoryImageCleanup(
        "storage-key",
        "imoveis/existing-reservation",
      ),
    );
  });

  it("does not start R2 uploads when reservation persistence fails", async () => {
    const databaseError = new Error("reservation database failure");
    prismaMocks.transaction.mockRejectedValueOnce(databaseError);

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS),
    ).rejects.toBe(databaseError);

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
  });

  it("does not reserve or upload keys that already have a cleanup task", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.cleanupTaskRowsOnReservation = [
      { storageKey: "imoveis/already-cleaning" },
    ];

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "INSERT INTO imovel_foto_upload_reservations",
        ),
      ),
    ).toBe(false);
    expect(prismaMocks.photoReservations).toHaveLength(0);
  });

  it("retries the complete reservation transaction after a serialization conflict", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.transaction.mockRejectedValueOnce(criarErroPrisma("P2034"));

    await imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS.slice(0, 1),
    );

    expect(prismaMocks.transaction).toHaveBeenCalledTimes(3);
    expectReadCommittedTransactions(3);
    expect(
      prismaMocks.transactionLock.mock.calls.filter(([query]) =>
        (query as { sql: string }).sql.includes(
          "INSERT INTO imovel_foto_upload_reservations",
        ),
      ),
    ).toHaveLength(1);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
  });

  it("does not upload after exhausting serialization retries for reservations", async () => {
    const conflict = criarErroPrisma("P2034");
    prismaMocks.transaction.mockRejectedValue(conflict);

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(prismaMocks.transaction).toHaveBeenCalledTimes(3);
    expectReadCommittedTransactions(3);
    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.photoReservations).toHaveLength(0);
  });

  it("retries a finalization transaction without repeating R2 uploads", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.transaction
      .mockImplementationOnce(
        async (operation: TransactionOperation) => operation(transactionClient),
      )
      .mockRejectedValueOnce(criarErroPrisma("P2034"));

    await imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS.slice(0, 1),
    );

    expect(prismaMocks.transaction).toHaveBeenCalledTimes(3);
    expectReadCommittedTransactions(3);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(prismaMocks.transactionPhotoCreateMany).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(0);
  });

  it.each([
    ["uma", IMAGENS_ADICIONAIS.slice(0, 1)],
    ["múltiplas", IMAGENS_ADICIONAIS],
  ] as const)("acrescenta %s fotos preservando a principal e a ordem", async (_caso, imagens) => {
    const galeria = criarGaleria(1);
    configurarLeiturasDaGaleria(galeria);

    const fotos = await imovelService.adicionarFotosImovel(IMOVEL_ID, imagens);

    expect(fotos).toHaveLength(galeria.length + imagens.length);
    expect(fotos[0]).toMatchObject({
      url: FOTO_EXISTENTE.url,
      principal: true,
      ordem: 0,
    });
    expect(fotos.slice(1).map(({ ordem, principal }) => ({ ordem, principal }))).toEqual(
      imagens.map((_, index) => ({ ordem: index + 1, principal: false })),
    );
    expect(prismaMocks.transactionPhotoCreateMany).toHaveBeenCalledWith({
      data: expect.arrayContaining(
        imagens.map((_, index) =>
          expect.objectContaining({
            imovelId: IMOVEL_ID,
            ordem: index + 1,
            principal: false,
          }),
        ),
      ),
    });
    expect(prismaMocks.transactionPhotoCreateMany.mock.calls[0]?.[0].data).toHaveLength(
      imagens.length,
    );
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expectReadCommittedTransactions(2);
    const primeiraTransacao =
      prismaMocks.transaction.mock.invocationCallOrder[0] ?? -1;
    const uploadCall =
      storageMocks.uploadImage.mock.invocationCallOrder[0] ?? -1;
    const finalizacao =
      prismaMocks.transaction.mock.invocationCallOrder[1] ?? -1;
    expect(primeiraTransacao).toBeLessThan(uploadCall);
    expect(uploadCall).toBeLessThan(finalizacao);
    const lockQuery = prismaMocks.transactionLock.mock.calls.find(([query]) =>
      (query as { sql: string }).sql.includes("FROM imoveis"),
    )?.[0] as {
      sql: string;
      values: unknown[];
    };
    expect(lockQuery.sql).toContain("FOR UPDATE");
    expect(lockQuery.values).toContain(IMOVEL_ID);
  });

  it("allows the gallery to reach exactly 20 photos", async () => {
    const galeria = criarGaleria(MAX_IMOVEL_IMAGES - 1);
    configurarLeiturasDaGaleria(galeria);

    const fotos = await imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS.slice(0, 1),
    );

    expect(fotos).toHaveLength(MAX_IMOVEL_IMAGES);
    expect(fotos.at(-1)).toMatchObject({
      ordem: MAX_IMOVEL_IMAGES - 1,
      principal: false,
    });
  });

  it("rejects additions above the total limit before uploading", async () => {
    configurarLeiturasDaGaleria(criarGaleria(MAX_IMOVEL_IMAGES));

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelGaleriaLimiteError);

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects an unknown property before uploading", async () => {
    prismaMocks.propertyLockAllowed = false;

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS.slice(0, 1)),
    ).rejects.toBeInstanceOf(ImovelNaoEncontradoError);

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);
  });

  it("keeps failed uploads reserved for durable cleanup", async () => {
    const uploadError = new StorageOperationError("upload");
    configurarLeiturasDaGaleria(criarGaleria(1));
    storageMocks.uploadImage.mockRejectedValueOnce(uploadError);

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS.slice(0, 1)),
    ).rejects.toBe(uploadError);

    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
    expect(prismaMocks.photoReservations).toHaveLength(1);
    expect(prismaMocks.photoReservations[0]?.status).toBe("CLEANUP_PENDING");
  });

  it("preserves reservations for recovery when finalization rolls back", async () => {
    const databaseError = new Error("database failure");
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.transaction
      .mockImplementationOnce(
        async (operation: TransactionOperation) => operation(transactionClient),
      )
      .mockRejectedValueOnce(databaseError)
      .mockImplementation(
        async (operation: TransactionOperation) => operation(transactionClient),
      );

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS.slice(0, 1)),
    ).rejects.toBe(databaseError);

    expect(prismaMocks.photoReservations).toHaveLength(1);
    expect(prismaMocks.photoReservations[0]?.status).toBe("CLEANUP_PENDING");
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
  });

  it("rolls back photo association when reservation removal fails", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.failReservationDelete = true;

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(prismaMocks.transactionPhotoCreateMany).toHaveBeenCalledTimes(1);
    expect(prismaMocks.persistedPhotos).toHaveLength(0);
    expect(prismaMocks.photoReservations).toHaveLength(1);
    expect(storageMocks.deleteImage).not.toHaveBeenCalled();
  });

  it("persists cancellation before marking completed uploads cleanup-pending", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    storageMocks.uploadImage.mockRejectedValueOnce(
      new StorageOperationError("upload"),
    );

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS.slice(0, 1)),
    ).rejects.toBeInstanceOf(StorageOperationError);

    const statusUpdates = prismaMocks.transactionLock.mock.calls
      .map(([query]) => (query as { sql: string }).sql)
      .filter((sql) =>
        /UPDATE imovel_foto_upload_reservations\s+SET status =/.test(sql),
      );
    expect(statusUpdates[0]).toContain("'CANCEL_REQUESTED'");
    expect(statusUpdates[1]).toContain("'CLEANUP_PENDING'");
    expectReadCommittedTransactions(3);
    expect(prismaMocks.photoReservations[0]?.status).toBe("CLEANUP_PENDING");
    expect(prismaMocks.cleanupCreateMany).not.toHaveBeenCalled();
    const queries = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => query as { sql: string; values: unknown[] },
    );
    const cleanupTransition = queries
      .find(({ sql }) => sql.includes("SET status = 'CLEANUP_PENDING'"));
    expect(cleanupTransition?.sql).toContain("upload_stopped_at");
    expect(cleanupTransition?.values).toContain(120_000);

    const expectedStorageLock = gerarChaveAdvisoryImageCleanup(
      "storage-key",
      prismaMocks.photoReservations[0]!.storageKey,
    );
    const expectedImovelLock = gerarChaveAdvisoryImageCleanup(
      "imovel",
      IMOVEL_ID,
    );
    const statusUpdateIndexes = queries.flatMap(({ sql }, index) =>
      /UPDATE imovel_foto_upload_reservations\s+SET status =/.test(sql)
        ? [index]
        : [],
    );

    for (const statusUpdateIndex of statusUpdateIndexes) {
      let logicalLockIndex = -1;
      for (let index = 0; index < statusUpdateIndex; index += 1) {
        const query = queries[index]!;
        if (
          query.sql.includes("pg_advisory_xact_lock") &&
          query.values[0] === expectedImovelLock
        ) {
          logicalLockIndex = index;
        }
      }

      const propertyLockIndex = queries.findIndex(
        ({ sql }, index) =>
          index > logicalLockIndex &&
          index < statusUpdateIndex &&
          sql.includes("FROM imoveis") &&
          sql.includes("FOR UPDATE"),
      );
      const storageLockIndex = queries.findIndex(
        ({ sql, values }, index) =>
          index > propertyLockIndex &&
          index < statusUpdateIndex &&
          sql.includes("pg_advisory_xact_lock") &&
          values[0] === expectedStorageLock,
      );
      const reservationLockIndex = queries.findIndex(
        ({ sql }, index) =>
          index > storageLockIndex &&
          index < statusUpdateIndex &&
          sql.includes("FROM imovel_foto_upload_reservations") &&
          sql.includes("FOR UPDATE"),
      );
      const cleanupTaskLockIndex = queries.findIndex(
        ({ sql }, index) =>
          index > reservationLockIndex &&
          index < statusUpdateIndex &&
          sql.includes("FROM image_cleanup_tasks") &&
          sql.includes("FOR UPDATE"),
      );

      expect(logicalLockIndex).toBeGreaterThanOrEqual(0);
      expect(propertyLockIndex).toBeGreaterThan(logicalLockIndex);
      expect(storageLockIndex).toBeGreaterThan(propertyLockIndex);
      expect(reservationLockIndex).toBeGreaterThan(storageLockIndex);
      expect(cleanupTaskLockIndex).toBeGreaterThan(reservationLockIndex);
      expect(statusUpdateIndex).toBeGreaterThan(cleanupTaskLockIndex);
    }
  });

  it.each([
    ["id", "bb0e8400-e29b-41d4-a716-446655440000"],
    ["storageKey", "imoveis/divergent-key"],
    ["operationId", "bb0e8400-e29b-41d4-a716-446655440001"],
    ["reservationToken", "bb0e8400-e29b-41d4-a716-446655440002"],
    ["imovelId", "bb0e8400-e29b-41d4-a716-446655440003"],
  ] as const)(
    "does not update reservations when the locked %s diverges",
    async (field, value) => {
      configurarLeiturasDaGaleria(criarGaleria(1));
      storageMocks.uploadImage.mockImplementationOnce(async () => {
        Object.assign(prismaMocks.photoReservations[0]!, { [field]: value });
        throw new StorageOperationError("upload");
      });

      await expect(
        imovelService.adicionarFotosImovel(
          IMOVEL_ID,
          IMAGENS_ADICIONAIS.slice(0, 1),
        ),
      ).rejects.toBeInstanceOf(StorageOperationError);

      expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
        imovelService.ImovelFotosConflitoError,
      );
      expect(
        prismaMocks.transactionLock.mock.calls.some(([query]) =>
          /UPDATE imovel_foto_upload_reservations\s+SET status =/.test(
            (query as { sql: string }).sql,
          ),
        ),
      ).toBe(false);
    },
  );

  it("rolls back when CANCEL_REQUESTED returns different IDs with the same count", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    let expectedIds: string[] = [];
    const divergentId = "cc0e8400-e29b-41d4-a716-446655440001";
    storageMocks.uploadImage.mockImplementationOnce(async () => {
      expectedIds = prismaMocks.photoReservations.map(({ id }) => id);
      prismaMocks.stateUpdateResultOverride = {
        status: "CANCEL_REQUESTED",
        rows: [{ id: expectedIds[0]! }, { id: divergentId }],
      };
      throw new StorageOperationError("upload");
    });

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS),
    ).rejects.toBeInstanceOf(StorageOperationError);

    expect(expectedIds).toHaveLength(2);
    expect(prismaMocks.stateUpdateResultOverride?.rows).toHaveLength(
      expectedIds.length,
    );
    expect(
      prismaMocks.stateUpdateResultOverride?.rows.map(({ id }) => id),
    ).toEqual([expectedIds[0], divergentId]);
    expect(divergentId).not.toBe(expectedIds[1]);
    expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );
    expect(
      prismaMocks.photoReservations.every(({ status }) => status === "UPLOADING"),
    ).toBe(true);
  });

  it("does not transition reservations when an expected operation reservation is missing", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    storageMocks.uploadImage.mockImplementationOnce(async () => {
      prismaMocks.photoReservations.splice(0, 1);
      throw new StorageOperationError("upload");
    });

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(StorageOperationError);

    expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        /UPDATE imovel_foto_upload_reservations\s+SET status =/.test(
          (query as { sql: string }).sql,
        ),
      ),
    ).toBe(false);
  });

  it("does not transition reservations when an extra operation reservation exists", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    storageMocks.uploadImage.mockImplementationOnce(async () => {
      const reservation = prismaMocks.photoReservations[0]!;
      prismaMocks.photoReservations.push({
        ...reservation,
        id: "bb0e8400-e29b-41d4-a716-446655440004",
        storageKey: "imoveis/extra-operation-reservation",
      });
      throw new StorageOperationError("upload");
    });

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(StorageOperationError);

    expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );
    const queries = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => query as { sql: string; values: unknown[] },
    );
    const discoveryIndex = queries.findIndex(
      ({ sql }) =>
        sql.includes("WHERE operation_id") &&
        sql.includes('storage_key AS "storageKey"') &&
        !sql.includes("FOR UPDATE"),
    );
    const reservationLockIndex = queries.findIndex(
      ({ sql }, index) =>
        index > discoveryIndex &&
        sql.includes("FROM imovel_foto_upload_reservations") &&
        sql.includes("FOR UPDATE"),
    );
    const extraKeyLockIndex = queries.findIndex(
      ({ sql, values }, index) =>
        index > discoveryIndex &&
        index < reservationLockIndex &&
        sql.includes("pg_advisory_xact_lock") &&
        values[0] === gerarChaveAdvisoryImageCleanup(
          "storage-key",
          "imoveis/extra-operation-reservation",
        ),
    );
    expect(extraKeyLockIndex).toBeGreaterThan(discoveryIndex);
    expect(extraKeyLockIndex).toBeLessThan(reservationLockIndex);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        /UPDATE imovel_foto_upload_reservations\s+SET status =/.test(
          (query as { sql: string }).sql,
        ),
      ),
    ).toBe(false);
  });

  it("does not transition reservations when a cleanup task exists for an operation key", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    storageMocks.uploadImage.mockImplementationOnce(async () => {
      prismaMocks.cleanupTaskRowsOnStateTransition = [
        {
          id: "cc0e8400-e29b-41d4-a716-446655440000",
          storageKey: prismaMocks.photoReservations[0]!.storageKey,
        },
      ];
      throw new StorageOperationError("upload");
    });

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(StorageOperationError);

    expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );
    const queries = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => (query as { sql: string }).sql,
    );
    expect(
      queries.some((sql) => sql.includes("FROM image_cleanup_tasks") && sql.includes("FOR UPDATE")),
    ).toBe(true);
    expect(
      queries.some((sql) =>
        /UPDATE imovel_foto_upload_reservations\s+SET status =/.test(sql),
      ),
    ).toBe(false);
  });

  it("rolls back a partial CANCEL_REQUESTED update", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.stateUpdateRowsLimit = 1;
    storageMocks.uploadImage.mockRejectedValueOnce(
      new StorageOperationError("upload"),
    );

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS),
    ).rejects.toBeInstanceOf(StorageOperationError);

    expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );
    expect(prismaMocks.photoReservations).toHaveLength(
      IMAGENS_ADICIONAIS.length,
    );
    expect(
      prismaMocks.photoReservations.every(({ status }) => status === "UPLOADING"),
    ).toBe(true);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "SET status = 'CLEANUP_PENDING'",
        ),
      ),
    ).toBe(false);
  });

  it("rolls back every cleanup-pending update when the returned count is partial", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    prismaMocks.cleanupPendingUpdateRowsLimit = 1;
    storageMocks.uploadImage.mockRejectedValueOnce(
      new StorageOperationError("upload"),
    );

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS),
    ).rejects.toBeInstanceOf(StorageOperationError);

    expect(prismaMocks.transactionCallbackErrors.at(-1)).toBeInstanceOf(
      imovelService.ImovelFotosConflitoError,
    );
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "SET status = 'CLEANUP_PENDING'",
        ),
      ),
    ).toBe(true);
    expect(prismaMocks.photoReservations).toHaveLength(
      IMAGENS_ADICIONAIS.length,
    );
    expect(
      prismaMocks.photoReservations.every(
        ({ status }) => status === "CANCEL_REQUESTED",
      ),
    ).toBe(true);
  });

  it("refuses finalization when a cleanup task exists for a reserved key", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    storageMocks.uploadImage.mockImplementationOnce(
      async (_buffer: Buffer, storageKey: string) => {
        const cleanupTask = { storageKey };
        prismaMocks.cleanupTaskRowsOnFinalization = [cleanupTask];
        prismaMocks.cleanupTaskRowsOnStateTransition = [
          { id: "aa0e8400-e29b-41d4-a716-446655440000", storageKey },
        ];
        return {
          url: `https://images.example.com/${storageKey}`,
          storageKey,
          width: 1200,
          height: 800,
        };
      },
    );

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    const storageKey = prismaMocks.photoReservations[0]!.storageKey;
    expect(prismaMocks.photoReservations[0]?.status).toBe("UPLOADING");
    expect(prismaMocks.cleanupTaskRowsOnFinalization).toEqual([{ storageKey }]);
    expect(prismaMocks.cleanupTaskRowsOnStateTransition).toEqual([
      { id: "aa0e8400-e29b-41d4-a716-446655440000", storageKey },
    ]);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "SET status = 'CANCEL_REQUESTED'",
        ),
      ),
    ).toBe(false);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "SET status = 'CLEANUP_PENDING'",
        ),
      ),
    ).toBe(false);
    expect(prismaMocks.transactionLock.mock.calls.some(([query]) =>
      (query as { sql: string }).sql.includes(
        "DELETE FROM imovel_foto_upload_reservations",
      ),
    )).toBe(false);
  });

  it("renews every eligible reservation with the 10-second heartbeat", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();

    let finishUpload!: (metadata: StoredImageMetadata) => void;
    let activeStorageKey = "";
    storageMocks.uploadImage.mockImplementationOnce(
      async (
        _buffer: Buffer,
        storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((resolve) => {
          finishUpload = resolve;
          activeStorageKey = storageKey;
          expect(options).toMatchObject({
            signal: expect.any(AbortSignal),
            timeoutMs: 60_000,
          });
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(10_000);

    const heartbeat = prismaMocks.transactionLock.mock.calls
      .map(([query]) => query as { sql: string; values: unknown[] })
      .find(({ sql }) => sql.includes("lease_expires_at = LEAST"));
    expect(heartbeat).toBeDefined();
    expect(heartbeat?.sql).toContain("lease_expires_at");
    expect(heartbeat?.sql).toContain("LEAST");
    expect(heartbeat?.sql).toContain("upload_deadline_at");
    expect(heartbeat?.sql).not.toContain("FOR UPDATE");
    expect(heartbeat?.sql.match(/reserva\.status = 'UPLOADING'/g)).toHaveLength(2);
    expect(heartbeat?.sql.match(/reserva\.operation_id =/g)).toHaveLength(2);
    expect(heartbeat?.sql.match(/reserva\.reservation_token =/g)).toHaveLength(2);
    expect(heartbeat?.sql.match(/reserva\.imovel_id =/g)).toHaveLength(2);
    expect(heartbeat?.sql.match(/reserva\.lease_expires_at >/g)).toHaveLength(2);
    expect(heartbeat?.sql.match(/reserva\.upload_deadline_at >/g)).toHaveLength(2);
    expect(heartbeat?.values).toContain(90_000);
    expect(heartbeat?.values).toContain(2);
    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(2);
    expect(
      prismaMocks.heartbeatLeaseUpdates.every(
        ({ before, after }) => after.getTime() > before.getTime(),
      ),
    ).toBe(true);
    expect(
      prismaMocks.transaction.mock.calls.some(([, options]) =>
        (options as { timeout?: number }).timeout === 10_000,
      ),
    ).toBe(true);

    finishUpload({
      url: "https://images.example.com/new-photo.jpg",
      storageKey: activeStorageKey,
      width: 1200,
      height: 800,
    });
    await resultado;
    expectReadCommittedTransactions(3);
  });

  it("acquires heartbeat locks in the global order", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();

    let finishUpload!: (metadata: StoredImageMetadata) => void;
    let activeStorageKey = "";
    storageMocks.uploadImage.mockImplementationOnce(
      async (_buffer, storageKey, _mimetype, options) =>
        new Promise((resolve) => {
          finishUpload = resolve;
          activeStorageKey = storageKey;
          expect(options.signal).toBeInstanceOf(AbortSignal);
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(10_000);

    const queries = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => query as { sql: string; values: unknown[] },
    );
    const reservationInsertIndex = queries.findIndex(({ sql }) =>
      sql.includes("INSERT INTO imovel_foto_upload_reservations"),
    );
    const heartbeatQueries = queries.slice(reservationInsertIndex + 1);
    const advisoryLocks = heartbeatQueries
      .map(({ sql, values }, index) => ({ sql, values, index }))
      .filter(({ sql }) => sql.includes("pg_advisory_xact_lock"));
    const heartbeatReservationsIndex = heartbeatQueries.findIndex(
      ({ sql }) =>
        sql.includes('reservation_token::text AS "reservationToken"') &&
        sql.includes("FOR UPDATE"),
    );
    const propertyLockIndex = heartbeatQueries.findIndex(
      ({ sql }) =>
        sql.includes("FROM imoveis") &&
        sql.includes("FOR UPDATE"),
    );
    const cleanupTasksIndex = heartbeatQueries.findIndex(
      ({ sql }) =>
        sql.includes("FROM image_cleanup_tasks") &&
        sql.includes("FOR UPDATE"),
    );
    const heartbeatUpdateIndex = heartbeatQueries.findIndex(({ sql }) =>
      sql.includes("WITH instante AS MATERIALIZED"),
    );
    const storageKeys = [
      ...new Set(
        prismaMocks.photoReservations.map(({ storageKey }) => storageKey),
      ),
    ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const expectedLockIds = [
      gerarChaveAdvisoryImageCleanup("imovel", IMOVEL_ID),
      ...storageKeys.map((storageKey) =>
        gerarChaveAdvisoryImageCleanup("storage-key", storageKey),
      ),
    ];
    const logicalLockIndex = advisoryLocks.findIndex(
      ({ values }) => values[0] === expectedLockIds[0],
    );
    const storageLockIndexes = advisoryLocks
      .filter(({ values }) =>
        expectedLockIds.slice(1).some((lockId) => lockId === values[0]),
      )
      .map(({ index }) => index);

    expect(advisoryLocks.map(({ values }) => values[0])).toEqual(
      expectedLockIds,
    );
    expect(logicalLockIndex).toBeGreaterThan(-1);
    expect(advisoryLocks[logicalLockIndex]!.index).toBeLessThan(
      propertyLockIndex,
    );
    expect(propertyLockIndex).toBeLessThan(Math.min(...storageLockIndexes));
    expect(Math.max(...storageLockIndexes)).toBeLessThan(
      heartbeatReservationsIndex,
    );
    expect(heartbeatReservationsIndex).toBeGreaterThan(-1);
    expect(cleanupTasksIndex).toBeGreaterThan(heartbeatReservationsIndex);
    expect(heartbeatUpdateIndex).toBeGreaterThan(cleanupTasksIndex);
    expect(
      heartbeatQueries[heartbeatReservationsIndex]?.sql,
    ).toContain("ORDER BY storage_key, id");
    expect(heartbeatQueries[cleanupTasksIndex]?.sql).toContain(
      "ORDER BY storage_key, id",
    );
    expect(heartbeatQueries[cleanupTasksIndex]?.values).toEqual(storageKeys);

    finishUpload({
      url: "https://images.example.com/new-photo.jpg",
      storageKey: activeStorageKey,
      width: 1200,
      height: 800,
    });
    await resultado;
    expectReadCommittedTransactions(3);
  });

  it("does not renew reservations if the property no longer exists", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    storageMocks.uploadImage.mockImplementation(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    prismaMocks.propertyLockAllowed = false;

    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes("WITH instante AS MATERIALIZED"),
      ),
    ).toBe(false);
  });

  it("does not renew reservations while a cleanup task exists for an operation key", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    storageMocks.uploadImage.mockImplementation(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    prismaMocks.cleanupTaskRowsOnHeartbeat = [
      {
        id: "dd0e8400-e29b-41d4-a716-446655440000",
        storageKey: prismaMocks.photoReservations[0]!.storageKey,
      },
    ];

    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes("WITH instante AS MATERIALIZED"),
      ),
    ).toBe(false);
  });

  it.each([
    "CANCEL_REQUESTED",
    "CLEANUP_PENDING",
    "FINALIZING",
  ])("does not partially renew when a reservation is %s", async (status) => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    storageMocks.uploadImage.mockImplementation(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(prismaMocks.photoReservations).toHaveLength(2);
    prismaMocks.photoReservations[1]!.status = status;

    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
  });

  it.each(["lease", "absolute deadline"] as const)(
    "does not partially renew when a reservation has an expired %s",
    async (expiry) => {
      configurarLeiturasDaGaleria(criarGaleria(1));
      vi.useFakeTimers();
      storageMocks.uploadImage.mockImplementation(
        async (
          _buffer: Buffer,
          _storageKey: string,
          _mimetype: string,
          options: StorageUploadOptions,
        ) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener(
              "abort",
              () => reject(new Error("upload aborted")),
              { once: true },
            );
          }),
      );

      const resultado = imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS,
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(prismaMocks.photoReservations).toHaveLength(2);
      const reserva = prismaMocks.photoReservations[1]!;
      if (expiry === "lease") {
        reserva.leaseExpiresAt = new Date(Date.now() - 1);
      } else {
        reserva.uploadDeadlineAt = new Date(Date.now() - 1);
      }

      const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
      await vi.advanceTimersByTimeAsync(10_000);
      await rejeicao;

      expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    },
  );

  it.each(["operationId", "reservationToken", "imovelId"] as const)(
    "does not partially renew when a reservation has a divergent %s",
    async (field) => {
      configurarLeiturasDaGaleria(criarGaleria(1));
      vi.useFakeTimers();
      storageMocks.uploadImage.mockImplementation(
        async (
          _buffer: Buffer,
          _storageKey: string,
          _mimetype: string,
          options: StorageUploadOptions,
        ) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener(
              "abort",
              () => reject(new Error("upload aborted")),
              { once: true },
            );
          }),
      );

      const resultado = imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS,
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(prismaMocks.photoReservations).toHaveLength(2);
      prismaMocks.photoReservations[1]![field] = "divergent";

      const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
      await vi.advanceTimersByTimeAsync(10_000);
      await rejeicao;

      expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    },
  );

  it("does not partially renew when one reservation is missing", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    storageMocks.uploadImage.mockImplementation(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(prismaMocks.photoReservations).toHaveLength(2);
    prismaMocks.photoReservations.pop();

    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
  });

  it("rejects an extra ineligible reservation with the same operation identifiers", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    storageMocks.uploadImage.mockImplementation(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    const reservaOriginal = prismaMocks.photoReservations[0]!;
    prismaMocks.photoReservations.push({
      ...reservaOriginal,
      id: "bb0e8400-e29b-41d4-a716-446655440000",
      storageKey: "imoveis/extra-reservation",
      status: "CLEANUP_PENDING",
    });

    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes("lease_expires_at = LEAST"),
      ),
    ).toBe(false);
  });

  it.each(["lease", "absolute deadline"] as const)(
    "does not renew if the %s expires while waiting for reservation locks",
    async (expiry) => {
      configurarLeiturasDaGaleria(criarGaleria(1));
      vi.useFakeTimers();
      storageMocks.uploadImage.mockImplementation(
        async (
          _buffer: Buffer,
          _storageKey: string,
          _mimetype: string,
          options: StorageUploadOptions,
        ) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener(
              "abort",
              () => reject(new Error("upload aborted")),
              { once: true },
            );
          }),
      );

      const resultado = imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS,
      );
      await vi.advanceTimersByTimeAsync(0);
      prismaMocks.heartbeatTimeAdvanceOnLockMs =
        expiry === "lease" ? 90_001 : 30 * 60_000;

      const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
      await vi.advanceTimersByTimeAsync(10_000);
      await rejeicao;

      expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    },
  );

  it.each(["partial count", "divergent IDs"] as const)(
    "rolls back all lease updates when the UPDATE returns %s",
    async (divergence) => {
      configurarLeiturasDaGaleria(criarGaleria(1));
      vi.useFakeTimers();
      storageMocks.uploadImage.mockImplementation(
        async (
          _buffer: Buffer,
          _storageKey: string,
          _mimetype: string,
          options: StorageUploadOptions,
        ) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener(
              "abort",
              () => reject(new Error("upload aborted")),
              { once: true },
            );
          }),
      );

      const resultado = imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS,
      );
      await vi.advanceTimersByTimeAsync(0);
      const leasesAntes = prismaMocks.photoReservations.map(
        ({ leaseExpiresAt }) => leaseExpiresAt.getTime(),
      );
      const idsEsperados = prismaMocks.photoReservations.map(({ id }) => id);
      prismaMocks.heartbeatResultOverride =
        divergence === "partial count"
          ? [{ id: idsEsperados[0]! }]
          : [
              { id: "cc0e8400-e29b-41d4-a716-446655440000" },
              { id: idsEsperados[1]! },
            ];

      const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
      await vi.advanceTimersByTimeAsync(10_000);
      await rejeicao;

      expect(
        prismaMocks.photoReservations
          .map(({ leaseExpiresAt }) => leaseExpiresAt.getTime())
          .sort(),
      ).toEqual(leasesAntes.sort());
      expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    },
  );

  it("waits for a pending heartbeat before canceling and scheduling cleanup", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();

    let resolverHeartbeat!: (rows: Array<{ id: string }>) => void;
    const queryOriginal = prismaMocks.transactionLock.getMockImplementation();
    prismaMocks.transactionLock.mockImplementation(async (query: { sql: string; values: unknown[] }) => {
      if (query.sql.includes("WITH instante AS")) {
        return new Promise((resolve) => {
          resolverHeartbeat = resolve;
        });
      }

      return queryOriginal!(query);
    });

    let rejeitarUpload!: (error: Error) => void;
    const uploadError = new StorageOperationError("upload");
    storageMocks.uploadImage.mockImplementationOnce(
      async () =>
        new Promise((_resolve, reject) => {
          rejeitarUpload = reject;
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS.slice(0, 1),
    );
    const rejeicao = expect(resultado).rejects.toBe(uploadError);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(resolverHeartbeat).toEqual(expect.any(Function));

    rejeitarUpload(uploadError);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const consultasAntesDoHeartbeatConcluir =
      prismaMocks.transactionLock.mock.calls.map(
        ([query]) => (query as { sql: string }).sql,
      );
    expect(
      consultasAntesDoHeartbeatConcluir.some((sql) =>
        sql.includes("SET status = 'CANCEL_REQUESTED'"),
      ),
    ).toBe(false);
    expect(
      consultasAntesDoHeartbeatConcluir.some((sql) =>
        sql.includes("SET status = 'CLEANUP_PENDING'"),
      ),
    ).toBe(false);

    resolverHeartbeat([{ id: prismaMocks.photoReservations[0]!.id }]);
    await rejeicao;

    const consultas = prismaMocks.transactionLock.mock.calls.map(
      ([query]) => (query as { sql: string }).sql,
    );
    const heartbeatIndex = consultas.findIndex((sql) =>
      sql.includes("WITH instante AS"),
    );
    const cancelamentoIndex = consultas.findIndex((sql) =>
      sql.includes("SET status = 'CANCEL_REQUESTED'"),
    );
    const limpezaIndex = consultas.findIndex((sql) =>
      sql.includes("SET status = 'CLEANUP_PENDING'"),
    );
    expect(heartbeatIndex).toBeGreaterThanOrEqual(0);
    expect(cancelamentoIndex).toBeGreaterThan(heartbeatIndex);
    expect(limpezaIndex).toBeGreaterThan(cancelamentoIndex);
    expect(prismaMocks.photoReservations[0]?.status).toBe("CLEANUP_PENDING");
  });

  it("keeps reservations out of cleanup when a heartbeat transaction fails", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    const queryOriginal = prismaMocks.transactionLock.getMockImplementation();
    prismaMocks.transactionLock.mockImplementation(async (query: { sql: string; values: unknown[] }) => {
      if (query.sql.includes("WITH instante AS")) {
        throw new Error("heartbeat transaction timed out");
      }
      return queryOriginal!(query);
    });
    storageMocks.uploadImage.mockImplementationOnce(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.photoReservations).toHaveLength(2);
    expect(
      prismaMocks.photoReservations.every(
        ({ status }) => status === "CANCEL_REQUESTED",
      ),
    ).toBe(true);
    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(0);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "SET status = 'CLEANUP_PENDING'",
        ),
      ),
    ).toBe(false);
  });

  it("keeps an ambiguous heartbeat commit all-or-none", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    storageMocks.uploadImage.mockImplementation(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );

    const transactionOriginal = prismaMocks.transaction.getMockImplementation();
    let transacoes = 0;
    prismaMocks.transaction.mockImplementation(async (operation, options) => {
      const resultado = await transactionOriginal!(operation, options);
      transacoes += 1;
      if (transacoes === 2) {
        throw new Error("heartbeat commit acknowledgement lost");
      }
      return resultado;
    });

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    await vi.advanceTimersByTimeAsync(0);
    const leasesAntes = prismaMocks.photoReservations.map(
      ({ leaseExpiresAt }) => leaseExpiresAt.getTime(),
    );
    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);
    await rejeicao;

    expect(prismaMocks.heartbeatLeaseUpdates).toHaveLength(2);
    expect(
      prismaMocks.heartbeatLeaseUpdates.every(
        ({ before, after }) => after.getTime() > before.getTime(),
      ),
    ).toBe(true);
    expect(
      prismaMocks.photoReservations
        .map(({ leaseExpiresAt }) => leaseExpiresAt.getTime())
        .sort(),
    ).toEqual(
      prismaMocks.heartbeatLeaseUpdates
        .map(({ after }) => after.getTime())
        .sort(),
    );
    expect(
      prismaMocks.heartbeatLeaseUpdates.map(({ before }) => before.getTime()).sort(),
    ).toEqual(leasesAntes.sort());
    expect(
      prismaMocks.photoReservations.every(
        ({ status }) => status === "CANCEL_REQUESTED",
      ),
    ).toBe(true);
  });

  it("aborts the active upload and skips remaining images when the lease is lost", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();

    let uploadSignal: AbortSignal | undefined;
    storageMocks.uploadImage.mockImplementationOnce(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          uploadSignal = options.signal;
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("upload aborted")),
            { once: true },
          );
        }),
    );
    prismaMocks.heartbeatTimeAdvanceOnLockMs = 90_001;

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    const rejeicao = expect(resultado).rejects.toThrow("upload aborted");
    await vi.advanceTimersByTimeAsync(10_000);

    await rejeicao;
    expect(uploadSignal?.aborted).toBe(true);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(IMAGENS_ADICIONAIS.length);
    expect(
      prismaMocks.photoReservations.every(
        ({ status }) => status === "CLEANUP_PENDING",
      ),
    ).toBe(true);
  });

  it("aborts the active upload when the 25-minute absolute deadline expires", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    prismaMocks.reservationDeadlineOverride = new Date(Date.now() + 50);

    let uploadSignal: AbortSignal | undefined;
    storageMocks.uploadImage.mockImplementationOnce(
      async (
        _buffer: Buffer,
        _storageKey: string,
        _mimetype: string,
        options: StorageUploadOptions,
      ) =>
        new Promise((_resolve, reject) => {
          uploadSignal = options.signal;
          options.signal?.addEventListener(
            "abort",
            () => reject(new Error("absolute deadline reached")),
            { once: true },
          );
        }),
    );

    const resultado = imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS,
    );
    const rejeicao = expect(resultado).rejects.toThrow("absolute deadline reached");
    await vi.advanceTimersByTimeAsync(50);
    await rejeicao;

    expect(uploadSignal?.aborted).toBe(true);
    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(
      IMAGENS_ADICIONAIS.length,
    );
    expect(
      prismaMocks.photoReservations.every(
        ({ status }) => status === "CLEANUP_PENDING",
      ),
    ).toBe(true);
  });

  it("does not start any R2 upload when the operation is already expired", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    prismaMocks.reservationDeadlineOverride = new Date(Date.now() - 1);

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(storageMocks.uploadImage).not.toHaveBeenCalled();
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes("SET status = 'FINALIZING'"),
      ),
    ).toBe(false);
  });

  it("checks expiry immediately after each upload and skips remaining files", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    const deadline = new Date(Date.now() + 1_000);
    prismaMocks.reservationDeadlineOverride = deadline;
    storageMocks.uploadImage.mockImplementationOnce(
      async (_buffer: Buffer, storageKey: string) => {
        vi.setSystemTime(new Date(deadline.getTime() + 1));
        return {
          url: `https://images.example.com/${storageKey}`,
          storageKey,
          width: 1200,
          height: 800,
        };
      },
    );

    await expect(
      imovelService.adicionarFotosImovel(IMOVEL_ID, IMAGENS_ADICIONAIS),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes("SET status = 'FINALIZING'"),
      ),
    ).toBe(false);
  });

  it("does not finalize if the deadline expires while acquiring transaction locks", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    const deadline = new Date(Date.now() + 1_000);
    prismaMocks.reservationDeadlineOverride = deadline;
    let transacoes = 0;
    prismaMocks.transaction.mockImplementation(
      async (operation: TransactionOperation) => {
        transacoes += 1;
        if (transacoes === 2) {
          vi.setSystemTime(new Date(deadline.getTime() + 1));
        }
        return operation(transactionClient);
      },
    );

    await expect(
      imovelService.adicionarFotosImovel(
        IMOVEL_ID,
        IMAGENS_ADICIONAIS.slice(0, 1),
      ),
    ).rejects.toBeInstanceOf(imovelService.ImovelFotosConflitoError);

    expect(storageMocks.uploadImage).toHaveBeenCalledTimes(1);
    expect(prismaMocks.transactionPhotoCreateMany).not.toHaveBeenCalled();
    const finalizacao = prismaMocks.transactionLock.mock.calls
      .map(([query]) => query as { sql: string })
      .find(({ sql }) => sql.includes("SET status = 'FINALIZING'"));
    expect(finalizacao?.sql).toContain("upload_deadline_at");
    expect(finalizacao?.sql).toContain("clock_timestamp()");
    expect(
      prismaMocks.transactionLock.mock.calls.some(([query]) =>
        (query as { sql: string }).sql.includes(
          "DELETE FROM imovel_foto_upload_reservations",
        ),
      ),
    ).toBe(false);
  });

  it("allows commit after the PostgreSQL cutoff was authorized", async () => {
    configurarLeiturasDaGaleria(criarGaleria(1));
    vi.useFakeTimers();
    const deadline = new Date(Date.now() + 1_000);
    prismaMocks.reservationDeadlineOverride = deadline;
    const queryOriginal = prismaMocks.transactionLock.getMockImplementation();
    prismaMocks.transactionLock.mockImplementation(
      async (query: { sql: string; values: unknown[] }) => {
        const result = await queryOriginal!(query);
        if (
          query.sql.includes("UPDATE imovel_foto_upload_reservations") &&
          query.sql.includes("status = 'FINALIZING'")
        ) {
          vi.setSystemTime(new Date(deadline.getTime() + 1));
        }
        return result;
      },
    );

    const fotos = await imovelService.adicionarFotosImovel(
      IMOVEL_ID,
      IMAGENS_ADICIONAIS.slice(0, 1),
    );

    expect(fotos).toHaveLength(2);
    expect(prismaMocks.transactionPhotoCreateMany).toHaveBeenCalledTimes(1);
    expect(prismaMocks.photoReservations).toHaveLength(0);
  });

  it("serializes concurrent additions and rejects the one that would exceed 20", async () => {
    let galeria = criarGaleria(MAX_IMOVEL_IMAGES - 1);

    let filaTransacional = Promise.resolve();
    const adquirirBloqueio = async (): Promise<() => void> => {
      const anterior = filaTransacional;
      let liberar!: () => void;
      filaTransacional = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      await anterior;
      return liberar;
    };

    prismaMocks.transaction.mockImplementation(
      async (operation: TransactionOperation) => {
        let liberar: (() => void) | undefined;
        const transaction = {
          $queryRaw: vi.fn(async (query: { sql: string; values: unknown[] }) => {
            if (
              query.sql.includes("SELECT id") &&
              query.sql.includes("FROM imoveis")
            ) {
              liberar = await adquirirBloqueio();
              return [{ id: IMOVEL_ID }];
            }

            return prismaMocks.transactionLock(query);
          }),
          foto: {
            findMany: vi.fn(async () => galeria),
            createMany: vi.fn(async ({ data }: { data: Array<Record<string, unknown>> }) => {
              galeria = [
                ...galeria,
                ...data.map((foto, index) => ({
                  ...foto,
                  id: `bb0e8400-e29b-41d4-a716-${String(index + 1).padStart(12, "0")}`,
                  textoAlternativo: null,
                  criadoEm: new Date("2026-02-01T03:04:05.000Z"),
                })),
              ] as typeof galeria;
              return { count: data.length };
            }),
          },
        } as unknown as Prisma.TransactionClient;

        try {
          return await operation(transaction);
        } finally {
          liberar?.();
        }
      },
    );

    const resultados = await Promise.allSettled(
      Array.from({ length: 2 }, () =>
        imovelService.adicionarFotosImovel(
          IMOVEL_ID,
          IMAGENS_ADICIONAIS.slice(0, 1),
        ),
      ),
    );

    expect(resultados.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(resultados.filter(({ status }) => status === "rejected")).toHaveLength(1);
    expect(galeria).toHaveLength(MAX_IMOVEL_IMAGES);
    expect(galeria.filter(({ principal }) => principal)).toHaveLength(1);
  });
});
