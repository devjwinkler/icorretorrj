import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { validarUrlDoBancoDeTeste } from "../test/helpers/database.js";
import { adquirirLocksStorageKeys } from "./image-cleanup-locks.js";

const executarIntegracaoPostgres =
  process.env.RUN_POSTGRES_INTEGRATION_TESTS === "1";
const describeIntegracao = executarIntegracaoPostgres ? describe : describe.skip;

const STORAGE_KEY = "integration-test/advisory-lock-contention";

let prismaA: PrismaClient | undefined;
let prismaB: PrismaClient | undefined;

function criarSinal<T>() {
  let resolver!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolve) => {
    resolver = resolve;
  });
  return { promise, resolver };
}

async function aguardarLockEmEspera(pid: number): Promise<boolean> {
  const prazo = Date.now() + 3_000;
  while (Date.now() < prazo) {
    const locks = await prismaA!.$queryRaw<Array<{ waiting: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM pg_locks
        WHERE pid = ${pid}
          AND locktype = 'advisory'
          AND NOT granted
      ) AS waiting
    `;
    if (locks[0]?.waiting) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  return false;
}

describeIntegracao("image-cleanup-locks PostgreSQL integration", () => {
  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    validarUrlDoBancoDeTeste(databaseUrl);
    if (!databaseUrl) {
      throw new Error("DATABASE_URL de teste não foi definida.");
    }

    const url = new URL(databaseUrl);
    url.searchParams.set("connection_limit", "2");
    prismaA = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    prismaB = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    await Promise.all([prismaA.$connect(), prismaB.$connect()]);

    const [databaseA, databaseB] = await Promise.all([
      prismaA.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`,
      prismaB.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`,
    ]);
    if (
      databaseA[0]?.name !== "icorretor_test" ||
      databaseB[0]?.name !== "icorretor_test"
    ) {
      throw new Error("O teste de integração só pode usar icorretor_test.");
    }
  }, 15_000);

  afterAll(async () => {
    await Promise.all([prismaA?.$disconnect(), prismaB?.$disconnect()]);
  });

  it("blocks a second connection on the same storage_key lock until transaction end", async () => {
    const lockHeld = criarSinal<void>();
    const releaseFirstLock = criarSinal<void>();
    const secondAttemptStarted = criarSinal<number>();
    let secondLockAcquired = false;

    const primeiraTransacao = prismaA!.$transaction(async (transaction) => {
      await adquirirLocksStorageKeys(transaction, [STORAGE_KEY]);
      lockHeld.resolver();
      await releaseFirstLock.promise;
    });

    await lockHeld.promise;

    const segundaTransacao = prismaB!.$transaction(async (transaction) => {
      const backend = await transaction.$queryRaw<Array<{ pid: number }>>`
        SELECT pg_backend_pid() AS pid
      `;
      secondAttemptStarted.resolver(backend[0]!.pid);
      await adquirirLocksStorageKeys(transaction, [STORAGE_KEY]);
      secondLockAcquired = true;
    });

    try {
      const secondPid = await secondAttemptStarted.promise;
      expect(await aguardarLockEmEspera(secondPid)).toBe(true);
      expect(secondLockAcquired).toBe(false);
    } finally {
      releaseFirstLock.resolver();
      await Promise.allSettled([primeiraTransacao, segundaTransacao]);
    }

    expect(secondLockAcquired).toBe(true);
  }, 15_000);
});
