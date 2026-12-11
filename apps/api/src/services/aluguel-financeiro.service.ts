import { Prisma, type MensalidadeAluguel } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { mensalidadesListaSchema, pagamentoAluguelSchema, reajusteAluguelSchema } from "../schemas/aluguel.schema.js";
import { calcularMulta, condicoesMensalidade, diaUtc, hojeSaoPaulo, limiteTolerancia, totais } from "./aluguel-calculo.js";

export class AluguelConflitoError extends Error {}

const dadosContrato = {
  select: { id: true, feriados: true, rua: true, numero: true, complemento: true, bairro: true,
    cidade: true, uf: true, proprietario: { select: { id: true, nome: true } },
    inquilino: { select: { id: true, nome: true } } },
} as const;
const incluir = { contrato: dadosContrato };
type MensalidadeDetalhe = Prisma.MensalidadeAluguelGetPayload<{ include: typeof incluir }>;

function apresentar(m: MensalidadeDetalhe, hoje: Date) {
  const multa = m.multaCobrada ?? (m.cancelada ? new Prisma.Decimal(0) : calcularMulta(m, hoje, m.contrato.feriados));
  const valores = totais(m, multa, m.multaImobiliaria ?? undefined);
  const { feriados: _feriados, ...contrato } = m.contrato;
  return { ...m, contrato, multaAtual: multa, ...valores,
    limiteTolerancia: limiteTolerancia(m.vencimento, m.toleranciaDias, m.tipoTolerancia, m.contrato.feriados),
    situacao: m.cancelada ? "CANCELADA" : m.pagaEm ? "PAGA" : m.vencimento < hoje ? "VENCIDA" : "EM_ABERTO",
    situacaoRepasse: m.cancelada || !m.pagaEm ? "NAO_DISPONIVEL" : valores.repasse.isZero() ? "DISPENSADO" : m.repassadaEm ? "REPASSADO" : "PENDENTE",
  };
}

export async function listarMensalidades(q: z.infer<typeof mensalidadesListaSchema>) {
  const inicio = q.mes ? diaUtc(q.mes + "-01") : undefined;
  const fim = inicio ? new Date(inicio) : undefined;
  if (fim) fim.setUTCMonth(fim.getUTCMonth() + 1);
  const where: Prisma.MensalidadeAluguelWhereInput = {
    ...(q.contratoId ? { contratoId: q.contratoId } : {}),
    ...(inicio && fim ? { vencimento: { gte: inicio, lt: fim } } : {}),
  };
  const hoje = hojeSaoPaulo();
  const pendentes = { cancelada: false, pagaEm: null, vencimento: { gte: hoje } };
  const vencidas = { cancelada: false, pagaEm: null, vencimento: { lt: hoje } };
  const pagas = { cancelada: false, pagaEm: { not: null } };
  const situacoes = { EM_ABERTO:pendentes, VENCIDA:vencidas, PAGA:pagas, CANCELADA:{cancelada:true} };
  const filtro = q.situacao ? { AND: [where, situacoes[q.situacao]] } : where;
  const somas = { valorAluguel: true, valorTaxa: true, multaCobrada: true, multaImobiliaria: true } as const;
  const [registros, total, abertos, pagos, repasses, pend, venc, qtdPagas] = await prisma.$transaction([
    prisma.mensalidadeAluguel.findMany({ where: filtro, include: incluir, orderBy: [{ vencimento: "asc" }, { id: "asc" }], skip: (q.pagina - 1) * q.limite, take: q.limite }),
    prisma.mensalidadeAluguel.count({ where: filtro }),
    prisma.mensalidadeAluguel.aggregate({ where: { ...where, cancelada: false, pagaEm: null }, _sum: somas }),
    prisma.mensalidadeAluguel.aggregate({ where: { ...where, cancelada: false, pagaEm: { not: null } }, _sum: somas }),
    prisma.mensalidadeAluguel.aggregate({ where: { ...where, cancelada: false, pagaEm: { not: null }, repassadaEm: null }, _sum: somas }),
    prisma.mensalidadeAluguel.aggregate({where:{AND:[where,pendentes]},_count:{_all:true},_sum:{valorAluguel:true}}),
    prisma.mensalidadeAluguel.aggregate({where:{AND:[where,vencidas]},_count:{_all:true},_sum:{valorAluguel:true}}),
    prisma.mensalidadeAluguel.count({where:{AND:[where,pagas]}}),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const zero = new Prisma.Decimal(0);
  const calcular = (s: typeof pagos._sum) => ({
    recebido: (s.valorAluguel ?? zero).plus(s.multaCobrada ?? zero),
    receita: (s.valorTaxa ?? zero).plus(s.multaImobiliaria ?? zero),
  });
  const p = calcular(pagos._sum);
  const r = calcular(repasses._sum);
  return { registros: registros.map(m => apresentar(m, hoje)), paginacao: { pagina: q.pagina, limite: q.limite, total },
    resumo: { situacoes:{EM_ABERTO:{quantidade:pend._count._all,valor:pend._sum.valorAluguel??zero},VENCIDA:{quantidade:venc._count._all,valor:venc._sum.valorAluguel??zero},PAGA:{quantidade:qtdPagas,valor:p.recebido}}, emAberto: abertos._sum.valorAluguel ?? zero, recebido: p.recebido, receita: p.receita,
      repassePendente: r.recebido.minus(r.receita), repasseRealizado: p.recebido.minus(p.receita).minus(r.recebido.minus(r.receita)) },
  };
}

const transacao = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
  prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

async function obter(tx: Prisma.TransactionClient, id: string) {
  return tx.mensalidadeAluguel.findUniqueOrThrow({ where: { id }, include: incluir });
}
async function atualizar(tx: Prisma.TransactionClient, m: MensalidadeAluguel, data: Prisma.MensalidadeAluguelUpdateManyMutationInput) {
  const resultado = await tx.mensalidadeAluguel.updateMany({ where: { id: m.id, pagaEm: m.pagaEm, repassadaEm: m.repassadaEm, cancelada: m.cancelada }, data });
  if (resultado.count !== 1) throw new AluguelConflitoError("Mensalidade alterada por outra operação. Atualize a tela.");
  return apresentar(await obter(tx, m.id), hojeSaoPaulo());
}

export const buscarMensalidade = async (id: string) => apresentar(await prisma.mensalidadeAluguel.findUniqueOrThrow({ where: { id }, include: incluir }), hojeSaoPaulo());

export function registrarPagamento(id: string, dados: z.infer<typeof pagamentoAluguelSchema>) {
  return transacao(async tx => {
    const m = await obter(tx, id);
    if (m.cancelada || m.pagaEm) throw new AluguelConflitoError("Mensalidade cancelada ou já paga.");
    const pagamento = diaUtc(dados.dataPagamento);
    if (pagamento > hojeSaoPaulo()) throw new AluguelConflitoError("A data de pagamento não pode ser futura.");
    const prevista = calcularMulta(m, pagamento, m.contrato.feriados);
    const multa = dados.multaCobrada === undefined ? prevista : new Prisma.Decimal(dados.multaCobrada);
    if (multa.gt(prevista)) throw new AluguelConflitoError("A multa informada excede o valor calculado.");
    return atualizar(tx, m, { pagaEm: pagamento, multaCobrada: multa, multaImobiliaria: totais(m, multa).multaImobiliaria });
  });
}
export function reabrirPagamento(id: string) {
  return transacao(async tx => {
    const m = await obter(tx, id);
    if (!m.pagaEm || m.repassadaEm) throw new AluguelConflitoError("Estorne o repasse antes de reabrir o pagamento.");
    return atualizar(tx, m, { pagaEm: null, multaCobrada: null, multaImobiliaria: null });
  });
}
export function registrarRepasse(id: string, dataRepasse: string) {
  return transacao(async tx => {
    const m = await obter(tx, id);
    const data = diaUtc(dataRepasse);
    if (!m.pagaEm || m.repassadaEm || data < m.pagaEm || data > hojeSaoPaulo() || totais(m, m.multaCobrada!, m.multaImobiliaria!).repasse.isZero())
      throw new AluguelConflitoError("Repasse indisponível ou data inválida.");
    return atualizar(tx, m, { repassadaEm: data });
  });
}
export function reabrirRepasse(id: string) {
  return transacao(async tx => {
    const m = await obter(tx, id);
    if (!m.repassadaEm) throw new AluguelConflitoError("Não há repasse registrado.");
    return atualizar(tx, m, { repassadaEm: null });
  });
}

// Os feriados são cadastrados para a localidade do contrato, inclusive os móveis.
// Pagamentos registrados continuam com os valores efetivamente cobrados.
export function atualizarFeriados(id: string, feriados: string[]) {
  return prisma.contratoAluguel.update({ where: { id }, data: { feriados: [...new Set(feriados)].sort().map(diaUtc) } });
}

export function reajustarContrato(id: string, dados: z.infer<typeof reajusteAluguelSchema>) {
  return transacao(async tx => {
    const { vigencia, ...condicoes } = dados;
    const data = diaUtc(vigencia);
    const contrato = await tx.contratoAluguel.findUniqueOrThrow({ where: { id } });
    if (data < hojeSaoPaulo() || data > contrato.termino) throw new AluguelConflitoError("O reajuste deve vigorar em data atual ou futura dentro do contrato.");
    const where = { contratoId: id, vencimento: { gte: data }, pagaEm: null, cancelada: false };
    const primeira = await tx.mensalidadeAluguel.updateMany({ where: { ...where, numero: 1 }, data: condicoesMensalidade(condicoes, 1) });
    const demais = await tx.mensalidadeAluguel.updateMany({ where: { ...where, numero: { gt: 1 } }, data: condicoesMensalidade(condicoes, 2) });
    if (primeira.count + demais.count === 0) throw new AluguelConflitoError("Não há mensalidades futuras em aberto para reajustar.");
    await tx.contratoAluguel.update({ where: { id }, data: condicoes });
    return { mensalidadesAtualizadas: primeira.count + demais.count };
  });
}

export function encerrarContrato(id: string, termino: string) {
  return transacao(async tx => {
    const contrato = await tx.contratoAluguel.findUniqueOrThrow({ where: { id } });
    const data = diaUtc(termino);
    if (data < hojeSaoPaulo() || data < contrato.primeiroVencimento || data > contrato.termino)
      throw new AluguelConflitoError("Informe uma data de término válida, atual ou futura.");
    const where = { contratoId: id, vencimento: { gt: data }, cancelada: false };
    if (await tx.mensalidadeAluguel.count({ where: { ...where, pagaEm: { not: null } } }))
      throw new AluguelConflitoError("Há mensalidades pagas após a data informada. Revise os pagamentos antes de encerrar.");
    const canceladas = await tx.mensalidadeAluguel.updateMany({ where: { ...where, pagaEm: null }, data: { cancelada: true } });
    await tx.contratoAluguel.update({ where: { id }, data: { termino: data } });
    return { mensalidadesCanceladas: canceladas.count };
  });
}
