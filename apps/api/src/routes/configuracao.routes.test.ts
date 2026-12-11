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

const configuracaoServiceMocks = vi.hoisted(() => ({
  buscarDadosImobiliaria: vi.fn(),
  salvarDadosImobiliaria: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findUnique: prismaMocks.sessionFindUnique,
      findFirst: prismaMocks.sessionFindFirst,
    },
  },
}));

vi.mock("../services/dados-imobiliaria.service.js", () => ({
  buscarDadosImobiliaria: configuracaoServiceMocks.buscarDadosImobiliaria,
  salvarDadosImobiliaria: configuracaoServiceMocks.salvarDadosImobiliaria,
}));

const CONFIGURACAO_PATH = "/admin/configuracoes/dados-imobiliaria";
const SESSION_TOKEN = "configuracao-routes-session-token";
const CSRF_TOKEN = "configuracao-routes-csrf-token";
const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const SESSION_ID = "session-id";
const SESSION_EXPIRATION = new Date("2099-01-01T00:00:00.000Z");
const SESSION_COOKIE = `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`;

const DADOS_VALIDOS = {
  nome: "Imobiliária Central",
  whatsapp: "+55 (11) 99999-8888",
};
const DADOS_COMPLETOS = {
  ...DADOS_VALIDOS,
  telefone: "",
  email: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
};
const DADOS_INICIAIS = {
  nome: "",
  telefone: "",
  whatsapp: "",
  email: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
};

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INVALID_CSRF_MESSAGE = "Token CSRF inválido.";
const INVALID_DATA_MESSAGE = "Dados da imobiliária inválidos.";
const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a operação nos dados da imobiliária. Tente novamente.";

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
  return request(app).get(CONFIGURACAO_PATH).set("Cookie", SESSION_COOKIE);
}

function putWithSession() {
  return request(app).put(CONFIGURACAO_PATH).set("Cookie", SESSION_COOKIE);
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
  configuracaoServiceMocks.buscarDadosImobiliaria.mockReset();
  configuracaoServiceMocks.salvarDadosImobiliaria.mockReset();
});

describe("GET /admin/configuracoes/dados-imobiliaria", () => {
  it("returns existing configuration for an authenticated administrator", async () => {
    mockAuthenticatedSession();
    configuracaoServiceMocks.buscarDadosImobiliaria.mockResolvedValue(
      DADOS_COMPLETOS,
    );

    const response = await getWithSession();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ dadosImobiliaria: DADOS_COMPLETOS });
    expectAuthenticationLookup();
    expect(configuracaoServiceMocks.buscarDadosImobiliaria).toHaveBeenCalledTimes(1);
  });

  it("returns the empty structure when no configuration exists", async () => {
    mockAuthenticatedSession();
    configuracaoServiceMocks.buscarDadosImobiliaria.mockResolvedValue(
      DADOS_INICIAIS,
    );

    const response = await getWithSession();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ dadosImobiliaria: DADOS_INICIAIS });
    expect(configuracaoServiceMocks.buscarDadosImobiliaria).toHaveBeenCalledTimes(1);
  });

  it("returns 401 without an authenticated administrator", async () => {
    const response = await request(app).get(CONFIGURACAO_PATH);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(configuracaoServiceMocks.buscarDadosImobiliaria).not.toHaveBeenCalled();
  });

  it("does not expose service errors", async () => {
    mockAuthenticatedSession();
    configuracaoServiceMocks.buscarDadosImobiliaria.mockRejectedValue(
      new Error("sensitive service detail"),
    );

    const response = await getWithSession();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: INTERNAL_ERROR_MESSAGE });
    expect(response.text).not.toContain("sensitive service detail");
  });
});

describe("PUT /admin/configuracoes/dados-imobiliaria", () => {
  it("saves valid data and uses the authenticated administrator ID", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    configuracaoServiceMocks.salvarDadosImobiliaria.mockResolvedValue(
      DADOS_COMPLETOS,
    );

    const response = await putWithValidCsrf().send(DADOS_VALIDOS);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ dadosImobiliaria: DADOS_COMPLETOS });
    expectAuthenticationLookup();
    expectCsrfLookup();
    expect(configuracaoServiceMocks.salvarDadosImobiliaria).toHaveBeenCalledWith(
      ADMIN_ID,
      DADOS_VALIDOS,
    );
  });

  it("returns 401 without an authenticated administrator", async () => {
    const response = await request(app)
      .put(CONFIGURACAO_PATH)
      .send(DADOS_VALIDOS);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expect(configuracaoServiceMocks.salvarDadosImobiliaria).not.toHaveBeenCalled();
  });

  it("returns 403 when the CSRF token is absent", async () => {
    mockAuthenticatedSession();

    const response = await putWithSession()
      .set("Origin", env.WEB_ORIGIN)
      .send(DADOS_VALIDOS);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expectAuthenticationLookup();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expect(configuracaoServiceMocks.salvarDadosImobiliaria).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid data without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf().send({
      ...DADOS_VALIDOS,
      email: "email-invalido",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_DATA_MESSAGE });
    expectAuthenticationLookup();
    expectCsrfLookup();
    expect(configuracaoServiceMocks.salvarDadosImobiliaria).not.toHaveBeenCalled();
  });

  it("returns 500 without exposing service errors", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    configuracaoServiceMocks.salvarDadosImobiliaria.mockRejectedValue(
      new Error("sensitive service detail"),
    );

    const response = await putWithValidCsrf().send(DADOS_VALIDOS);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: INTERNAL_ERROR_MESSAGE });
    expect(response.text).not.toContain("sensitive service detail");
    expect(configuracaoServiceMocks.salvarDadosImobiliaria).toHaveBeenCalledWith(
      ADMIN_ID,
      DADOS_VALIDOS,
    );
  });

  it("rejects administrator identifiers supplied in the request body", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf().send({
      ...DADOS_VALIDOS,
      atualizadoPorId: "attacker-controlled-id",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_DATA_MESSAGE });
    expect(configuracaoServiceMocks.salvarDadosImobiliaria).not.toHaveBeenCalled();
  });
});
