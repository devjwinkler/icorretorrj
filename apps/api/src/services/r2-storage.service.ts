import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

import { env } from "../config/env.js";
import {
  STORAGE_CLEANUP_MAX_BACKOFF_MS,
  STORAGE_DELETE_DEADLINE_MS,
} from "./image-cleanup.constants.js";

export interface StoredImageMetadata {
  url: string;
  storageKey: string;
  width: number;
  height: number;
}

export interface StorageUploadOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export class StorageConfigurationError extends Error {
  constructor() {
    super("A configuração do armazenamento de imagens não está completa.");
    this.name = "StorageConfigurationError";
  }
}

export class StorageResponseError extends Error {
  constructor() {
    super("O armazenamento retornou uma resposta inesperada.");
    this.name = "StorageResponseError";
  }
}

export class StorageOperationError extends Error {
  constructor(operation: "upload" | "delete") {
    super(
      operation === "upload"
        ? "Não foi possível enviar a imagem ao armazenamento."
        : "Não foi possível remover a imagem do armazenamento.",
    );
    this.name = "StorageOperationError";
  }
}

export class StorageHttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly retryAfterMs?: number,
  ) {
    super("O armazenamento retornou uma resposta HTTP não bem-sucedida.");
    this.name = "StorageHttpError";
  }
}

type R2Configuration = Required<
  Pick<
    typeof env,
    | "R2_ACCOUNT_ID"
    | "R2_BUCKET_NAME"
    | "R2_ENDPOINT"
    | "R2_PUBLIC_URL"
    | "R2_ACCESS_KEY_ID"
    | "R2_SECRET_ACCESS_KEY"
  >
>;

function hasR2Configuration(
  configuration: typeof env,
): configuration is typeof env & R2Configuration {
  return Boolean(
    configuration.R2_ACCOUNT_ID?.trim() &&
      configuration.R2_BUCKET_NAME?.trim() &&
      configuration.R2_ENDPOINT?.trim() &&
      configuration.R2_PUBLIC_URL?.trim() &&
      configuration.R2_ACCESS_KEY_ID?.trim() &&
      configuration.R2_SECRET_ACCESS_KEY?.trim(),
  );
}

export function isR2Configured(): boolean {
  return hasR2Configuration(env);
}

let r2Client: S3Client | undefined;

function getR2Client(): { client: S3Client; configuration: R2Configuration } {
  if (!hasR2Configuration(env)) {
    throw new StorageConfigurationError();
  }

  r2Client ??= new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });

  return { client: r2Client, configuration: env };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getErrorName(error: unknown): string {
  if (error instanceof Error && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(error.name)) {
    let name = error.name;
    for (const credential of [env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY]) {
      if (credential) {
        name = name.replaceAll(credential, "[REDACTED]");
      }
    }

    return name;
  }

  return "UnknownError";
}

function getRetryAfterMs(error: unknown): number | undefined {
  if (!isRecord(error) || !isRecord(error.$response)) {
    return undefined;
  }

  const headers = error.$response.headers;
  if (!isRecord(headers) || typeof headers["retry-after"] !== "string") {
    return undefined;
  }

  const value = headers["retry-after"].trim();
  if (!value) {
    return undefined;
  }

  const delayMs = /^\d+$/.test(value)
    ? Number(value) * 1_000
    : Date.parse(value) - Date.now();

  if (!Number.isFinite(delayMs)) {
    return undefined;
  }

  return Math.min(Math.max(delayMs, 0), STORAGE_CLEANUP_MAX_BACKOFF_MS);
}

function getHttpStatus(error: unknown): number | undefined {
  if (!isRecord(error) || !isRecord(error.$metadata)) {
    return undefined;
  }

  const status = error.$metadata.httpStatusCode;
  return typeof status === "number" && Number.isInteger(status)
    ? status
    : undefined;
}

function toStorageError(
  error: unknown,
  operation: "upload" | "delete",
): StorageOperationError | StorageHttpError {
  const status = getHttpStatus(error);
  return status === undefined
    ? new StorageOperationError(operation)
    : new StorageHttpError(status, status === 429 ? getRetryAfterMs(error) : undefined);
}

function createPublicUrl(publicBaseUrl: string, storageKey: string): string {
  const baseUrl = new URL(publicBaseUrl);
  const encodedKey = storageKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const basePath = baseUrl.pathname.replace(/\/+$/, "");

  return `${baseUrl.origin}${basePath}/${encodedKey}`;
}

function getImageContentType(mimetype: string): string {
  switch (mimetype.trim().toLowerCase()) {
    case "image/jpeg":
    case "image/jpg":
      return "image/jpeg";
    case "image/png":
      return "image/png";
    case "image/webp":
      return "image/webp";
    default:
      throw new StorageOperationError("upload");
  }
}

export async function uploadImage(
  image: Buffer,
  storageKey: string,
  mimetype: string,
  options?: StorageUploadOptions,
): Promise<StoredImageMetadata> {
  if (!Buffer.isBuffer(image) || image.length === 0 || storageKey.trim() === "") {
    throw new StorageOperationError("upload");
  }

  if (
    options?.timeoutMs !== undefined &&
    (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0)
  ) {
    throw new StorageOperationError("upload");
  }

  const contentType = getImageContentType(mimetype);
  const { client, configuration } = getR2Client();
  const timeoutSignal =
    options?.timeoutMs === undefined
      ? undefined
      : AbortSignal.timeout(options.timeoutMs);
  const abortSignal =
    options?.signal && timeoutSignal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : options?.signal ?? timeoutSignal;

  try {
    const metadata = await sharp(image).metadata();
    if (
      !Number.isSafeInteger(metadata.width) ||
      !Number.isSafeInteger(metadata.height) ||
      metadata.width === undefined ||
      metadata.height === undefined ||
      metadata.width <= 0 ||
      metadata.height <= 0
    ) {
      throw new StorageResponseError();
    }

    const command = new PutObjectCommand({
      Bucket: configuration.R2_BUCKET_NAME,
      Key: storageKey,
      Body: image,
      ContentType: contentType,
    });

    await client.send(command, abortSignal ? { abortSignal } : undefined);

    return {
      url: createPublicUrl(configuration.R2_PUBLIC_URL, storageKey),
      storageKey,
      width: metadata.width,
      height: metadata.height,
    };
  } catch (error) {
    const httpStatus = getHttpStatus(error);
    console.error("Falha no envio de imagem para o armazenamento.", {
      provider: "R2",
      operation: "upload",
      errorName: getErrorName(error),
      ...(httpStatus === undefined ? {} : { httpStatus }),
    });

    if (error instanceof StorageResponseError) {
      throw error;
    }

    throw toStorageError(error, "upload");
  }
}

export async function deleteImage(
  storageKey: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (storageKey.trim() === "") {
    throw new StorageOperationError("delete");
  }

  const { client, configuration } = getR2Client();
  const deadlineSignal = AbortSignal.timeout(STORAGE_DELETE_DEADLINE_MS);
  const requestSignal = signal
    ? AbortSignal.any([signal, deadlineSignal])
    : deadlineSignal;

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: configuration.R2_BUCKET_NAME,
        Key: storageKey,
      }),
      { abortSignal: requestSignal },
    );

    return true;
  } catch (error) {
    const httpStatus = getHttpStatus(error);
    console.error("Falha na remoção de imagem do armazenamento.", {
      provider: "R2",
      operation: "delete",
      errorName: getErrorName(error),
      ...(httpStatus === undefined ? {} : { httpStatus }),
    });

    throw toStorageError(error, "delete");
  }
}
