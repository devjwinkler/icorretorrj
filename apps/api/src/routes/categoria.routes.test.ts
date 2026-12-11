import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";
import {
  CategoriaConflitoError,
  CategoriaNaoEncontradaError,
  CategoriaNomeDuplicadoError,
} from "../services/categoria.service.js";
import { app } from "../app.js";

const prismaMocks = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  sessionFindFirst: vi.fn(),
}));

const categoriaServiceMocks = vi.hoisted(() => ({
  criarCategoria: vi.fn(),
  listarCategorias: vi.fn(),
  buscarCategoriaPorId: vi.fn(),
  atualizarCategoria: vi.fn(),
  ativarCategoria: vi.fn(),
  desativarCategoria: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findUnique: prismaMocks.sessionFindUnique,
      findFirst: prismaMocks.sessionFindFirst,
    },
  },
}));

vi.mock("../services/categoria.service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/categoria.service.js")>();

  return {
    ...actual,
    criarCategoria: categoriaServiceMocks.criarCategoria,
    listarCategorias: categoriaServiceMocks.listarCategorias,
    buscarCategoriaPorId: categoriaServiceMocks.buscarCategoriaPorId,
    atualizarCategoria: categoriaServiceMocks.atualizarCategoria,
    ativarCategoria: categoriaServiceMocks.ativarCategoria,
    desativarCategoria: categoriaServiceMocks.desativarCategoria,
  };
});

const CATEGORIAS_PATH = "/admin/categorias";
const CATEGORIA_ID = "550e8400-e29b-41d4-a716-446655440000";
const SESSION_TOKEN = "categoria-routes-session-token";
const CSRF_TOKEN = "categoria-routes-csrf-token";
const ADMIN_ID = "admin-id";
const SESSION_ID = "session-id";
const SESSION_EXPIRATION = new Date("2099-01-01T00:00:00.000Z");
const SESSION_COOKIE = `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`;

const CATEGORIA = {
  id: CATEGORIA_ID,
  nome: "Casas",
  slug: "casas",
  ativa: true,
};
const CATEGORIAS = [CATEGORIA];

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const AUTH_INTERNAL_ERROR_MESSAGE =
  "Não foi possível autenticar a requisição. Tente novamente.";
const INVALID_ORIGIN_MESSAGE = "Origem não permitida.";
const INVALID_CSRF_MESSAGE = "Token CSRF inválido.";
const INVALID_CATEGORY_DATA_MESSAGE = "Dados da categoria inválidos.";
const INVALID_CATEGORY_ID_MESSAGE = "Categoria inválida.";
const INVALID_CATEGORY_FILTER_MESSAGE = "Filtros de categorias inválidos.";
const CATEGORY_NOT_FOUND_MESSAGE = "Categoria não encontrada.";
const DUPLICATE_CATEGORY_MESSAGE = "Já existe uma categoria com este nome.";
const CATEGORY_INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a operação na categoria. Tente novamente.";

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

function getWithSession(path: string) {
  return request(app).get(path).set("Cookie", SESSION_COOKIE);
}

function postWithSession(path: string) {
  return request(app).post(path).set("Cookie", SESSION_COOKIE);
}

function patchWithSession(path: string) {
  return request(app).patch(path).set("Cookie", SESSION_COOKIE);
}

function postWithValidCsrf(path: string) {
  return postWithSession(path)
    .set("Origin", env.WEB_ORIGIN)
    .set("x-csrf-token", CSRF_TOKEN);
}

function patchWithValidCsrf(path: string) {
  return patchWithSession(path)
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

function expectNoCategoryServiceCalls() {
  expect(categoriaServiceMocks.criarCategoria).not.toHaveBeenCalled();
  expect(categoriaServiceMocks.listarCategorias).not.toHaveBeenCalled();
  expect(categoriaServiceMocks.buscarCategoriaPorId).not.toHaveBeenCalled();
  expect(categoriaServiceMocks.atualizarCategoria).not.toHaveBeenCalled();
  expect(categoriaServiceMocks.ativarCategoria).not.toHaveBeenCalled();
  expect(categoriaServiceMocks.desativarCategoria).not.toHaveBeenCalled();
}

beforeEach(() => {
  prismaMocks.sessionFindUnique.mockReset();
  prismaMocks.sessionFindFirst.mockReset();
  categoriaServiceMocks.criarCategoria.mockReset();
  categoriaServiceMocks.listarCategorias.mockReset();
  categoriaServiceMocks.buscarCategoriaPorId.mockReset();
  categoriaServiceMocks.atualizarCategoria.mockReset();
  categoriaServiceMocks.ativarCategoria.mockReset();
  categoriaServiceMocks.desativarCategoria.mockReset();
});

describe("guards das rotas de categorias", () => {
  it("returns 401 when the session cookie is absent", async () => {
    const response = await request(app).get(CATEGORIAS_PATH);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(prismaMocks.sessionFindUnique).not.toHaveBeenCalled();
    expectNoCategoryServiceCalls();
  });

  it("returns 401 for an invalid session before checking CSRF", async () => {
    prismaMocks.sessionFindUnique.mockResolvedValue(null);

    const response = await postWithSession(CATEGORIAS_PATH)
      .set("Origin", env.WEB_ORIGIN)
      .set("x-csrf-token", CSRF_TOKEN)
      .send({ nome: "Casas" });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expectAuthenticationLookup();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectNoCategoryServiceCalls();
  });

  it("returns 500 when authentication session lookup fails", async () => {
    prismaMocks.sessionFindUnique.mockRejectedValue(new Error("session query failed"));

    const response = await getWithSession(CATEGORIAS_PATH);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: AUTH_INTERNAL_ERROR_MESSAGE });
    expectAuthenticationLookup();
    expectNoCategoryServiceCalls();
  });

  it("blocks a mutation when Origin is absent", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(CATEGORIAS_PATH)
      .send({ nome: "Casas" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_ORIGIN_MESSAGE });
    expectAuthenticationLookup();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectNoCategoryServiceCalls();
  });

  it("blocks a mutation when Origin is invalid", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(CATEGORIAS_PATH)
      .set("Origin", "https://invalid.example")
      .send({ nome: "Casas" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_ORIGIN_MESSAGE });
    expectAuthenticationLookup();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectNoCategoryServiceCalls();
  });

  it("returns 403 when a mutation has no CSRF token", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(CATEGORIAS_PATH)
      .set("Origin", env.WEB_ORIGIN)
      .send({ nome: "Casas" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expectAuthenticationLookup();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectNoCategoryServiceCalls();
  });

  it("returns 403 when a mutation has an invalid CSRF token", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await patchWithSession(`${CATEGORIAS_PATH}/${CATEGORIA_ID}`)
      .set("Origin", env.WEB_ORIGIN)
      .set("x-csrf-token", "incorrect-csrf-token")
      .send({ nome: "Casas novas" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expectAuthenticationLookup();
    expectCsrfLookup();
    expectNoCategoryServiceCalls();
  });
});

describe("POST /admin/categorias", () => {
  it("creates a category with a valid session and CSRF token", async () => {
    const categoria = { ...CATEGORIA, nome: "Imóveis" };
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.criarCategoria.mockResolvedValue(categoria);

    const response = await postWithValidCsrf(CATEGORIAS_PATH).send({
      nome: "  Imóveis  ",
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ categoria });
    expect(categoriaServiceMocks.criarCategoria).toHaveBeenCalledTimes(1);
    expect(categoriaServiceMocks.criarCategoria).toHaveBeenCalledWith({
      nome: "Imóveis",
    });
    expectAuthenticationLookup();
    expectCsrfLookup();
  });

  it("returns 400 for an invalid body without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(CATEGORIAS_PATH).send({
      nome: "",
      extra: true,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_DATA_MESSAGE });
    expect(categoriaServiceMocks.criarCategoria).not.toHaveBeenCalled();
    expectAuthenticationLookup();
    expectCsrfLookup();
  });

  it("returns 409 when the service reports a duplicate name", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.criarCategoria.mockRejectedValue(
      new CategoriaNomeDuplicadoError(),
    );

    const response = await postWithValidCsrf(CATEGORIAS_PATH).send({
      nome: "Casas",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: DUPLICATE_CATEGORY_MESSAGE });
    expect(categoriaServiceMocks.criarCategoria).toHaveBeenCalledWith({
      nome: "Casas",
    });
  });

  it("returns 409 when the service reports a transaction conflict", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.criarCategoria.mockRejectedValue(
      new CategoriaConflitoError(),
    );

    const response = await postWithValidCsrf(CATEGORIAS_PATH).send({
      nome: "Casas",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
    expect(categoriaServiceMocks.criarCategoria).toHaveBeenCalledWith({
      nome: "Casas",
    });
  });

  it("returns 500 when the service fails unexpectedly", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.criarCategoria.mockRejectedValue(
      new Error("unexpected category error"),
    );

    const response = await postWithValidCsrf(CATEGORIAS_PATH).send({
      nome: "Casas",
    });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
    expect(categoriaServiceMocks.criarCategoria).toHaveBeenCalledWith({
      nome: "Casas",
    });
  });
});

describe("GET /admin/categorias", () => {
  it("lists categories without Origin or CSRF", async () => {
    mockAuthenticatedSession();
    categoriaServiceMocks.listarCategorias.mockResolvedValue(CATEGORIAS);

    const response = await getWithSession(CATEGORIAS_PATH);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ categorias: CATEGORIAS });
    expect(categoriaServiceMocks.listarCategorias).toHaveBeenCalledWith({});
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectAuthenticationLookup();
  });

  it.each([
    ["true", true],
    ["false", false],
  ])("passes ativa=%s as %s to the service", async (filter, expected) => {
    mockAuthenticatedSession();
    categoriaServiceMocks.listarCategorias.mockResolvedValue(CATEGORIAS);

    const response = await getWithSession(CATEGORIAS_PATH).query({ ativa: filter });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ categorias: CATEGORIAS });
    expect(categoriaServiceMocks.listarCategorias).toHaveBeenCalledWith({
      ativa: expected,
    });
  });

  it("returns 400 for an invalid query without calling the service", async () => {
    mockAuthenticatedSession();

    const response = await getWithSession(CATEGORIAS_PATH).query({ ativa: "yes" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_FILTER_MESSAGE });
    expect(categoriaServiceMocks.listarCategorias).not.toHaveBeenCalled();
  });

  it("returns 500 when listing fails unexpectedly", async () => {
    mockAuthenticatedSession();
    categoriaServiceMocks.listarCategorias.mockRejectedValue(
      new Error("category list failed"),
    );

    const response = await getWithSession(CATEGORIAS_PATH);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
    expect(categoriaServiceMocks.listarCategorias).toHaveBeenCalledWith({});
  });
});

describe("GET /admin/categorias/:id", () => {
  const path = `${CATEGORIAS_PATH}/${CATEGORIA_ID}`;

  it("returns an existing category", async () => {
    mockAuthenticatedSession();
    categoriaServiceMocks.buscarCategoriaPorId.mockResolvedValue(CATEGORIA);

    const response = await getWithSession(path);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ categoria: CATEGORIA });
    expect(categoriaServiceMocks.buscarCategoriaPorId).toHaveBeenCalledWith(
      CATEGORIA_ID,
    );
  });

  it("returns 400 for an invalid ID without calling the service", async () => {
    mockAuthenticatedSession();

    const response = await getWithSession(`${CATEGORIAS_PATH}/invalid-id`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_ID_MESSAGE });
    expect(categoriaServiceMocks.buscarCategoriaPorId).not.toHaveBeenCalled();
  });

  it("returns 404 when the category does not exist", async () => {
    mockAuthenticatedSession();
    categoriaServiceMocks.buscarCategoriaPorId.mockRejectedValue(
      new CategoriaNaoEncontradaError(),
    );

    const response = await getWithSession(path);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: CATEGORY_NOT_FOUND_MESSAGE });
    expect(categoriaServiceMocks.buscarCategoriaPorId).toHaveBeenCalledWith(
      CATEGORIA_ID,
    );
  });

  it("returns 500 when the lookup fails unexpectedly", async () => {
    mockAuthenticatedSession();
    categoriaServiceMocks.buscarCategoriaPorId.mockRejectedValue(
      new Error("category lookup failed"),
    );

    const response = await getWithSession(path);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
  });
});

describe("PATCH /admin/categorias/:id", () => {
  const path = `${CATEGORIAS_PATH}/${CATEGORIA_ID}`;

  it("updates a category with a valid session and CSRF token", async () => {
    const categoria = { ...CATEGORIA, nome: "Casas novas" };
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.atualizarCategoria.mockResolvedValue(categoria);

    const response = await patchWithValidCsrf(path).send({
      nome: "  Casas novas  ",
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ categoria });
    expect(categoriaServiceMocks.atualizarCategoria).toHaveBeenCalledWith(
      CATEGORIA_ID,
      { nome: "Casas novas" },
    );
    expectAuthenticationLookup();
    expectCsrfLookup();
  });

  it("returns 400 for an invalid ID without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await patchWithValidCsrf(`${CATEGORIAS_PATH}/invalid-id`).send({
      nome: "Casas",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_ID_MESSAGE });
    expect(categoriaServiceMocks.atualizarCategoria).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid body without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await patchWithValidCsrf(path).send({ extra: true });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_DATA_MESSAGE });
    expect(categoriaServiceMocks.atualizarCategoria).not.toHaveBeenCalled();
  });

  it("returns 404 when the category does not exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.atualizarCategoria.mockRejectedValue(
      new CategoriaNaoEncontradaError(),
    );

    const response = await patchWithValidCsrf(path).send({ nome: "Casas" });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: CATEGORY_NOT_FOUND_MESSAGE });
    expect(categoriaServiceMocks.atualizarCategoria).toHaveBeenCalledWith(
      CATEGORIA_ID,
      { nome: "Casas" },
    );
  });

  it("returns 409 when the new name is already in use", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.atualizarCategoria.mockRejectedValue(
      new CategoriaNomeDuplicadoError(),
    );

    const response = await patchWithValidCsrf(path).send({ nome: "CASAS" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: DUPLICATE_CATEGORY_MESSAGE });
    expect(categoriaServiceMocks.atualizarCategoria).toHaveBeenCalledWith(
      CATEGORIA_ID,
      { nome: "CASAS" },
    );
  });

  it("returns 409 when the update encounters a transaction conflict", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.atualizarCategoria.mockRejectedValue(
      new CategoriaConflitoError(),
    );

    const response = await patchWithValidCsrf(path).send({ nome: "Casas" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
    expect(categoriaServiceMocks.atualizarCategoria).toHaveBeenCalledWith(
      CATEGORIA_ID,
      { nome: "Casas" },
    );
  });

  it("returns 500 when the update fails unexpectedly", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.atualizarCategoria.mockRejectedValue(
      new Error("category update failed"),
    );

    const response = await patchWithValidCsrf(path).send({ nome: "Casas" });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
  });
});

describe("PATCH /admin/categorias/:id/ativar", () => {
  const path = `${CATEGORIAS_PATH}/${CATEGORIA_ID}/ativar`;

  it("activates an existing category", async () => {
    const categoria = { ...CATEGORIA, ativa: true };
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.ativarCategoria.mockResolvedValue(categoria);

    const response = await patchWithValidCsrf(path).send({});

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ categoria });
    expect(categoriaServiceMocks.ativarCategoria).toHaveBeenCalledWith(CATEGORIA_ID);
  });

  it("returns 400 for an invalid ID without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await patchWithValidCsrf(
      `${CATEGORIAS_PATH}/invalid-id/ativar`,
    ).send({});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_ID_MESSAGE });
    expect(categoriaServiceMocks.ativarCategoria).not.toHaveBeenCalled();
  });

  it("returns 404 when the category does not exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.ativarCategoria.mockRejectedValue(
      new CategoriaNaoEncontradaError(),
    );

    const response = await patchWithValidCsrf(path).send({});

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: CATEGORY_NOT_FOUND_MESSAGE });
    expect(categoriaServiceMocks.ativarCategoria).toHaveBeenCalledWith(CATEGORIA_ID);
  });

  it("returns 500 when activation fails unexpectedly", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.ativarCategoria.mockRejectedValue(
      new Error("category activation failed"),
    );

    const response = await patchWithValidCsrf(path).send({});

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
  });
});

describe("PATCH /admin/categorias/:id/desativar", () => {
  const path = `${CATEGORIAS_PATH}/${CATEGORIA_ID}/desativar`;

  it("deactivates an existing category", async () => {
    const categoria = { ...CATEGORIA, ativa: false };
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.desativarCategoria.mockResolvedValue(categoria);

    const response = await patchWithValidCsrf(path).send({});

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ categoria });
    expect(categoriaServiceMocks.desativarCategoria).toHaveBeenCalledWith(
      CATEGORIA_ID,
    );
  });

  it("returns 400 for an invalid ID without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await patchWithValidCsrf(
      `${CATEGORIAS_PATH}/invalid-id/desativar`,
    ).send({});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_CATEGORY_ID_MESSAGE });
    expect(categoriaServiceMocks.desativarCategoria).not.toHaveBeenCalled();
  });

  it("returns 404 when the category does not exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.desativarCategoria.mockRejectedValue(
      new CategoriaNaoEncontradaError(),
    );

    const response = await patchWithValidCsrf(path).send({});

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: CATEGORY_NOT_FOUND_MESSAGE });
    expect(categoriaServiceMocks.desativarCategoria).toHaveBeenCalledWith(
      CATEGORIA_ID,
    );
  });

  it("returns 500 when deactivation fails unexpectedly", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    categoriaServiceMocks.desativarCategoria.mockRejectedValue(
      new Error("category deactivation failed"),
    );

    const response = await patchWithValidCsrf(path).send({});

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: CATEGORY_INTERNAL_ERROR_MESSAGE });
  });
});
