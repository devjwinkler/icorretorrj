import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";
import { app } from "../app.js";

const prismaMocks = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  sessionFindFirst: vi.fn(),
}));

const serviceMocks = vi.hoisted(() => ({
  buscarLogotipoImobiliaria: vi.fn(),
  salvarLogotipoImobiliaria: vi.fn(),
  removerLogotipoImobiliaria: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findUnique: prismaMocks.sessionFindUnique,
      findFirst: prismaMocks.sessionFindFirst,
    },
  },
}));

vi.mock("../services/logotipo-imobiliaria.service.js", () => ({
  buscarLogotipoImobiliaria: serviceMocks.buscarLogotipoImobiliaria,
  salvarLogotipoImobiliaria: serviceMocks.salvarLogotipoImobiliaria,
  removerLogotipoImobiliaria: serviceMocks.removerLogotipoImobiliaria,
  isLogotipoStorageError: () => false,
  LogotipoConfiguracaoInvalidaError: class LogotipoConfiguracaoInvalidaError extends Error {},
  LogotipoPersistenciaError: class LogotipoPersistenciaError extends Error {},
  LogotipoReservaExpiradaError: class LogotipoReservaExpiradaError extends Error {},
}));

const PUBLIC_PATH = "/configuracoes/logotipo";
const ADMIN_PATH = "/admin/configuracoes/logotipo";
const SESSION_TOKEN = "logotipo-routes-session-token";
const CSRF_TOKEN = "logotipo-routes-csrf-token";
const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const SESSION_ID = "660e8400-e29b-41d4-a716-446655440000";
const SESSION_EXPIRATION = new Date("2099-01-01T00:00:00.000Z");
const SESSION_COOKIE = `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`;
const LOGO = {
  storageKey:
    "imobiliarias/logotipos/770e8400-e29b-41d4-a716-446655440000.webp",
  url: "https://images.example.com/logo.webp",
  format: "webp",
  width: 300,
  height: 150,
};

let PNG_LOGO: Buffer;

beforeAll(async () => {
  PNG_LOGO = await sharp({
    create: {
      width: 160,
      height: 80,
      channels: 4,
      background: { r: 12, g: 28, b: 48, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
});

function mockAuthenticatedSession(): void {
  prismaMocks.sessionFindUnique.mockResolvedValue({
    id: SESSION_ID,
    expiraEm: SESSION_EXPIRATION,
    revogadaEm: null,
    admin: { id: ADMIN_ID, ativo: true },
  });
}

function mockValidCsrfSession(): void {
  prismaMocks.sessionFindFirst.mockResolvedValue({
    csrfTokenHash: hashToken(CSRF_TOKEN),
    expiraEm: SESSION_EXPIRATION,
    revogadaEm: null,
  });
}

function withValidCsrf(method: "put" | "delete") {
  const requestBuilder =
    method === "put"
      ? request(app).put(ADMIN_PATH)
      : request(app).delete(ADMIN_PATH);

  return requestBuilder
    .set("Cookie", SESSION_COOKIE)
    .set("Origin", env.WEB_ORIGIN)
    .set("x-csrf-token", CSRF_TOKEN);
}

beforeEach(() => {
  prismaMocks.sessionFindUnique.mockReset();
  prismaMocks.sessionFindFirst.mockReset();
  serviceMocks.buscarLogotipoImobiliaria.mockReset();
  serviceMocks.salvarLogotipoImobiliaria.mockReset();
  serviceMocks.removerLogotipoImobiliaria.mockReset();
});

describe("GET /configuracoes/logotipo", () => {
  it("returns only public display metadata without requiring an admin session", async () => {
    serviceMocks.buscarLogotipoImobiliaria.mockResolvedValue(LOGO);

    const response = await request(app).get(PUBLIC_PATH);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      logotipo: {
        url: LOGO.url,
        format: LOGO.format,
        width: LOGO.width,
        height: LOGO.height,
      },
    });
    expect(response.text).not.toContain(LOGO.storageKey);
  });

  it("returns null when no logo exists", async () => {
    serviceMocks.buscarLogotipoImobiliaria.mockResolvedValue(null);

    const response = await request(app).get(PUBLIC_PATH);

    expect(response.status, response.text).toBe(200);
    expect(response.body).toEqual({ logotipo: null });
  });
});

describe("admin logo routes", () => {
  it("requires authentication for the admin read route", async () => {
    const response = await request(app).get(ADMIN_PATH);

    expect(response.status).toBe(401);
    expect(serviceMocks.buscarLogotipoImobiliaria).not.toHaveBeenCalled();
  });

  it("requires authentication and CSRF before processing an upload", async () => {
    const unauthenticated = await request(app)
      .put(ADMIN_PATH)
      .attach("logotipo", PNG_LOGO, {
        filename: "logo.png",
        contentType: "image/png",
      });

    expect(unauthenticated.status).toBe(401);
    expect(serviceMocks.salvarLogotipoImobiliaria).not.toHaveBeenCalled();

    mockAuthenticatedSession();
    const csrfMissing = await request(app)
      .put(ADMIN_PATH)
      .set("Cookie", SESSION_COOKIE)
      .set("Origin", env.WEB_ORIGIN)
      .attach("logotipo", PNG_LOGO, {
        filename: "logo.png",
        contentType: "image/png",
      });

    expect(csrfMissing.status).toBe(403);
    expect(serviceMocks.salvarLogotipoImobiliaria).not.toHaveBeenCalled();
  });

  it("uploads for the authenticated administrator and omits the R2 key", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    serviceMocks.salvarLogotipoImobiliaria.mockResolvedValue(LOGO);

    const response = await withValidCsrf("put").attach("logotipo", PNG_LOGO, {
      filename: "logo.png",
      contentType: "image/png",
    });

    expect(response.status, response.text).toBe(200);
    expect(response.body).toEqual({
      logotipo: {
        url: LOGO.url,
        format: LOGO.format,
        width: LOGO.width,
        height: LOGO.height,
      },
    });
    expect(serviceMocks.salvarLogotipoImobiliaria).toHaveBeenCalledWith(
      ADMIN_ID,
      expect.objectContaining({ mimetype: "image/webp", format: "webp" }),
    );
    expect(response.text).not.toContain(LOGO.storageKey);
  });

  it("rejects a MIME/signature mismatch and unexpected multipart fields", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const mismatchedImage = await withValidCsrf("put").attach(
      "logotipo",
      PNG_LOGO,
      { filename: "logo.jpg", contentType: "image/jpeg" },
    );
    expect(mismatchedImage.status).toBe(400);

    const unexpectedField = await withValidCsrf("put")
      .field("arbitrary", "value")
      .attach("logotipo", PNG_LOGO, {
        filename: "logo.png",
        contentType: "image/png",
      });
    expect(unexpectedField.status).toBe(400);
    expect(serviceMocks.salvarLogotipoImobiliaria).not.toHaveBeenCalled();
  });

  it("requires authentication and CSRF to remove a logo", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    serviceMocks.removerLogotipoImobiliaria.mockResolvedValue(undefined);

    const response = await withValidCsrf("delete");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ logotipo: null });
    expect(serviceMocks.removerLogotipoImobiliaria).toHaveBeenCalledWith(ADMIN_ID);
  });
});
