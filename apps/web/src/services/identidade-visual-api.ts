import {
  getCsrfToken,
  handleUnauthorizedResponse,
  MissingCsrfTokenError,
} from "./auth-api";
import {
  aplicarIdentidadeVisual,
  type IdentidadeVisual,
} from "./identidade-visual-theme";
import { getApiBaseUrl } from "./api-url";

const IDENTIDADE_VISUAL_PATH = "/admin/configuracoes/identidade-visual";
const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIdentidadeVisual(value: unknown): value is IdentidadeVisual {
  return (
    isRecord(value) &&
    typeof value.primaryColor === "string" &&
    COLOR_PATTERN.test(value.primaryColor) &&
    typeof value.secondaryColor === "string" &&
    COLOR_PATTERN.test(value.secondaryColor) &&
    typeof value.highlightColor === "string" &&
    COLOR_PATTERN.test(value.highlightColor)
  );
}

async function obterMensagemErro(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const body: unknown = await response.json();

    if (isRecord(body) && typeof body.message === "string") {
      return body.message;
    }
  } catch {
    // Respostas sem JSON usam a mensagem padrão.
  }

  return fallback;
}

async function obterIdentidadeVisualResponse(
  response: Response,
  requestCsrfToken: string | null,
  fallback: string,
): Promise<IdentidadeVisual> {
  if (!response.ok) {
    handleUnauthorizedResponse(response, requestCsrfToken);
    throw new Error(await obterMensagemErro(response, fallback));
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!isRecord(body) || !isIdentidadeVisual(body.identidadeVisual)) {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  return {
    primaryColor: body.identidadeVisual.primaryColor.toUpperCase(),
    secondaryColor: body.identidadeVisual.secondaryColor.toUpperCase(),
    highlightColor: body.identidadeVisual.highlightColor.toUpperCase(),
  };
}

export async function buscarIdentidadeVisualApi(): Promise<IdentidadeVisual> {
  const csrfToken = getCsrfToken();
  const apiBaseUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${IDENTIDADE_VISUAL_PATH}`, {
      credentials: "include",
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  return obterIdentidadeVisualResponse(
    response,
    csrfToken,
    "Não foi possível carregar a identidade visual.",
  );
}

export async function salvarIdentidadeVisualApi(
  identidadeVisual: IdentidadeVisual,
): Promise<IdentidadeVisual> {
  const csrfToken = getCsrfToken();

  if (!csrfToken) {
    throw new MissingCsrfTokenError();
  }

  const apiBaseUrl = getApiBaseUrl();
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${IDENTIDADE_VISUAL_PATH}`, {
      method: "PUT",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify(identidadeVisual),
    });
  } catch {
    throw new Error("Não foi possível conectar ao servidor. Tente novamente.");
  }

  const identidadeVisualSalva = await obterIdentidadeVisualResponse(
    response,
    csrfToken,
    "Não foi possível salvar a identidade visual.",
  );

  aplicarIdentidadeVisual(identidadeVisualSalva);
  return identidadeVisualSalva;
}
