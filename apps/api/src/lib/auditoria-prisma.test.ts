import { describe, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";
import { comAuditoria } from "./auditoria-prisma.js";
import { contextoAuditoria } from "./auditoria-contexto.js";

const a = { adminId: "12345678-1234-4234-8234-123456789abc" };
function cliente() {
  const consulta = { chave: "atualizacao" };
  const contexto = { chave: "contexto" };
  const tx = { $queryRaw: vi.fn().mockResolvedValue([]), imovel: { update: vi.fn().mockResolvedValue("atualizado") } };
  const queryRaw = vi.fn().mockReturnValue(contexto);
  const mutation = vi.fn().mockReturnValue(consulta);
  const read = vi.fn().mockReturnValue({ chave: "leitura" });
  const transaction = vi.fn(async (arg: unknown) => typeof arg === "function" ? arg(tx) : (arg as unknown[]).map(x => x === consulta ? "atualizado" : x));
  const raw = { $queryRaw: queryRaw, $transaction: transaction, imovel: { update: mutation, findMany: read } };
  return { db: comAuditoria(raw as unknown as PrismaClient), tx, queryRaw, transaction, consulta, contexto, mutation, read };
}
describe("Contexto da auditoria no Prisma", () => {
  it("não altera consultas sem ator nem inicia transações de leitura comuns", () => {
    const c = cliente();
    expect(c.db.imovel.update({where:{id:"x"},data:{quartos:2}})).toBe(c.consulta);
    contextoAuditoria.run(a, () => c.db.imovel.findMany());
    expect(c.queryRaw).not.toHaveBeenCalled();
    expect(c.transaction).not.toHaveBeenCalled();
  });
  it("envolve escrita isolada e parametriza o contexto na mesma transação", async () => {
    const c = cliente();
    await contextoAuditoria.run(a, async () => {
      const p = c.db.imovel.update({where:{id:"x"},data:{quartos:2}});
      expect(c.transaction).not.toHaveBeenCalled();
      expect(await p).toBe("atualizado");
      expect(await p).toBe("atualizado");
    });
    expect(c.transaction).toHaveBeenCalledTimes(1);
    expect(c.transaction).toHaveBeenCalledWith([c.contexto,c.consulta]);
    const q = c.queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(q.sql).toContain("set_config('icorretor.audit_actor', ?, true)");
    expect(q.values).toEqual([a.adminId,""]);
  });
  it("configura uma transação interativa antes das escritas", async () => {
    const c = cliente();
    const result = await contextoAuditoria.run({...a,logout:true}, () => c.db.$transaction(tx=>tx.imovel.update({where:{id:"x"},data:{quartos:2}})));
    expect(result).toBe("atualizado");
    const query = c.tx.$queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(query.values).toEqual([a.adminId,"1"]);
    expect(c.tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(c.tx.imovel.update.mock.invocationCallOrder[0]);
  });
  it("preserva a ordem e atomicidade de lotes com escrita", async () => {
    const c = cliente();
    await contextoAuditoria.run(a, async () => {
      const p = c.db.imovel.update({where:{id:"x"},data:{quartos:2}});
      const r = c.db.imovel.findMany();
      expect(await c.db.$transaction([p,r])).toEqual(["atualizado",r]);
      expect(c.transaction).toHaveBeenCalledWith([c.contexto,c.consulta,r],undefined);
    });
  });
  it("não acrescenta gravações em lote de leituras e mantém o isolamento de contexto", async () => {
    const c = cliente();
    await contextoAuditoria.run(a, () => c.db.$transaction([c.db.imovel.findMany()]));
    expect(c.queryRaw).not.toHaveBeenCalled();
    const b = {adminId: "22345678-1234-4234-8234-123456789abc"};
    await Promise.all([a,b].map(ctx=>contextoAuditoria.run(ctx,()=>c.db.imovel.update({where:{id:"x"},data:{quartos:3}}))));
    expect(c.queryRaw.mock.calls.map(([q])=>(q as Prisma.Sql).values[0])).toEqual([a.adminId,b.adminId]);
    expect(contextoAuditoria.getStore()).toBeUndefined();
  });
  it("rejeita combinação de escritas de outro contexto sem executar", () => {
    const c = cliente();
    const p = contextoAuditoria.run(a,()=>c.db.imovel.update({where:{id:"x"},data:{quartos:3}}));
    expect(()=>c.db.$transaction([p])).toThrow("fora do contexto");
    expect(c.transaction).not.toHaveBeenCalled();
  });
});
