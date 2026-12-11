import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";
import { app } from "../app.js";

const prismaMocks = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  sessionFindFirst: vi.fn(),
}));

const identidadeVisualServiceMocks = vi.hoisted(() => ({
  buscarIdentidadeVisual: vi.fn(),
  salvarIdentidadeVisual: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findUnique: prismaMocks.sessionFindUnique,
      findFirst: prismaMocks.sessionFindFirst,
    },
  },
}));

vi.mock("../services/identidade-visual.service.js", () => ({
  buscarIdentidadeVisual: identidadeVisualServiceMocks.buscarIdentidadeVisual,
  salvarIdentidadeVisual: identidadeVisualServiceMocks.salvarIdentidadeVisual,
}));

const IDENTIDADE_VISUAL_PATH = "/admin/configuracoes/identidade-visual";
const SESSION_TOKEN = "identidade-visual-routes-session-token";
const CSRF_TOKEN = "identidade-visual-routes-csrf-token";
const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const SESSION_ID = "session-id";
const SESSION_EXPIRATION = new Date("2099-01-01T00:00:00.000Z");
const SESSION_COOKIE = `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`;

const IDENTIDADE_VISUAL = {
  primaryColor: "#10243B",
  secondaryColor: "#FFFFFF",
  highlightColor: "#C69A45",
};
const IDENTIDADE_VISUAL_PERSONALIZADA = {
  primaryColor: "#183653",
  secondaryColor: "#F8FAFC",
  highlightColor: "#D4A64A",
};

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INVALID_CSRF_MESSAGE = "Token CSRF inválido.";
const INVALID_DATA_MESSAGE = "Dados da identidade visual inválidos.";
const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a operação de identidade visual. Tente novamente.";

function mockAuthenticatedSession() {
  prismaMocks.sessionFindUnique.mockResolvedValue({
    id: SESSION_ID,
    expiraEm: SESSION_EXPIRATION,
    revogadaEm: null,
    admin: {
      id: ADMIN_ID,
      ativo: true,
    },
  });
}

function mockValidCsrfSession() {
  prismaMocks.sessionFindFirst.mockResolvedValue({
    csrfTokenHash: hashToken(CSRF_TOKEN),
    expiraEm: SESSION_EXPIRATION,
    revogadaEm: null,
  });
}

function getWithSession() {
  return request(app)
    .get(IDENTIDADE_VISUAL_PATH)
    .set("Cookie", SESSION_COOKIE);
}

function putWithSession() {
  return request(app)
    .put(IDENTIDADE_VISUAL_PATH)
    .set("Cookie", SESSION_COOKIE);
}

function putWithValidCsrf() {
  return putWithSession()
    .set("Origin", env.WEB_ORIGIN)
    .set("x-csrf-token", CSRF_TOKEN);
}

function expectAuthenticationLookup() {
  expect(prismaMocks.sessionFindUnique).toHaveBeenCalledTimes(1);
  expect(prismaMocks.sessionFindUnique).toHaveBeenCalledWith({
    where: { tokenHash: hashToken(SESSION_TOKEN) },
    select: {
      id: true,
      expiraEm: true,
      revogadaEm: true,
      admin: {
        select: {
          id: true,
          ativo: true,
          corretorId: true,
          permissoes: true,
        },
      },
    },
  });
}

function expectCsrfLookup() {
  expect(prismaMocks.sessionFindFirst).toHaveBeenCalledTimes(1);
  expect(prismaMocks.sessionFindFirst).toHaveBeenCalledWith({
    where: {
      id: SESSION_ID,
      adminId: ADMIN_ID,
    },
    select: {
      csrfTokenHash: true,
      expiraEm: true,
      revogadaEm: true,
    },
  });
}

beforeEach(() => {
  prismaMocks.sessionFindUnique.mockReset();
  prismaMocks.sessionFindFirst.mockReset();
  identidadeVisualServiceMocks.buscarIdentidadeVisual.mockReset();
  identidadeVisualServiceMocks.salvarIdentidadeVisual.mockReset();
});

describe("GET /admin/configuracoes/identidade-visual", () => {
  it("returns an existing identity visual configuration", async () => {
    mockAuthenticatedSession();
    identidadeVisualServiceMocks.buscarIdentidadeVisual.mockResolvedValue(
      IDENTIDADE_VISUAL_PERSONALIZADA,
    );

    const response = await getWithSession();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      identidadeVisual: IDENTIDADE_VISUAL_PERSONALIZADA,
    });
    expectAuthenticationLookup();
    expect(
      identidadeVisualServiceMocks.buscarIdentidadeVisual,
    ).toHaveBeenCalledTimes(1);
  });

  it("returns defaults when there is no saved configuration", async () => {
    mockAuthenticatedSession();
    identidadeVisualServiceMocks.buscarIdentidadeVisual.mockResolvedValue(
      IDENTIDADE_VISUAL,
    );

    const response = await getWithSession();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ identidadeVisual: IDENTIDADE_VISUAL });
  });

  it("returns 401 without authentication", async () => {
    const response = await request(app).get(IDENTIDADE_VISUAL_PATH);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(
      identidadeVisualServiceMocks.buscarIdentidadeVisual,
    ).not.toHaveBeenCalled();
  });

  it("does not expose service errors", async () => {
    mockAuthenticatedSession();
    identidadeVisualServiceMocks.buscarIdentidadeVisual.mockRejectedValue(
      new Error("sensitive identity visual error"),
    );

    const response = await getWithSession();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: INTERNAL_ERROR_MESSAGE });
    expect(response.text).not.toContain("sensitive identity visual error");
  });
});

describe("PUT /admin/configuracoes/identidade-visual", () => {
  it("saves colors using the authenticated administrator ID", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    identidadeVisualServiceMocks.salvarIdentidadeVisual.mockResolvedValue(
      IDENTIDADE_VISUAL_PERSONALIZADA,
    );

    const response = await putWithValidCsrf().send(
      IDENTIDADE_VISUAL_PERSONALIZADA,
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      identidadeVisual: IDENTIDADE_VISUAL_PERSONALIZADA,
    });
    expectAuthenticationLookup();
    expectCsrfLookup();
    expect(
      identidadeVisualServiceMocks.salvarIdentidadeVisual,
    ).toHaveBeenCalledWith(ADMIN_ID, IDENTIDADE_VISUAL_PERSONALIZADA);
  });

  it("returns 401 without authentication", async () => {
    const response = await request(app)
      .put(IDENTIDADE_VISUAL_PATH)
      .send(IDENTIDADE_VISUAL);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expect(
      identidadeVisualServiceMocks.salvarIdentidadeVisual,
    ).not.toHaveBeenCalled();
  });

  it("returns 403 when CSRF token is absent", async () => {
    mockAuthenticatedSession();

    const response = await putWithSession()
      .set("Origin", env.WEB_ORIGIN)
      .send(IDENTIDADE_VISUAL);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expectAuthenticationLookup();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expect(
      identidadeVisualServiceMocks.salvarIdentidadeVisual,
    ).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid colors without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf().send({
      ...IDENTIDADE_VISUAL,
      primaryColor: "navy",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_DATA_MESSAGE });
    expectAuthenticationLookup();
    expectCsrfLookup();
    expect(
      identidadeVisualServiceMocks.salvarIdentidadeVisual,
    ).not.toHaveBeenCalled();
  });

  it("rejects an administrator ID supplied by the client", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf().send({
      ...IDENTIDADE_VISUAL,
      atualizadoPorId: "client-controlled-admin-id",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_DATA_MESSAGE });
    expect(
      identidadeVisualServiceMocks.salvarIdentidadeVisual,
    ).not.toHaveBeenCalled();
  });

  it("does not expose service errors", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    identidadeVisualServiceMocks.salvarIdentidadeVisual.mockRejectedValue(
      new Error("sensitive identity visual error"),
    );

    const response = await putWithValidCsrf().send(IDENTIDADE_VISUAL);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: INTERNAL_ERROR_MESSAGE });
    expect(response.text).not.toContain("sensitive identity visual error");
  });
});
