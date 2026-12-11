import { getApiBaseUrl } from "./api-url";

export type PublicImovelFinalidade = "VENDA" | "ALUGUEL";

export interface PublicImovelCategoria {
  nome: string;
  slug: string;
}

export interface PublicImovelFotoPrincipal {
  url: string;
  textoAlternativo: string | null;
}

export interface PublicImovelFoto {
  url: string;
  textoAlternativo: string | null;
  ordem: number;
  principal: boolean;
}

interface PublicImovelBase {
  titulo: string;
  slug: string;
  finalidade: PublicImovelFinalidade;
  precoTotal: string;
  entrada: string | null;
  categoria: PublicImovelCategoria;
  bairro: string | null;
  cidade: string;
  estado: string;
  quartos: number;
  banheiros: number;
  vagas: number;
  areaPrivativa: string | null;
}

export interface PublicImovelListagem extends PublicImovelBase {
  logradouro?: string | null;
  fotoPrincipal: PublicImovelFotoPrincipal | null;
}

export interface PublicImovelDetalhe extends PublicImovelBase {
  descricao: string;
  fotos: PublicImovelFoto[];
}

export interface PublicImoveisPaginacao {
  pagina: number;
  limite: number;
  total: number;
  totalPaginas: number;
}

export interface PublicImoveisListagemResponse {
  imoveis: PublicImovelListagem[];
  paginacao: PublicImoveisPaginacao;
}

export interface ListarImoveisPublicosParams {
  pagina: number;
  limite: number;
  titulo?: string;
  finalidade?: PublicImovelFinalidade;
  cidade?: string;
  estado?: string;
  bairro?: string;
  quartos?: number;
  categoriaId?: string;
}

export interface OpcoesFiltrosImoveisPublicos {
  bairros: string[];
  cidades: string[];
  estados: string[];
  quartos: number[];
  categorias: Array<{ id: string; nome: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function isDecimalString(value: unknown): value is string {
  return typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value);
}

function isFinalidade(value: unknown): value is PublicImovelFinalidade {
  return value === "VENDA" || value === "ALUGUEL";
}

function isCategoria(value: unknown): value is PublicImovelCategoria {
  return (
    isRecord(value) &&
    typeof value.nome === "string" &&
    typeof value.slug === "string"
  );
}

function isFotoPrincipal(value: unknown): value is PublicImovelFotoPrincipal {
  return (
    isRecord(value) &&
    typeof value.url === "string" &&
    isNullableString(value.textoAlternativo)
  );
}

function isFoto(value: unknown): value is PublicImovelFoto {
  return (
    isRecord(value) &&
    typeof value.url === "string" &&
    isNullableString(value.textoAlternativo) &&
    typeof value.ordem === "number" &&
    Number.isInteger(value.ordem) &&
    typeof value.principal === "boolean"
  );
}

function isImovelBase(value: unknown): value is PublicImovelBase {
  return (
    isRecord(value) &&
    typeof value.titulo === "string" &&
    typeof value.slug === "string" &&
    isFinalidade(value.finalidade) &&
    isDecimalString(value.precoTotal) &&
    isNullableString(value.entrada) &&
    isCategoria(value.categoria) &&
    isNullableString(value.bairro) &&
    typeof value.cidade === "string" &&
    typeof value.estado === "string" &&
    typeof value.quartos === "number" &&
    typeof value.banheiros === "number" &&
    typeof value.vagas === "number" &&
    isNullableString(value.areaPrivativa)
  );
}

function isImovelListagem(value: unknown): value is PublicImovelListagem {
  return (
    isImovelBase(value) &&
    isRecord(value) &&
    (value.logradouro === undefined || isNullableString(value.logradouro)) &&
    (value.fotoPrincipal === null || isFotoPrincipal(value.fotoPrincipal))
  );
}

function isImoveisListagemResponse(
  value: unknown,
): value is PublicImoveisListagemResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.imoveis) &&
    value.imoveis.every(isImovelListagem) &&
    isRecord(value.paginacao) &&
    typeof value.paginacao.pagina === "number" &&
    typeof value.paginacao.limite === "number" &&
    typeof value.paginacao.total === "number" &&
    typeof value.paginacao.totalPaginas === "number"
  );
}

function isImovelDetalhe(value: unknown): value is PublicImovelDetalhe {
  return (
    isImovelBase(value) &&
    isRecord(value) &&
    typeof value.descricao === "string" &&
    Array.isArray(value.fotos) &&
    value.fotos.every(isFoto)
  );
}

async function obterMensagemErro(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === "string") {
      return body.message;
    }
  } catch {
    // Respostas sem JSON usam a mensagem segura abaixo.
  }

  return `Não foi possível consultar os imóveis (HTTP ${response.status}).`;
}

async function buscarJson(path: string): Promise<unknown> {
  const apiBaseUrl = getApiBaseUrl().replace(/\/+$/, "");
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, { credentials: "omit" });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  if (!response.ok) {
    throw new Error(await obterMensagemErro(response));
  }

  try {
    return await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }
}

export async function listarImoveisPublicos(
  filters: ListarImoveisPublicosParams,
): Promise<PublicImoveisListagemResponse> {
  const query = new URLSearchParams({
    pagina: String(filters.pagina),
    limite: String(filters.limite),
  });

  if (filters.titulo) query.set("titulo", filters.titulo);
  if (filters.finalidade) query.set("finalidade", filters.finalidade);
  if (filters.cidade) query.set("cidade", filters.cidade);
  if (filters.estado) query.set("estado", filters.estado);
  if (filters.bairro) query.set("bairro", filters.bairro);
  if (filters.quartos !== undefined) query.set("quartos", String(filters.quartos));
  if (filters.categoriaId) query.set("categoriaId", filters.categoriaId);

  const body = await buscarJson(`/imoveis?${query}`);
  if (!isImoveisListagemResponse(body)) {
    throw new Error("O servidor retornou uma lista de imóveis inválida.");
  }

  return body;
}

export async function listarOpcoesFiltrosImoveisPublicos(): Promise<OpcoesFiltrosImoveisPublicos> {
  const body = await buscarJson("/imoveis/opcoes-filtro");
  if (
    !isRecord(body) ||
    !Array.isArray(body.bairros) || !body.bairros.every((item) => typeof item === "string") ||
    !Array.isArray(body.cidades) || !body.cidades.every((item) => typeof item === "string") ||
    !Array.isArray(body.estados) || !body.estados.every((item) => typeof item === "string") ||
    !Array.isArray(body.quartos) || !body.quartos.every((item) => typeof item === "number") ||
    !Array.isArray(body.categorias) || !body.categorias.every((item) =>
      isRecord(item) && typeof item.id === "string" && typeof item.nome === "string"
    )
  ) {
    throw new Error("O servidor retornou opções de filtro inválidas.");
  }
  return {
    bairros: body.bairros as string[],
    cidades: body.cidades as string[],
    estados: body.estados as string[],
    quartos: body.quartos as number[],
    categorias: body.categorias as Array<{ id: string; nome: string }>,
  };
}

export async function buscarImovelPublico(
  slug: string,
): Promise<PublicImovelDetalhe> {
  const body = await buscarJson(`/imoveis/${encodeURIComponent(slug)}`);

  if (!isRecord(body) || !isImovelDetalhe(body.imovel)) {
    throw new Error("O servidor retornou os detalhes do imóvel em formato inválido.");
  }

  return body.imovel;
}
