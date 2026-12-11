import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { hojeSaoPaulo } from "./aluguel-calculo.js";

export type ContaNotificacao = { id: string; corretorId?: string; permissoes?: string[] };
type Tipo = "LEAD" | "PARCELA" | "ALUGUEL" | "VISITA" | "LEMBRETE" | "LEMBRETE_LIVRE";
type Registro = { chave: string; tipo: Tipo; id: string; referencia: string; titulo: string; data: Date; valor: string | null; numero: number | null; lida: boolean };
export const LIMITE_NOTIFICACOES = 30;

const permitido = (conta: ContaNotificacao, modulo: string) => !conta.corretorId || !!conta.permissoes?.includes(modulo);
const timestamp = (data: Date) => data.toISOString().slice(0, -1);

// Cada fonte é consultada somente se a conta pode abrir o registro correspondente.
// Chaves estáveis por evento (e horário nas visitas/lembretes) evitam duplicação.
export function fontesNotificacoes(conta: ContaNotificacao, agora = new Date()): Prisma.Sql {
  const fontes: Prisma.Sql[] = [];
  const hoje = hojeSaoPaulo(agora).toISOString().slice(0, 10);
  const inicio = timestamp(agora);
  const ate = timestamp(new Date(agora.getTime() + 86400000));
  const recentes = timestamp(new Date(agora.getTime() - 30 * 86400000));
  const responsavel = conta.corretorId ? Prisma.sql`AND l.responsavel_id = ${conta.corretorId}::uuid` : Prisma.empty;

  if (permitido(conta, "crm")) fontes.push(Prisma.sql`
    SELECT 'LEAD:' || l.id::text AS chave, 'LEAD' AS tipo, l.id, l.id AS referencia,
      COALESCE(l.titulo_imovel, 'Contato geral') AS titulo, l.criado_em AS data,
      NULL::text AS valor, NULL::int AS numero
    FROM leads l WHERE l.origem = 'SITE' AND l.criado_em <= ${inicio}::timestamp
      AND (l.criado_em >= ${recentes}::timestamp OR l.etapa = 'NOVO_LEAD') ${responsavel}`);
  if (permitido(conta, "parcelas")) fontes.push(Prisma.sql`
    SELECT 'PARCELA:' || p.id::text, 'PARCELA', p.id, p.plano_id, pl.comprador,
      p.vencimento::timestamp, p.valor::text, p.numero
    FROM parcelas p JOIN planos_parcelas pl ON pl.id = p.plano_id
    WHERE NOT p.paga AND p.vencimento < ${hoje}::date`);
  if (permitido(conta, "alugueis")) fontes.push(Prisma.sql`
    SELECT 'ALUGUEL:' || m.id::text, 'ALUGUEL', m.id, m.contrato_id,
      c.rua || ', ' || c.numero, m.vencimento::timestamp, m.valor_aluguel::text, m.numero
    FROM mensalidades_aluguel m JOIN contratos_aluguel c ON c.id = m.contrato_id
    WHERE NOT m.cancelada AND m.paga_em IS NULL AND m.vencimento < ${hoje}::date`);
  if (permitido(conta, "crm") && permitido(conta, "agenda")) {
    const visita = conta.corretorId ? Prisma.sql`AND v.corretor_id = ${conta.corretorId}::uuid` : Prisma.empty;
    const livre = conta.corretorId ? Prisma.sql`AND a.corretor_id = ${conta.corretorId}::uuid` : Prisma.empty;
    fontes.push(Prisma.sql`
      SELECT 'VISITA:' || v.id::text || ':' || v.inicio::text, 'VISITA', v.id, v.lead_id,
        COALESCE(v.titulo_imovel, l.titulo_imovel, 'Visita com cliente'), v.inicio, NULL::text, NULL::int
      FROM lead_visitas v JOIN leads l ON l.id = v.lead_id
      WHERE v.status = 'AGENDADA' AND v.inicio >= ${inicio}::timestamp AND v.inicio <= ${ate}::timestamp ${visita} ${responsavel}`,
    Prisma.sql`
      SELECT 'LEMBRETE:' || r.id::text || ':' || r.prazo::text, 'LEMBRETE', r.id, r.lead_id,
        r.titulo, r.prazo, NULL::text, NULL::int
      FROM lead_lembretes r JOIN leads l ON l.id = r.lead_id
      WHERE r.concluido_em IS NULL AND r.prazo <= ${inicio}::timestamp ${responsavel}`,
    Prisma.sql`
      SELECT 'LEMBRETE_LIVRE:' || a.id::text || ':' || a.inicio::text, 'LEMBRETE_LIVRE', a.id, a.id,
        a.titulo, a.inicio, NULL::text, NULL::int
      FROM agenda_compromissos a WHERE a.tipo = 'LEMBRETE' AND a.status = 'AGENDADO' AND a.inicio <= ${inicio}::timestamp ${livre}`);
  }
  // O SELECT vazio também garante nomes/tipos de colunas homogêneos no UNION.
  return Prisma.join([Prisma.sql`SELECT NULL::text AS chave, NULL::text AS tipo, NULL::uuid AS id,
    NULL::uuid AS referencia, NULL::text AS titulo, NULL::timestamp AS data,
    NULL::text AS valor, NULL::int AS numero WHERE false`, ...fontes], " UNION ALL ");
}

export async function listarNotificacoes(conta: ContaNotificacao, pagina: number, naoLidas: boolean, agora = new Date()) {
  const fontes = fontesNotificacoes(conta, agora);
  const filtro = naoLidas ? Prisma.sql`WHERE r.chave IS NULL` : Prisma.empty;
  const join = Prisma.sql`FROM (${fontes}) n LEFT JOIN notificacoes_leituras r
    ON r.admin_id = ${conta.id}::uuid AND r.chave = n.chave`;
  return prisma.$transaction(async tx => {
    const [contagem] = await tx.$queryRaw<{ total: number; naoLidas: number }[]>(Prisma.sql`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE r.chave IS NULL)::int AS "naoLidas" ${join}`);
    const registros = await tx.$queryRaw<Registro[]>(Prisma.sql`
      SELECT n.*, r.chave IS NOT NULL AS lida ${join} ${filtro}
      ORDER BY n.data DESC, n.chave ASC LIMIT ${LIMITE_NOTIFICACOES} OFFSET ${(pagina - 1) * LIMITE_NOTIFICACOES}`);
    return { registros, naoLidas: contagem.naoLidas, total: naoLidas ? contagem.naoLidas : contagem.total, pagina, limite: LIMITE_NOTIFICACOES };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function marcarNotificacoesLidas(conta: ContaNotificacao, chave?: string, agora = new Date()) {
  const fontes = fontesNotificacoes(conta, agora);
  const filtro = chave ? Prisma.sql`WHERE n.chave = ${chave}` : Prisma.empty;
  // Uma única instrução insere apenas eventos atualmente acessíveis; não aceita IDs arbitrários.
  const inseridas = await prisma.$executeRaw(Prisma.sql`
    INSERT INTO notificacoes_leituras (admin_id, chave)
    SELECT ${conta.id}::uuid, n.chave FROM (${fontes}) n ${filtro}
    ON CONFLICT (admin_id, chave) DO NOTHING`);
  return { inseridas };
}
