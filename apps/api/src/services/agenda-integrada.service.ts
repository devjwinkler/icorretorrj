import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { CrmError } from "./crm.service.js";
import type { AgendaPeriodo, CompromissoInput } from "../schemas/agenda-integrada.schema.js";

type Conta = { id: string; corretorId?: string };
const responsavel = { select: { id: true, nome: true } } as const;
const selecaoLead = { select: { id: true, responsavelId: true, tituloImovel: true,
  cliente: { select: { nome: true } }, responsavel } } as const;
const selecaoCompromisso = {
  id: true, adminId: true, corretorId: true, titulo: true, tipo: true, inicio: true, fim: true,
  local: true, observacoes: true, status: true, corretor: responsavel, admin: responsavel,
} as const;
const LIMITE = 2000;

export async function listarAgendaIntegrada(p: AgendaPeriodo, conta: Conta) {
  if (conta.corretorId && p.corretorId && p.corretorId !== conta.corretorId)
    throw new CrmError(403, "Você não pode consultar a agenda de outro corretor.");
  const corretorId = conta.corretorId ?? p.corretorId;
  const periodo = { inicio: { lt: new Date(p.fim) }, fim: { gt: new Date(p.inicio) } };
  const [visitas, lembretes, compromissos] = await prisma.$transaction([
    prisma.leadVisita.findMany({
      where: { ...periodo, ...(corretorId ? { corretorId } : {}), ...(conta.corretorId ? { lead: { responsavelId: conta.corretorId } } : {}) },
      select: { id: true, leadId: true, corretorId: true, imovelId: true, tituloImovel: true, inicio: true, fim: true, status: true, observacoes: true, lead: selecaoLead, corretor: responsavel },
      orderBy: [{ inicio: "asc" }, { id: "asc" }], take: LIMITE + 1,
    }),
    prisma.leadLembrete.findMany({
      where: { prazo: { gte: new Date(p.inicio), lt: new Date(p.fim) }, ...(corretorId ? { lead: { responsavelId: corretorId } } : {}) },
      select: { id: true, leadId: true, titulo: true, descricao: true, prazo: true, concluidoEm: true, lead: selecaoLead },
      orderBy: [{ prazo: "asc" }, { id: "asc" }], take: LIMITE + 1,
    }),
    prisma.agendaCompromisso.findMany({
      where: { OR: [{ ...periodo, tipo: { not: "LEMBRETE" } }, { tipo: "LEMBRETE", inicio: { gte: new Date(p.inicio), lt: new Date(p.fim) } }], ...(corretorId ? { corretorId } : {}) },
      select: selecaoCompromisso, orderBy: [{ inicio: "asc" }, { id: "asc" }], take: LIMITE + 1,
    }),
  ]);
  if ([visitas.length, lembretes.length, compromissos.length].some(n => n > LIMITE))
    throw new CrmError(400, "Há muitos registros no período. Selecione uma semana ou um dia.");
  return { visitas, lembretes, compromissos };
}

export async function salvarCompromisso(d: CompromissoInput, conta: Conta, id?: string) {
  if (conta.corretorId && d.corretorId !== conta.corretorId)
    throw new CrmError(403, "Você só pode agendar para si mesmo.");
  return prisma.$transaction(async tx => {
    const anterior = id ? await tx.agendaCompromisso.findUnique({
      where: { id, ...(conta.corretorId ? { corretorId: conta.corretorId } : {}) },
      select: { id: true, corretorId: true, adminId: true },
    }) : null;
    if (id && !anterior) throw new CrmError(404, "Compromisso não encontrado.");
    if (d.corretorId && d.corretorId !== anterior?.corretorId &&
        !await tx.corretor.findUnique({ where: { id: d.corretorId, ativo: true }, select: { id: true } }))
      throw new CrmError(404, "Corretor ativo não encontrado.");
    const inicio = new Date(d.inicio), fim = new Date(d.fim);
    // Compromisso sem corretor pertence à conta administrativa que o cadastrou.
    const adminId = anterior && (d.corretorId || anterior.corretorId === null) ? anterior.adminId : conta.id;
    const escopo = d.corretorId ? { corretorId: d.corretorId } : { corretorId: null, adminId };
    const periodo = { inicio: { lt: fim }, fim: { gt: inicio } };
    let conflito = false;
    if (d.status === "AGENDADO" && d.tipo !== "LEMBRETE") {
      const [compromisso, visita] = await Promise.all([
        tx.agendaCompromisso.findFirst({ where: { ...escopo, ...periodo, tipo: { not: "LEMBRETE" }, status: "AGENDADO", ...(id ? { id: { not: id } } : {}) }, select: { id: true } }),
        d.corretorId ? tx.leadVisita.findFirst({ where: { corretorId: d.corretorId, status: "AGENDADA", ...periodo }, select: { id: true } }) : null,
      ]);
      conflito = !!(compromisso || visita);
    }
    const data = { ...d, inicio, fim };
    const compromisso = id
      ? await tx.agendaCompromisso.update({ where: { id, ...(conta.corretorId ? { corretorId: conta.corretorId } : {}) }, data: { ...data, adminId }, select: selecaoCompromisso })
      : await tx.agendaCompromisso.create({ data: { ...data, adminId }, select: selecaoCompromisso });
    return { compromisso, conflito };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
