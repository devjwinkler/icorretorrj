import { crmRequest } from "./crm-api";

export const modulos = {
  IMOVEIS: "Imóveis", CATEGORIAS: "Categorias", CRM: "CRM", CORRETORES: "Corretores",
  AGENDA: "Agenda", PARCELAS: "Parcelas", ALUGUEIS: "Aluguéis", FINANCEIRO: "Financeiro",
  USUARIOS: "Usuários", CONFIGURACOES: "Configurações", AUTENTICACAO: "Autenticação",
};
export const acoes = {
  CADASTRO: "Cadastro", ALTERACAO: "Alteração", EXCLUSAO: "Exclusão",
  LOGIN: "Login", LOGOUT: "Logout", PAGAMENTO: "Pagamento", ESTORNO: "Estorno",
  REPASSE: "Repasse", CANCELAMENTO: "Cancelamento", ATIVACAO: "Ativação", DESATIVACAO: "Desativação",
};
export type Alteracao = { campo: string; antes: unknown; depois: unknown; oculto: boolean };
export type Atividade = {
  id: string; atorId: string | null; atorNome: string; atorTipo: string;
  modulo: keyof typeof modulos; acao: keyof typeof acoes; registroId: string;
  registroTipo: string; registroNome: string; alteracoes: Alteracao[]; criadoEm: string;
};
export type Historico = {
  registros: Atividade[];
  paginacao: { pagina: number; limite: number; total: number };
  resumo: { atividadesHoje: number; usuariosHoje: number; cadastrosHoje: number; alteracoesHoje: number };
  atores: { id: string; nome: string; tipo: string | null }[];
};
export type Filtros = { inicio: string; fim: string; ator: string; modulo: string; acao: string };
export function listarHistorico(filtros: Filtros, pagina: number) {
  const query = new URLSearchParams({ pagina: String(pagina) });
  for (const [chave, valor] of Object.entries(filtros)) if (valor) query.set(chave, valor);
  return crmRequest<Historico>("?" + query.toString(), "GET", undefined, "auditoria");
}
