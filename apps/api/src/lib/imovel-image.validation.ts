import sharp from "sharp";

export const MAX_IMOVEL_IMAGES = 20;
export const MAX_IMOVEL_IMAGE_SIZE = 5 * 1024 * 1024;
export const MAX_IMOVEL_IMAGE_REQUEST_SIZE = 40 * 1024 * 1024;
export const MAX_IMOVEL_IMAGE_PIXELS = 40_000_000;

export interface ImovelImageCandidate {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

export interface ValidatedImovelImage extends ImovelImageCandidate {
  ordem: number;
  principal: boolean;
}

export type ValidatedImovelImageFile = ImovelImageCandidate;

export interface ImovelPhotoInvariant {
  ordem: number;
  principal: boolean;
}

type ImovelImageValidationCode =
  | "invalid_count"
  | "too_large"
  | "total_too_large"
  | "empty"
  | "unsupported_type"
  | "invalid_content"
  | "invalid_primary"
  | "invalid_multipart";

const validationMessages: Record<ImovelImageValidationCode, string> = {
  invalid_count: "Envie de 1 a 20 imagens para o imóvel.",
  too_large: "Cada imagem deve ter no máximo 5 MB.",
  total_too_large: "O total das imagens deve ter no máximo 40 MB.",
  empty: "As imagens do imóvel não podem estar vazias.",
  unsupported_type: "Formato de imagem não permitido.",
  invalid_content: "O conteúdo do arquivo não corresponde ao formato informado.",
  invalid_primary: "Informe uma única foto principal válida.",
  invalid_multipart: "Os dados multipart do imóvel são inválidos.",
};

export class ImovelImageValidationError extends Error {
  constructor(readonly code: ImovelImageValidationCode) {
    super(validationMessages[code]);
    this.name = "ImovelImageValidationError";
  }
}

export function validateImovelPhotoSet(
  photos: readonly ImovelPhotoInvariant[],
): void {
  if (photos.length < 1 || photos.length > MAX_IMOVEL_IMAGES) {
    throw new ImovelImageValidationError("invalid_count");
  }

  if (photos.filter(({ principal }) => principal).length !== 1) {
    throw new ImovelImageValidationError("invalid_primary");
  }

  const orders = photos.map(({ ordem }) => ordem).sort((left, right) => left - right);
  if (orders.some((ordem, index) => ordem !== index)) {
    throw new ImovelImageValidationError("invalid_multipart");
  }
}

type ImageFormat = "jpeg" | "png" | "webp";

const SHARP_VALIDATION_OPTIONS = {
  failOn: "warning",
  limitInputPixels: MAX_IMOVEL_IMAGE_PIXELS,
} as const;
const SHARP_RESOURCE_ERROR_PATTERN =
  /out of memory|(?:failed|unable) to allocate|memory allocation|ENOMEM|ERR_WORKER_OUT_OF_MEMORY|resource exhausted|worker (?:failed|exited|terminated)|thread pool.*(?:failed|exhausted)/i;
const SHARP_INTERNAL_ERROR_PATTERN = /\binternal\b/i;
const KNOWN_IMAGE_DECODE_ERROR_PATTERNS = [
  /^VipsJpeg: premature end of JPEG image$/i,
  /^VipsJpeg: premature end of input file$/i,
  /^pngload_buffer: not enough data$/i,
];
const CORRUPT_HEADER_ERROR_PATTERN = /^Input (?:buffer|file) has corrupt header:(.*)$/i;
const UNSUPPORTED_IMAGE_FORMAT_ERROR_PATTERN =
  /^Input (?:buffer|file) contains unsupported image format$/i;
const SHARP_DECODER_ERROR_PATTERN =
  /^(?:Vips(?:Jpeg|Png|WebP)|(?:jpeg|png|webp)(?:load(?:_buffer)?|2vips)):/i;
const IMAGE_DECODE_FAILURE_PATTERN =
  /corrupt(?:ed)?|truncat(?:ed|ion)|premature end|not enough data|insufficient data|unexpected end|end of (?:input|file|stream)|read error|out of order read|invalid (?:image|header|ihdr|chunk|data|stream)|failed to decode/i;

const declaredFormats: Record<string, ImageFormat> = {
  "image/jpeg": "jpeg",
  "image/jpg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

function getDeclaredFormat(mimetype: string): ImageFormat | undefined {
  if (typeof mimetype !== "string") {
    return undefined;
  }

  const normalizedMimetype = mimetype.trim().toLowerCase();

  return Object.hasOwn(declaredFormats, normalizedMimetype)
    ? declaredFormats[normalizedMimetype]
    : undefined;
}

export function isSupportedImovelImageMimeType(mimetype: string): boolean {
  return getDeclaredFormat(mimetype) !== undefined;
}

function parsePrimaryIndex(value: unknown, fileCount: number): number {
  const index =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value)
        ? Number(value)
        : Number.NaN;

  if (!Number.isSafeInteger(index) || index < 0 || index >= fileCount) {
    throw new ImovelImageValidationError("invalid_primary");
  }

  return index;
}

async function validateImageContent(buffer: Buffer, declaredFormat: ImageFormat): Promise<void> {
  let metadata: { format: string };

  try {
    metadata = await sharp(buffer, SHARP_VALIDATION_OPTIONS).metadata();
  } catch (error) {
    if (isInvalidImageDataError(error)) {
      throw new ImovelImageValidationError("invalid_content");
    }

    throw error;
  }

  if (metadata.format !== declaredFormat) {
    throw new ImovelImageValidationError("invalid_content");
  }

  try {
    await sharp(buffer, SHARP_VALIDATION_OPTIONS).stats();
  } catch (error) {
    if (isInvalidImageDataError(error)) {
      throw new ImovelImageValidationError("invalid_content");
    }

    throw error;
  }
}

function isInvalidImageDataError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message;

  if (
    SHARP_RESOURCE_ERROR_PATTERN.test(message) ||
    SHARP_INTERNAL_ERROR_PATTERN.test(message)
  ) {
    return false;
  }

  if (
    message === "Input image exceeds pixel limit" ||
    UNSUPPORTED_IMAGE_FORMAT_ERROR_PATTERN.test(message)
  ) {
    return true;
  }

  const corruptHeaderMatch = CORRUPT_HEADER_ERROR_PATTERN.exec(message);

  if (corruptHeaderMatch && corruptHeaderMatch[1].trim() === "") {
    return true;
  }

  const decoderMessage = corruptHeaderMatch?.[1].trim() ?? message;

  if (KNOWN_IMAGE_DECODE_ERROR_PATTERNS.some((pattern) => pattern.test(decoderMessage))) {
    return true;
  }

  return (
    SHARP_DECODER_ERROR_PATTERN.test(decoderMessage) &&
    IMAGE_DECODE_FAILURE_PATTERN.test(decoderMessage)
  );
}

export async function validateImovelImageFiles(
  files: readonly ImovelImageCandidate[],
): Promise<ValidatedImovelImageFile[]> {
  if (files.length < 1 || files.length > MAX_IMOVEL_IMAGES) {
    throw new ImovelImageValidationError("invalid_count");
  }

  for (const file of files) {
    if (!Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new ImovelImageValidationError("empty");
    }

    if (file.buffer.length > MAX_IMOVEL_IMAGE_SIZE) {
      throw new ImovelImageValidationError("too_large");
    }

    const declaredFormat = getDeclaredFormat(file.mimetype);

    if (!declaredFormat) {
      throw new ImovelImageValidationError("unsupported_type");
    }

    await validateImageContent(file.buffer, declaredFormat);
  }

  return files.map((file) => ({ ...file }));
}

export async function validateImovelImages(
  files: readonly ImovelImageCandidate[],
  primaryIndexValue: unknown,
): Promise<ValidatedImovelImage[]> {
  if (files.length < 1 || files.length > MAX_IMOVEL_IMAGES) {
    throw new ImovelImageValidationError("invalid_count");
  }

  const primaryIndex = parsePrimaryIndex(primaryIndexValue, files.length);
  const validatedFiles = await validateImovelImageFiles(files);

  const images = validatedFiles.map((file, ordem) => ({
    ...file,
    ordem,
    principal: ordem === primaryIndex,
  }));

  validateImovelPhotoSet(images);
  return images;
}
