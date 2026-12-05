import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";
import { requireCsrfToken } from "./csrf.middleware.js";

const { findFirst } = vi.hoisted(() => ({
  findFirst: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findFirst,
    },
  },
}));

const INVALID_ORIGIN_MESSAGE = "Origem não permitida.";
const INVALID_CSRF_TOKEN_MESSAGE = "Token CSRF inválido.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível validar a requisição. Tente novamente.";
const CSRF_TOKEN = "csrf-token";
const AUTHENTICATED_ADMIN = {
  id: "admin-id",
  sessionId: "session-id",
};

type MiddlewareRequestOptions = {
  origin?: string;
  csrfToken?: string;
  authenticatedAdmin?: typeof AUTHENTICATED_ADMIN;
};

function createValidSession() {
  return {
    csrfTokenHash: hashToken(CSRF_TOKEN),
    expiraEm: new Date("2099-01-01T00:00:00.000Z"),
    revogadaEm: null,
  };
}

async function invokeMiddleware(options: MiddlewareRequestOptions) {
  const headers: Record<string, string | undefined> = {
    origin: options.origin,
    "x-csrf-token": options.csrfToken,
  };
  const request = {
    authenticatedAdmin: options.authenticatedAdmin,
    get: vi.fn((name: string) => headers[name.toLowerCase()]),
  } as unknown as Request;
  const response = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
  const next = vi.fn<(error?: unknown) => void>();

  await requireCsrfToken(request, response, next);

  return { response, next };
}

function expectForbidden(
  response: Response,
  next: (error?: unknown) => void,
  message: string,
) {
  expect(response.status).toHaveBeenCalledWith(403);
  expect(response.status).toHaveBeenCalledTimes(1);
  expect(response.json).toHaveBeenCalledWith({ message });
  expect(response.json).toHaveBeenCalledTimes(1);
  expect(next).not.toHaveBeenCalled();
}

function expectFindFirstCalledOnce() {
  expect(findFirst).toHaveBeenCalledTimes(1);
  expect(findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: AUTHENTICATED_ADMIN.sessionId,
        adminId: AUTHENTICATED_ADMIN.id,
      },
    }),
  );
}

describe("requireCsrfToken", () => {
  beforeEach(() => {
    findFirst.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 403 when the Origin header is absent", async () => {
    const { response, next } = await invokeMiddleware({
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_ORIGIN_MESSAGE);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns 403 when the Origin header does not match WEB_ORIGIN", async () => {
    const { response, next } = await invokeMiddleware({
      origin: "https://invalid.example",
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_ORIGIN_MESSAGE);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns 403 when the authenticated administrator is absent", async () => {
    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: CSRF_TOKEN,
    });

    expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns 403 when the CSRF header is absent", async () => {
    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns 403 when the CSRF header is empty", async () => {
    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: "",
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns 403 when the session does not exist", async () => {
    findFirst.mockResolvedValue(null);

    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
    expectFindFirstCalledOnce();
  });

  it("returns 403 when the session is revoked", async () => {
    findFirst.mockResolvedValue({
      ...createValidSession(),
      revogadaEm: new Date("2026-01-01T00:00:00.000Z"),
    });

    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
    expectFindFirstCalledOnce();
  });

  it("returns 403 when the session is expired", async () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    vi.useFakeTimers();

    try {
      vi.setSystemTime(now);
      findFirst.mockResolvedValue({
        ...createValidSession(),
        expiraEm: new Date(now.getTime() - 1),
      });

      const { response, next } = await invokeMiddleware({
        origin: env.WEB_ORIGIN,
        csrfToken: CSRF_TOKEN,
        authenticatedAdmin: AUTHENTICATED_ADMIN,
      });

      expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
      expectFindFirstCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns 403 when the session expires exactly now", async () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    vi.useFakeTimers();

    try {
      vi.setSystemTime(now);
      findFirst.mockResolvedValue({
        ...createValidSession(),
        expiraEm: now,
      });

      const { response, next } = await invokeMiddleware({
        origin: env.WEB_ORIGIN,
        csrfToken: CSRF_TOKEN,
        authenticatedAdmin: AUTHENTICATED_ADMIN,
      });

      expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
      expectFindFirstCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns 403 when the CSRF token does not match the stored hash", async () => {
    findFirst.mockResolvedValue({
      ...createValidSession(),
      csrfTokenHash: hashToken("different-csrf-token"),
    });

    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expectForbidden(response, next, INVALID_CSRF_TOKEN_MESSAGE);
    expectFindFirstCalledOnce();
  });

  it("calls next once when the session and CSRF token are valid", async () => {
    findFirst.mockResolvedValue(createValidSession());

    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
    expectFindFirstCalledOnce();
  });

  it("returns 500 when the Prisma query fails", async () => {
    findFirst.mockRejectedValue(new Error("database failure"));

    const { response, next } = await invokeMiddleware({
      origin: env.WEB_ORIGIN,
      csrfToken: CSRF_TOKEN,
      authenticatedAdmin: AUTHENTICATED_ADMIN,
    });

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.status).toHaveBeenCalledTimes(1);
    expect(response.json).toHaveBeenCalledWith({ message: INTERNAL_ERROR_MESSAGE });
    expect(response.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expectFindFirstCalledOnce();
  });
});
