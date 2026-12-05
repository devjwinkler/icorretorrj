import {
  getCsrfToken,
  handleUnauthorizedResponse,
  MissingCsrfTokenError,
} from "./auth-api";
import { getApiBaseUrl } from "./api-url";

const LOGOTIPO_PATH = "/configuracoes/logotipo";
const ADMIN_LOGOTIPO_PATH = "/admin/configuracoes/logotipo";
const MIN_DIMENSION = 32;
const MAX_DIMENSION = 1_024;

export interface LogotipoMetadadosApi {
  url: string;
  format: "webp";
  width: number;
  height: number;
}

export type LogotipoApiErrorKind = "network" | "http" | "invalid-response";

export class LogotipoApiError extends Error {
  constructor(
    message: string,
    readonly kind: LogotipoApiErrorKind,
    readonly status?: number,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "LogotipoApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPublicLogoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

function isDimension(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_DIMENSION &&
    value <= MAX_DIMENSION
  );
}

function isLogotipoMetadadosApi(
  value: unknown,
): value is LogotipoMetadadosApi {
  return (
    isRecord(value) &&
    typeof value.url === "string" &&
    isPublicLogoUrl(value.url) &&
    value.format === "webp" &&
    isDimension(value.width) &&
    isDimension(value.height)
  );
}

async function obterMensagemErro(response: Response): Promise<{
  message: string;
  cause?: unknown;
}> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === "string") {
      return { message: body.message };
    }
  } catch (cause) {
    return {
      message: `Não foi possível carregar o logotipo (HTTP ${response.status}).`,
      cause,
    };
  }

  return {
    message: `Não foi possível carregar o logotipo (HTTP ${response.status}).`,
  };
}

async function lerRespostaLogotipo(
  response: Response,
  authenticatedRequest = false,
  requestCsrfToken: string | null = null,
): Promise<LogotipoMetadadosApi | null> {
  if (!response.ok) {
    if (authenticatedRequest) {
      handleUnauthorizedResponse(response, requestCsrfToken);
    }

    const error = await obterMensagemErro(response);
    throw new LogotipoApiError(
      error.message,
      "http",
      response.status,
      error.cause,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (cause) {
    throw new LogotipoApiError(
      "O servidor retornou uma resposta inválida para o logotipo.",
      "invalid-response",
      undefined,
      cause,
    );
  }

  if (!isRecord(body) || !("logotipo" in body)) {
    throw new LogotipoApiError(
      "O servidor retornou uma resposta inválida para o logotipo.",
      "invalid-response",
    );
  }

  if (body.logotipo === null) {
    return null;
  }

  if (!isLogotipoMetadadosApi(body.logotipo)) {
    throw new LogotipoApiError(
      "O servidor retornou uma resposta inválida para o logotipo.",
      "invalid-response",
    );
  }

  return {
    url: body.logotipo.url,
    format: body.logotipo.format,
    width: body.logotipo.width,
    height: body.logotipo.height,
  };
}

async function requestLogotipoAdmin(
  method: "GET" | "PUT" | "DELETE",
  formData?: FormData,
): Promise<LogotipoMetadadosApi | null> {
  const csrfToken = getCsrfToken();
  const init: RequestInit = {
    method,
    credentials: "include",
  };

  if (method !== "GET") {
    if (!csrfToken) {
      throw new MissingCsrfTokenError();
    }

    init.headers = { "x-csrf-token": csrfToken };
    if (method === "PUT") {
      if (!formData) {
        throw new Error("Os dados do arquivo do logotipo não foram fornecidos.");
      }

      init.body = formData;
    }
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${ADMIN_LOGOTIPO_PATH}`, init);
  } catch (cause) {
    throw new LogotipoApiError(
      "Não foi possível conectar ao servidor ao carregar o logotipo.",
      "network",
      undefined,
      cause,
    );
  }

  return lerRespostaLogotipo(response, true, csrfToken);
}

export async function buscarLogotipoApi(): Promise<LogotipoMetadadosApi | null> {
  const apiBaseUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${LOGOTIPO_PATH}`, {
      credentials: "omit",
    });
  } catch (cause) {
    throw new LogotipoApiError(
      "Não foi possível conectar ao servidor ao carregar o logotipo.",
      "network",
      undefined,
      cause,
    );
  }

  return lerRespostaLogotipo(response);
}

export function buscarLogotipoAdminApi(): Promise<LogotipoMetadadosApi | null> {
  return requestLogotipoAdmin("GET");
}

export async function salvarLogotipoAdminApi(
  arquivo: File,
): Promise<LogotipoMetadadosApi> {
  const formData = new FormData();
  formData.append("logotipo", arquivo);

  const logotipo = await requestLogotipoAdmin("PUT", formData);
  if (!logotipo) {
    throw new LogotipoApiError(
      "O servidor não retornou os metadados do logotipo salvo.",
      "invalid-response",
    );
  }

  return logotipo;
}

export async function removerLogotipoAdminApi(): Promise<null> {
  const logotipo = await requestLogotipoAdmin("DELETE");
  if (logotipo !== null) {
    throw new LogotipoApiError(
      "O servidor retornou dados inesperados ao remover o logotipo.",
      "invalid-response",
    );
  }

  return null;
}
