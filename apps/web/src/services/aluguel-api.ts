import { getApiBaseUrl } from "./api-url";
import { getCsrfToken, handleUnauthorizedResponse, MissingCsrfTokenError } from "./auth-api";

export type TipoPessoa = "proprietarios" | "inquilinos";
export type PessoaDados = { nome: string; cpf: string; whatsapp: string; email: string | null };
export type Pessoa = PessoaDados & { id: string };
export type Taxa = "FIXA" | "PERCENTUAL";
export type Condicoes = {
  valorAluguel: string; tipoTaxaLocacao: Taxa; taxaLocacao: string;
  tipoTaxaAdministracao: Taxa; taxaAdministracao: string; multaPercentual: string;
  toleranciaDias: number; tipoTolerancia: "UTEIS" | "CORRIDOS"; multaImobiliariaPercentual: string;
};
export type ContratoDados = Condicoes & {
  proprietarioId: string; inquilinoId: string; rua: string; numero: string; complemento: string | null;
  bairro: string; cidade: string; uf: string; inicio: string; termino: string; primeiroVencimento: string; feriados: string[];
};
export type ContratoCriacao = Omit<ContratoDados,"proprietarioId"|"inquilinoId"> & ({proprietarioId:string;proprietario?:never}|{proprietario:PessoaDados;proprietarioId?:never}) & ({inquilinoId:string;inquilino?:never}|{inquilino:PessoaDados;inquilinoId?:never});
export type Contrato = ContratoDados & { id: string; proprietario: Pick<Pessoa, "id" | "nome">; inquilino: Pick<Pessoa, "id" | "nome"> };
export type Mensalidade = {
  id: string; numero: number; vencimento: string; valorAluguel: string; tipoTaxa: "LOCACAO" | "ADMIN";
  valorTaxa: string; multaAtual: string; total: string; imobiliaria: string; repasse: string;
  pagaEm: string | null; repassadaEm: string | null; limiteTolerancia: string;
  situacao: "CANCELADA" | "PAGA" | "VENCIDA" | "EM_ABERTO";
  situacaoRepasse: "NAO_DISPONIVEL" | "DISPENSADO" | "REPASSADO" | "PENDENTE";
  contrato: Pick<Contrato, "id" | "proprietario" | "inquilino" | "rua" | "numero" | "complemento" | "bairro" | "cidade" | "uf">;
};
type Lista<T> = { registros: T[]; paginacao: { pagina: number; limite: number; total: number } };
export type Financeiro = Lista<Mensalidade> & { resumo: { situacoes: Record<"EM_ABERTO"|"VENCIDA"|"PAGA",{quantidade:number;valor:string}>; emAberto: string; recebido: string; receita: string; repassePendente: string; repasseRealizado: string } };

async function requisitar<T>(caminho: string, method = "GET", dados?: unknown): Promise<T> {
  const csrf = getCsrfToken();
  const headers = new Headers();
  if (method !== "GET") {
    if (!csrf) throw new MissingCsrfTokenError();
    headers.set("x-csrf-token", csrf);
    if (dados !== undefined) headers.set("Content-Type", "application/json");
  }
  const res = await fetch(getApiBaseUrl() + "/admin/alugueis" + caminho, { method, headers, credentials: "include", body: JSON.stringify(dados) });
  if (!res.ok) {
    handleUnauthorizedResponse(res, csrf);
    const falha = await res.json().catch(() => null);
    throw new Error(falha?.campos?.map((v: { campo: string; mensagem: string }) => v.campo + ": " + v.mensagem).join("; ") || falha?.message || "Não foi possível concluir a operação.");
  }
  return res.json();
}

async function listarTodos<T>(caminho: string) {
  const registros: T[] = [];
  for (let pagina = 1; ; pagina++) {
    const lista = await requisitar<Lista<T>>(`${caminho}?pagina=${pagina}&limite=100`);
    registros.push(...lista.registros);
    if (registros.length >= lista.paginacao.total || lista.registros.length === 0) return registros;
  }
}
export const listarPessoas = (tipo: TipoPessoa) => listarTodos<Pessoa>("/" + tipo);
export const salvarPessoa = (tipo: TipoPessoa, dados: PessoaDados, id?: string) => requisitar<Pessoa>("/" + tipo + (id ? "/" + id : ""), id ? "PUT" : "POST", dados);
export const listarContratos = () => listarTodos<Contrato>("/contratos");
export const criarContrato = (d: ContratoCriacao) => requisitar<Contrato>("/contratos", "POST", d);
export const atualizarFeriados = (id: string, feriados: string[]) => requisitar<Contrato>(`/contratos/${id}/feriados`, "PUT", { feriados });
export const reajustarContrato = (id: string, d: Condicoes & { vigencia: string }) => requisitar(`/contratos/${id}/reajuste`, "POST", d);
export const encerrarContrato = (id: string, termino: string) => requisitar(`/contratos/${id}/encerramento`, "POST", { termino });
export const listarMensalidades = (mes: string, pagina: number, contratoId: string, situacao = "") => requisitar<Financeiro>("/mensalidades?" + new URLSearchParams({ mes, pagina: String(pagina), ...(contratoId ? { contratoId } : {}), ...(situacao ? {situacao} : {}) }));
export const pagamento = (id: string, dados?: { dataPagamento: string; multaCobrada?: string }) => requisitar<Mensalidade>(`/mensalidades/${id}/pagamento`, dados ? "POST" : "DELETE", dados);
export const repasse = (id: string, dataRepasse?: string) => requisitar<Mensalidade>(`/mensalidades/${id}/repasse`, dataRepasse ? "POST" : "DELETE", dataRepasse ? { dataRepasse } : undefined);
