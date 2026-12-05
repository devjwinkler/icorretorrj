import multer from "multer";
import type { NextFunction, Request, RequestHandler, Response } from "express";

import {
  LogotipoImageValidationError,
  MAX_LOGOTIPO_IMAGE_SIZE,
  isSupportedLogotipoMimeType,
  validateAndNormalizeLogotipo,
} from "../lib/logotipo-imobiliaria.validation.js";

const INVALID_MULTIPART_MESSAGE = "Os dados multipart do logotipo são inválidos.";

const parseMultipartFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_LOGOTIPO_IMAGE_SIZE,
    files: 1,
    fields: 1,
    parts: 2,
  },
  fileFilter: (_request, file, callback) => {
    if (!isSupportedLogotipoMimeType(file.mimetype)) {
      callback(new LogotipoImageValidationError("unsupported_type"));
      return;
    }

    callback(null, true);
  },
}).single("logotipo");

function enviarErroDeValidacao(
  error: LogotipoImageValidationError,
  response: Response,
): void {
  response
    .status(error.code === "too_large" ? 413 : 400)
    .json({ message: error.message });
}

function tratarErroMultipart(
  error: unknown,
  response: Response,
  next: NextFunction,
): void {
  if (error instanceof LogotipoImageValidationError) {
    enviarErroDeValidacao(error, response);
    return;
  }

  if (error instanceof multer.MulterError) {
    response
      .status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400)
      .json({
        message:
          error.code === "LIMIT_FILE_SIZE"
            ? "O logotipo deve ter no máximo 5 MB."
            : INVALID_MULTIPART_MESSAGE,
      });
    return;
  }

  next(error);
}

async function validarRequisicao(request: Request): Promise<void> {
  if (!request.file) {
    throw new LogotipoImageValidationError("empty");
  }

  if (
    typeof request.body === "object" &&
    request.body !== null &&
    Object.keys(request.body).length > 0
  ) {
    throw new LogotipoImageValidationError("invalid_multipart");
  }

  request.logotipoImobiliaria = await validateAndNormalizeLogotipo({
    buffer: request.file.buffer,
    mimetype: request.file.mimetype,
  });
}

export const receberLogotipoImobiliaria: RequestHandler = (
  request,
  response,
  next,
) => {
  if (!request.is("multipart/form-data")) {
    enviarErroDeValidacao(
      new LogotipoImageValidationError("invalid_multipart"),
      response,
    );
    return;
  }

  parseMultipartFile(request, response, (error) => {
    if (error) {
      tratarErroMultipart(error, response, next);
      return;
    }

    void validarRequisicao(request)
      .then(() => next())
      .catch((validationError: unknown) => {
        if (validationError instanceof LogotipoImageValidationError) {
          enviarErroDeValidacao(validationError, response);
          return;
        }

        next(validationError);
      });
  });
};
