import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { criarLead, criarCliente, ClienteDuplicadoError, excluirCliente, excluirLead } from "./crm.service.js";
import { leadCreateSchema } from "../schemas/crm.schema.js";

const { tx, transaction } = vi.hoisted(() => {
  const tx = {
    cliente: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    corretor: { findFirst: vi.fn() },
    imovel: { findUnique: vi.fn() },
    lead: { create: vi.fn(), deleteMany: vi.fn() },
    leadHistorico: { create: vi.fn() },
  };
  const transaction = vi.fn((fn: (t: typeof tx) => unknown, _opcoes: unknown) => fn(tx));
  return { tx, transaction };
});
vi.mock("../lib/prisma.js", () => ({ prisma: { $transaction: transaction, cliente: tx.cliente, lead: tx.lead } }));
const clienteId = "12345678-1234-4234-8234-123456789abc";
const imovelId = "22345678-1234-4234-8234-123456789abc";
const cliente = { nome: "Cliente teste", whatsapp: "+55 21 99999-9999" };
const adminId = "admin";

describe("CRM — cadastro integrado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.cliente.findMany.mockResolvedValue([]);
    tx.cliente.findUnique.mockResolvedValue({ id: clienteId });
    tx.cliente.create.mockResolvedValue({ id: clienteId });
    tx.imovel.findUnique.mockResolvedValue(null);
    tx.lead.create.mockResolvedValue({ id: "lead", clienteId });
    tx.leadHistorico.create.mockResolvedValue({});
  });

  it("cria cliente, oportunidade e observação na mesma transação", async () => {
    await criarLead(leadCreateSchema.parse({
      cliente, origem: "WHATSAPP", finalidadeImovel: "ALUGUEL", imovelId: null,
      orcamento: "1500.00", bairrosInteresse: "Centro", observacao: "Primeiro atendimento",
    }), adminId);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    expect(tx.cliente.create).toHaveBeenCalledWith({ data: { nome: cliente.nome, whatsapp: "5521999999999" } });
    expect(tx.lead.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ clienteId, origem: "WHATSAPP", finalidadeImovel: "ALUGUEL", orcamento: "1500.00", bairrosInteresse: "Centro" }),
    }));
    expect(tx.leadHistorico.create).toHaveBeenCalledTimes(2);
    expect(tx.leadHistorico.create).toHaveBeenLastCalledWith({ data: { leadId: "lead", adminId, tipo: "OBSERVACAO", descricao: "Primeiro atendimento" } });
  });

  it("reutiliza explicitamente um cliente existente sem alterar seu cadastro", async () => {
    await criarLead(leadCreateSchema.parse({ clienteId, origem: "INDICACAO" }), adminId);
    expect(tx.cliente.create).not.toHaveBeenCalled();
    expect(tx.cliente.findUnique).toHaveBeenCalledWith({ where: { id: clienteId } });
    expect(tx.lead.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ clienteId }) }));
  });

  it("retorna candidatos de CPF ou WhatsApp sem gravar cliente ou lead", async () => {
    const candidatos = [{ id: clienteId, nome: "Já cadastrado", whatsapp: "5521999999999", cpf: null, email: null }];
    tx.cliente.findMany.mockResolvedValue(candidatos);
    const dados = leadCreateSchema.parse({ cliente: { ...cliente, cpf: "12345678901" }, origem: "WHATSAPP" });
    await expect(criarLead(dados, adminId)).rejects.toMatchObject({ status: 409, candidatos });
    expect(tx.cliente.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { OR: [{ whatsapp: "5521999999999" }, { cpf: "12345678901" }] } }));
    expect(tx.cliente.create).not.toHaveBeenCalled();
    expect(tx.lead.create).not.toHaveBeenCalled();
    await expect(criarCliente({ ...cliente, whatsapp: "5521999999999" })).rejects.toBeInstanceOf(ClienteDuplicadoError);
  });

  it("rejeita vínculo inválido antes de cadastrar o cliente", async () => {
    await expect(criarLead(leadCreateSchema.parse({ cliente, origem: "WHATSAPP", imovelId }), adminId)).rejects.toMatchObject({ status: 404 });
    expect(tx.cliente.create).not.toHaveBeenCalled();
    expect(tx.lead.create).not.toHaveBeenCalled();
  });

  it("registra snapshot do imóvel associado", async () => {
    tx.imovel.findUnique.mockResolvedValue({ titulo: "Apartamento", slug: "apartamento", categoria: { nome: "Apartamento" }, finalidade: "VENDA", bairro: "Centro" });
    await criarLead(leadCreateSchema.parse({ clienteId, origem: "WHATSAPP", imovelId }), adminId);
    expect(tx.lead.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ imovelId, imovelIdSnapshot: imovelId, tituloImovel: "Apartamento", finalidadeImovel: "VENDA" }) }));
  });

  it("propaga falha do histórico para a transação sem informar sucesso", async () => {
    tx.leadHistorico.create.mockRejectedValueOnce(new Error("falha de teste"));
    await expect(criarLead(leadCreateSchema.parse({ cliente, origem: "WHATSAPP" }), adminId)).rejects.toThrow("falha de teste");
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});

describe("Exclusão no CRM", () => {
  beforeEach(() => vi.resetAllMocks());
  it("exclui somente o lead, preservando o cliente", async () => {
    tx.lead.deleteMany.mockResolvedValue({count:1});
    await excluirLead("lead");
    expect(tx.lead.deleteMany).toHaveBeenCalledWith({where:{id:"lead"}});
    expect(tx.cliente.deleteMany).not.toHaveBeenCalled();
  });
  it("exclui cliente sem oportunidades", async () => {
    tx.cliente.deleteMany.mockResolvedValue({count:1});
    await excluirCliente(clienteId);
    expect(tx.cliente.deleteMany).toHaveBeenCalledWith({where:{id:clienteId}});
    expect(tx.lead.deleteMany).not.toHaveBeenCalled();
  });
  it("bloqueia exclusão quando há oportunidades vinculadas", async () => {
    tx.cliente.deleteMany.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("FK", {code:"P2003",clientVersion:"6.19.2"}));
    await expect(excluirCliente(clienteId)).rejects.toMatchObject({status:409});
    expect(tx.lead.deleteMany).not.toHaveBeenCalled();
  });
  it("informa cliente não encontrado", async () => {
    tx.cliente.deleteMany.mockResolvedValue({count:0});
    await expect(excluirCliente(clienteId)).rejects.toMatchObject({status:404});
  });
});

describe("identificação de lead",()=>{
 it("não sobrescreve cliente já vinculado",async()=>{
  const {identificarLead}=await import("./crm.service.js");
  const lead=tx.lead as typeof tx.lead & {findUnique:ReturnType<typeof vi.fn>};
  lead.findUnique=vi.fn().mockResolvedValue({id:"lead",clienteId});
  await expect(identificarLead("lead",{clienteId},adminId)).rejects.toMatchObject({status:409});
 });
});
