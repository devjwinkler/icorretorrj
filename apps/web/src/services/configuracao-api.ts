import {
  getCsrfToken,
  handleUnauthorizedResponse,
  MissingCsrfTokenError,
} from "./auth-api";
import { getApiBaseUrl } from "./api-url";

const CONFIGURACAO_PATH = "/admin/configuracoes/dados-imobiliaria";

export interface DadosImobiliariaApi {
  nome: string;
  telefone: string;
  whatsapp: string;
  email: string;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
}

export type EnderecoImobiliariaPublicoApi = Pick<
  DadosImobiliariaApi,
  "cep" | "rua" | "numero" | "complemento" | "bairro" | "cidade" | "estado"
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDadosImobiliariaApi(value: unknown): value is DadosImobiliariaApi {
  return (
    isRecord(value) &&
    typeof value.nome === "string" &&
    typeof value.telefone === "string" &&
    typeof value.whatsapp === "string" &&
    typeof value.email === "string" &&
    typeof value.cep === "string" &&
    typeof value.rua === "string" &&
    typeof value.numero === "string" &&
    typeof value.complemento === "string" &&
    typeof value.bairro === "string" &&
    typeof value.cidade === "string" &&
    typeof value.estado === "string"
  );
}

function isEnderecoImobiliariaPublico(
  value: unknown,
): value is EnderecoImobiliariaPublicoApi {
  return (
    isRecord(value) &&
    typeof value.cep === "string" &&
    typeof value.rua === "string" &&
    typeof value.numero === "string" &&
    typeof value.complemento === "string" &&
    typeof value.bairro === "string" &&
    typeof value.cidade === "string" &&
    typeof value.estado === "string"
  );
}

async function obterMensagemErro(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const body: unknown = await response.json();

    if (
      isRecord(body) &&
      typeof body.message === "string"
    ) {
      return body.message;
    }
  } catch {
    // Respostas sem JSON usam a mensagem padrão.
  }

  return fallback;
}

function solicitarDadosImobiliaria(
  method: "GET",
): Promise<DadosImobiliariaApi>;
function solicitarDadosImobiliaria(
  method: "PUT",
  dados: DadosImobiliariaApi,
): Promise<DadosImobiliariaApi>;
async function solicitarDadosImobiliaria(
  method: "GET" | "PUT",
  dados?: DadosImobiliariaApi,
): Promise<DadosImobiliariaApi> {
  const csrfToken = getCsrfToken();
  const init: RequestInit = {
    method,
    credentials: "include",
  };

  if (method === "PUT") {
    if (!csrfToken) {
      throw new MissingCsrfTokenError();
    }

    init.headers = {
      "content-type": "application/json",
      "x-csrf-token": csrfToken,
    };
    init.body = JSON.stringify(dados);
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${CONFIGURACAO_PATH}`, init);
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(
      await obterMensagemErro(
        response,
        method === "GET"
          ? "Não foi possível carregar os dados da imobiliária."
          : "Não foi possível salvar os dados da imobiliária.",
      ),
    );
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!isRecord(body) || !isDadosImobiliariaApi(body.dadosImobiliaria)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.dadosImobiliaria;
}

export function buscarDadosImobiliariaApi(): Promise<DadosImobiliariaApi> {
  return solicitarDadosImobiliaria("GET");
}

export function salvarDadosImobiliariaApi(
  dados: DadosImobiliariaApi,
): Promise<DadosImobiliariaApi> {
  return solicitarDadosImobiliaria("PUT", dados);
}

export async function buscarEnderecoImobiliariaPublicoApi(): Promise<EnderecoImobiliariaPublicoApi> {
  let response: Response;
  try {
    response = await fetch(
      `${getApiBaseUrl()}/configuracoes/dados-imobiliaria/publico`,
      { credentials: "omit" },
    );
  } catch {
    throw new Error("Não foi possível carregar o endereço da imobiliária.");
  }

  if (!response.ok) throw new Error("Não foi possível carregar o endereço da imobiliária.");
  const body: unknown = await response.json();
  if (!isRecord(body) || !isEnderecoImobiliariaPublico(body.endereco)) {
    throw new Error("O servidor retornou o endereço em formato inválido.");
  }
  return body.endereco;
}
