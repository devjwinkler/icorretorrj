import { getApiBaseUrl } from "./api-url";
import { getCsrfToken, handleUnauthorizedResponse, MissingCsrfTokenError } from "./auth-api";

export interface DadosPlano {
  impressao: Pick<CamposImpressao, "titulo" | "expressao" | "imobiliaria" | "valorExtenso"> & {
    ultimoValorExtenso?: string;
  };
  comprador: string;
  cpf: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  valorTotal: string;
  valorMensal: string;
  primeiroVencimento: string;
}

export interface ResumoPlano {
  id: string;
  comprador: string;
  valorTotal: string;
  cidade: string | null;
  uf: string | null;
  tituloImovel: string | null;
}

export interface Plano extends ResumoPlano {
  cpf: string | null;
  rua: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  enderecoImovel: string | null;
  nomeArquivoPdf: string;
}

export interface Parcela {
  id: string;
  numero: number;
  vencimento: string;
  valor: string;
  paga: boolean;
  status: "aberta" | "vencida" | "paga";
}

async function requisitar<T>(caminho: string, metodo = "GET", dados?: unknown): Promise<T> {
  const csrf = getCsrfToken();
  const headers = new Headers();
  if (metodo !== "GET") {
    if (!csrf) throw new MissingCsrfTokenError();
    headers.set("Content-Type", "application/json");
    headers.set("x-csrf-token", csrf);
  }
  const resposta = await fetch(getApiBaseUrl() + "/admin/planos-parcelas" + caminho, {
    method: metodo, headers, credentials: "include", body: JSON.stringify(dados),
  });
  if (!resposta.ok) {
    handleUnauthorizedResponse(resposta, csrf);
    const erro = await resposta.json().catch(() => null);
    throw new Error(erro?.message || "Não foi possível concluir a operação.");
  }
  if (resposta.status === 204) return undefined as T;
  return resposta.json();
}

export const listarPlanos = () => requisitar<{ planos: ResumoPlano[] }>("");
export const criarPlano = (dados: DadosPlano) => requisitar<{ plano: Plano }>("", "POST", dados);
export const buscarPlano = (id: string) => requisitar<{ plano: Plano & { parcelas: Parcela[] } }>(`/${id}`);
export const alterarPagamento = (id: string, parcelaId: string, paga: boolean) =>
  requisitar<{ parcela: Parcela }>(`/${id}/parcelas/${parcelaId}`, "PATCH", { paga });

export const salvarNomeArquivo = (id: string, nomeArquivoPdf: string) =>
  requisitar<{ nomeArquivoPdf: string }>(`/${id}/arquivo-pdf`, "PATCH", { nomeArquivoPdf });
export const excluirPlano = (id: string) => requisitar<void>(`/${id}`, "DELETE");

export interface CamposImpressao {
  expressao: string;
  valorExtenso: string;
  nomeArquivoPdf: string;
  titulo: string;
  imobiliaria: string;
  comprador: string;
  cpf: string;
  endereco: string;
  cidade: string;
  numero: number;
  valor: string;
  vencimento: string;
}

export interface ImpressaoParcela {
  campos: CamposImpressao;
  status: Parcela["status"];
}

export const buscarImpressao = (plano: string, parcela: string) =>
  requisitar<ImpressaoParcela>(`/${plano}/parcelas/${parcela}/impressao`);
export const salvarImpressao = (plano: string, parcela: string, campos: CamposImpressao) =>
  requisitar<ImpressaoParcela>(`/${plano}/parcelas/${parcela}/impressao`, "PUT", campos);
