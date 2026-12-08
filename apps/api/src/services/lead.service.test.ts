import { beforeEach, describe, expect, it, vi } from "vitest";
import { registrarLeadDeContato, registrarLeadDeContatoGeral } from "./lead.service.js";

const { tx, dadosImobiliaria } = vi.hoisted(() => ({
  tx: {
    lead: { findUnique: vi.fn(), create: vi.fn() },
    imovel: { findFirst: vi.fn() },
    chaveIdempotenciaLead: { create: vi.fn() },
    $queryRaw: vi.fn(),
    corretor: { findMany: vi.fn() },
    estadoRodizio: { update: vi.fn() },
  },
  dadosImobiliaria: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: { $transaction: (operacao: (cliente: typeof tx) => unknown) => operacao(tx) },
}));
vi.mock("./dados-imobiliaria.service.js", () => ({ buscarDadosImobiliaria: dadosImobiliaria }));

const criadoEm = new Date("2026-01-01T00:00:00Z");

describe("encaminhamento de contatos", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.$queryRaw.mockResolvedValue([{ ultimoCorretorId: null, ultimoCorretorCriadoEm: null }]);
    tx.corretor.findMany.mockResolvedValue([]);
    tx.imovel.findFirst.mockResolvedValue({ id: "imovel", slug: "casa", titulo: "Casa", categoria: { nome: "Casa" } });
  });

  it.each([
    ["(11) 99999-8888", "5511999998888"],
    ["(55) 3333-4444", "555533334444"],
    ["+1 (202) 555-0100", "12025550100"],
    ["55 11 99999-8888", "5511999998888"],
  ])("encaminha o WhatsApp institucional %s nas duas origens", async (whatsapp, numero) => {
    dadosImobiliaria.mockResolvedValue({ nome: "Imobiliária", whatsapp });
    const geral = await registrarLeadDeContatoGeral("geral");
    const imovel = await registrarLeadDeContato("casa", "imovel");
    for (const resultado of [geral, imovel]) {
      expect(new URL(resultado.url).pathname).toBe("/" + numero);
    }
    expect(tx.lead.create).toHaveBeenCalledWith({ data: expect.objectContaining({ whatsappDestino: numero }) });
  });

  it.each([["b", "c"], ["c", "a"]])("continua o rodízio após %s e escolhe %s", async (ultimo, esperado) => {
    tx.$queryRaw.mockResolvedValue([{ ultimoCorretorId: ultimo, ultimoCorretorCriadoEm: criadoEm }]);
    tx.corretor.findMany.mockResolvedValue(["a", "c"].map((id) => ({ id, nome: id, whatsapp: "5511999998888", criadoEm })));
    expect((await registrarLeadDeContatoGeral("geral")).nomeDestino).toBe(esperado);
    expect(tx.estadoRodizio.update).toHaveBeenCalledWith({
      where: { id: 1 }, data: { ultimoCorretorId: esperado, ultimoCorretorCriadoEm: criadoEm },
    });
  });

  it("recupera o destino da mesma chave sem avançar o rodízio", async () => {
    tx.lead.findUnique.mockResolvedValue({ linkWhatsapp: "https://wa.me/5511999998888", nomeDestino: "Corretora" });
    expect((await registrarLeadDeContato("casa", "anterior")).nomeDestino).toBe("Corretora");
    expect(tx.lead.create).not.toHaveBeenCalled();
    expect(tx.estadoRodizio.update).not.toHaveBeenCalled();
  });
});
