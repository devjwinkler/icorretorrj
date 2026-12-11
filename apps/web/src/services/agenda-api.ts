import { crmRequest } from "./crm-api";

export type PessoaAgenda = { id: string; nome: string };
export type LeadAgenda = { id: string; responsavelId: string | null; tituloImovel: string | null; cliente: { nome: string } | null; responsavel: PessoaAgenda | null };
export type TipoCompromisso = "REUNIAO" | "PESSOAL" | "LEMBRETE";
export type SituacaoCompromisso = "AGENDADO" | "CONCLUIDO" | "CANCELADO";
export type CompromissoDados = {
  titulo: string; tipo: TipoCompromisso; corretorId: string | null; inicio: string; fim: string;
  local: string | null; observacoes: string | null; status: SituacaoCompromisso;
};
export type Compromisso = CompromissoDados & { id: string; adminId: string; admin: PessoaAgenda; corretor: PessoaAgenda | null };
export type VisitaAgenda = {
  id: string; leadId: string; corretorId: string | null; imovelId: string | null; tituloImovel: string | null;
  inicio: string; fim: string; status: string; observacoes: string | null; lead: LeadAgenda; corretor: PessoaAgenda | null;
};
export type LembreteAgenda = { id: string; leadId: string; titulo: string; descricao: string | null; prazo: string; concluidoEm: string | null; lead: LeadAgenda };
export type AgendaDados = { visitas: VisitaAgenda[]; lembretes: LembreteAgenda[]; compromissos: Compromisso[] };
export type EventoAgenda =
  | { tipo: "VISITA"; id: string; titulo: string; inicio: string; fim: string; responsavel: string; status: string; registro: VisitaAgenda }
  | { tipo: "LEMBRETE"; id: string; titulo: string; inicio: string; fim: null; responsavel: string; status: string; registro: LembreteAgenda | Compromisso }
  | { tipo: Exclude<TipoCompromisso, "LEMBRETE">; id: string; titulo: string; inicio: string; fim: string; responsavel: string; status: string; registro: Compromisso };

export function consultarAgenda(inicio: string, fim: string, corretorId?: string) {
  return crmRequest<AgendaDados>("/agenda-integrada?" + new URLSearchParams({ inicio, fim, ...(corretorId ? {corretorId} : {}) }));
}
export function eventosAgenda(d: AgendaDados): EventoAgenda[] {
  return [
    ...d.visitas.map((v): EventoAgenda => ({
      tipo:"VISITA", id:v.id, titulo:"Visita · "+(v.lead.cliente?.nome ?? "Cliente não identificado"),
      inicio:v.inicio, fim:v.fim, responsavel:v.corretor?.nome ?? "Sem corretor", status:v.status, registro:v,
    })),
    ...d.lembretes.map((l): EventoAgenda => ({
      tipo:"LEMBRETE", id:l.id, titulo:l.titulo, inicio:l.prazo, fim:null,
      responsavel:l.lead.responsavel?.nome ?? "Sem corretor", status:l.concluidoEm?"CONCLUIDO":"PENDENTE", registro:l,
    })),
    ...d.compromissos.map((c): EventoAgenda => c.tipo==="LEMBRETE" ? ({
      tipo:"LEMBRETE", id:c.id, titulo:c.titulo, inicio:c.inicio, fim:null,
      responsavel:c.corretor?.nome ?? c.admin.nome, status:c.status==="AGENDADO"?"PENDENTE":c.status, registro:c,
    }) : ({
      tipo:c.tipo, id:c.id, titulo:c.titulo, inicio:c.inicio, fim:c.fim,
      responsavel:c.corretor?.nome ?? c.admin.nome, status:c.status, registro:c,
    })),
  ].sort((a,b)=>Date.parse(a.inicio)-Date.parse(b.inicio) || a.id.localeCompare(b.id));
}
