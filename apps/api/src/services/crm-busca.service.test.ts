import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { consultaPerfilSchema, perfilBuscaSchema } from "../schemas/crm-busca.schema.js";
import { buscarImoveisCompativeis, filtrosCompativeis, obterPerfilBusca, salvarPerfilBusca } from "./crm-busca.service.js";

const { tx, transaction } = vi.hoisted(() => {
  const tx = { lead: { findUnique: vi.fn(), updateMany: vi.fn() }, imovel: { findMany: vi.fn(), count: vi.fn() } };
  return { tx, transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
});
vi.mock("../lib/prisma.js", () => ({ prisma: { ...tx, $transaction: transaction } }));
const id = "12345678-1234-4234-8234-123456789abc";
const corretorId = "22345678-1234-4234-8234-123456789abc";
const base = { finalidade: "VENDA" as const, bairros: ["Realengo", "Bangu"], precoMaximo: "150000.00" };

describe("Perfil de busca CRM", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    transaction.mockImplementation(fn => fn(tx));
    tx.lead.findUnique.mockResolvedValue({ id });
    tx.lead.updateMany.mockResolvedValue({ count: 1 });
    tx.imovel.findMany.mockResolvedValue([]);
    tx.imovel.count.mockResolvedValue(0);
  });
  it("combina critérios e restringe a imóveis publicados, com bairros alternativos", () => {
    expect(filtrosCompativeis(perfilBuscaSchema.parse({
      ...base, categoriaId: id, precoMinimo: "100000", entradaMaxima: "20000", quartos: 2, banheiros: 1, vagas: 1, areaMinima: "50.50",
    }))).toEqual({
      publicado: true, finalidade: "VENDA", categoriaId: id,
      OR: [{ bairro: { equals: "Realengo", mode: "insensitive" } }, { bairro: { equals: "Bangu", mode: "insensitive" } }],
      precoTotal: { gte: "100000", lte: "150000.00" }, entrada: { not: null, lte: "20000" },
      quartos: { gte: 2 }, banheiros: { gte: 1 }, vagas: { gte: 1 }, areaPrivativa: { gte: "50.50" },
    });
  });
  it("entrada opcional não impede resultados sem entrada cadastrada e aceita zero explícito", () => {
    expect(filtrosCompativeis(perfilBuscaSchema.parse(base))).not.toHaveProperty("entrada");
    expect(filtrosCompativeis(perfilBuscaSchema.parse({ ...base, entradaMaxima: "0" })).entrada).toEqual({ not: null, lte: "0" });
    expect(filtrosCompativeis(perfilBuscaSchema.parse({ finalidade: "ALUGUEL" }))).toEqual({ publicado: true, finalidade: "ALUGUEL" });
  });
  it.each([
    { ...base, precoMinimo: "150000.01" },
    { ...base, precoMinimo: "x" },
    { ...base, finalidade: "ALUGUEL", entradaMaxima: "10" },
    { ...base, entradaMaxima: "-1" },
    { ...base, quartos: 1.5 },
    { ...base, areaMinima: "999999999" },
    { ...base, publicado: false },
  ])("rejeita critérios inválidos: %j", input => {
    expect(perfilBuscaSchema.safeParse(input).success).toBe(false);
  });
  it.each(["VENDA", "ALUGUEL"] as const)("restringe finalidade %s mesmo sem nenhum resultado", async finalidade => {
    const perfil = perfilBuscaSchema.parse({ finalidade, precoMaximo: "150000.00" });
    const r = await buscarImoveisCompativeis(id, perfil, 1, corretorId);
    const where = { publicado: true, finalidade, precoTotal: { lte: "150000.00" } };
    expect(tx.imovel.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(tx.imovel.count).toHaveBeenCalledWith({ where });
    expect(r.imoveis).toEqual([]);
    expect(r.paginacao.total).toBe(0);
  });
  it("limita paginação", () => {
    expect(consultaPerfilSchema.parse({ perfil: base }).pagina).toBe(1);
    expect(consultaPerfilSchema.safeParse({ perfil: base, pagina: 0 }).success).toBe(false);
  });
  it("preenche perfil inicial a partir da negociação e respeita perfil salvo", async () => {
    tx.lead.findUnique.mockResolvedValueOnce({
      perfilBusca: null, finalidadeImovel: "VENDA", orcamento: new Prisma.Decimal("150000"), bairrosInteresse: " Realengo; Bangu ",
    }).mockResolvedValueOnce({ perfilBusca: {...base, entradaMaxima:"20000"} });
    expect(await obterPerfilBusca(id, corretorId)).toEqual({ perfil: { finalidade:"VENDA", precoMaximo:"150000", bairros:["Realengo","Bangu"] } });
    expect(await obterPerfilBusca(id, corretorId)).toEqual({ perfil: {...base, entradaMaxima:"20000"} });
    expect(tx.lead.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{id,responsavelId:corretorId}}));
  });
  it("salva somente o perfil na oportunidade autorizada", async () => {
    await salvarPerfilBusca(id, base, corretorId);
    expect(tx.lead.updateMany).toHaveBeenCalledWith({ where: {id,responsavelId:corretorId}, data:{perfilBusca:base} });
    tx.lead.updateMany.mockResolvedValueOnce({ count:0 });
    await expect(salvarPerfilBusca(id,base,corretorId)).rejects.toMatchObject({status:404});
  });
  it("bloqueia pesquisa e leitura de lead alheio", async () => {
    tx.lead.findUnique.mockResolvedValue(null);
    await expect(obterPerfilBusca(id,corretorId)).rejects.toMatchObject({status:404});
    await expect(buscarImoveisCompativeis(id,base,1,corretorId)).rejects.toMatchObject({status:404});
    expect(tx.imovel.findMany).not.toHaveBeenCalled();
  });
  it("pagina resultados, usa mesma condição para contagem e não grava o lead", async () => {
    tx.imovel.findMany.mockResolvedValue([{ titulo:"Casa", fotos:[{url:"https://example.com/foto.webp",textoAlternativo:null}] }]);
    tx.imovel.count.mockResolvedValue(13);
    const r = await buscarImoveisCompativeis(id,base,2,corretorId);
    expect(r.paginacao).toEqual({ total:13, pagina:2, limite:12, totalPaginas:2 });
    expect(r.imoveis).toEqual([{ titulo:"Casa", origem:"MINHA_IMOBILIARIA", fotoPrincipal:{url:"https://example.com/foto.webp",textoAlternativo:null} }]);
    expect(tx.imovel.findMany).toHaveBeenCalledWith(expect.objectContaining({ where:filtrosCompativeis(base), skip:12, take:12, orderBy:[{precoTotal:"asc"},{id:"asc"}] }));
    expect(tx.imovel.count).toHaveBeenCalledWith({where:filtrosCompativeis(base)});
    expect(tx.lead.updateMany).not.toHaveBeenCalled();
  });
});
