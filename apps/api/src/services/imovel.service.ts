import { randomUUID } from "node:crypto";
import { FinalidadeImovel, Prisma } from "@prisma/client";

import {
  ImovelImageValidationError,
  MAX_IMOVEL_IMAGES,
  type ValidatedImovelImage,
  type ValidatedImovelImageFile,
  validateImovelPhotoSet,
} from "../lib/imovel-image.validation.js";
import { CategoriaNaoEncontradaError } from "./categoria.service.js";
import {
  deleteImage,
  uploadImage,
  type StoredImageMetadata,
} from "./r2-storage.service.js";
import {
  IMOVEL_FOTO_UPLOAD_ABSOLUTE_DEADLINE_MS,
  IMOVEL_FOTO_UPLOAD_HEARTBEAT_TIMEOUT_MS,
  IMOVEL_FOTO_UPLOAD_RECOVERY_GRACE_MS,
  IMOVEL_FOTO_UPLOAD_RESERVATION_HEARTBEAT_MS,
  IMOVEL_FOTO_UPLOAD_RESERVATION_LEASE_MS,
  STORAGE_UPLOAD_DEADLINE_MS,
} from "./image-cleanup.constants.js";
import {
  adquirirLockLogicoImovel,
  adquirirLocksStorageKeys,
} from "./image-cleanup-locks.js";
import { ImovelNaoEncontradoError } from "./imovel-publicacao.service.js";
import { prisma } from "../lib/prisma.js";
import { dadosFinanceirosImovelSchema } from "../schemas/decimal.schema.js";
import type {
  AtualizarImovelInput,
  CriarImovelInput,
  ListarImoveisInput,
  ListarImoveisPublicosInput,
} from "../schemas/imovel.schema.js";

const MAX_SLUG_LENGTH = 200;
const MAX_TRANSACTION_ATTEMPTS = 3;

const IMOVEL_DETALHE_SELECT = {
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
} satisfies Prisma.ImovelSelect;

const IMOVEL_DETALHE_PUBLICO_SELECT = {
  titulo: true,
  slug: true,
  descricao: true,
  finalidade: true,
  precoTotal: true,
  entrada: true,
  categoria: {
    select: {
      nome: true,
      slug: true,
    },
  },
  bairro: true,
  cidade: true,
  estado: true,
  quartos: true,
  banheiros: true,
  vagas: true,
  areaPrivativa: true,
  fotos: {
    orderBy: { ordem: "asc" },
    select: {
      url: true,
      textoAlternativo: true,
      ordem: true,
      principal: true,
    },
  },
} satisfies Prisma.ImovelSelect;

export class CategoriaImovelInativaError extends Error {
  constructor() {
    super("A categoria selecionada está inativa.");
    this.name = "CategoriaImovelInativaError";
  }
}

export class DadosFinanceirosImovelInvalidosError extends Error {
  constructor() {
    super("Os dados financeiros do imóvel são inválidos.");
    this.name = "DadosFinanceirosImovelInvalidosError";
  }
}

export class FinalidadeEntradaImovelInvalidaError extends Error {
  constructor() {
    super("Imóveis para aluguel não podem possuir entrada.");
    this.name = "FinalidadeEntradaImovelInvalidaError";
  }
}

export class ImovelConflitoError extends Error {
  constructor() {
    super("Não foi possível concluir o cadastro do imóvel. Tente novamente.");
    this.name = "ImovelConflitoError";
  }
}

export class ImovelExclusaoConflitoError extends Error {
  constructor() {
    super("Não foi possível excluir o imóvel. Tente novamente.");
    this.name = "ImovelExclusaoConflitoError";
  }
}

export class ImovelGaleriaLimiteError extends Error {
  constructor() {
    super("A galeria do imóvel não pode ultrapassar 20 fotos.");
    this.name = "ImovelGaleriaLimiteError";
  }
}

export class ImovelGaleriaInconsistenteError extends Error {
  constructor() {
    super("A galeria atual do imóvel está inconsistente.");
    this.name = "ImovelGaleriaInconsistenteError";
  }
}

export class ImovelFotosConflitoError extends Error {
  constructor() {
    super("Não foi possível atualizar a galeria do imóvel. Tente novamente.");
    this.name = "ImovelFotosConflitoError";
  }
}

interface ReservaUploadFoto {
  id: string;
  storageKey: string;
  uploadDeadlineEm: Date;
}

interface OperacaoReservasFoto {
  imovelId: string;
  operationId: string;
  reservationToken: string;
  reservas: readonly ReservaUploadFoto[];
}

class ReservaFotoNaoElegivelError extends Error {
  constructor() {
    super("As reservas de fotos não estão mais elegíveis para renovação.");
    this.name = "ReservaFotoNaoElegivelError";
  }
}

function verificarPrazoAbsolutoUpload(
  operacao: OperacaoReservasFoto,
  controller: AbortController,
): boolean {
  const prazoFinal = Math.min(
    ...operacao.reservas.map(({ uploadDeadlineEm }) =>
      uploadDeadlineEm.getTime(),
    ),
  );
  if (Date.now() < prazoFinal) {
    return false;
  }

  controller.abort();
  return true;
}

async function criarReservasUploadFotos(
  imovelId: string,
  imagens: readonly ValidatedImovelImageFile[],
): Promise<OperacaoReservasFoto> {
  const operationId = randomUUID();
  const reservationToken = randomUUID();
  const reservas = imagens.map(() => ({
    id: randomUUID(),
    storageKey: `imoveis/${randomUUID()}`,
  }));
  const storageKeysOrdenadas = reservas
    .map(({ storageKey }) => storageKey)
    .sort();

  let reservasCriadas:
    | Array<{ id: string; storageKey: string; uploadDeadlineEm: Date }>
    | undefined;
  for (
    let tentativa = 1;
    tentativa <= MAX_TRANSACTION_ATTEMPTS;
    tentativa += 1
  ) {
    try {
      reservasCriadas = await prisma.$transaction(
        async (transaction) => {
          await adquirirLockLogicoImovel(transaction, imovelId);

          const imoveisBloqueados = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            SELECT id
            FROM imoveis
            WHERE id = ${imovelId}::uuid
            FOR UPDATE
          `);

          if (imoveisBloqueados.length === 0) {
            throw new ImovelNaoEncontradoError();
          }

          const chavesReservasExistentes = await transaction.$queryRaw<
            Array<{ storageKey: string }>
          >(Prisma.sql`
            SELECT storage_key AS "storageKey"
            FROM imovel_foto_upload_reservations
            WHERE imovel_id = ${imovelId}::uuid
            ORDER BY storage_key, id
          `);
          const storageKeysParaBloquear = [
            ...new Set([
              ...storageKeysOrdenadas,
              ...chavesReservasExistentes.map(({ storageKey }) => storageKey),
            ]),
          ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          await adquirirLocksStorageKeys(transaction, storageKeysParaBloquear);

          await transaction.$queryRaw(Prisma.sql`
            SELECT storage_key
            FROM imovel_foto_upload_reservations
            WHERE imovel_id = ${imovelId}::uuid
            ORDER BY storage_key, id
            FOR UPDATE
          `);

          const tarefasExistentes = await transaction.$queryRaw<
            Array<{ id: string; storageKey: string }>
          >(Prisma.sql`
            SELECT id::text AS id, storage_key AS "storageKey"
            FROM image_cleanup_tasks
            WHERE storage_key IN (${Prisma.join(storageKeysOrdenadas)})
            ORDER BY storage_key, id
            FOR UPDATE
          `);
          if (tarefasExistentes.length > 0) {
            throw new ImovelFotosConflitoError();
          }

          const fotosAtuais = await transaction.foto.findMany({
            where: { imovelId },
            orderBy: { ordem: "asc" },
            select: { ordem: true, principal: true },
          });
          validarGaleriaPersistida(fotosAtuais);

          const reservasAtivas = await transaction.$queryRaw<
            Array<{ quantidade: number | bigint }>
          >(Prisma.sql`
            SELECT COUNT(*)::integer AS quantidade
            FROM imovel_foto_upload_reservations
            WHERE imovel_id = ${imovelId}::uuid
              AND status <> 'CLEANUP_PENDING'
          `);

          const quantidadeReservada = Number(
            reservasAtivas[0]?.quantidade ?? 0,
          );
          if (
            fotosAtuais.length + quantidadeReservada + imagens.length >
            MAX_IMOVEL_IMAGES
          ) {
            throw new ImovelGaleriaLimiteError();
          }

          const valores = reservas.map(({ id, storageKey }) => Prisma.sql`
            (
              ${id}::uuid,
              ${operationId}::uuid,
              ${imovelId}::uuid,
              ${storageKey},
              ${reservationToken}::uuid,
              'UPLOADING',
              (clock_timestamp() AT TIME ZONE 'UTC')
                + (${IMOVEL_FOTO_UPLOAD_RESERVATION_LEASE_MS} * INTERVAL '1 millisecond'),
              (clock_timestamp() AT TIME ZONE 'UTC')
                + (${IMOVEL_FOTO_UPLOAD_ABSOLUTE_DEADLINE_MS} * INTERVAL '1 millisecond'),
              NULL,
              NULL,
              (clock_timestamp() AT TIME ZONE 'UTC'),
              (clock_timestamp() AT TIME ZONE 'UTC')
            )
          `);
          const inseridas = await transaction.$queryRaw<
            Array<{ id: string; storageKey: string; uploadDeadlineEm: Date }>
          >(Prisma.sql`
            INSERT INTO imovel_foto_upload_reservations (
              id,
              operation_id,
              imovel_id,
              storage_key,
              reservation_token,
              status,
              lease_expires_at,
              upload_deadline_at,
              cancel_requested_at,
              upload_stopped_at,
              created_at,
              updated_at
            )
            VALUES ${Prisma.join(valores)}
            RETURNING
              id::text AS id,
              storage_key AS "storageKey",
              upload_deadline_at AS "uploadDeadlineEm"
          `);

          if (inseridas.length !== reservas.length) {
            throw new ImovelFotosConflitoError();
          }

          return inseridas;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      break;
    } catch (error) {
      if (!erroDeSerializacao(error)) {
        throw error;
      }

      if (tentativa === MAX_TRANSACTION_ATTEMPTS) {
        throw new ImovelFotosConflitoError();
      }
    }
  }

  if (!reservasCriadas) {
    throw new ImovelFotosConflitoError();
  }

  return {
    imovelId,
    operationId,
    reservationToken,
    reservas: reservasCriadas,
  };
}

async function atualizarEstadoReservasFoto(
  operacao: OperacaoReservasFoto,
  estado: "CANCEL_REQUESTED" | "CLEANUP_PENDING",
): Promise<number> {
  return prisma.$transaction(
    async (transaction) => {
      await adquirirLockLogicoImovel(transaction, operacao.imovelId);

      await transaction.$queryRaw(Prisma.sql`
        SELECT id
        FROM imoveis
        WHERE id = ${operacao.imovelId}::uuid
        FOR UPDATE
      `);

      const chavesReservasDaOperacao = await transaction.$queryRaw<
        Array<{ storageKey: string }>
      >(Prisma.sql`
        SELECT storage_key AS "storageKey"
        FROM imovel_foto_upload_reservations
        WHERE operation_id = ${operacao.operationId}::uuid
        ORDER BY storage_key, id
      `);
      const storageKeysOrdenadas = [
        ...new Set([
          ...operacao.reservas.map(({ storageKey }) => storageKey),
          ...chavesReservasDaOperacao.map(({ storageKey }) => storageKey),
        ]),
      ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      await adquirirLocksStorageKeys(transaction, storageKeysOrdenadas);

      const reservasBloqueadas = await transaction.$queryRaw<
        Array<{
          id: string;
          operationId: string;
          reservationToken: string;
          imovelId: string;
          storageKey: string;
          status: string;
        }>
      >(Prisma.sql`
        SELECT
          id::text AS id,
          operation_id::text AS "operationId",
          reservation_token::text AS "reservationToken",
          imovel_id::text AS "imovelId",
          storage_key AS "storageKey",
          status
        FROM imovel_foto_upload_reservations
        WHERE operation_id = ${operacao.operationId}::uuid
        ORDER BY storage_key, id
        FOR UPDATE
      `);

      const reservasEsperadas = [...operacao.reservas].sort((a, b) =>
        a.storageKey < b.storageKey
          ? -1
          : a.storageKey > b.storageKey
            ? 1
            : a.id < b.id
              ? -1
              : a.id > b.id
                ? 1
                : 0,
      );
      const reservasBloqueadasPorId = new Map(
        reservasBloqueadas.map((reserva) => [reserva.id, reserva]),
      );
      if (
        reservasEsperadas.length === 0 ||
        new Set(reservasEsperadas.map(({ id }) => id)).size !==
          reservasEsperadas.length ||
        new Set(reservasEsperadas.map(({ storageKey }) => storageKey)).size !==
          reservasEsperadas.length ||
        reservasBloqueadas.length !== reservasEsperadas.length ||
        reservasBloqueadasPorId.size !== reservasEsperadas.length ||
        reservasEsperadas.some((esperada) => {
          const reserva = reservasBloqueadasPorId.get(esperada.id);
          return (
            !reserva ||
            reserva.storageKey !== esperada.storageKey ||
            reserva.operationId !== operacao.operationId ||
            reserva.reservationToken !== operacao.reservationToken ||
            reserva.imovelId !== operacao.imovelId
          );
        })
      ) {
        throw new ImovelFotosConflitoError();
      }

      const statusElegivel = (status: string): boolean =>
        estado === "CANCEL_REQUESTED"
          ? status === "UPLOADING" || status === "CANCEL_REQUESTED"
          : status === "CANCEL_REQUESTED";
      if (reservasBloqueadas.some(({ status }) => !statusElegivel(status))) {
        throw new ImovelFotosConflitoError();
      }

      if (storageKeysOrdenadas.length > 0) {
        const tarefas = await transaction.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT id
            FROM image_cleanup_tasks
            WHERE storage_key IN (${Prisma.join(storageKeysOrdenadas)})
            ORDER BY storage_key, id
            FOR UPDATE
          `,
        );
        if (tarefas.length > 0) {
          throw new ImovelFotosConflitoError();
        }
      }

      const idsEsperadosSql = Prisma.join(
        reservasEsperadas.map(({ id }) => Prisma.sql`${id}::uuid`),
      );
      const atualizadas = estado === "CANCEL_REQUESTED"
        ? await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            UPDATE imovel_foto_upload_reservations
            SET status = 'CANCEL_REQUESTED',
                cancel_requested_at = COALESCE(
                  cancel_requested_at,
                  clock_timestamp() AT TIME ZONE 'UTC'
                ),
                updated_at = clock_timestamp() AT TIME ZONE 'UTC'
            WHERE operation_id = ${operacao.operationId}::uuid
              AND reservation_token = ${operacao.reservationToken}::uuid
              AND imovel_id = ${operacao.imovelId}::uuid
              AND id IN (${idsEsperadosSql})
              AND status IN ('UPLOADING', 'CANCEL_REQUESTED')
            RETURNING id::text AS id
          `)
        : await transaction.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            UPDATE imovel_foto_upload_reservations
            SET status = 'CLEANUP_PENDING',
                upload_stopped_at = clock_timestamp() AT TIME ZONE 'UTC',
                lease_expires_at = (clock_timestamp() AT TIME ZONE 'UTC')
                  + (${IMOVEL_FOTO_UPLOAD_RECOVERY_GRACE_MS} * INTERVAL '1 millisecond'),
                updated_at = clock_timestamp() AT TIME ZONE 'UTC'
            WHERE operation_id = ${operacao.operationId}::uuid
              AND reservation_token = ${operacao.reservationToken}::uuid
              AND imovel_id = ${operacao.imovelId}::uuid
              AND id IN (${idsEsperadosSql})
              AND status = 'CANCEL_REQUESTED'
            RETURNING id::text AS id
          `);

      const idsAtualizados = atualizadas
        .map(({ id }) => id)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const idsEsperados = reservasEsperadas
        .map(({ id }) => id)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      if (
        atualizadas.length !== reservasEsperadas.length ||
        idsAtualizados.some((id, index) => id !== idsEsperados[index])
      ) {
        throw new ImovelFotosConflitoError();
      }

      return atualizadas.length;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}

function iniciarHeartbeatReservasFoto(
  operacao: OperacaoReservasFoto,
  controller: AbortController,
): {
  reservaPerdida: () => boolean;
  solicitarCancelamento: (error?: unknown) => Promise<boolean>;
  cancelamentoConfirmado: () => boolean;
  parar: () => Promise<void>;
} {
  let encerrando = false;
  let reservaPerdida = false;
  let cancelamentoSolicitado = false;
  let cancelamentoConfirmado = false;
  let heartbeatFalhou = false;
  let heartbeatEmAndamento: Promise<void> | undefined;
  let cancelamentoEmAndamento: Promise<boolean> | undefined;

  const solicitarCancelamento = (error?: unknown): Promise<boolean> => {
    if (cancelamentoEmAndamento) {
      return cancelamentoEmAndamento;
    }

    reservaPerdida = true;
    cancelamentoSolicitado = true;
    controller.abort();
    const heartbeatPendente = heartbeatEmAndamento;
    cancelamentoEmAndamento = (async () => {
      try {
        if (heartbeatPendente) {
          await heartbeatPendente;
        }

        const atualizadas = await atualizarEstadoReservasFoto(
          operacao,
          "CANCEL_REQUESTED",
        );
        if (
          atualizadas === operacao.reservas.length &&
          !heartbeatFalhou
        ) {
          cancelamentoConfirmado = true;
        } else {
          console.error("Não foi possível confirmar o cancelamento seguro das reservas.", {
            imovelId: operacao.imovelId,
            operationId: operacao.operationId,
            esperadas: operacao.reservas.length,
            atualizadas,
            heartbeatFalhou,
          });
        }
        return cancelamentoConfirmado;
      } catch (erroAoCancelar: unknown) {
        console.error("Não foi possível cancelar as reservas de fotos.", {
          imovelId: operacao.imovelId,
          operationId: operacao.operationId,
          erro: nomeDoErro(erroAoCancelar),
          ...(error === undefined ? {} : { causa: nomeDoErro(error) }),
        });
        return false;
      }
    })();

    return cancelamentoEmAndamento;
  };

  const renovar = (): void => {
    if (
      encerrando ||
      cancelamentoSolicitado ||
      reservaPerdida ||
      heartbeatEmAndamento
    ) {
      return;
    }

    heartbeatEmAndamento = prisma
      .$transaction(
        async (transaction) => {
          const idsEsperados = operacao.reservas
            .map(({ id }) => id)
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          if (
            idsEsperados.length === 0 ||
            new Set(idsEsperados).size !== idsEsperados.length
          ) {
            throw new ImovelFotosConflitoError();
          }

          await adquirirLockLogicoImovel(transaction, operacao.imovelId);

          const imoveisBloqueados = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            SELECT id
            FROM imoveis
            WHERE id = ${operacao.imovelId}::uuid
            FOR UPDATE
          `);
          if (imoveisBloqueados.length === 0) {
            throw new ReservaFotoNaoElegivelError();
          }

          const storageKeysEsperadas = [
            ...new Set(operacao.reservas.map(({ storageKey }) => storageKey)),
          ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          await adquirirLocksStorageKeys(transaction, storageKeysEsperadas);

          const idsEsperadosSql = Prisma.join(
            idsEsperados.map((id) => Prisma.sql`${id}::uuid`),
          );
          const reservasBloqueadas = await transaction.$queryRaw<
            Array<{
              id: string;
              operationId: string;
              reservationToken: string;
              imovelId: string;
              storageKey: string;
            }>
          >(Prisma.sql`
            SELECT
              id::text AS id,
              operation_id::text AS "operationId",
              reservation_token::text AS "reservationToken",
              imovel_id::text AS "imovelId",
              storage_key AS "storageKey"
            FROM imovel_foto_upload_reservations
            WHERE operation_id = ${operacao.operationId}::uuid
            ORDER BY storage_key, id
            FOR UPDATE
          `);

          const idsBloqueados = reservasBloqueadas
            .map(({ id }) => id)
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          if (
            idsBloqueados.length !== idsEsperados.length ||
            idsBloqueados.some((id, index) => id !== idsEsperados[index]) ||
            reservasBloqueadas.some(
              (reserva) =>
                reserva.operationId !== operacao.operationId ||
                reserva.reservationToken !== operacao.reservationToken ||
                reserva.imovelId !== operacao.imovelId ||
                operacao.reservas.find(({ id }) => id === reserva.id)
                  ?.storageKey !== reserva.storageKey,
            )
          ) {
            throw new ImovelFotosConflitoError();
          }

          const tarefasLimpeza = await transaction.$queryRaw<
            Array<{ id: string; storageKey: string }>
          >(Prisma.sql`
            SELECT
              id::text AS id,
              storage_key AS "storageKey"
            FROM image_cleanup_tasks
            WHERE storage_key IN (${Prisma.join(storageKeysEsperadas)})
            ORDER BY storage_key, id
            FOR UPDATE
          `);
          if (tarefasLimpeza.length > 0) {
            throw new ReservaFotoNaoElegivelError();
          }

          const atualizadas = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            WITH instante AS MATERIALIZED (
              SELECT clock_timestamp() AS agora
            ),
            elegiveis AS MATERIALIZED (
              SELECT reserva.id
              FROM imovel_foto_upload_reservations AS reserva
              CROSS JOIN instante
              WHERE reserva.operation_id = ${operacao.operationId}::uuid
                AND reserva.reservation_token = ${operacao.reservationToken}::uuid
                AND reserva.imovel_id = ${operacao.imovelId}::uuid
                AND reserva.id IN (${idsEsperadosSql})
                AND reserva.status = 'UPLOADING'
                AND reserva.lease_expires_at > (instante.agora AT TIME ZONE 'UTC')
                AND reserva.upload_deadline_at > (instante.agora AT TIME ZONE 'UTC')
            ),
            atualizadas AS (
              UPDATE imovel_foto_upload_reservations AS reserva
              SET lease_expires_at = LEAST(
                    (instante.agora AT TIME ZONE 'UTC')
                      + (${IMOVEL_FOTO_UPLOAD_RESERVATION_LEASE_MS} * INTERVAL '1 millisecond'),
                    reserva.upload_deadline_at
                  ),
                  updated_at = instante.agora AT TIME ZONE 'UTC'
              FROM elegiveis, instante
              WHERE reserva.id = elegiveis.id
                AND reserva.operation_id = ${operacao.operationId}::uuid
                AND reserva.reservation_token = ${operacao.reservationToken}::uuid
                AND reserva.imovel_id = ${operacao.imovelId}::uuid
                AND reserva.id IN (${idsEsperadosSql})
                AND reserva.status = 'UPLOADING'
                AND reserva.lease_expires_at > (instante.agora AT TIME ZONE 'UTC')
                AND reserva.upload_deadline_at > (instante.agora AT TIME ZONE 'UTC')
                AND (SELECT COUNT(*) FROM elegiveis) = ${idsEsperados.length}
              RETURNING reserva.id::text AS id
            )
            SELECT id
            FROM atualizadas
            ORDER BY id
          `);

          const idsAtualizados = atualizadas
            .map(({ id }) => id)
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          if (idsAtualizados.length === 0) {
            throw new ReservaFotoNaoElegivelError();
          }
          if (
            idsAtualizados.length !== idsEsperados.length ||
            idsAtualizados.some((id, index) => id !== idsEsperados[index])
          ) {
            throw new ImovelFotosConflitoError();
          }

          return atualizadas;
        },
        {
          maxWait: IMOVEL_FOTO_UPLOAD_HEARTBEAT_TIMEOUT_MS,
          timeout: IMOVEL_FOTO_UPLOAD_HEARTBEAT_TIMEOUT_MS,
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      )
      .then((atualizadas) => {
        if (atualizadas.length !== operacao.reservas.length) {
          void solicitarCancelamento();
        }
      })
      .catch((error: unknown) => {
        if (error instanceof ReservaFotoNaoElegivelError) {
          void solicitarCancelamento();
          return;
        }

        heartbeatFalhou = true;
        void solicitarCancelamento(error);
      })
      .finally(() => {
        heartbeatEmAndamento = undefined;
      });
  };

  const deadlineMs = Math.min(...operacao.reservas.map(
    ({ uploadDeadlineEm }) => uploadDeadlineEm.getTime(),
  ));
  const deadlineTimer = setTimeout(
    () => {
      if (verificarPrazoAbsolutoUpload(operacao, controller)) {
        void solicitarCancelamento(
          new Error("Prazo absoluto do upload expirado."),
        );
      }
    },
    Math.max(0, deadlineMs - Date.now()),
  );
  const heartbeatTimer = setInterval(
    renovar,
    IMOVEL_FOTO_UPLOAD_RESERVATION_HEARTBEAT_MS,
  );

  return {
    reservaPerdida: () => reservaPerdida,
    solicitarCancelamento,
    cancelamentoConfirmado: () => cancelamentoConfirmado,
    parar: async () => {
      encerrando = true;
      clearInterval(heartbeatTimer);
      clearTimeout(deadlineTimer);
      const heartbeatPendente = heartbeatEmAndamento;
      if (heartbeatPendente) {
        await heartbeatPendente;
      }
      if (cancelamentoEmAndamento) {
        await cancelamentoEmAndamento;
      }
    },
  };
}

function gerarBaseSlug(titulo: string): string {
  const slug = titulo
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");

  return slug || "imovel";
}

function criarSlugComSufixo(baseSlug: string, indice: number): string {
  if (indice === 1) {
    return baseSlug;
  }

  const sufixo = `-${indice}`;
  const limiteBase = MAX_SLUG_LENGTH - sufixo.length;
  const baseTruncada = baseSlug.slice(0, limiteBase).replace(/-+$/g, "");

  return `${baseTruncada || "imovel"}${sufixo}`;
}

function nomeDoErro(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

async function enviarImagensDoCadastro(
  imagens: readonly ValidatedImovelImage[],
  operacao: OperacaoReservasFoto,
): Promise<Array<StoredImageMetadata & Pick<ValidatedImovelImage, "ordem" | "principal">>> {
  const imagensEnviadas: Array<
    StoredImageMetadata & Pick<ValidatedImovelImage, "ordem" | "principal">
  > = [];
  const prazoFinal = Math.min(
    ...operacao.reservas.map(({ uploadDeadlineEm }) =>
      uploadDeadlineEm.getTime(),
    ),
  );

  for (const [indice, imagem] of imagens.entries()) {
    if (Date.now() >= prazoFinal) {
      throw new ImovelFotosConflitoError();
    }

    const reserva = operacao.reservas[indice];
    if (!reserva) {
      throw new ImovelFotosConflitoError();
    }

    const metadados = await uploadImage(
      imagem.buffer,
      reserva.storageKey,
      imagem.mimetype,
      { timeoutMs: STORAGE_UPLOAD_DEADLINE_MS },
    );
    if (metadados.storageKey !== reserva.storageKey) {
      throw new ImovelFotosConflitoError();
    }

    imagensEnviadas.push({
      ...metadados,
      ordem: imagem.ordem,
      principal: imagem.principal,
    });
  }

  return imagensEnviadas;
}

async function criarReservasUploadFotosCadastro(
  imovelId: string,
  imagens: readonly ValidatedImovelImage[],
): Promise<OperacaoReservasFoto> {
  const operationId = randomUUID();
  const reservationToken = randomUUID();
  const reservas = imagens.map(() => ({
    id: randomUUID(),
    storageKey: `imoveis/${randomUUID()}`,
  }));
  const storageKeysOrdenadas = reservas
    .map(({ storageKey }) => storageKey)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (
    let tentativa = 1;
    tentativa <= MAX_TRANSACTION_ATTEMPTS;
    tentativa += 1
  ) {
    try {
      const inseridas = await prisma.$transaction(
        async (transaction) => {
          await adquirirLockLogicoImovel(transaction, imovelId);

          const imoveisExistentes = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            SELECT id
            FROM imoveis
            WHERE id = ${imovelId}::uuid
            FOR UPDATE
          `);
          if (imoveisExistentes.length > 0) {
            throw new ImovelConflitoError();
          }

          await adquirirLocksStorageKeys(transaction, storageKeysOrdenadas);

          await transaction.$queryRaw(Prisma.sql`
            SELECT storage_key
            FROM imovel_foto_upload_reservations
            WHERE imovel_id = ${imovelId}::uuid
            ORDER BY storage_key
            FOR UPDATE
          `);

          const tarefasExistentes = await transaction.$queryRaw<
            Array<{ storageKey: string }>
          >(Prisma.sql`
            SELECT storage_key AS "storageKey"
            FROM image_cleanup_tasks
            WHERE storage_key IN (${Prisma.join(storageKeysOrdenadas)})
            ORDER BY storage_key
            FOR UPDATE
          `);
          if (tarefasExistentes.length > 0) {
            throw new ImovelFotosConflitoError();
          }

          // Sem heartbeat no cadastro inicial, a lease acompanha o cutoff absoluto.
          const valores = reservas.map(({ id, storageKey }) => Prisma.sql`
            (
              ${id}::uuid,
              ${operationId}::uuid,
              ${imovelId}::uuid,
              ${storageKey},
              ${reservationToken}::uuid,
              'UPLOADING',
              (statement_timestamp() AT TIME ZONE 'UTC')
                + (${IMOVEL_FOTO_UPLOAD_ABSOLUTE_DEADLINE_MS} * INTERVAL '1 millisecond'),
              (statement_timestamp() AT TIME ZONE 'UTC')
                + (${IMOVEL_FOTO_UPLOAD_ABSOLUTE_DEADLINE_MS} * INTERVAL '1 millisecond'),
              NULL,
              NULL,
              (statement_timestamp() AT TIME ZONE 'UTC'),
              (statement_timestamp() AT TIME ZONE 'UTC')
            )
          `);
          const reservasInseridas = await transaction.$queryRaw<
            Array<{ id: string; storageKey: string; uploadDeadlineEm: Date }>
          >(Prisma.sql`
            INSERT INTO imovel_foto_upload_reservations (
              id,
              operation_id,
              imovel_id,
              storage_key,
              reservation_token,
              status,
              lease_expires_at,
              upload_deadline_at,
              cancel_requested_at,
              upload_stopped_at,
              created_at,
              updated_at
            )
            VALUES ${Prisma.join(valores)}
            RETURNING
              id::text AS id,
              storage_key AS "storageKey",
              upload_deadline_at AS "uploadDeadlineEm"
          `);

          if (reservasInseridas.length !== reservas.length) {
            throw new ImovelFotosConflitoError();
          }

          return reservasInseridas;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );

      const inseridasPorChave = new Map(
        inseridas.map((reserva) => [reserva.storageKey, reserva]),
      );
      const reservasOrdenadasPorImagem = reservas.map(({ storageKey }) => {
        const reservaInserida = inseridasPorChave.get(storageKey);
        if (!reservaInserida) {
          throw new ImovelFotosConflitoError();
        }

        return reservaInserida;
      });

      return {
        imovelId,
        operationId,
        reservationToken,
        reservas: reservasOrdenadasPorImagem,
      };
    } catch (error) {
      if (!erroDeSerializacao(error)) {
        throw error;
      }

      if (tentativa === MAX_TRANSACTION_ATTEMPTS) {
        throw new ImovelConflitoError();
      }
    }
  }

  throw new ImovelConflitoError();
}

async function enfileirarUploadsParaLimpeza(
  imovelId: string,
  storageKeys: readonly string[],
  erroOriginal: unknown,
): Promise<void> {
  if (storageKeys.length === 0) {
    return;
  }

  try {
    await prisma.imageCleanupTask.createMany({
      data: storageKeys.map((storageKey) => ({
        imovelId,
        ownerId: imovelId,
        storageKey,
      })),
      skipDuplicates: true,
    });
  } catch (erroAoEnfileirar) {
    console.error("Não foi possível enfileirar uploads para limpeza.", {
      imovelId,
      quantidade: storageKeys.length,
      erroOriginal: nomeDoErro(erroOriginal),
      erroAoEnfileirar: nomeDoErro(erroAoEnfileirar),
    });
  }
}

async function compensarUploadsDaGaleria(
  imovelId: string,
  storageKeys: readonly string[],
  erroOriginal: unknown,
): Promise<void> {
  const chavesUnicas = [...new Set(storageKeys)];
  if (chavesUnicas.length === 0) {
    return;
  }

  let chavesReferenciadas: Set<string>;
  try {
    const fotosReferenciadas = await prisma.foto.findMany({
      where: { storageKey: { in: chavesUnicas } },
      select: { storageKey: true },
    });
    chavesReferenciadas = new Set(
      fotosReferenciadas.map(({ storageKey }) => storageKey),
    );
  } catch (erroAoVerificar) {
    console.error("Não foi possível verificar referências dos uploads.", {
      imovelId,
      quantidade: chavesUnicas.length,
      erroOriginal: nomeDoErro(erroOriginal),
      erroAoVerificar: nomeDoErro(erroAoVerificar),
    });
    await enfileirarUploadsParaLimpeza(imovelId, chavesUnicas, erroOriginal);
    return;
  }

  const chavesPendentes: string[] = [];
  for (const storageKey of chavesUnicas) {
    if (chavesReferenciadas.has(storageKey)) {
      continue;
    }

    try {
      await deleteImage(storageKey);
    } catch (erroAoRemover) {
      chavesPendentes.push(storageKey);
      console.error("Falha na compensação de imagem da galeria.", {
        imovelId,
        erroOriginal: nomeDoErro(erroOriginal),
        erroAoRemover: nomeDoErro(erroAoRemover),
      });
    }
  }

  await enfileirarUploadsParaLimpeza(
    imovelId,
    chavesPendentes,
    erroOriginal,
  );
}

function validarGaleriaPersistida(
  fotos: readonly { ordem: number; principal: boolean }[],
): void {
  try {
    validateImovelPhotoSet(fotos);
  } catch (error) {
    if (error instanceof ImovelImageValidationError) {
      throw new ImovelGaleriaInconsistenteError();
    }

    throw error;
  }
}

function erroDeConflito(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2002" || error.code === "P2034")
  );
}

function erroDeSerializacao(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  );
}

async function gerarSlugDisponivel(
  transaction: Prisma.TransactionClient,
  titulo: string,
): Promise<string> {
  const baseSlug = gerarBaseSlug(titulo);

  for (let indice = 1; ; indice += 1) {
    const slug = criarSlugComSufixo(baseSlug, indice);
    const imovelExistente = await transaction.imovel.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!imovelExistente) {
      return slug;
    }
  }
}

export async function criarImovel(
  dados: CriarImovelInput,
  criadoPorId: string,
  imagens: readonly ValidatedImovelImage[],
) {
  const dadosFinanceiros = dadosFinanceirosImovelSchema.safeParse({
    precoTotal: dados.precoTotal,
    entrada: dados.entrada,
  });

  if (!dadosFinanceiros.success) {
    throw new DadosFinanceirosImovelInvalidosError();
  }

  validateImovelPhotoSet(imagens);
  const imovelId = randomUUID();
  const operacao = await criarReservasUploadFotosCadastro(imovelId, imagens);
  const imagensEnviadas = await enviarImagensDoCadastro(imagens, operacao);
  const publicadoEm = new Date();

  for (let tentativa = 1; tentativa <= MAX_TRANSACTION_ATTEMPTS; tentativa += 1) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          await adquirirLockLogicoImovel(transaction, imovelId);

          const imoveisExistentes = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            SELECT id
            FROM imoveis
            WHERE id = ${imovelId}::uuid
            FOR UPDATE
          `);
          if (imoveisExistentes.length > 0) {
            throw new ImovelConflitoError();
          }

          await adquirirLocksStorageKeys(
            transaction,
            operacao.reservas.map(({ storageKey }) => storageKey),
          );

          const reservasBloqueadas = await transaction.$queryRaw<
            Array<{ id: string; storageKey: string; status: string }>
          >(Prisma.sql`
            SELECT
              id::text AS id,
              storage_key AS "storageKey",
              status
            FROM imovel_foto_upload_reservations
            WHERE operation_id = ${operacao.operationId}::uuid
              AND reservation_token = ${operacao.reservationToken}::uuid
            ORDER BY storage_key
            FOR UPDATE
          `);
          const chavesReservadas = reservasBloqueadas
            .map(({ storageKey }) => storageKey)
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          const chavesEsperadas = operacao.reservas
            .map(({ storageKey }) => storageKey)
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
          if (
            reservasBloqueadas.length !== operacao.reservas.length ||
            reservasBloqueadas.some(({ status }) => status !== "UPLOADING") ||
            chavesReservadas.some(
              (storageKey, indice) => storageKey !== chavesEsperadas[indice],
            )
          ) {
            throw new ImovelFotosConflitoError();
          }

          const tarefasExistentes = await transaction.$queryRaw<
            Array<{ storageKey: string }>
          >(Prisma.sql`
            SELECT storage_key AS "storageKey"
            FROM image_cleanup_tasks
            WHERE storage_key IN (${Prisma.join(chavesEsperadas)})
            ORDER BY storage_key
            FOR UPDATE
          `);
          if (tarefasExistentes.length > 0) {
            throw new ImovelFotosConflitoError();
          }

          const reservasFinalizadas = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            UPDATE imovel_foto_upload_reservations
            SET
              status = 'FINALIZING',
              updated_at = (statement_timestamp() AT TIME ZONE 'UTC')
            WHERE operation_id = ${operacao.operationId}::uuid
              AND reservation_token = ${operacao.reservationToken}::uuid
              AND status = 'UPLOADING'
              AND lease_expires_at > (statement_timestamp() AT TIME ZONE 'UTC')
              AND upload_deadline_at > (statement_timestamp() AT TIME ZONE 'UTC')
            RETURNING id::text AS id
          `);
          if (reservasFinalizadas.length !== operacao.reservas.length) {
            throw new ImovelFotosConflitoError();
          }

          const categoria = await transaction.categoriaImovel.findUnique({
            where: { id: dados.categoriaId },
            select: { id: true, ativa: true },
          });

          if (!categoria) {
            throw new CategoriaNaoEncontradaError();
          }

          if (!categoria.ativa) {
            throw new CategoriaImovelInativaError();
          }

          const slug = await gerarSlugDisponivel(transaction, dados.titulo);
          const { entrada, ...dadosSemEntrada } = dados;
          const imovel = await transaction.imovel.create({
            data: {
              id: imovelId,
              ...dadosSemEntrada,
              ...(entrada === undefined ? {} : { entrada }),
              slug,
              criadoPorId,
              publicado: true,
              publicadoEm,
              fotos: {
                create: imagensEnviadas.map((imagem) => ({
                  url: imagem.url,
                  storageKey: imagem.storageKey,
                  ordem: imagem.ordem,
                  principal: imagem.principal,
                  largura: imagem.width,
                  altura: imagem.height,
                })),
              },
            },
            select: IMOVEL_DETALHE_SELECT,
          });

          const reservasRemovidas = await transaction.$queryRaw<
            Array<{ id: string }>
          >(Prisma.sql`
            DELETE FROM imovel_foto_upload_reservations
            WHERE operation_id = ${operacao.operationId}::uuid
              AND reservation_token = ${operacao.reservationToken}::uuid
              AND status = 'FINALIZING'
            RETURNING id::text AS id
          `);
          if (reservasRemovidas.length !== operacao.reservas.length) {
            throw new ImovelFotosConflitoError();
          }

          return imovel;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (!erroDeConflito(error)) {
        throw error;
      }

      if (tentativa === MAX_TRANSACTION_ATTEMPTS) {
        throw new ImovelConflitoError();
      }
    }
  }

  throw new ImovelConflitoError();
}

export async function adicionarFotosImovel(
  id: string,
  imagens: readonly ValidatedImovelImageFile[],
) {
  if (imagens.length < 1 || imagens.length > MAX_IMOVEL_IMAGES) {
    throw new ImovelImageValidationError("invalid_count");
  }

  const operacao = await criarReservasUploadFotos(id, imagens);
  const controller = new AbortController();
  const heartbeat = iniciarHeartbeatReservasFoto(operacao, controller);
  const imagensEnviadas: StoredImageMetadata[] = [];

  try {
    for (let index = 0; index < imagens.length; index += 1) {
      if (
        verificarPrazoAbsolutoUpload(operacao, controller) ||
        controller.signal.aborted ||
        heartbeat.reservaPerdida()
      ) {
        throw new ImovelFotosConflitoError();
      }

      const imagem = imagens[index];
      const reserva = operacao.reservas[index];
      if (!imagem || !reserva) {
        throw new ImovelFotosConflitoError();
      }

      let imagemArmazenada: StoredImageMetadata;
      try {
        imagemArmazenada = await uploadImage(
          imagem.buffer,
          reserva.storageKey,
          imagem.mimetype,
          {
            signal: controller.signal,
            timeoutMs: STORAGE_UPLOAD_DEADLINE_MS,
          },
        );
      } catch (error) {
        verificarPrazoAbsolutoUpload(operacao, controller);
        throw error;
      }

      if (
        verificarPrazoAbsolutoUpload(operacao, controller) ||
        controller.signal.aborted ||
        heartbeat.reservaPerdida()
      ) {
        throw new ImovelFotosConflitoError();
      }
      if (imagemArmazenada.storageKey !== reserva.storageKey) {
        throw new ImovelFotosConflitoError();
      }
      imagensEnviadas.push(imagemArmazenada);
    }

    await heartbeat.parar();
    if (
      controller.signal.aborted ||
      heartbeat.reservaPerdida()
    ) {
      throw new ImovelFotosConflitoError();
    }

    for (
      let tentativa = 1;
      tentativa <= MAX_TRANSACTION_ATTEMPTS;
      tentativa += 1
    ) {
      if (controller.signal.aborted || heartbeat.reservaPerdida()) {
        throw new ImovelFotosConflitoError();
      }

      try {
        return await prisma.$transaction(
          async (transaction) => {
            await adquirirLockLogicoImovel(transaction, id);

            const imoveisBloqueados = await transaction.$queryRaw<
              Array<{ id: string }>
            >(Prisma.sql`
              SELECT id
              FROM imoveis
              WHERE id = ${id}::uuid
              FOR UPDATE
            `);

            if (imoveisBloqueados.length === 0) {
              throw new ImovelNaoEncontradoError();
            }

            const storageKeysOrdenadas = operacao.reservas
              .map(({ storageKey }) => storageKey)
              .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
            await adquirirLocksStorageKeys(transaction, storageKeysOrdenadas);

            const reservasBloqueadas = await transaction.$queryRaw<
              Array<{ id: string; storageKey: string; status: string }>
            >(Prisma.sql`
              SELECT
                id::text AS id,
                storage_key AS "storageKey",
                status
              FROM imovel_foto_upload_reservations
              WHERE operation_id = ${operacao.operationId}::uuid
                AND reservation_token = ${operacao.reservationToken}::uuid
                AND imovel_id = ${id}::uuid
              ORDER BY storage_key, id
              FOR UPDATE
            `);
            const chavesReservadas = new Set(
              operacao.reservas.map(({ storageKey }) => storageKey),
            );
            const chavesBloqueadas = new Set(
              reservasBloqueadas.map(({ storageKey }) => storageKey),
            );

            if (
              reservasBloqueadas.length !== operacao.reservas.length ||
              chavesBloqueadas.size !== operacao.reservas.length ||
              reservasBloqueadas.some(
                (reserva) =>
                  reserva.status !== "UPLOADING" ||
                  !chavesReservadas.has(reserva.storageKey),
              )
            ) {
              throw new ImovelFotosConflitoError();
            }

            const tarefasDeLimpeza = await transaction.$queryRaw<
              Array<{ id: string; storageKey: string }>
            >(Prisma.sql`
              SELECT id::text AS id, storage_key AS "storageKey"
              FROM image_cleanup_tasks
              WHERE storage_key IN (${Prisma.join(
                storageKeysOrdenadas,
              )})
              ORDER BY storage_key, id
              FOR UPDATE
            `);
            if (tarefasDeLimpeza.length > 0) {
              throw new ImovelFotosConflitoError();
            }

            if (controller.signal.aborted || heartbeat.reservaPerdida()) {
              throw new ImovelFotosConflitoError();
            }

            const reservasFinalizadas = await transaction.$queryRaw<
              Array<{ id: string }>
            >(Prisma.sql`
              WITH instante AS MATERIALIZED (
                SELECT clock_timestamp() AS agora
              ),
              reservas_elegiveis AS MATERIALIZED (
                SELECT reserva.id
                FROM imovel_foto_upload_reservations AS reserva
                CROSS JOIN instante
                WHERE reserva.operation_id = ${operacao.operationId}::uuid
                  AND reserva.reservation_token = ${operacao.reservationToken}::uuid
                  AND reserva.imovel_id = ${id}::uuid
                  AND reserva.status = 'UPLOADING'
                  AND reserva.lease_expires_at > (instante.agora AT TIME ZONE 'UTC')
                  AND reserva.upload_deadline_at > (instante.agora AT TIME ZONE 'UTC')
              ),
              reservas_finalizadas AS (
                UPDATE imovel_foto_upload_reservations AS reserva
                SET status = 'FINALIZING',
                    updated_at = ((SELECT agora FROM instante) AT TIME ZONE 'UTC')
                FROM reservas_elegiveis
                WHERE reserva.id = reservas_elegiveis.id
                  AND (SELECT COUNT(*) FROM reservas_elegiveis)
                    = ${operacao.reservas.length}
                RETURNING reserva.id::text AS id
              )
              SELECT id FROM reservas_finalizadas
            `);
            if (reservasFinalizadas.length !== operacao.reservas.length) {
              throw new ImovelFotosConflitoError();
            }

            const fotosAtuais = await transaction.foto.findMany({
              where: { imovelId: id },
              orderBy: { ordem: "asc" },
              select: { id: true, ordem: true, principal: true },
            });

            validarGaleriaPersistida(fotosAtuais);
            if (fotosAtuais.length + imagensEnviadas.length > MAX_IMOVEL_IMAGES) {
              throw new ImovelGaleriaLimiteError();
            }
            if (controller.signal.aborted || heartbeat.reservaPerdida()) {
              throw new ImovelFotosConflitoError();
            }

            await transaction.foto.createMany({
              data: imagensEnviadas.map((imagem, index) => ({
                imovelId: id,
                url: imagem.url,
                storageKey: imagem.storageKey,
                ordem: fotosAtuais.length + index,
                principal: false,
                largura: imagem.width,
                altura: imagem.height,
              })),
            });

            const galeriaAtualizada = await transaction.foto.findMany({
              where: { imovelId: id },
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
            });

            validarGaleriaPersistida(galeriaAtualizada);
            if (controller.signal.aborted || heartbeat.reservaPerdida()) {
              throw new ImovelFotosConflitoError();
            }

            const reservasRemovidas = await transaction.$queryRaw<
              Array<{ id: string }>
            >(Prisma.sql`
              DELETE FROM imovel_foto_upload_reservations
              WHERE operation_id = ${operacao.operationId}::uuid
                AND reservation_token = ${operacao.reservationToken}::uuid
                AND imovel_id = ${id}::uuid
                AND status = 'FINALIZING'
              RETURNING id::text AS id
            `);
            if (reservasRemovidas.length !== operacao.reservas.length) {
              throw new ImovelFotosConflitoError();
            }

            return galeriaAtualizada;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
        );
      } catch (error) {
        if (erroDeConflito(error) && tentativa < MAX_TRANSACTION_ATTEMPTS) {
          continue;
        }

        throw erroDeConflito(error)
          ? new ImovelFotosConflitoError()
          : error;
      }
    }

    throw new ImovelFotosConflitoError();
  } catch (error) {
    controller.abort();
    const cancelamento = heartbeat.solicitarCancelamento(error);
    await heartbeat.parar();

    if (await cancelamento && heartbeat.cancelamentoConfirmado()) {
      try {
        const pendentes = await atualizarEstadoReservasFoto(
          operacao,
          "CLEANUP_PENDING",
        );
        if (pendentes !== operacao.reservas.length) {
          console.error("Nem todas as reservas ficaram pendentes de limpeza.", {
            imovelId: id,
            operationId: operacao.operationId,
            esperadas: operacao.reservas.length,
            atualizadas: pendentes,
          });
        }
      } catch (erroAoAgendar) {
        console.error("Não foi possível registrar a recuperação das reservas.", {
          imovelId: id,
          operationId: operacao.operationId,
          erroOriginal: nomeDoErro(error),
          erro: nomeDoErro(erroAoAgendar),
        });
      }
    } else {
      console.error("Reservas mantidas para recuperação posterior.", {
        imovelId: id,
        operationId: operacao.operationId,
      });
    }

    throw error;
  } finally {
    await heartbeat.parar();
  }
}

type FiltrosImoveis = Pick<
  ListarImoveisInput,
  | "titulo"
  | "categoriaId"
  | "finalidade"
  | "cidade"
  | "estado"
  | "bairro"
  | "quartos"
>;

function criarFiltrosImoveis({
  titulo,
  categoriaId,
  finalidade,
  cidade,
  estado,
  bairro,
  quartos,
}: FiltrosImoveis): Prisma.ImovelWhereInput {
  return {
    ...(titulo ? { titulo: { contains: titulo, mode: "insensitive" } } : {}),
    ...(categoriaId ? { categoriaId } : {}),
    ...(finalidade ? { finalidade } : {}),
    ...(cidade ? { cidade } : {}),
    ...(estado ? { estado } : {}),
    ...(bairro ? { bairro } : {}),
    ...(quartos !== undefined ? { quartos } : {}),
  };
}

export async function listarImoveis({
  pagina,
  limite,
  titulo,
  categoriaId,
  finalidade,
  publicado,
  cidade,
  estado,
  bairro,
  quartos,
}: ListarImoveisInput) {
  const where: Prisma.ImovelWhereInput = {
    ...criarFiltrosImoveis({
      titulo,
      categoriaId,
      finalidade,
      cidade,
      estado,
      bairro,
      quartos,
    }),
    ...(publicado !== undefined ? { publicado } : {}),
  };

  const [imoveis, total] = await Promise.all([
    prisma.imovel.findMany({
      where,
      skip: (pagina - 1) * limite,
      take: limite,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      select: {
        id: true,
        titulo: true,
        slug: true,
        descricao: true,
        finalidade: true,
        precoTotal: true,
        entrada: true,
        logradouro: true,
        numero: true,
        complemento: true,
        bairro: true,
        cidade: true,
        estado: true,
        cep: true,
        quartos: true,
        banheiros: true,
        vagas: true,
        areaPrivativa: true,
        categoria: {
          select: {
            id: true,
            nome: true,
            slug: true,
          },
        },
        fotos: {
          where: { principal: true },
          take: 1,
          select: {
            id: true,
            url: true,
            ordem: true,
            principal: true,
          },
        },
        publicado: true,
        publicadoEm: true,
        criadoEm: true,
      },
    }),
    prisma.imovel.count({ where }),
  ]);

  return {
    imoveis: imoveis.map(({ fotos, ...imovel }) => ({
      ...imovel,
      fotoPrincipal: fotos[0] ?? null,
    })),
    paginacao: {
      pagina,
      limite,
      total,
      totalPaginas: Math.ceil(total / limite),
    },
  };
}

export async function listarOpcoesFiltrosImoveis(apenasPublicados = false) {
  const where: Prisma.ImovelWhereInput = apenasPublicados
    ? { publicado: true }
    : {};
  const [bairros, cidades, estados, quartos, categorias] = await Promise.all([
    prisma.imovel.findMany({
      where,
      distinct: ["bairro"],
      select: { bairro: true },
      orderBy: { bairro: "asc" },
    }),
    prisma.imovel.findMany({
      where,
      distinct: ["cidade"],
      select: { cidade: true },
      orderBy: { cidade: "asc" },
    }),
    prisma.imovel.findMany({
      where,
      distinct: ["estado"],
      select: { estado: true },
      orderBy: { estado: "asc" },
    }),
    prisma.imovel.findMany({
      where,
      distinct: ["quartos"],
      select: { quartos: true },
      orderBy: { quartos: "asc" },
    }),
    prisma.categoriaImovel.findMany({
      where: apenasPublicados
        ? { imoveis: { some: { publicado: true } } }
        : {},
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    }),
  ]);

  return {
    bairros: bairros.flatMap(({ bairro }) => (bairro ? [bairro] : [])),
    cidades: cidades.map(({ cidade }) => cidade),
    estados: estados.map(({ estado }) => estado),
    quartos: quartos.map(({ quartos: quantidade }) => quantidade),
    categorias,
  };
}

export async function listarImoveisPublicos({
  pagina,
  limite,
  ...filtros
}: ListarImoveisPublicosInput) {
  const where: Prisma.ImovelWhereInput = {
    ...criarFiltrosImoveis(filtros),
    publicado: true,
  };

  const [imoveis, total] = await Promise.all([
    prisma.imovel.findMany({
      where,
      skip: (pagina - 1) * limite,
      take: limite,
      orderBy: [{ publicadoEm: "desc" }, { id: "desc" }],
      select: {
        titulo: true,
        slug: true,
        finalidade: true,
        precoTotal: true,
        entrada: true,
        categoria: {
          select: {
            nome: true,
            slug: true,
          },
        },
        logradouro: true,
        bairro: true,
        cidade: true,
        estado: true,
        quartos: true,
        banheiros: true,
        vagas: true,
        areaPrivativa: true,
        fotos: {
          where: { principal: true },
          orderBy: { ordem: "asc" },
          take: 1,
          select: {
            url: true,
            textoAlternativo: true,
          },
        },
      },
    }),
    prisma.imovel.count({ where }),
  ]);

  return {
    imoveis: imoveis.map(({ fotos, ...imovel }) => ({
      ...imovel,
      fotoPrincipal: fotos[0] ?? null,
    })),
    paginacao: {
      pagina,
      limite,
      total,
      totalPaginas: Math.ceil(total / limite),
    },
  };
}

export async function buscarImovelPorId(id: string) {
  const imovel = await prisma.imovel.findUnique({
    where: { id },
    select: IMOVEL_DETALHE_SELECT,
  });

  if (!imovel) {
    throw new ImovelNaoEncontradoError();
  }

  return imovel;
}

export async function buscarImovelPublicoPorSlug(slug: string) {
  const imovel = await prisma.imovel.findFirst({
    where: { slug, publicado: true },
    select: IMOVEL_DETALHE_PUBLICO_SELECT,
  });

  if (!imovel) {
    throw new ImovelNaoEncontradoError();
  }

  return imovel;
}

export async function atualizarImovel(
  id: string,
  dados: AtualizarImovelInput,
) {
  for (let tentativa = 1; tentativa <= MAX_TRANSACTION_ATTEMPTS; tentativa += 1) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const imovelAtual = await transaction.imovel.findUnique({
            where: { id },
            select: {
              id: true,
              finalidade: true,
              precoTotal: true,
              entrada: true,
            },
          });

          if (!imovelAtual) {
            throw new ImovelNaoEncontradoError();
          }

          if (dados.categoriaId !== undefined) {
            const categoria = await transaction.categoriaImovel.findUnique({
              where: { id: dados.categoriaId },
              select: { id: true, ativa: true },
            });

            if (!categoria) {
              throw new CategoriaNaoEncontradaError();
            }

            if (!categoria.ativa) {
              throw new CategoriaImovelInativaError();
            }
          }

          const finalidade = dados.finalidade ?? imovelAtual.finalidade;
          const dadosParaAtualizacao = { ...dados };
          const entradaFinal =
            dados.entrada === undefined ? imovelAtual.entrada : dados.entrada;

          if (finalidade === FinalidadeImovel.ALUGUEL) {
            if (entradaFinal != null) {
              throw new FinalidadeEntradaImovelInvalidaError();
            }

            dadosParaAtualizacao.entrada = null;
          }

          if (
            dados.precoTotal !== undefined ||
            dados.entrada !== undefined ||
            dados.finalidade === FinalidadeImovel.ALUGUEL
          ) {
            const precoTotal = dados.precoTotal ?? imovelAtual.precoTotal.toString();
            const entrada =
              finalidade === FinalidadeImovel.ALUGUEL
                ? undefined
                : dados.entrada === undefined
                  ? imovelAtual.entrada?.toString()
                  : dados.entrada;
            const dadosFinanceiros = dadosFinanceirosImovelSchema.safeParse({
              precoTotal,
              ...(entrada === null || entrada === undefined ? {} : { entrada }),
            });

            if (!dadosFinanceiros.success) {
              throw new DadosFinanceirosImovelInvalidosError();
            }
          }

          return transaction.imovel.update({
            where: { id },
            data: dadosParaAtualizacao,
            select: IMOVEL_DETALHE_SELECT,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2034"
      ) {
        throw error;
      }

      if (tentativa === MAX_TRANSACTION_ATTEMPTS) {
        throw new ImovelConflitoError();
      }
    }
  }

  throw new ImovelConflitoError();
}

export async function excluirImovel(id: string): Promise<string[]> {
  for (let tentativa = 1; tentativa <= MAX_TRANSACTION_ATTEMPTS; tentativa += 1) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const imovel = await transaction.imovel.findUnique({
            where: { id },
            select: {
              fotos: { select: { storageKey: true } },
            },
          });

          if (!imovel) {
            const tarefasPendentes = await transaction.imageCleanupTask.findMany({
              where: { imovelId: id },
              select: { id: true },
            });

            if (tarefasPendentes.length > 0) {
              return tarefasPendentes.map(({ id: tarefaId }) => tarefaId);
            }

            throw new ImovelNaoEncontradoError();
          }

          const storageKeys = [
            ...new Set(imovel.fotos.map(({ storageKey }) => storageKey)),
          ];

          if (storageKeys.length > 0) {
            await transaction.imageCleanupTask.createMany({
              data: storageKeys.map((storageKey) => ({
                imovelId: id,
                ownerId: id,
                storageKey,
              })),
              skipDuplicates: true,
            });
          }

          await transaction.imovel.delete({ where: { id } });

          const tarefas = await transaction.imageCleanupTask.findMany({
            where: { imovelId: id },
            select: { id: true },
          });

          return tarefas.map(({ id: tarefaId }) => tarefaId);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2034"
      ) {
        throw error;
      }

      if (tentativa === MAX_TRANSACTION_ATTEMPTS) {
        throw new ImovelExclusaoConflitoError();
      }
    }
  }

  throw new ImovelExclusaoConflitoError();
}
