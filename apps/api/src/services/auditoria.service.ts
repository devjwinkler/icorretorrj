import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { hojeSaoPaulo } from "./aluguel-calculo.js";

export const modulosAuditoria = ["IMOVEIS", "CATEGORIAS", "CRM", "CORRETORES", "AGENDA", "PARCELAS", "ALUGUEIS", "FINANCEIRO", "USUARIOS", "CONFIGURACOES", "AUTENTICACAO"] as const;
export const acoesAuditoria = ["CADASTRO", "ALTERACAO", "EXCLUSAO", "LOGIN", "LOGOUT", "PAGAMENTO", "ESTORNO", "REPASSE", "CANCELAMENTO", "ATIVACAO", "DESATIVACAO"] as const;
const diaMs = 86400000;
export const consultaAuditoriaSchema = z.strictObject({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  inicio: z.iso.date().optional(),
  fim: z.iso.date().optional(),
  ator: z.union([z.uuid(), z.literal("sistema")]).optional(),
  modulo: z.enum(modulosAuditoria).optional(),
  acao: z.enum(acoesAuditoria).optional(),
}).refine(q => {
  if (!q.inicio && !q.fim) return true;
  if (!q.inicio || !q.fim) return false;
  const duracao = Date.parse(q.fim) - Date.parse(q.inicio);
  return duracao >= 0 && duracao < 366 * diaMs;
}, "Informe um período válido de até 366 dias.");

type Consulta = z.infer<typeof consultaAuditoriaSchema>;

// Datas civis do Brasil: limite inicial inclusivo e final exclusivo.
// Iteração do fuso resolve o deslocamento sem depender do TZ do servidor.
const offset = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo", timeZoneName: "shortOffset",
});
export function inicioDiaSaoPaulo(civil: Date): Date {
  const valor = civil.getTime();
  const obter = (t: number) => {
    const texto = offset.formatToParts(new Date(t)).find(p => p.type === "timeZoneName")?.value ?? "";
    const p = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(texto);
    if (!p) throw new Error("Fuso de São Paulo indisponível.");
    return (p[1] === "-" ? -1 : 1) * (Number(p[2]) * 60 + Number(p[3] ?? 0)) * 60000;
  };
  const candidato = valor - obter(valor + 43200000);
  // Em eventual salto de horário à meia-noite, o primeiro instante válido
  // pode usar o offset anterior; a maior das duas opções cobre o início civil.
  return new Date(Math.max(candidato, valor - obter(candidato)));
}

export function filtrosAuditoria(q: Consulta, agora = new Date()): Prisma.AtividadeAuditoriaWhereInput {
  const hoje = hojeSaoPaulo(agora);
  const inicio = q.inicio ? new Date(q.inicio + "T00:00:00Z") : new Date(hoje.getTime() - 6 * diaMs);
  const fim = q.fim ? new Date(Date.parse(q.fim + "T00:00:00Z") + diaMs) : new Date(hoje.getTime() + diaMs);
  return {
    criadoEm: { gte: inicioDiaSaoPaulo(inicio), lt: inicioDiaSaoPaulo(fim) },
    ...(q.ator ? q.ator === "sistema" ? { atorTipo: "SISTEMA" } : { atorId: q.ator } : {}),
    ...(q.modulo ? { modulo: q.modulo } : {}),
    ...(q.acao ? { acao: q.acao } : {}),
  };
}

const limite = 30;
export async function listarAtividades(q: Consulta, agora = new Date()) {
  const where = filtrosAuditoria(q, agora);
  const dia = hojeSaoPaulo(agora);
  const hoje: Prisma.AtividadeAuditoriaWhereInput = {
    criadoEm: { gte: inicioDiaSaoPaulo(dia), lt: inicioDiaSaoPaulo(new Date(dia.getTime() + diaMs)) },
  };
  return prisma.$transaction(async tx => {
    const [registros, total, atividadesHoje, usuariosHoje, cadastrosHoje, alteracoesHoje, atores] = await Promise.all([
      tx.atividadeAuditoria.findMany({ where, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: limite, skip: (q.pagina - 1) * limite }),
      tx.atividadeAuditoria.count({ where }),
      tx.atividadeAuditoria.count({ where: hoje }),
      tx.atividadeAuditoria.groupBy({ by: ["atorId"], where: { ...hoje, atorId: { not: null }, atorTipo: { not: "SISTEMA" } }, orderBy: { atorId: "asc" } }),
      tx.atividadeAuditoria.count({ where: { ...hoje, acao: "CADASTRO" } }),
      tx.atividadeAuditoria.count({ where: { ...hoje, acao: { in: ["ALTERACAO", "PAGAMENTO", "REPASSE", "ESTORNO", "CANCELAMENTO", "ATIVACAO", "DESATIVACAO"] } } }),
      // Nomes históricos preservam contas desativadas ou removidas.
      tx.atividadeAuditoria.groupBy({ by: ["atorId"], where: { atorId: { not: null }, atorTipo: { not: "SISTEMA" } }, _max: { atorNome: true, atorTipo: true }, orderBy: { atorId: "asc" } }),
    ]);
    return {
      registros, paginacao: { pagina: q.pagina, limite, total },
      resumo: { atividadesHoje, usuariosHoje: usuariosHoje.length, cadastrosHoje, alteracoesHoje },
      atores: atores.flatMap(a => a.atorId && a._max.atorNome ? [{ id: a.atorId, nome: a._max.atorNome, tipo: a._max.atorTipo }] : [])
        .sort((a,b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
