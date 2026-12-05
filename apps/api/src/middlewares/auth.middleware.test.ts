import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { hashToken } from "../lib/session.js";
import { requireAuthenticatedAdmin } from "./auth.middleware.js";

const { findUnique } = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findUnique,
    },
  },
}));

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível autenticar a requisição. Tente novamente.";
const SESSION_TOKEN = "session-token";

function createValidSession() {
  return {
    id: "session-id",
    expiraEm: new Date("2099-01-01T00:00:00.000Z"),
    revogadaEm: null,
    admin: {
      id: "admin-id",
      ativo: true,
    },
  };
}

async function invokeMiddleware(cookies: Record<string, unknown>) {
  const request = { cookies } as Request;
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
  const next = vi.fn<(error?: unknown) => void>();

  await requireAuthenticatedAdmin(request, response, next);

  return { request, response, next };
}

function expectUnauthorized(response: Response, next: (error?: unknown) => void) {
  expect(response.status).toHaveBeenCalledWith(401);
  expect(response.status).toHaveBeenCalledTimes(1);
  expect(response.json).toHaveBeenCalledWith({ message: INVALID_SESSION_MESSAGE });
  expect(response.json).toHaveBeenCalledTimes(1);
  expect(next).not.toHaveBeenCalled();
}

describe("requireAuthenticatedAdmin", () => {
  beforeEach(() => {
    findUnique.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when the session cookie is absent", async () => {
    const { response, next } = await invokeMiddleware({});

    expectUnauthorized(response, next);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns 401 when the session cookie is empty", async () => {
    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: "",
    });

    expectUnauthorized(response, next);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns 401 when the session cookie value is not a string", async () => {
    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: 123,
    });

    expectUnauthorized(response, next);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns 401 when the session does not exist", async () => {
    findUnique.mockResolvedValue(null);

    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: SESSION_TOKEN,
    });

    expectUnauthorized(response, next);
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it("returns 401 when the session is revoked", async () => {
    findUnique.mockResolvedValue({
      ...createValidSession(),
      revogadaEm: new Date("2026-01-01T00:00:00.000Z"),
    });

    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: SESSION_TOKEN,
    });

    expectUnauthorized(response, next);
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it("returns 401 when the session is expired", async () => {
    findUnique.mockResolvedValue({
      ...createValidSession(),
      expiraEm: new Date("2000-01-01T00:00:00.000Z"),
    });

    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: SESSION_TOKEN,
    });

    expectUnauthorized(response, next);
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it("returns 401 when the administrator is inactive", async () => {
    findUnique.mockResolvedValue({
      ...createValidSession(),
      admin: {
        id: "admin-id",
        ativo: false,
      },
    });

    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: SESSION_TOKEN,
    });

    expectUnauthorized(response, next);
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it("sets the authenticated administrator and calls next for a valid session", async () => {
    findUnique.mockResolvedValue(createValidSession());

    const { request, response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: SESSION_TOKEN,
    });

    expect(request.authenticatedAdmin).toEqual({
      id: "admin-id",
      sessionId: "session-id",
    });
    expect(next).toHaveBeenCalledOnce();
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tokenHash: hashToken(SESSION_TOKEN) },
      }),
    );
  });

  it("returns 500 when the Prisma query fails", async () => {
    findUnique.mockRejectedValue(new Error("database failure"));

    const { response, next } = await invokeMiddleware({
      [SESSION_COOKIE_NAME]: SESSION_TOKEN,
    });

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.status).toHaveBeenCalledTimes(1);
    expect(response.json).toHaveBeenCalledWith({ message: INTERNAL_ERROR_MESSAGE });
    expect(response.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});
