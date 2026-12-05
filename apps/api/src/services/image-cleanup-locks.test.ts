import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

import {
  adquirirLockLogicoLogotipo,
  adquirirLockLogicoImovel,
  adquirirLocksStorageKeys,
  configurarTimeoutsImageCleanup,
  gerarChaveAdvisoryImageCleanup,
} from "./image-cleanup-locks.js";

function criarTransacao() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
  } as unknown as Prisma.TransactionClient;
}

function obterConsultas(transaction: Prisma.TransactionClient) {
  return (transaction.$queryRaw as unknown as ReturnType<typeof vi.fn>).mock
    .calls.map(([query]) => query as { sql: string; values: unknown[] });
}

describe("image-cleanup-locks", () => {
  it("gera a mesma chave determinística para o mesmo namespace e identificador", () => {
    expect(gerarChaveAdvisoryImageCleanup("imovel", "property-1")).toBe(
      gerarChaveAdvisoryImageCleanup("imovel", "property-1"),
    );
    expect(typeof gerarChaveAdvisoryImageCleanup("imovel", "property-1")).toBe(
      "bigint",
    );
  });

  it("preserva as chaves dos namespaces existentes", () => {
    expect(gerarChaveAdvisoryImageCleanup("imovel", "property-1")).toBe(
      -2784333936821778964n,
    );
    expect(gerarChaveAdvisoryImageCleanup("storage-key", "imoveis/a")).toBe(
      -5519028941424733313n,
    );
  });

  it("separa os namespaces de imóvel, storage_key e logotipo", () => {
    const chaves = [
      gerarChaveAdvisoryImageCleanup("imovel", "same-value"),
      gerarChaveAdvisoryImageCleanup("storage-key", "same-value"),
      gerarChaveAdvisoryImageCleanup("logotipo-config", "same-value"),
    ];

    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it("rejeita identificadores vazios", () => {
    expect(() =>
      gerarChaveAdvisoryImageCleanup("storage-key", ""),
    ).toThrow(TypeError);
  });

  it("aplica lock_timeout e statement_timeout dentro da transação", async () => {
    const transaction = criarTransacao();

    await configurarTimeoutsImageCleanup(transaction);

    const [query] = obterConsultas(transaction);
    expect(query?.sql).toContain("set_config('lock_timeout'");
    expect(query?.sql).toContain("set_config('statement_timeout'");
    expect(query?.values).toEqual(["5000ms", "15000ms"]);
  });

  it("usa o namespace de imóvel ao adquirir o lock lógico", async () => {
    const transaction = criarTransacao();

    await adquirirLockLogicoImovel(transaction, "property-1");

    const queries = obterConsultas(transaction);
    expect(queries[1]?.sql).toContain("pg_advisory_xact_lock");
    expect(queries[1]?.sql).toContain("WITH lock_adquirido AS MATERIALIZED");
    expect(queries[1]?.sql).toContain("SELECT 1 AS acquired");
    expect(queries[1]?.values).toEqual([
      gerarChaveAdvisoryImageCleanup("imovel", "property-1"),
    ]);
  });

  it("adquire o lock lógico dedicado à configuração singleton do logotipo", async () => {
    const transaction = criarTransacao();

    await adquirirLockLogicoLogotipo(transaction);

    const queries = obterConsultas(transaction);
    expect(queries[1]?.sql).toContain("pg_advisory_xact_lock");
    expect(queries[1]?.values).toEqual([
      5186644719328813467n,
    ]);
  });

  it("deduplica e ordena storage_keys antes de adquirir seus locks", async () => {
    const transaction = criarTransacao();

    await adquirirLocksStorageKeys(transaction, [
      "imoveis/z",
      "imoveis/a",
      "imoveis/z",
      "imoveis/m",
    ]);

    const lockQueries = obterConsultas(transaction).slice(1);
    expect(lockQueries).toHaveLength(3);
    expect(lockQueries.map(({ values }) => values[0])).toEqual([
      gerarChaveAdvisoryImageCleanup("storage-key", "imoveis/a"),
      gerarChaveAdvisoryImageCleanup("storage-key", "imoveis/m"),
      gerarChaveAdvisoryImageCleanup("storage-key", "imoveis/z"),
    ]);
  });

  it("adquire múltiplos locks com o lock lógico antes das storage_keys ordenadas", async () => {
    const transaction = criarTransacao();

    await adquirirLockLogicoLogotipo(transaction);
    await adquirirLocksStorageKeys(transaction, [
      "imoveis/z",
      "imoveis/a",
      "imoveis/z",
    ]);

    const lockQueries = obterConsultas(transaction).filter(({ sql }) =>
      sql.includes("pg_advisory_xact_lock"),
    );
    expect(lockQueries.map(({ values }) => values[0])).toEqual([
      gerarChaveAdvisoryImageCleanup(
        "logotipo-config",
        "configuracao:logotipo_imobiliaria",
      ),
      gerarChaveAdvisoryImageCleanup("storage-key", "imoveis/a"),
      gerarChaveAdvisoryImageCleanup("storage-key", "imoveis/z"),
    ]);
  });
});
