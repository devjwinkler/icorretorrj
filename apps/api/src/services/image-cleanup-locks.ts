import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";

const LOCK_TIMEOUT_MS = 5_000;
const STATEMENT_TIMEOUT_MS = 15_000;

const LOCK_TIMEOUT = `${LOCK_TIMEOUT_MS}ms`;
const STATEMENT_TIMEOUT = `${STATEMENT_TIMEOUT_MS}ms`;

type AdvisoryLockNamespace = "imovel" | "storage-key" | "logotipo-config";
const LOGOTIPO_CONFIG_LOCK_ID = "configuracao:logotipo_imobiliaria";

/**
 * Bounds lock waits and individual statements within the current transaction.
 * The statement budget is intentionally larger than the lock-wait budget.
 */
export async function configurarTimeoutsImageCleanup(
  transaction: Prisma.TransactionClient,
): Promise<void> {
  await transaction.$queryRaw(Prisma.sql`
    SELECT
      set_config('lock_timeout', ${LOCK_TIMEOUT}, true),
      set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true)
  `);
}

/**
 * Produces a stable signed bigint. Hash collisions only cause unrelated
 * resources to serialize; they cannot let the same resource use different locks.
 */
export function gerarChaveAdvisoryImageCleanup(
  namespace: AdvisoryLockNamespace,
  identificador: string,
): bigint {
  if (identificador.length === 0) {
    throw new TypeError("O identificador do advisory lock não pode ser vazio.");
  }

  const digest = createHash("sha256")
    .update(`icorretor:image-cleanup-lock:v1:${namespace}\0${identificador}`)
    .digest();

  return digest.readBigInt64BE(0);
}

async function adquirirAdvisoryLock(
  transaction: Prisma.TransactionClient,
  namespace: AdvisoryLockNamespace,
  identificador: string,
): Promise<void> {
  const chave = gerarChaveAdvisoryImageCleanup(namespace, identificador);
  await transaction.$queryRaw(Prisma.sql`
    WITH lock_adquirido AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(${chave})
    )
    SELECT 1 AS acquired
    FROM lock_adquirido
  `);
}

export async function adquirirLockLogicoImovel(
  transaction: Prisma.TransactionClient,
  imovelId: string,
): Promise<void> {
  await configurarTimeoutsImageCleanup(transaction);
  await adquirirAdvisoryLock(transaction, "imovel", imovelId);
}

export async function adquirirLockLogicoLogotipo(
  transaction: Prisma.TransactionClient,
): Promise<void> {
  await configurarTimeoutsImageCleanup(transaction);
  await adquirirAdvisoryLock(
    transaction,
    "logotipo-config",
    LOGOTIPO_CONFIG_LOCK_ID,
  );
}

export async function adquirirLocksStorageKeys(
  transaction: Prisma.TransactionClient,
  storageKeys: readonly string[],
): Promise<void> {
  await configurarTimeoutsImageCleanup(transaction);

  const chavesOrdenadas = [...new Set(storageKeys)].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  for (const storageKey of chavesOrdenadas) {
    await adquirirAdvisoryLock(transaction, "storage-key", storageKey);
  }
}
