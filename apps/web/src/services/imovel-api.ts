import {
  getCsrfToken,
  handleUnauthorizedResponse,
  MissingCsrfTokenError,
} from "./auth-api";
import { getApiBaseUrl } from "./api-url";

export interface CategoriaApi {
  id: string;
  nome: string;
  slug: string;
  ativa: boolean;
}

export interface ImovelCriadoApi {
  id: string;
  titulo: string;
  slug: string;
  descricao: string;
  finalidade: "VENDA" | "ALUGUEL";
  precoTotal: string;
  entrada: string | null;
  categoria: CategoriaApi;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string;
  estado: string;
  quartos: number;
  banheiros: number;
  vagas: number;
  areaPrivativa: string | null;
  publicado: boolean;
  publicadoEm: string | null;
  criadoEm: string;
  fotos: Array<{
    id: string;
    url: string;
    ordem: number;
    principal: boolean;
  }>;
}

export interface ImovelFotoPrincipalApi {
  id: string;
  url: string;
  ordem: number;
  principal: true;
}

export interface ImovelListagemApi {
  id: string;
  titulo: string;
  slug: string;
  descricao: string;
  finalidade: "VENDA" | "ALUGUEL";
  precoTotal: string;
  entrada: string | null;
  categoria: {
    id: string;
    nome: string;
    slug: string;
  };
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string;
  estado: string;
  cep: string | null;
  quartos: number;
  banheiros: number;
  vagas: number;
  areaPrivativa: string | null;
  fotoPrincipal: ImovelFotoPrincipalApi | null;
  publicado: boolean;
  publicadoEm: string | null;
  criadoEm: string;
}

export interface ImoveisPaginacaoApi {
  pagina: number;
  limite: number;
  total: number;
  totalPaginas: number;
}

export interface ImoveisListagemApiResponse {
  imoveis: ImovelListagemApi[];
  paginacao: ImoveisPaginacaoApi;
}

export interface ListarImoveisApiParams {
  pagina: number;
  limite: number;
  titulo?: string;
  categoriaId?: string;
  finalidade?: "VENDA" | "ALUGUEL";
  publicado?: boolean;
  cidade?: string;
  estado?: string;
  bairro?: string;
  quartos?: number;
}

export interface OpcoesFiltrosImoveisApi {
  bairros: string[];
  cidades: string[];
  estados: string[];
  quartos: number[];
  categorias: Array<{ id: string; nome: string }>;
}

export interface CriarImovelApiInput {
  dados: Record<string, unknown>;
  fotos: readonly File[];
  fotoPrincipal: number;
}

export interface AtualizarImovelApiInput {
  dados: Record<string, unknown>;
}

export interface ExcluirImovelApiResult {
  status: 202 | 204;
  message?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCategoriaApi(value: unknown): value is CategoriaApi {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.nome === "string" &&
    typeof value.slug === "string" &&
    typeof value.ativa === "boolean"
  );
}

function isCategoriaApiResponse(value: unknown): value is { categoria: CategoriaApi } {
  return isRecord(value) && isCategoriaApi(value.categoria);
}

function isCategoriasApiResponse(value: unknown): value is { categorias: CategoriaApi[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.categorias) &&
    value.categorias.every(isCategoriaApi)
  );
}

function isImovelFotoPrincipalApi(value: unknown): value is ImovelFotoPrincipalApi {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.url === "string" &&
    typeof value.ordem === "number" &&
    value.principal === true
  );
}

function isImovelListagemApi(value: unknown): value is ImovelListagemApi {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.titulo === "string" &&
    typeof value.slug === "string" &&
    typeof value.descricao === "string" &&
    (value.finalidade === "VENDA" || value.finalidade === "ALUGUEL") &&
    typeof value.precoTotal === "string" &&
    (typeof value.entrada === "string" || value.entrada === null) &&
    isRecord(value.categoria) &&
    typeof value.categoria.id === "string" &&
    typeof value.categoria.nome === "string" &&
    typeof value.categoria.slug === "string" &&
    (typeof value.logradouro === "string" || value.logradouro === null) &&
    (typeof value.numero === "string" || value.numero === null) &&
    (typeof value.complemento === "string" || value.complemento === null) &&
    (typeof value.bairro === "string" || value.bairro === null) &&
    typeof value.cidade === "string" &&
    typeof value.estado === "string" &&
    (typeof value.cep === "string" || value.cep === null) &&
    typeof value.quartos === "number" &&
    typeof value.banheiros === "number" &&
    typeof value.vagas === "number" &&
    (typeof value.areaPrivativa === "string" || value.areaPrivativa === null) &&
    (value.fotoPrincipal === null || isImovelFotoPrincipalApi(value.fotoPrincipal)) &&
    typeof value.publicado === "boolean" &&
    (typeof value.publicadoEm === "string" || value.publicadoEm === null) &&
    typeof value.criadoEm === "string"
  );
}

function isImoveisListagemApiResponse(value: unknown): value is ImoveisListagemApiResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.imoveis) &&
    value.imoveis.every(isImovelListagemApi) &&
    isRecord(value.paginacao) &&
    typeof value.paginacao.pagina === "number" &&
    typeof value.paginacao.limite === "number" &&
    typeof value.paginacao.total === "number" &&
    typeof value.paginacao.totalPaginas === "number"
  );
}

async function obterErro(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "message" in body &&
      typeof body.message === "string"
    ) {
      return body.message;
    }
  } catch {
    // A resposta pode não conter JSON; usa-se a mensagem segura abaixo.
  }

  return fallback;
}

export async function listarCategoriasApi(ativa?: boolean): Promise<CategoriaApi[]> {
  const csrfToken = getCsrfToken();
  const query = ativa === undefined ? "" : `?ativa=${ativa}`;
  const apiBaseUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}/admin/categorias${query}`, {
      credentials: "include",
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível carregar as categorias."));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!isCategoriasApiResponse(body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.categorias;
}

export async function listarCategoriasAtivas(): Promise<CategoriaApi[]> {
  return listarCategoriasApi(true);
}

async function salvarCategoriaApi(
  path: string,
  method: "POST" | "PATCH",
  nome: string,
  fallback: string,
): Promise<CategoriaApi> {
  const csrfToken = getCsrfToken();

  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      method,
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ nome }),
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, fallback));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!isCategoriaApiResponse(body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.categoria;
}

export async function criarCategoriaApi(nome: string): Promise<CategoriaApi> {
  return salvarCategoriaApi(
    "/admin/categorias",
    "POST",
    nome,
    "Não foi possível cadastrar a categoria.",
  );
}

export async function atualizarCategoriaApi(
  id: string,
  nome: string,
): Promise<CategoriaApi> {
  return salvarCategoriaApi(
    `/admin/categorias/${encodeURIComponent(id)}`,
    "PATCH",
    nome,
    "Não foi possível atualizar a categoria.",
  );
}

async function alterarStatusCategoriaApi(
  id: string,
  acao: "ativar" | "desativar",
): Promise<CategoriaApi> {
  const csrfToken = getCsrfToken();

  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(
      `${apiBaseUrl}/admin/categorias/${encodeURIComponent(id)}/${acao}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: { "x-csrf-token": csrfToken },
      },
    );
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(
      await obterErro(
        response,
        acao === "ativar"
          ? "Não foi possível ativar a categoria."
          : "Não foi possível desativar a categoria.",
      ),
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!isCategoriaApiResponse(body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.categoria;
}

export function ativarCategoriaApi(id: string): Promise<CategoriaApi> {
  return alterarStatusCategoriaApi(id, "ativar");
}

export function desativarCategoriaApi(id: string): Promise<CategoriaApi> {
  return alterarStatusCategoriaApi(id, "desativar");
}

export async function listarImoveisApi(
  filters: ListarImoveisApiParams,
): Promise<ImoveisListagemApiResponse> {
  const csrfToken = getCsrfToken();
  const query = new URLSearchParams({
    pagina: String(filters.pagina),
    limite: String(filters.limite),
  });

  if (filters.titulo) query.set("titulo", filters.titulo);
  if (filters.categoriaId) query.set("categoriaId", filters.categoriaId);
  if (filters.finalidade) query.set("finalidade", filters.finalidade);
  if (filters.publicado !== undefined) query.set("publicado", String(filters.publicado));
  if (filters.cidade) query.set("cidade", filters.cidade);
  if (filters.estado) query.set("estado", filters.estado);
  if (filters.bairro) query.set("bairro", filters.bairro);
  if (filters.quartos !== undefined) query.set("quartos", String(filters.quartos));

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/admin/imoveis?${query}`, {
      credentials: "include",
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível carregar os imóveis."));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!isImoveisListagemApiResponse(body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body;
}

function isOpcoesFiltrosImoveisApi(value: unknown): value is OpcoesFiltrosImoveisApi {
  return (
    isRecord(value) &&
    Array.isArray(value.bairros) && value.bairros.every((item) => typeof item === "string") &&
    Array.isArray(value.cidades) && value.cidades.every((item) => typeof item === "string") &&
    Array.isArray(value.estados) && value.estados.every((item) => typeof item === "string") &&
    Array.isArray(value.quartos) && value.quartos.every((item) => typeof item === "number") &&
    Array.isArray(value.categorias) && value.categorias.every((item) =>
      isRecord(item) && typeof item.id === "string" && typeof item.nome === "string"
    )
  );
}

export async function listarOpcoesFiltrosImoveisApi(): Promise<OpcoesFiltrosImoveisApi> {
  const csrfToken = getCsrfToken();
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/admin/imoveis/opcoes-filtro`, {
      credentials: "include",
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível carregar as opções de filtro."));
  }

  const body: unknown = await response.json();
  if (!isOpcoesFiltrosImoveisApi(body)) {
    throw new Error("O servidor retornou opções de filtro inválidas.");
  }
  return body;
}

export async function enviarNovoImovel({
  dados,
  fotos,
  fotoPrincipal,
}: CriarImovelApiInput): Promise<ImovelCriadoApi> {
  const csrfToken = getCsrfToken();

  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const formData = new FormData();
  formData.append("imovel", JSON.stringify(dados));
  formData.append("fotoPrincipal", String(fotoPrincipal));
  fotos.forEach((foto) => formData.append("fotos", foto));

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/admin/imoveis`, {
      method: "POST",
      credentials: "include",
      headers: { "x-csrf-token": csrfToken },
      body: formData,
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível cadastrar o imóvel."));
  }

  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("imovel" in body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.imovel as ImovelCriadoApi;
}

export async function buscarImovelApi(
  id: string,
): Promise<ImovelCriadoApi> {
  const csrfToken = getCsrfToken();
  const apiBaseUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}/admin/imoveis/${encodeURIComponent(id)}`, {
      credentials: "include",
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível carregar o imóvel."));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!body || typeof body !== "object" || !("imovel" in body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.imovel as ImovelCriadoApi;
}

export async function atualizarImovelApi(
  id: string,
  { dados }: AtualizarImovelApiInput,
): Promise<ImovelCriadoApi> {
  const csrfToken = getCsrfToken();

  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/admin/imoveis/${encodeURIComponent(id)}`, {
      method: "PUT",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify(dados),
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível atualizar o imóvel."));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!body || typeof body !== "object" || !("imovel" in body)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return body.imovel as ImovelCriadoApi;
}

export async function excluirImovelApi(
  id: string,
): Promise<ExcluirImovelApiResult> {
  const csrfToken = getCsrfToken();

  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/admin/imoveis/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include",
      headers: {
        "x-csrf-token": csrfToken,
      },
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    handleUnauthorizedResponse(response, csrfToken);
    throw new Error(await obterErro(response, "Não foi possível excluir o imóvel."));
  }

  if (response.status === 204) {
    return { status: 204 };
  }

  if (response.status === 202) {
    try {
      const body: unknown = await response.json();
      if (
        isRecord(body) &&
        typeof body.message === "string"
      ) {
        return { status: 202, message: body.message };
      }
    } catch {
      return { status: 202 };
    }
  }

  throw new Error("O servidor retornou uma resposta inválida.");
}
