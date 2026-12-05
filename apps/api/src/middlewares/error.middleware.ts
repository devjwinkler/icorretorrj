import multer from "multer";
import type { ErrorRequestHandler } from "express";

const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a requisição. Tente novamente.";

const MULTIPART_ERROR_MESSAGE = "Os dados multipart enviados são inválidos.";

const SAFE_HTTP_METHODS = new Set([
  "CONNECT",
  "DELETE",
  "GET",
  "HEAD",
  "OPTIONS",
  "PATCH",
  "POST",
  "PUT",
  "TRACE",
]);

const SAFE_MULTER_ERROR_CATEGORIES = new Map([
  ["LIMIT_PART_COUNT", "multipart_part_count_limit"],
  ["LIMIT_FILE_SIZE", "multipart_file_size_limit"],
  ["LIMIT_FILE_COUNT", "multipart_file_count_limit"],
  ["LIMIT_FIELD_KEY", "multipart_field_name_limit"],
  ["LIMIT_FIELD_VALUE", "multipart_field_value_limit"],
  ["LIMIT_FIELD_COUNT", "multipart_field_count_limit"],
  ["LIMIT_UNEXPECTED_FILE", "multipart_unexpected_file"],
  ["MISSING_FIELD_NAME", "multipart_missing_field_name"],
]);

const SAFE_REQUEST_ERROR_RESPONSES = new Map([
  [
    "entity.parse.failed",
    {
      status: 400,
      message: "O JSON da requisição é inválido.",
      logCategory: "request_json_invalid",
    },
  ],
  [
    "entity.too.large",
    {
      status: 413,
      message: "O corpo da requisição excede o limite permitido.",
      logCategory: "request_body_too_large",
    },
  ],
  [
    "request.aborted",
    {
      status: 400,
      message: "A requisição foi interrompida.",
      logCategory: "request_aborted",
    },
  ],
  [
    "request.size.invalid",
    {
      status: 400,
      message: "O tamanho da requisição é inválido.",
      logCategory: "request_size_invalid",
    },
  ],
  [
    "encoding.unsupported",
    {
      status: 415,
      message: "A codificação da requisição não é suportada.",
      logCategory: "request_encoding_unsupported",
    },
  ],
  [
    "charset.unsupported",
    {
      status: 415,
      message: "O conjunto de caracteres não é suportado.",
      logCategory: "request_charset_unsupported",
    },
  ],
]);

function getSafeMulterError(error: unknown) {
  if (!(error instanceof multer.MulterError)) {
    return undefined;
  }

  if (error.code === "LIMIT_FILE_SIZE") {
    return {
      status: 413,
      message: "O arquivo excede o tamanho máximo permitido.",
      logCategory: "multipart_file_size_limit",
    };
  }

  if (error.code === "LIMIT_FIELD_VALUE") {
    return {
      status: 413,
      message: "O campo enviado excede o tamanho máximo permitido.",
      logCategory: "multipart_field_value_limit",
    };
  }

  return {
    status: 400,
    message: MULTIPART_ERROR_MESSAGE,
    logCategory:
      SAFE_MULTER_ERROR_CATEGORIES.get(error.code) ?? "multipart_other",
  };
}

function getSafeRequestError(error: unknown) {
  if (
    typeof error !== "object" ||
    error === null ||
    !("type" in error) ||
    typeof error.type !== "string"
  ) {
    return undefined;
  }

  return SAFE_REQUEST_ERROR_RESPONSES.get(error.type);
}

export const handleUnexpectedError: ErrorRequestHandler = (
  error,
  request,
  response,
  next,
) => {
  const safeMulterError = getSafeMulterError(error);
  const safeRequestError = getSafeRequestError(error);
  const errorCategory =
    safeMulterError?.logCategory ??
    safeRequestError?.logCategory ??
    (error instanceof Error ? "unexpected_error" : "non_error_throwable");

  console.error("Erro inesperado ao processar requisição.", {
    method: SAFE_HTTP_METHODS.has(request.method) ? request.method : "OTHER",
    errorCategory,
  });

  if (response.headersSent) {
    next(error);
    return;
  }

  if (safeMulterError) {
    response
      .status(safeMulterError.status)
      .json({ message: safeMulterError.message });
    return;
  }

  if (safeRequestError) {
    response
      .status(safeRequestError.status)
      .json({ message: safeRequestError.message });
    return;
  }

  response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
};
