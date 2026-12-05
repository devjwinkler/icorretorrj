import type { RequestHandler } from "express";

import {
  buscarLogotipoImobiliaria,
  isLogotipoStorageError,
  LogotipoConfiguracaoInvalidaError,
  LogotipoPersistenciaError,
  LogotipoReservaExpiradaError,
  removerLogotipoImobiliaria,
  salvarLogotipoImobiliaria,
} from "../services/logotipo-imobiliaria.service.js";

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INVALID_UPLOAD_MESSAGE = "Envie um arquivo de logotipo válido.";
const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a operação do logotipo. Tente novamente.";
const STORAGE_ERROR_MESSAGE =
  "Não foi possível acessar o armazenamento do logotipo. Tente novamente.";

function publicMetadata(
  logo: Awaited<ReturnType<typeof buscarLogotipoImobiliaria>>,
) {
  if (!logo) {
    return null;
  }

  return {
    url: logo.url,
    format: logo.format,
    width: logo.width,
    height: logo.height,
  };
}

function handleOperationError(
  error: unknown,
  response: Parameters<RequestHandler>[1],
): void {
  if (error instanceof LogotipoReservaExpiradaError) {
    response.status(409).json({ message: error.message });
    return;
  }

  if (isLogotipoStorageError(error)) {
    response.status(error.name === "StorageConfigurationError" ? 503 : 502).json({
      message: STORAGE_ERROR_MESSAGE,
    });
    return;
  }

  if (
    error instanceof LogotipoPersistenciaError ||
    error instanceof LogotipoConfiguracaoInvalidaError
  ) {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
    return;
  }

  console.error("Falha inesperada na operação do logotipo.", {
    codigoErro: error instanceof Error ? error.name.slice(0, 100) : "UnknownError",
  });
  response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
}

export const buscarLogotipoPublicoController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    const logo = await buscarLogotipoImobiliaria();
    response.status(200).json({ logotipo: publicMetadata(logo) });
  } catch (error) {
    handleOperationError(error, response);
  }
};

export const buscarLogotipoAdminController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    const logo = await buscarLogotipoImobiliaria();
    response.status(200).json({ logotipo: publicMetadata(logo) });
  } catch (error) {
    handleOperationError(error, response);
  }
};

export const salvarLogotipoController: RequestHandler = async (
  request,
  response,
) => {
  const admin = request.authenticatedAdmin;
  if (!admin) {
    response.status(401).json({ message: INVALID_SESSION_MESSAGE });
    return;
  }

  const logo = request.logotipoImobiliaria;
  if (!logo) {
    response.status(400).json({ message: INVALID_UPLOAD_MESSAGE });
    return;
  }

  try {
    const savedLogo = await salvarLogotipoImobiliaria(admin.id, logo);
    response.status(200).json({ logotipo: publicMetadata(savedLogo) });
  } catch (error) {
    handleOperationError(error, response);
  }
};

export const removerLogotipoController: RequestHandler = async (
  request,
  response,
) => {
  const admin = request.authenticatedAdmin;
  if (!admin) {
    response.status(401).json({ message: INVALID_SESSION_MESSAGE });
    return;
  }

  try {
    await removerLogotipoImobiliaria(admin.id);
    response.status(200).json({ logotipo: null });
  } catch (error) {
    handleOperationError(error, response);
  }
};
