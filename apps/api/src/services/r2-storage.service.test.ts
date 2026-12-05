import { beforeEach, describe, expect, it, vi } from "vitest";

const r2Mocks = vi.hoisted(() => ({
  clientOptions: vi.fn(),
  send: vi.fn(),
  env: {
    R2_ACCOUNT_ID: "test-account" as string | undefined,
    R2_BUCKET_NAME: "test-images" as string | undefined,
    R2_ENDPOINT: "https://test-account.r2.cloudflarestorage.com" as string | undefined,
    R2_PUBLIC_URL: "https://images.example.com/assets/" as string | undefined,
    R2_ACCESS_KEY_ID: "test-access-key" as string | undefined,
    R2_SECRET_ACCESS_KEY: "test-secret-key" as string | undefined,
  },
}));

const sharpMocks = vi.hoisted(() => ({
  metadata: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class S3Client {
    constructor(options: unknown) {
      r2Mocks.clientOptions(options);
    }

    send(command: unknown, options?: unknown) {
      return r2Mocks.send(command, options);
    }
  },
  PutObjectCommand: class PutObjectCommand {
    constructor(readonly input: unknown) {}
  },
  DeleteObjectCommand: class DeleteObjectCommand {
    constructor(readonly input: unknown) {}
  },
}));

vi.mock("../config/env.js", () => ({ env: r2Mocks.env }));
vi.mock("sharp", () => ({
  default: vi.fn(() => ({ metadata: sharpMocks.metadata })),
}));

const storage = await import("./r2-storage.service.js");
const IMAGE = Buffer.from("validated-image");

beforeEach(() => {
  r2Mocks.send.mockReset();
  sharpMocks.metadata.mockReset();
  sharpMocks.metadata.mockResolvedValue({ width: 1200, height: 800 });
  r2Mocks.env.R2_ACCOUNT_ID = "test-account";
  r2Mocks.env.R2_BUCKET_NAME = "test-images";
  r2Mocks.env.R2_ENDPOINT = "https://test-account.r2.cloudflarestorage.com";
  r2Mocks.env.R2_PUBLIC_URL = "https://images.example.com/assets/";
  r2Mocks.env.R2_ACCESS_KEY_ID = "test-access-key";
  r2Mocks.env.R2_SECRET_ACCESS_KEY = "test-secret-key";
});

describe("R2 image storage", () => {
  it("configures the S3 client for R2 and uploads with a public URL and image metadata", async () => {
    r2Mocks.send.mockResolvedValue({});

    await expect(
      storage.uploadImage(IMAGE, "imoveis/fachada", "image/jpeg"),
    ).resolves.toEqual({
      url: "https://images.example.com/assets/imoveis/fachada",
      storageKey: "imoveis/fachada",
      width: 1200,
      height: 800,
    });

    expect(r2Mocks.clientOptions).toHaveBeenCalledWith({
      region: "auto",
      endpoint: "https://test-account.r2.cloudflarestorage.com",
      credentials: {
        accessKeyId: "test-access-key",
        secretAccessKey: "test-secret-key",
      },
    });
    expect(r2Mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: {
          Bucket: "test-images",
          Key: "imoveis/fachada",
          Body: IMAGE,
          ContentType: "image/jpeg",
        },
      }),
      undefined,
    );
  });

  it("encodes each key segment in the public URL and normalizes JPG content type", async () => {
    r2Mocks.send.mockResolvedValue({});

    await expect(
      storage.uploadImage(IMAGE, "imoveis/sala clara/foto#1", "image/jpg"),
    ).resolves.toMatchObject({
      url: "https://images.example.com/assets/imoveis/sala%20clara/foto%231",
      storageKey: "imoveis/sala clara/foto#1",
    });

    expect(r2Mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({ ContentType: "image/jpeg" }),
      }),
      undefined,
    );
  });

  it("supports an abort signal and deadline for uploads when requested", async () => {
    r2Mocks.send.mockResolvedValue({});
    const controller = new AbortController();

    await storage.uploadImage(IMAGE, "logos/company.webp", "image/webp", {
      signal: controller.signal,
      timeoutMs: 5_000,
    });

    expect(r2Mocks.send).toHaveBeenCalledWith(
      expect.any(Object),
      { abortSignal: expect.any(AbortSignal) },
    );
  });

  it("rejects incomplete R2 configuration before sending a request", async () => {
    r2Mocks.env.R2_SECRET_ACCESS_KEY = undefined;

    await expect(storage.deleteImage("imoveis/fachada")).rejects.toBeInstanceOf(
      storage.StorageConfigurationError,
    );
    expect(storage.isR2Configured()).toBe(false);
    expect(r2Mocks.send).not.toHaveBeenCalled();
  });

  it("deletes by bucket and key and forwards the worker abort signal", async () => {
    r2Mocks.send.mockResolvedValue({});
    const controller = new AbortController();

    await expect(
      storage.deleteImage("imoveis/fachada", controller.signal),
    ).resolves.toBe(true);

    expect(r2Mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: { Bucket: "test-images", Key: "imoveis/fachada" },
      }),
      { abortSignal: expect.any(AbortSignal) },
    );
  });

  it("maps provider status safely without logging the secret or raw error", async () => {
    const secretError = Object.assign(new Error("failure test-secret-key"), {
      $metadata: { httpStatusCode: 403 },
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    r2Mocks.send.mockRejectedValue(secretError);

    await expect(
      storage.uploadImage(IMAGE, "imoveis/fachada", "image/png"),
    ).rejects.toMatchObject({ name: "StorageHttpError", statusCode: 403 });

    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("test-secret-key");
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("failure");
    consoleError.mockRestore();
  });
});
