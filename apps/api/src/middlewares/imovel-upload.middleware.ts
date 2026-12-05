import multer from "multer";
import type { NextFunction, Request, RequestHandler, Response } from "express";

import {
  ImovelImageValidationError,
  MAX_IMOVEL_IMAGE_SIZE,
  MAX_IMOVEL_IMAGE_REQUEST_SIZE,
  MAX_IMOVEL_IMAGES,
  isSupportedImovelImageMimeType,
  validateImovelImageFiles,
  validateImovelImages,
} from "../lib/imovel-image.validation.js";

const INVALID_MULTIPART_MESSAGE = "Os dados multipart do imóvel são inválidos.";
const FILE_TOO_LARGE_MESSAGE = "Cada imagem deve ter no máximo 5 MB.";
const FIELD_TOO_LARGE_MESSAGE = "Cada campo de texto deve ter no máximo 16 KB.";

interface ImageUploadRequestState {
  totalBytes: number;
  failure?: Error;
}

const imageUploadStates = new WeakMap<Request, ImageUploadRequestState>();
const imageUploadResponses = new WeakMap<Request, Response>();

const aggregateLimitedMemoryStorage: multer.StorageEngine = {
  _handleFile(request, file, callback) {
    let state = imageUploadStates.get(request);
    if (!state) {
      state = { totalBytes: 0 };
      imageUploadStates.set(request, state);
    }

    const chunks: Buffer[] = [];
    let size = 0;
    let callbackCalled = false;

    const fail = (error: Error): void => {
      if (callbackCalled) {
        return;
      }

      callbackCalled = true;
      chunks.length = 0;
      callback(error);
    };

    file.stream.on("data", (chunk: Buffer) => {
      if (state.failure) {
        fail(state.failure);
        return;
      }

      if (state.totalBytes + chunk.length > MAX_IMOVEL_IMAGE_REQUEST_SIZE) {
        const limitError = new ImovelImageValidationError("total_too_large");
        state.failure = limitError;
        const response = imageUploadResponses.get(request);
        if (response && !response.headersSent) {
          response.setHeader("Connection", "close");
          sendValidationError(limitError, response);
        }
        fail(limitError);
        return;
      }

      state.totalBytes += chunk.length;
      size += chunk.length;
      chunks.push(chunk);
    });

    file.stream.on("error", (error: Error) => {
      state.failure ??= error;
      fail(error);
    });

    file.stream.on("end", () => {
      if (state.failure) {
        fail(state.failure);
        return;
      }

      if (callbackCalled) {
        return;
      }

      const buffer = Buffer.concat(chunks, size);
      chunks.length = 0;
      callbackCalled = true;
      callback(null, { buffer, size });
    });
  },
  _removeFile(_request, file, callback) {
    Reflect.deleteProperty(file, "buffer");
    callback(null);
  },
};

function createMultipartParser(fields: number) {
  return multer({
    storage: aggregateLimitedMemoryStorage,
    limits: {
      fileSize: MAX_IMOVEL_IMAGE_SIZE,
      files: MAX_IMOVEL_IMAGES,
      fields,
      parts: MAX_IMOVEL_IMAGES + fields,
      fieldSize: 16 * 1024,
    },
    fileFilter: (_request, file, callback) => {
      if (!isSupportedImovelImageMimeType(file.mimetype)) {
        callback(new ImovelImageValidationError("unsupported_type"));
        return;
      }

      callback(null, true);
    },
  }).array("fotos", MAX_IMOVEL_IMAGES);
}

const parseMultipartFiles = createMultipartParser(2);
const parseMultipartPhotoAdditions = createMultipartParser(0);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sendValidationError(
  error: ImovelImageValidationError,
  response: Response,
): void {
  response
    .status(
      error.code === "too_large" || error.code === "total_too_large" ? 413 : 400,
    )
    .json({ message: error.message });
}

function handleMultipartError(
  error: unknown,
  response: Response,
  next: NextFunction,
): void {
  if (error instanceof ImovelImageValidationError) {
    sendValidationError(error, response);
    return;
  }

  if (error instanceof multer.MulterError) {
    if (
      error.code === "LIMIT_FILE_SIZE" ||
      error.code === "LIMIT_FIELD_VALUE"
    ) {
      const message =
        error.code === "LIMIT_FILE_SIZE"
          ? FILE_TOO_LARGE_MESSAGE
          : FIELD_TOO_LARGE_MESSAGE;

      response.status(413).json({ message });
      return;
    }

    response.status(400).json({ message: INVALID_MULTIPART_MESSAGE });
    return;
  }

  next(error);
}

function parsePropertyData(value: string): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ImovelImageValidationError("invalid_multipart");
    }

    throw error;
  }

  if (!isRecord(parsed)) {
    throw new ImovelImageValidationError("invalid_multipart");
  }

  return parsed;
}

async function validateMultipartRequest(request: Request): Promise<void> {
  const formFields: unknown = request.body;

  if (
    !isRecord(formFields) ||
    Object.keys(formFields).length !== 2 ||
    !Object.hasOwn(formFields, "imovel") ||
    !Object.hasOwn(formFields, "fotoPrincipal") ||
    typeof formFields.imovel !== "string"
  ) {
    throw new ImovelImageValidationError("invalid_multipart");
  }

  if (!Array.isArray(request.files)) {
    throw new ImovelImageValidationError("invalid_count");
  }

  const propertyData = parsePropertyData(formFields.imovel);
  request.imagensImovel = await validateImovelImages(request.files, formFields.fotoPrincipal);
  request.body = propertyData;
}

async function validatePhotoAdditionMultipartRequest(
  request: Request,
): Promise<void> {
  const formFields: unknown = request.body;

  if (!isRecord(formFields) || Object.keys(formFields).length !== 0) {
    throw new ImovelImageValidationError("invalid_multipart");
  }

  if (!Array.isArray(request.files)) {
    throw new ImovelImageValidationError("invalid_count");
  }

  request.fotosImovelParaAdicionar = await validateImovelImageFiles(
    request.files,
  );
}

export const receberImagensDoImovel: RequestHandler = (request, response, next) => {
  if (!request.is("multipart/form-data")) {
    sendValidationError(new ImovelImageValidationError("invalid_multipart"), response);
    return;
  }

  imageUploadResponses.set(request, response);
  parseMultipartFiles(request, response, (error) => {
    if (response.headersSent) {
      return;
    }

    if (error) {
      handleMultipartError(error, response, next);
      return;
    }

    void validateMultipartRequest(request)
      .then(() => next())
      .catch((validationError: unknown) => {
        if (validationError instanceof ImovelImageValidationError) {
          sendValidationError(validationError, response);
          return;
        }

        next(validationError);
      });
  });
};

export const receberFotosParaAdicionar: RequestHandler = (
  request,
  response,
  next,
) => {
  if (!request.is("multipart/form-data")) {
    sendValidationError(
      new ImovelImageValidationError("invalid_multipart"),
      response,
    );
    return;
  }

  imageUploadResponses.set(request, response);
  parseMultipartPhotoAdditions(request, response, (error) => {
    if (response.headersSent) {
      return;
    }

    if (error) {
      handleMultipartError(error, response, next);
      return;
    }

    void validatePhotoAdditionMultipartRequest(request)
      .then(() => next())
      .catch((validationError: unknown) => {
        if (validationError instanceof ImovelImageValidationError) {
          sendValidationError(validationError, response);
          return;
        }

        next(validationError);
      });
  });
};
