import { getApiBaseUrl } from "./api-url";
import { getCsrfToken, handleUnauthorizedResponse, MissingCsrfTokenError } from "./auth-api";

export interface DadosPlano {
  comprador: string;
  imovelId: string;
  valorTotal: string;
  valorMensal: string;
  primeiroVencimento: string;
}

export interface Plano extends Omit<DadosPlano, "imovelId"> {
  id: string;
  imovelId: string | null;
  tituloImovel: string;
  enderecoImovel: string;
}

export interface Parcela {
  id: string;
  numero: number;
  vencimento: string;
  valor: string;
  paga: boolean;
  status: "aberta" | "vencida" | "paga";
}

interface ImovelOpcao {
  id: string;
  titulo: string;
  logradouro: string | null;
  numero: string | null;
  cidade: string;
  estado: string;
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
  return resposta.json();
}

export const listarPlanos = () => requisitar<{ planos: Plano[] }>("");
export const listarImoveis = () => requisitar<{ imoveis: ImovelOpcao[] }>("/imoveis");
export const criarPlano = (dados: DadosPlano) => requisitar<{ plano: Plano }>("", "POST", dados);
export const buscarPlano = (id: string) => requisitar<{ plano: Plano & { parcelas: Parcela[] } }>(`/${id}`);
export const alterarPagamento = (id: string, parcelaId: string, paga: boolean) =>
  requisitar<{ parcela: Parcela }>(`/${id}/parcelas/${parcelaId}`, "PATCH", { paga });
