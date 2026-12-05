import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "../lib/prisma.js";
import {
  STORAGE_CLEANUP_LEASE_MS,
  STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS,
  STORAGE_CLEANUP_MAX_ATTEMPTS,
  STORAGE_CLEANUP_INITIAL_BACKOFF_MS,
  STORAGE_CLEANUP_MAX_BACKOFF_MS,
} from "./image-cleanup.constants.js";
import {
  LOGO_UPLOAD_RECOVERY_GRACE_MS,
  LOGOTIPO_CONFIG_KEY,
} from "./logotipo-imobiliaria.constants.js";
import {
  StorageConfigurationError,
  StorageHttpError,
  deleteImage,
  isR2Configured,
} from "./r2-storage.service.js";

const CLEANUP_BATCH_SIZE = 10;
const CLEANUP_POLL_INTERVAL_MS = 5_000;
let startedWorkers = 0;

export function getImageCleanupStatus(): {
  configured: boolean;
  workerStarted: boolean;
} {
  return {
    configured: isR2Configured(),
    workerStarted: startedWorkers > 0,
  };
}

interface ClaimedCleanupTask {
  id: string;
  imovelId: string | null;
  ownerType: string;
  ownerId: string | null;
  storageKey: string;
  leaseToken: string;
  attempts: number;
}

function nomeDoErro(error: unknown): string {
  if (error instanceof StorageHttpError) {
    return `StorageHttp${error.statusCode}`;
  }

  return error instanceof Error ? error.name.slice(0, 100) : "UnknownError";
}

function calcularBackoffMs(attempts: number, error: unknown): number {
  if (
    error instanceof StorageHttpError &&
    error.statusCode === 429 &&
    error.retryAfterMs !== undefined
  ) {
    return error.retryAfterMs;
  }

  const expoente = Math.min(Math.max(attempts - 1, 0), 16);
  const atrasoBase = Math.min(
    STORAGE_CLEANUP_INITIAL_BACKOFF_MS * 2 ** expoente,
    STORAGE_CLEANUP_MAX_BACKOFF_MS,
  );
  const jitter = Math.floor(
    Math.random() * STORAGE_CLEANUP_INITIAL_BACKOFF_MS,
  );

  return Math.min(atrasoBase + jitter, STORAGE_CLEANUP_MAX_BACKOFF_MS);
}

function falhaPermanente(error: unknown): boolean {
  return (
    error instanceof StorageHttpError &&
    [400, 401, 403].includes(error.statusCode)
  );
}

async function reivindicarTarefas(
  tarefaIds?: readonly string[],
): Promise<ClaimedCleanupTask[]> {
  if (tarefaIds?.length === 0) {
    return [];
  }

  const filtroDeIds = tarefaIds
    ? Prisma.sql`AND id IN (${Prisma.join(
        tarefaIds.map((id) => Prisma.sql`${id}::uuid`),
      )})`
    : Prisma.empty;
  const leaseToken = randomUUID();

  return prisma.$queryRaw<ClaimedCleanupTask[]>(Prisma.sql`
    WITH tarefas AS (
      SELECT id
      FROM image_cleanup_tasks
      WHERE (dead_lettered_at IS NULL OR last_rearmed_at > dead_lettered_at)
        AND next_attempt_at <= (NOW() AT TIME ZONE 'UTC')
        AND (lease_expires_at IS NULL OR lease_expires_at <= (NOW() AT TIME ZONE 'UTC'))
        AND NOT EXISTS (
          SELECT 1
          FROM fotos
          WHERE fotos.storage_key = image_cleanup_tasks.storage_key
        )
        AND NOT EXISTS (
          SELECT 1
          FROM configuracoes
          WHERE configuracoes.chave = ${LOGOTIPO_CONFIG_KEY}
            AND configuracoes.valor->>'storageKey' = image_cleanup_tasks.storage_key
        )
        ${filtroDeIds}
      ORDER BY next_attempt_at ASC, created_at ASC
      LIMIT ${CLEANUP_BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE image_cleanup_tasks AS tarefa
    SET lease_token = ${leaseToken}::uuid,
        lease_expires_at = (NOW() AT TIME ZONE 'UTC') + (${STORAGE_CLEANUP_LEASE_MS} * INTERVAL '1 millisecond'),
        tentativas = tarefa.tentativas + 1,
        total_attempts = tarefa.total_attempts + 1,
        last_attempt_at = (NOW() AT TIME ZONE 'UTC')
    FROM tarefas
    WHERE tarefa.id = tarefas.id
    RETURNING
      tarefa.id::text AS id,
      tarefa.imovel_id::text AS "imovelId",
      tarefa.owner_type AS "ownerType",
      tarefa.owner_id::text AS "ownerId",
      tarefa.storage_key AS "storageKey",
      tarefa.lease_token::text AS "leaseToken",
      tarefa.tentativas AS attempts
  `);
}

async function promoverReservasDeLogotipoExpiradas(): Promise<number> {
  return prisma.$transaction(async (transaction) => {
    const reservations = await transaction.$queryRaw<
      Array<{ id: string; storageKey: string }>
    >(Prisma.sql`
      WITH vencidas AS (
        SELECT id, storage_key
        FROM logo_upload_reservations
        WHERE (
            status = 'UPLOADING'
            AND lease_expires_at <= (NOW() AT TIME ZONE 'UTC')
            AND upload_deadline_at <= (NOW() AT TIME ZONE 'UTC') - (${LOGO_UPLOAD_RECOVERY_GRACE_MS} * INTERVAL '1 millisecond')
          )
          OR (
            status = 'CLEANUP_PENDING'
            AND lease_expires_at <= (NOW() AT TIME ZONE 'UTC')
          )
        ORDER BY created_at ASC
        LIMIT ${CLEANUP_BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE logo_upload_reservations AS reserva
      SET status = 'CLEANUP_PENDING',
          updated_at = (NOW() AT TIME ZONE 'UTC')
      FROM vencidas
      WHERE reserva.id = vencidas.id
      RETURNING reserva.id::text AS id, reserva.storage_key AS "storageKey"
    `);

    for (const reservation of reservations) {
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
          NULL,
          ${reservation.storageKey}
        )
        ON CONFLICT (storage_key) DO NOTHING
      `);

      await transaction.$executeRaw(Prisma.sql`
        DELETE FROM logo_upload_reservations
        WHERE id = ${reservation.id}::uuid
          AND status = 'CLEANUP_PENDING'
      `);
    }

    return reservations.length;
  });
}

function iniciarRenovacaoDaLease(tarefa: ClaimedCleanupTask): {
  signal: AbortSignal;
  perdida: () => boolean;
  parar: () => Promise<void>;
} {
  let encerrando = false;
  let leasePerdida = false;
  let renovacaoEmAndamento: Promise<void> | undefined;
  const controller = new AbortController();

  const perderLease = (motivo: string, error?: unknown): void => {
    if (leasePerdida) {
      return;
    }

    leasePerdida = true;
    controller.abort();
    console.warn(motivo, {
      tarefaId: tarefa.id,
      ...(error === undefined ? {} : { codigoErro: nomeDoErro(error) }),
    });
  };

  const renovar = (): void => {
    if (encerrando || leasePerdida || renovacaoEmAndamento) {
      return;
    }

    renovacaoEmAndamento = prisma
      .$executeRaw(Prisma.sql`
        UPDATE image_cleanup_tasks
        SET lease_expires_at = (NOW() AT TIME ZONE 'UTC') + (${STORAGE_CLEANUP_LEASE_MS} * INTERVAL '1 millisecond')
        WHERE id = ${tarefa.id}::uuid
          AND lease_token = ${tarefa.leaseToken}::uuid
          AND lease_expires_at > (NOW() AT TIME ZONE 'UTC')
      `)
      .then((atualizadas) => {
        if (atualizadas === 0) {
          perderLease("A lease da tarefa de limpeza de imagens foi perdida.");
        }
      })
      .catch((error: unknown) => {
        perderLease(
          "Não foi possível confirmar a lease da tarefa de limpeza de imagens.",
          error,
        );
      })
      .finally(() => {
        renovacaoEmAndamento = undefined;
      });
  };

  const temporizador = setInterval(renovar, STORAGE_CLEANUP_LEASE_RENEW_INTERVAL_MS);

  return {
    signal: controller.signal,
    perdida: () => leasePerdida,
    parar: async () => {
      encerrando = true;
      clearInterval(temporizador);
      await renovacaoEmAndamento;
    },
  };
}

async function registrarFalha(
  tarefa: ClaimedCleanupTask,
  error: unknown,
): Promise<void> {
  const errorCode = nomeDoErro(error);
  const agora = new Date();
  const permanente = falhaPermanente(error);
  const terminal = permanente || tarefa.attempts >= STORAGE_CLEANUP_MAX_ATTEMPTS;
  const proximaTentativaEm = new Date(
    agora.getTime() + calcularBackoffMs(tarefa.attempts, error),
  );

  try {
    const atualizadas = terminal
      ? await prisma.$executeRaw(Prisma.sql`
          UPDATE image_cleanup_tasks
          SET dead_lettered_at = GREATEST(
                (NOW() AT TIME ZONE 'UTC'),
                COALESCE(last_rearmed_at, (NOW() AT TIME ZONE 'UTC')) + INTERVAL '1 millisecond'
              ),
              lease_token = NULL,
              lease_expires_at = NULL,
              last_error_code = ${errorCode}
          WHERE id = ${tarefa.id}::uuid
            AND lease_token = ${tarefa.leaseToken}::uuid
            AND lease_expires_at > (NOW() AT TIME ZONE 'UTC')
        `)
      : await prisma.$executeRaw(Prisma.sql`
          UPDATE image_cleanup_tasks
          SET next_attempt_at = ${proximaTentativaEm},
              lease_token = NULL,
              lease_expires_at = NULL,
              last_error_code = ${errorCode}
          WHERE id = ${tarefa.id}::uuid
            AND lease_token = ${tarefa.leaseToken}::uuid
            AND lease_expires_at > (NOW() AT TIME ZONE 'UTC')
        `);

    if (atualizadas === 0) {
      return;
    }

    if (terminal) {
      console.error(
        permanente
          ? "Falha permanente na limpeza de imagens; a tarefa requer intervenção."
          : "Tarefa de limpeza de imagens encerrada após o limite de tentativas.",
        {
          tarefaId: tarefa.id,
          ownerType: tarefa.ownerType,
          ownerId: tarefa.ownerId,
          ...(tarefa.imovelId === null ? {} : { imovelId: tarefa.imovelId }),
          tentativas: tarefa.attempts,
          codigoErro: errorCode,
          ...(error instanceof StorageHttpError
            ? { statusHttp: error.statusCode }
            : {}),
        },
      );
    } else {
      console.warn("Falha temporária ao limpar imagem.", {
        tarefaId: tarefa.id,
        ownerType: tarefa.ownerType,
        ownerId: tarefa.ownerId,
        ...(tarefa.imovelId === null ? {} : { imovelId: tarefa.imovelId }),
        tentativas: tarefa.attempts,
        codigoErro: errorCode,
        proximaTentativaEm,
      });
    }
  } catch (erroAoAgendar) {
    console.error("Não foi possível atualizar a tarefa de limpeza de imagens.", {
      tarefaId: tarefa.id,
      codigoErro: nomeDoErro(erroAoAgendar),
    });
  }
}

async function processarTarefa(tarefa: ClaimedCleanupTask): Promise<void> {
  const renovacaoDaLease = iniciarRenovacaoDaLease(tarefa);

  try {
    await deleteImage(tarefa.storageKey, renovacaoDaLease.signal);
  } catch (error) {
    await renovacaoDaLease.parar();
    if (renovacaoDaLease.perdida()) {
      return;
    }

    await registrarFalha(tarefa, error);
    return;
  }

  await renovacaoDaLease.parar();
  if (renovacaoDaLease.perdida()) {
    return;
  }

  try {
    const removidas = await prisma.$executeRaw(Prisma.sql`
      DELETE FROM image_cleanup_tasks
      WHERE id = ${tarefa.id}::uuid
        AND lease_token = ${tarefa.leaseToken}::uuid
        AND lease_expires_at > (NOW() AT TIME ZONE 'UTC')
    `);

    if (removidas === 0) {
      console.warn("A tarefa de limpeza não foi concluída porque a lease foi perdida.", {
        tarefaId: tarefa.id,
      });
    }
  } catch (error) {
    console.error("Não foi possível concluir a tarefa de limpeza de imagens.", {
      tarefaId: tarefa.id,
      codigoErro: nomeDoErro(error),
    });
  }
}

async function processarLote(tarefaIds?: readonly string[]): Promise<void> {
  const reservationsPromoted =
    await promoverReservasDeLogotipoExpiradas();
  if (reservationsPromoted > 0) {
    console.info("Reservas expiradas de logotipo encaminhadas para limpeza.", {
      quantidade: reservationsPromoted,
    });
  }

  if (!isR2Configured()) {
    return;
  }

  const tarefas = await reivindicarTarefas(tarefaIds);
  await Promise.all(tarefas.map(processarTarefa));
}

export async function processarTarefasDeLimpezaAgora(
  tarefaIds: readonly string[],
): Promise<void> {
  if (tarefaIds.length === 0) {
    return;
  }

  try {
    await processarLote(tarefaIds);
  } catch (error) {
    console.error("Não foi possível reivindicar tarefas de limpeza de imagens.", {
      codigoErro: nomeDoErro(error),
    });
  }
}

export async function consultarEstadoTarefasDeLimpeza(
  tarefaIds: readonly string[],
): Promise<{ pendentes: number; terminais: number }> {
  if (tarefaIds.length === 0) {
    return { pendentes: 0, terminais: 0 };
  }

  const tarefas = await prisma.imageCleanupTask.findMany({
    where: { id: { in: [...tarefaIds] } },
    select: {
      falhaTerminalEm: true,
      ultimaRearmadaEm: true,
    },
  });
  const terminais = tarefas.filter(
    ({ falhaTerminalEm, ultimaRearmadaEm }) =>
      falhaTerminalEm !== null &&
      (ultimaRearmadaEm === null || ultimaRearmadaEm <= falhaTerminalEm),
  ).length;

  return { pendentes: tarefas.length, terminais };
}

export async function rearmarTarefasTerminaisDeLimpeza(
  tarefaIds: readonly string[],
): Promise<string[]> {
  if (!isR2Configured()) {
    throw new StorageConfigurationError();
  }

  const idsUnicos = [...new Set(tarefaIds)];

  if (idsUnicos.length === 0) {
    return [];
  }

  const tarefasRearmadas = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    UPDATE image_cleanup_tasks
    SET tentativas = 0,
        rearm_count = rearm_count + 1,
        last_rearmed_at = GREATEST(
          (NOW() AT TIME ZONE 'UTC'),
          dead_lettered_at + INTERVAL '1 millisecond'
        ),
        next_attempt_at = (NOW() AT TIME ZONE 'UTC'),
        lease_token = NULL,
        lease_expires_at = NULL
    WHERE id IN (${Prisma.join(idsUnicos.map((id) => Prisma.sql`${id}::uuid`))})
      AND dead_lettered_at IS NOT NULL
      AND (last_rearmed_at IS NULL OR last_rearmed_at <= dead_lettered_at)
      AND (lease_expires_at IS NULL OR lease_expires_at <= (NOW() AT TIME ZONE 'UTC'))
    RETURNING id::text AS id
  `);

  if (tarefasRearmadas.length > 0) {
    console.info("Tarefas terminais de limpeza de imagens rearmadas.", {
      quantidade: tarefasRearmadas.length,
      tarefaIds: tarefasRearmadas.map(({ id }) => id),
    });
  }

  return tarefasRearmadas.map(({ id }) => id);
}

export function iniciarWorkerDeLimpezaImagens(): { parar: () => Promise<void> } {
  if (!isR2Configured()) {
    console.info(
      "Worker de limpeza de imagens não iniciado: configuração R2 ausente; tarefas permanecem pendentes.",
    );
    return { parar: async () => {} };
  }

  let encerrando = false;
  let registrado = true;
  let temporizador: NodeJS.Timeout | undefined;
  let cicloAtivo: Promise<void> | undefined;
  startedWorkers += 1;

  const agendarProximoCiclo = (): void => {
    if (encerrando) {
      return;
    }

    temporizador = setTimeout(() => {
      temporizador = undefined;
      executarCiclo();
    }, CLEANUP_POLL_INTERVAL_MS);
  };

  const executarCiclo = (): void => {
    cicloAtivo = processarLote()
      .catch((error: unknown) => {
        console.error("Falha no ciclo do worker de limpeza de imagens.", {
          codigoErro: nomeDoErro(error),
        });
      })
      .finally(() => {
        cicloAtivo = undefined;
        agendarProximoCiclo();
      });
  };

  executarCiclo();

  return {
    parar: async () => {
      encerrando = true;

      if (temporizador) {
        clearTimeout(temporizador);
        temporizador = undefined;
      }

      try {
        await cicloAtivo;
      } finally {
        if (registrado) {
          registrado = false;
          startedWorkers -= 1;
        }
      }
    },
  };
}
