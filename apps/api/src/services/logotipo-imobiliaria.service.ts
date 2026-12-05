import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import type { ValidatedLogotipoImage } from "../lib/logotipo-imobiliaria.validation.js";
import { prisma } from "../lib/prisma.js";
import {
  logotipoImobiliariaSchema,
  type LogotipoImobiliaria,
} from "../schemas/logotipo-imobiliaria.schema.js";
import { STORAGE_UPLOAD_DEADLINE_MS } from "./image-cleanup.constants.js";
import {
  LOGO_UPLOAD_RECOVERY_GRACE_MS,
  LOGO_UPLOAD_RESERVATION_DEADLINE_MS,
  LOGO_UPLOAD_RESERVATION_HEARTBEAT_MS,
  LOGOTIPO_CONFIG_KEY,
  LOGO_UPLOAD_RESERVATION_LEASE_MS,
} from "./logotipo-imobiliaria.constants.js";
import {
  StorageConfigurationError,
  StorageHttpError,
  StorageOperationError,
  uploadImage,
} from "./r2-storage.service.js";

type LogoConfiguracao = {
  id: string;
  valor: Prisma.JsonValue;
};

type LogoUploadReservation = {
  id: string;
  token: string;
  storageKey: string;
};

export class LogotipoPersistenciaError extends Error {
  constructor() {
    super("Não foi possível acessar a configuração do logotipo. Tente novamente.");
    this.name = "LogotipoPersistenciaError";
  }
}

export class LogotipoConfiguracaoInvalidaError extends Error {
  constructor() {
    super("A configuração salva do logotipo está inválida.");
    this.name = "LogotipoConfiguracaoInvalidaError";
  }
}

export class LogotipoReservaExpiradaError extends Error {
  constructor() {
    super("A reserva do upload do logotipo expirou. Tente novamente.");
    this.name = "LogotipoReservaExpiradaError";
  }
}

function isPrismaError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientRustPanicError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientValidationError
  );
}

function tratarErroPrisma(error: unknown): never {
  if (isPrismaError(error)) {
    throw new LogotipoPersistenciaError();
  }

  throw error;
}

function validarConfiguracaoSalva(
  valor: Prisma.JsonValue,
): LogotipoImobiliaria | null {
  if (valor === null) {
    return null;
  }

  const resultado = logotipoImobiliariaSchema.safeParse(valor);
  if (!resultado.success) {
    throw new LogotipoConfiguracaoInvalidaError();
  }

  return resultado.data;
}

export async function buscarLogotipoImobiliaria(): Promise<LogotipoImobiliaria | null> {
  let configuracao: Pick<LogoConfiguracao, "valor"> | null;

  try {
    configuracao = await prisma.configuracao.findUnique({
      where: { chave: LOGOTIPO_CONFIG_KEY },
      select: { valor: true },
    });
  } catch (error) {
    tratarErroPrisma(error);
  }

  return configuracao ? validarConfiguracaoSalva(configuracao.valor) : null;
}

async function criarReservaDeUpload(): Promise<LogoUploadReservation> {
  const id = randomUUID();
  const token = randomUUID();
  const storageKey = `imobiliarias/logotipos/${randomUUID()}.webp`;

  try {
    const reservations = await prisma.$queryRaw<LogoUploadReservation[]>(Prisma.sql`
      INSERT INTO logo_upload_reservations (
        id,
        storage_key,
        reservation_token,
        status,
        lease_expires_at,
        upload_deadline_at,
        created_at,
        updated_at
      )
      VALUES (
        ${id}::uuid,
        ${storageKey},
        ${token}::uuid,
        'UPLOADING',
        (NOW() AT TIME ZONE 'UTC') + (${LOGO_UPLOAD_RESERVATION_LEASE_MS} * INTERVAL '1 millisecond'),
        (NOW() AT TIME ZONE 'UTC') + (${LOGO_UPLOAD_RESERVATION_DEADLINE_MS} * INTERVAL '1 millisecond'),
        (NOW() AT TIME ZONE 'UTC'),
        (NOW() AT TIME ZONE 'UTC')
      )
      RETURNING id::text AS id, reservation_token::text AS token, storage_key AS "storageKey"
    `);

    const reservation = reservations[0];
    if (!reservation) {
      throw new LogotipoPersistenciaError();
    }

    return reservation;
  } catch (error) {
    if (error instanceof LogotipoPersistenciaError) {
      throw error;
    }

    tratarErroPrisma(error);
  }
}

function iniciarHeartbeatDaReserva(
  reservation: LogoUploadReservation,
  uploadController: AbortController,
): { perdida: () => boolean; parar: () => Promise<void> } {
  let encerrando = false;
  let reservaPerdida = false;
  let heartbeatEmAndamento: Promise<void> | undefined;

  const perderReserva = (error?: unknown): void => {
    if (reservaPerdida) {
      return;
    }

    reservaPerdida = true;
    uploadController.abort();
    console.warn("A reserva do upload do logotipo foi perdida.", {
      reservaId: reservation.id,
      ...(error instanceof Error ? { codigoErro: error.name.slice(0, 100) } : {}),
    });
  };

  const renovar = (): void => {
    if (encerrando || reservaPerdida || heartbeatEmAndamento) {
      return;
    }

    heartbeatEmAndamento = prisma
      .$executeRaw(Prisma.sql`
        UPDATE logo_upload_reservations
        SET lease_expires_at = LEAST(
              (NOW() AT TIME ZONE 'UTC') + (${LOGO_UPLOAD_RESERVATION_LEASE_MS} * INTERVAL '1 millisecond'),
              upload_deadline_at
            ),
            updated_at = (NOW() AT TIME ZONE 'UTC')
        WHERE id = ${reservation.id}::uuid
          AND reservation_token = ${reservation.token}::uuid
          AND status = 'UPLOADING'
          AND lease_expires_at > (NOW() AT TIME ZONE 'UTC')
          AND upload_deadline_at > (NOW() AT TIME ZONE 'UTC')
      `)
      .then((updated) => {
        if (updated !== 1) {
          perderReserva();
        }
      })
      .catch((error: unknown) => perderReserva(error))
      .finally(() => {
        heartbeatEmAndamento = undefined;
      });
  };

  const timer = setInterval(renovar, LOGO_UPLOAD_RESERVATION_HEARTBEAT_MS);

  return {
    perdida: () => reservaPerdida,
    parar: async () => {
      encerrando = true;
      clearInterval(timer);
      await heartbeatEmAndamento;
    },
  };
}

async function atualizarReservaParaLimpeza(
  reservation: LogoUploadReservation,
): Promise<void> {
  try {
    await prisma.$executeRaw(Prisma.sql`
      UPDATE logo_upload_reservations
      SET status = 'CLEANUP_PENDING',
          lease_expires_at = (NOW() AT TIME ZONE 'UTC') + (${LOGO_UPLOAD_RECOVERY_GRACE_MS} * INTERVAL '1 millisecond'),
          updated_at = (NOW() AT TIME ZONE 'UTC')
      WHERE id = ${reservation.id}::uuid
        AND reservation_token = ${reservation.token}::uuid
        AND status = 'UPLOADING'
    `);
  } catch (error) {
    console.error("Não foi possível registrar a recuperação do upload do logotipo.", {
      reservaId: reservation.id,
      codigoErro: error instanceof Error ? error.name.slice(0, 100) : "UnknownError",
    });
  }
}

async function enfileirarLogotipoAntigo(
  transaction: Prisma.TransactionClient,
  storageKey: string,
  ownerId: string,
): Promise<void> {
  await transaction.$executeRaw(Prisma.sql`
    INSERT INTO image_cleanup_tasks (
      id,
      imovel_id,
      owner_type,
      owner_id,
      storage_key
    )
    VALUES (
      ${randomUUID()}::uuid,
      NULL,
      'LOGOTIPO',
      ${ownerId}::uuid,
      ${storageKey}
    )
    ON CONFLICT (storage_key) DO NOTHING
  `);
}

async function persistirNovoLogotipo(
  adminId: string,
  reservation: LogoUploadReservation,
  metadata: ValidatedLogotipoImage,
  publicUrl: string,
): Promise<LogotipoImobiliaria> {
  const novoLogotipo = logotipoImobiliariaSchema.parse({
    storageKey: reservation.storageKey,
    url: publicUrl,
    format: metadata.format,
    width: metadata.width,
    height: metadata.height,
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const reservationRows = await transaction.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`
              UPDATE logo_upload_reservations
              SET status = 'FINALIZING',
                  updated_at = (NOW() AT TIME ZONE 'UTC')
              WHERE id = ${reservation.id}::uuid
                AND reservation_token = ${reservation.token}::uuid
                AND status = 'UPLOADING'
                AND lease_expires_at > (NOW() AT TIME ZONE 'UTC')
                AND upload_deadline_at > (NOW() AT TIME ZONE 'UTC')
              RETURNING id::text AS id
            `,
          );
          if (reservationRows.length !== 1) {
            throw new LogotipoReservaExpiradaError();
          }

          const currentConfiguration =
            await transaction.configuracao.findUnique({
              where: { chave: LOGOTIPO_CONFIG_KEY },
              select: { id: true, valor: true },
            });
          const currentLogo = currentConfiguration
            ? validarConfiguracaoSalva(currentConfiguration.valor)
            : null;

          const savedConfiguration = await transaction.configuracao.upsert({
            where: { chave: LOGOTIPO_CONFIG_KEY },
            create: {
              chave: LOGOTIPO_CONFIG_KEY,
              valor: novoLogotipo,
              atualizadoPorId: adminId,
            },
            update: {
              valor: novoLogotipo,
              atualizadoPorId: adminId,
            },
            select: { id: true },
          });

          if (currentLogo && currentLogo.storageKey !== novoLogotipo.storageKey) {
            await enfileirarLogotipoAntigo(
              transaction,
              currentLogo.storageKey,
              savedConfiguration.id,
            );
          }

          const deleted = await transaction.$executeRaw(Prisma.sql`
            DELETE FROM logo_upload_reservations
            WHERE id = ${reservation.id}::uuid
              AND reservation_token = ${reservation.token}::uuid
              AND status = 'FINALIZING'
          `);
          if (deleted !== 1) {
            throw new LogotipoReservaExpiradaError();
          }

          return novoLogotipo;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034" &&
        attempt < 2
      ) {
        continue;
      }

      tratarErroPrisma(error);
    }
  }

  throw new LogotipoPersistenciaError();
}

export async function salvarLogotipoImobiliaria(
  adminId: string,
  metadata: ValidatedLogotipoImage,
): Promise<LogotipoImobiliaria> {
  const reservation = await criarReservaDeUpload();
  const uploadController = new AbortController();
  const heartbeat = iniciarHeartbeatDaReserva(reservation, uploadController);

  try {
    const storedImage = await uploadImage(
      metadata.buffer,
      reservation.storageKey,
      metadata.mimetype,
      {
        signal: uploadController.signal,
        timeoutMs: STORAGE_UPLOAD_DEADLINE_MS,
      },
    );
    await heartbeat.parar();

    if (heartbeat.perdida()) {
      throw new LogotipoReservaExpiradaError();
    }

    return await persistirNovoLogotipo(
      adminId,
      reservation,
      metadata,
      storedImage.url,
    );
  } catch (error) {
    await heartbeat.parar();
    await atualizarReservaParaLimpeza(reservation);
    throw error;
  }
}

export async function removerLogotipoImobiliaria(
  adminId: string,
): Promise<void> {
  try {
    await prisma.$transaction(
      async (transaction) => {
        const currentConfiguration =
          await transaction.configuracao.findUnique({
            where: { chave: LOGOTIPO_CONFIG_KEY },
            select: { id: true, valor: true },
          });
        const currentLogo = currentConfiguration
          ? validarConfiguracaoSalva(currentConfiguration.valor)
          : null;
        const savedConfiguration = await transaction.configuracao.upsert({
          where: { chave: LOGOTIPO_CONFIG_KEY },
          create: {
            chave: LOGOTIPO_CONFIG_KEY,
            valor: Prisma.JsonNull,
            atualizadoPorId: adminId,
          },
          update: {
            valor: Prisma.JsonNull,
            atualizadoPorId: adminId,
          },
          select: { id: true },
        });

        if (currentLogo) {
          await enfileirarLogotipoAntigo(
            transaction,
            currentLogo.storageKey,
            savedConfiguration.id,
          );
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    tratarErroPrisma(error);
  }
}

export function isLogotipoStorageError(
  error: unknown,
): error is StorageConfigurationError | StorageHttpError | StorageOperationError {
  return (
    error instanceof StorageConfigurationError ||
    error instanceof StorageHttpError ||
    error instanceof StorageOperationError
  );
}
