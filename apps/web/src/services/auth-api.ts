import { getApiBaseUrl } from "./api-url";

export const CSRF_TOKEN_STORAGE_KEY = "icorretor.csrfToken";

type SessionExpiredListener = () => void;

interface SessionRevalidation {
  csrfToken: string | null;
  sessionExpired: boolean;
}

const sessionExpiredListeners = new Set<SessionExpiredListener>();
let sessionExpirationNotified = false;
let sessionRevalidation: Promise<SessionRevalidation> | null = null;

export interface AuthenticatedAdmin {
  id: string;
  nome: string;
  email: string;
  corretorId?: string;
  permissoes?: string[];
}

export class AuthenticationError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "AuthenticationError";
  }
}

export class MissingCsrfTokenError extends Error {
  constructor() {
    super(
      "Esta aba não possui o token de segurança da sessão. Faça login novamente nesta aba para continuar.",
    );
    this.name = "MissingCsrfTokenError";
  }
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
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

async function request(url: string, init?: RequestInit): Promise<Response> {
  const apiBaseUrl = getApiBaseUrl();

  try {
    return await fetch(`${apiBaseUrl}${url}`, {
      credentials: "include",
      ...init,
    });
  } catch {
    throw new AuthenticationError(
      "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.",
    );
  }
}

export function getCsrfToken(): string | null {
  return sessionStorage.getItem(CSRF_TOKEN_STORAGE_KEY);
}

export function clearAuthenticationStorage(): void {
  sessionStorage.removeItem(CSRF_TOKEN_STORAGE_KEY);
}

function notifySessionExpired(): void {
  if (sessionExpirationNotified) {
    return;
  }

  sessionExpirationNotified = true;
  clearAuthenticationStorage();
  sessionExpiredListeners.forEach((listener) => listener());
}

function revalidateCurrentSession(): Promise<SessionRevalidation> {
  if (!sessionRevalidation) {
    const csrfToken = getCsrfToken();
    sessionRevalidation = getAuthenticatedAdmin({ clearCsrfTokenOnUnauthorized: false })
      .then((admin) => ({ csrfToken, sessionExpired: admin === null }))
      .catch(() => ({ csrfToken, sessionExpired: false }))
      .finally(() => {
        sessionRevalidation = null;
      });
  }

  return sessionRevalidation;
}

async function revalidateAndNotifySessionExpired(): Promise<boolean> {
  const revalidation = await revalidateCurrentSession();

  if (
    !revalidation.sessionExpired ||
    getCsrfToken() !== revalidation.csrfToken
  ) {
    return false;
  }

  notifySessionExpired();
  return true;
}

export function subscribeToSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

export function handleUnauthorizedResponse(
  response: Response,
  _requestCsrfToken: string | null,
): boolean {
  if (response.status !== 401) {
    return false;
  }

  void revalidateAndNotifySessionExpired();
  return true;
}

export async function login(email: string, senha: string): Promise<AuthenticatedAdmin> {
  const response = await request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha }),
  });

  if (!response.ok) {
    throw new AuthenticationError(
      await getErrorMessage(response, "Não foi possível entrar. Tente novamente."),
      response.status,
    );
  }

  const body: unknown = await response.json();
  if (
    !body ||
    typeof body !== "object" ||
    !("admin" in body) ||
    !("csrfToken" in body) ||
    typeof body.csrfToken !== "string" ||
    !isAuthenticatedAdmin(body.admin)
  ) {
    throw new AuthenticationError("O servidor retornou uma resposta inválida.");
  }

  sessionStorage.setItem(CSRF_TOKEN_STORAGE_KEY, body.csrfToken);
  sessionExpirationNotified = false;
  return body.admin;
}

export async function getAuthenticatedAdmin(
  options: { clearCsrfTokenOnUnauthorized?: boolean } = {},
): Promise<AuthenticatedAdmin | null> {
  const csrfToken = getCsrfToken();
  const response = await request("/auth/me");

  if (response.status === 401) {
    if (
      options.clearCsrfTokenOnUnauthorized !== false &&
      getCsrfToken() === csrfToken
    ) {
      clearAuthenticationStorage();
    }

    return null;
  }

  if (!response.ok) {
    throw new AuthenticationError(
      await getErrorMessage(response, "Não foi possível verificar sua sessão."),
      response.status,
    );
  }

  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("admin" in body) || !isAuthenticatedAdmin(body.admin)) {
    throw new AuthenticationError("O servidor retornou uma resposta inválida.");
  }

  sessionExpirationNotified = false;
  return body.admin;
}

export async function logout(): Promise<void> {
  const csrfToken = getCsrfToken();
  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const response = await request("/auth/logout", {
    method: "POST",
    headers: { "x-csrf-token": csrfToken },
  });

  if (response.status === 401 && (await revalidateAndNotifySessionExpired())) {
    return;
  }

  if (!response.ok) {
    throw new AuthenticationError(
      await getErrorMessage(response, "Não foi possível sair. Tente novamente."),
      response.status,
    );
  }

  clearAuthenticationStorage();
}

function isAuthenticatedAdmin(value: unknown): value is AuthenticatedAdmin {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "nome" in value &&
    "email" in value &&
    typeof value.id === "string" &&
    typeof value.nome === "string" &&
    typeof value.email === "string"
  );
}

export function temPermissao(conta:AuthenticatedAdmin,permissao:string):boolean {
  return !conta.corretorId || !!conta.permissoes?.includes(permissao);
}
export function podeAcessar(conta:AuthenticatedAdmin,secao:string):boolean {
  if(!conta.corretorId || secao==="dashboard")return true;
  if(secao==="agenda")return temPermissao(conta,"crm")&&temPermissao(conta,"agenda");
  return ["imoveis","crm","financeiro","parcelas","alugueis"].includes(secao)&&temPermissao(conta,secao);
}
