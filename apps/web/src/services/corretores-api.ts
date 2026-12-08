import { getApiBaseUrl } from "./api-url";
import { getCsrfToken, handleUnauthorizedResponse, MissingCsrfTokenError } from "./auth-api";

export interface CorretorApi {
  id: string;
  nome: string;
  whatsapp: string;
  ativo: boolean;
  criadoEm: string;
  leads?: number;
}

async function request(path: string, init: RequestInit = {}): Promise<unknown> {
  const csrf = getCsrfToken();
  if (init.method && init.method !== "GET" && !csrf) throw new MissingCsrfTokenError();
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: "include",
    ...(init.method && init.method !== "GET" ? { headers: { "content-type": "application/json", "x-csrf-token": csrf!, ...init.headers } } : {}),
  });
  if (!response.ok) {
    handleUnauthorizedResponse(response, csrf);
    let message = "Não foi possível concluir a operação.";
    try { const body: unknown = await response.json(); if (typeof body === "object" && body && "message" in body && typeof body.message === "string") message = body.message; } catch { /* resposta sem JSON */ }
    throw new Error(message);
  }
  return response.json();
}

export async function listarCorretoresApi(): Promise<CorretorApi[]> {
  const body = await request("/admin/corretores");
  if (!body || typeof body !== "object" || !("corretores" in body) || !Array.isArray(body.corretores)) throw new Error("Resposta inválida ao carregar corretores.");
  return body.corretores as CorretorApi[];
}

export async function salvarCorretorApi(dados: { nome: string; whatsapp: string }, id?: string, ativo = true): Promise<void> {
  await request(id ? `/admin/corretores/${id}` : "/admin/corretores", {
    method: id ? "PATCH" : "POST",
    body: JSON.stringify(id ? { ...dados, ativo } : dados),
  });
}

export async function solicitarContatoImovel(slug: string, chaveIdempotencia: string): Promise<{ url: string; nomeDestino: string }> {
  const response = await fetch(`${getApiBaseUrl()}/imoveis/${encodeURIComponent(slug)}/contato`, {
    method: "POST",
    credentials: "omit",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chaveIdempotencia }),
  });
  if (!response.ok) throw new Error("Não foi possível direcionar seu contato. Tente novamente.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("url" in data) || typeof data.url !== "string" || !("nomeDestino" in data) || typeof data.nomeDestino !== "string") throw new Error("Resposta inválida ao iniciar contato.");
  return { url: data.url, nomeDestino: data.nomeDestino };
}

export async function solicitarContatoGeral(chaveIdempotencia: string): Promise<{ url: string; nomeDestino: string }> {
  const response = await fetch(`${getApiBaseUrl()}/contato`, {
    method: "POST",
    credentials: "omit",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chaveIdempotencia }),
  });
  if (!response.ok) throw new Error("Não foi possível direcionar seu contato. Tente novamente.");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("url" in data) || typeof data.url !== "string" || !("nomeDestino" in data) || typeof data.nomeDestino !== "string") {
    throw new Error("Resposta inválida ao iniciar contato.");
  }
  return { url: data.url, nomeDestino: data.nomeDestino };
}
