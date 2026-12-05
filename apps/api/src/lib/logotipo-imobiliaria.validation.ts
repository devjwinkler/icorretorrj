import sharp, { type Metadata } from "sharp";

import {
  LOGOTIPO_FORMAT,
  MAX_LOGOTIPO_OUTPUT_DIMENSION,
  MIN_LOGOTIPO_OUTPUT_DIMENSION,
} from "../schemas/logotipo-imobiliaria.schema.js";

export const MAX_LOGOTIPO_IMAGE_SIZE = 5 * 1024 * 1024;
export const MIN_LOGOTIPO_IMAGE_DIMENSION = 32;
export const MAX_LOGOTIPO_IMAGE_DIMENSION = 4_096;
export const MAX_LOGOTIPO_IMAGE_PIXELS = 16_777_216;

export interface LogotipoImageCandidate {
  buffer: Buffer;
  mimetype: string;
}

export interface ValidatedLogotipoImage {
  buffer: Buffer;
  mimetype: "image/webp";
  format: typeof LOGOTIPO_FORMAT;
  width: number;
  height: number;
}

type InputImageFormat = "jpeg" | "png" | "webp";
type LogotipoValidationCode =
  | "empty"
  | "too_large"
  | "unsupported_type"
  | "invalid_content"
  | "invalid_multipart"
  | "dimensions_too_small"
  | "dimensions_too_large";

const validationMessages: Record<LogotipoValidationCode, string> = {
  empty: "O arquivo do logotipo está vazio.",
  too_large: "O logotipo deve ter no máximo 5 MB.",
  unsupported_type: "Envie o logotipo em PNG, JPEG ou WebP.",
  invalid_content: "O conteúdo do arquivo não corresponde a uma imagem válida.",
  invalid_multipart: "Os dados multipart do logotipo são inválidos.",
  dimensions_too_small: "O logotipo deve ter pelo menos 32 × 32 pixels.",
  dimensions_too_large: "O logotipo excede as dimensões máximas permitidas.",
};

export class LogotipoImageValidationError extends Error {
  constructor(readonly code: LogotipoValidationCode) {
    super(validationMessages[code]);
    this.name = "LogotipoImageValidationError";
  }
}

const declaredFormats: Record<string, InputImageFormat> = {
  "image/jpeg": "jpeg",
  "image/jpg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

const SHARP_OPTIONS = {
  failOn: "warning",
  limitInputPixels: MAX_LOGOTIPO_IMAGE_PIXELS,
} as const;
const RESOURCE_ERROR_PATTERN =
  /out of memory|(?:failed|unable) to allocate|memory allocation|ENOMEM|ERR_WORKER_OUT_OF_MEMORY|resource exhausted|worker (?:failed|exited|terminated)|thread pool.*(?:failed|exhausted)/i;
const IMAGE_DECODE_ERROR_PATTERN =
  /corrupt(?:ed)?|truncat(?:ed|ion)|premature end|not enough data|insufficient data|unexpected end|end of (?:input|file|stream)|read error|invalid (?:image|header|ihdr|chunk|data|stream)|failed to decode/i;
const SHARP_DECODER_ERROR_PATTERN =
  /^(?:Input (?:buffer|file) (?:has corrupt header|contains unsupported image format)|Vips(?:Jpeg|Png|WebP)|(?:jpeg|png|webp)(?:load(?:_buffer)?|2vips)):/i;

function getDeclaredFormat(mimetype: string): InputImageFormat | undefined {
  const normalizedMimetype = mimetype.trim().toLowerCase();
  return Object.hasOwn(declaredFormats, normalizedMimetype)
    ? declaredFormats[normalizedMimetype]
    : undefined;
}

function isInvalidImageDataError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message;

  if (
    RESOURCE_ERROR_PATTERN.test(message) ||
    /\binternal\b/i.test(message)
  ) {
    return false;
  }

  if (message === "Input image exceeds pixel limit") {
    return true;
  }

  if (
    message === "Input buffer contains unsupported image format" ||
    message === "Input file contains unsupported image format"
  ) {
    return true;
  }

  return (
    SHARP_DECODER_ERROR_PATTERN.test(message) &&
    IMAGE_DECODE_ERROR_PATTERN.test(message)
  );
}

function throwSharpFailure(error: unknown): never {
  if (
    error instanceof Error &&
    error.message === "Input image exceeds pixel limit"
  ) {
    throw new LogotipoImageValidationError("dimensions_too_large");
  }

  if (isInvalidImageDataError(error)) {
    throw new LogotipoImageValidationError("invalid_content");
  }

  throw error;
}

export function isSupportedLogotipoMimeType(mimetype: string): boolean {
  return (
    typeof mimetype === "string" &&
    getDeclaredFormat(mimetype) !== undefined
  );
}

export async function validateAndNormalizeLogotipo(
  candidate: LogotipoImageCandidate,
): Promise<ValidatedLogotipoImage> {
  if (!Buffer.isBuffer(candidate.buffer) || candidate.buffer.length === 0) {
    throw new LogotipoImageValidationError("empty");
  }

  if (candidate.buffer.length > MAX_LOGOTIPO_IMAGE_SIZE) {
    throw new LogotipoImageValidationError("too_large");
  }

  const declaredFormat = getDeclaredFormat(candidate.mimetype);
  if (!declaredFormat) {
    throw new LogotipoImageValidationError("unsupported_type");
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(candidate.buffer, SHARP_OPTIONS).metadata();
  } catch (error) {
    throwSharpFailure(error);
  }

  if (metadata.format !== declaredFormat) {
    throw new LogotipoImageValidationError("invalid_content");
  }

  const { width, height } = metadata;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width === undefined ||
    height === undefined ||
    width <= 0 ||
    height <= 0
  ) {
    throw new LogotipoImageValidationError("invalid_content");
  }

  if (
    width < MIN_LOGOTIPO_IMAGE_DIMENSION ||
    height < MIN_LOGOTIPO_IMAGE_DIMENSION
  ) {
    throw new LogotipoImageValidationError("dimensions_too_small");
  }

  if (
    width > MAX_LOGOTIPO_IMAGE_DIMENSION ||
    height > MAX_LOGOTIPO_IMAGE_DIMENSION ||
    width * height > MAX_LOGOTIPO_IMAGE_PIXELS
  ) {
    throw new LogotipoImageValidationError("dimensions_too_large");
  }

  let normalized: {
    data: Buffer;
    info: { format: string; width: number; height: number };
  };

  try {
    normalized = await sharp(candidate.buffer, SHARP_OPTIONS)
      .rotate()
      .resize({
        width: MAX_LOGOTIPO_OUTPUT_DIMENSION,
        height: MAX_LOGOTIPO_OUTPUT_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 88, alphaQuality: 100, effort: 4 })
      .toBuffer({ resolveWithObject: true });
  } catch (error) {
    throwSharpFailure(error);
  }

  const outputWidth = normalized.info.width;
  const outputHeight = normalized.info.height;
  if (
    normalized.info.format !== LOGOTIPO_FORMAT ||
    !Number.isSafeInteger(outputWidth) ||
    !Number.isSafeInteger(outputHeight) ||
    outputWidth < MIN_LOGOTIPO_OUTPUT_DIMENSION ||
    outputHeight < MIN_LOGOTIPO_OUTPUT_DIMENSION ||
    outputWidth > MAX_LOGOTIPO_OUTPUT_DIMENSION ||
    outputHeight > MAX_LOGOTIPO_OUTPUT_DIMENSION
  ) {
    throw new LogotipoImageValidationError("invalid_content");
  }

  return {
    buffer: normalized.data,
    mimetype: "image/webp",
    format: LOGOTIPO_FORMAT,
    width: outputWidth,
    height: outputHeight,
  };
}
