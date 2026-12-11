import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { env } from "../config/env.js";
import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { hashToken } from "../lib/session.js";
import { app } from "../app.js";

const {
  adminFindUnique,
  adminUpdate,
  sessionCreate,
  sessionFindUnique,
  sessionUpdateMany,
  transaction,
  bcryptCompare,
} = vi.hoisted(() => ({
  adminFindUnique: vi.fn(),
  adminUpdate: vi.fn(),
  sessionCreate: vi.fn(),
  sessionFindUnique: vi.fn(),
  sessionUpdateMany: vi.fn(),
  transaction: vi.fn(),
  bcryptCompare: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    admin: {
      findUnique: adminFindUnique,
      update: adminUpdate,
    },
    sessao: {
      create: sessionCreate,
      findUnique: sessionFindUnique,
      updateMany: sessionUpdateMany,
    },
    $transaction: transaction,
  },
}));

vi.mock("bcrypt", () => ({
  default: {
    compare: bcryptCompare,
  },
}));

const VALID_LOGIN = {
  email: "admin@example.com",
  senha: "senha-segura",
};
const ADMIN = {
  id: "admin-id",
  nome: "Admin de Teste",
  email: "admin@example.com",
  senhaHash: "bcrypt-hash",
  ativo: true,
};
const SESSION_TOKEN = "session-token";
const CSRF_TOKEN = "csrf-token";
const INVALID_ORIGIN_MESSAGE = "Origem não permitida.";
const INVALID_LOGIN_DATA_MESSAGE = "Informe e-mail e senha válidos.";
const INVALID_CREDENTIALS_MESSAGE = "E-mail ou senha inválidos.";
const INVALID_CSRF_TOKEN_MESSAGE = "Token CSRF inválido.";
const LOGIN_INTERNAL_ERROR_MESSAGE = "Não foi possível concluir o login. Tente novamente.";
const LOGOUT_INTERNAL_ERROR_MESSAGE = "Não foi possível concluir o logout. Tente novamente.";

function loginRequest(body: typeof VALID_LOGIN = VALID_LOGIN) {
  return request(app)
    .post("/auth/login")
    .set("Origin", env.WEB_ORIGIN)
    .send(body);
}

function logoutRequest() {
  return request(app).post("/auth/logout").set("Origin", env.WEB_ORIGIN);
}

function logoutRequestWithSession() {
  return logoutRequest().set("Cookie", `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`);
}

function getSessionCookieHeader(setCookie: string[] | undefined): string | undefined {
  return setCookie?.find((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=`));
}

function expectClearedSessionCookie(setCookieHeaders: string[] | undefined) {
  const setCookie = getSessionCookieHeader(setCookieHeaders);

  expect(setCookie).toBeDefined();
  expect(setCookie).toMatch(new RegExp(`^${SESSION_COOKIE_NAME}=;`));
  expect(setCookie).toContain("Path=/");
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("SameSite=Lax");
  expect(setCookie).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
}

function createActiveSession() {
  return {
    id: "session-id",
    adminId: ADMIN.id,
    csrfTokenHash: hashToken(CSRF_TOKEN),
    expiraEm: new Date("2099-01-01T00:00:00.000Z"),
    revogadaEm: null,
  };
}

function expectLoginPrismaUnused() {
  expect(adminFindUnique).not.toHaveBeenCalled();
  expect(adminUpdate).not.toHaveBeenCalled();
  expect(sessionCreate).not.toHaveBeenCalled();
  expect(sessionFindUnique).not.toHaveBeenCalled();
  expect(sessionUpdateMany).not.toHaveBeenCalled();
  expect(transaction).not.toHaveBeenCalled();
  expect(bcryptCompare).not.toHaveBeenCalled();
}

function expectAdminLookupOnce() {
  expect(adminFindUnique).toHaveBeenCalledTimes(1);
  expect(adminFindUnique).toHaveBeenCalledWith({
    where: { email: VALID_LOGIN.email },
    select: {
      id: true,
      nome: true,
      email: true,
      senhaHash: true,
      ativo: true,
      corretorId: true,
      permissoes: true,
    },
  });
}

function expectSessionLookupOnce() {
  expect(sessionFindUnique).toHaveBeenCalledTimes(1);
  expect(sessionFindUnique).toHaveBeenCalledWith({
    where: { tokenHash: hashToken(SESSION_TOKEN) },
    select: {
      id: true,
      adminId: true,
      csrfTokenHash: true,
      expiraEm: true,
      revogadaEm: true,
    },
  });
}

describe("POST /auth/login", () => {
  beforeEach(() => {
    adminFindUnique.mockReset();
    adminUpdate.mockReset();
    sessionCreate.mockReset();
    sessionFindUnique.mockReset();
    sessionUpdateMany.mockReset();
    transaction.mockReset();
    bcryptCompare.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects a request without Origin before using Prisma", async () => {
    const response = await request(app).post("/auth/login").send(VALID_LOGIN);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_ORIGIN_MESSAGE });
    expectLoginPrismaUnused();
  });

  it("rejects an invalid Origin before using Prisma", async () => {
    const response = await request(app)
      .post("/auth/login")
      .set("Origin", "https://invalid.example")
      .send(VALID_LOGIN);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_ORIGIN_MESSAGE });
    expectLoginPrismaUnused();
  });

  it("rejects an invalid body before querying Prisma", async () => {
    const response = await loginRequest({
      email: "email-invalido",
      senha: "",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_LOGIN_DATA_MESSAGE });
    expectLoginPrismaUnused();
  });

  it("rejects an unknown email with a generic credentials message", async () => {
    adminFindUnique.mockResolvedValue(null);
    bcryptCompare.mockResolvedValue(false);

    const response = await loginRequest();

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_CREDENTIALS_MESSAGE });
    expectAdminLookupOnce();
    expect(bcryptCompare).toHaveBeenCalledTimes(1);
    expect(bcryptCompare).toHaveBeenCalledWith(
      VALID_LOGIN.senha,
      expect.stringMatching(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/),
    );
    expect(bcryptCompare.mock.calls[0][1]).not.toBe(ADMIN.senhaHash);
    expect(sessionCreate).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rejects an incorrect password", async () => {
    adminFindUnique.mockResolvedValue(ADMIN);
    bcryptCompare.mockResolvedValue(false);

    const response = await loginRequest();

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_CREDENTIALS_MESSAGE });
    expectAdminLookupOnce();
    expect(bcryptCompare).toHaveBeenCalledWith(VALID_LOGIN.senha, ADMIN.senhaHash);
    expect(bcryptCompare).toHaveBeenCalledTimes(1);
    expect(sessionCreate).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("rejects an inactive administrator", async () => {
    adminFindUnique.mockResolvedValue({ ...ADMIN, ativo: false });
    bcryptCompare.mockResolvedValue(true);

    const response = await loginRequest();

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_CREDENTIALS_MESSAGE });
    expectAdminLookupOnce();
    expect(bcryptCompare).toHaveBeenCalledWith(VALID_LOGIN.senha, ADMIN.senhaHash);
    expect(bcryptCompare).toHaveBeenCalledTimes(1);
    expect(sessionCreate).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("logs in successfully and stores only hashes of the session and CSRF tokens", async () => {
    adminFindUnique.mockResolvedValue(ADMIN);
    bcryptCompare.mockResolvedValue(true);
    sessionCreate.mockResolvedValue({});
    adminUpdate.mockResolvedValue(ADMIN);
    transaction.mockResolvedValue([]);

    const response = await loginRequest({
      email: "  ADMIN@EXAMPLE.COM ",
      senha: VALID_LOGIN.senha,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      admin: {
        id: ADMIN.id,
        nome: ADMIN.nome,
        email: ADMIN.email,
      },
      csrfToken: expect.any(String),
    });
    expect(response.body.admin).not.toHaveProperty("senhaHash");
    expect(response.body).not.toHaveProperty("sessionToken");
    expectAdminLookupOnce();
    expect(bcryptCompare).toHaveBeenCalledWith(VALID_LOGIN.senha, ADMIN.senhaHash);
    expect(sessionCreate).toHaveBeenCalledTimes(1);
    expect(adminUpdate).toHaveBeenCalledWith({
      where: { id: ADMIN.id },
      data: { ultimoLoginEm: expect.any(Date) },
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction.mock.calls[0][0]).toHaveLength(2);

    const cookieHeader = getSessionCookieHeader(response.get("Set-Cookie"));
    expect(cookieHeader).toBeDefined();
    expect(cookieHeader).toContain("HttpOnly");
    expect(cookieHeader).toContain("SameSite=Lax");
    expect(cookieHeader).toContain("Path=/");
    expect(cookieHeader).toContain("Max-Age=604800");
    expect(cookieHeader).not.toContain("Secure");

    const sessionToken = cookieHeader?.split(";", 1)[0]?.slice(
      SESSION_COOKIE_NAME.length + 1,
    );
    const csrfToken: unknown = response.body.csrfToken;
    const sessionData = sessionCreate.mock.calls[0][0].data;

    if (!sessionToken || typeof csrfToken !== "string") {
      throw new Error("O login não retornou os tokens esperados.");
    }

    expect(sessionData).toEqual({
      adminId: ADMIN.id,
      tokenHash: hashToken(sessionToken),
      csrfTokenHash: hashToken(csrfToken),
      expiraEm: expect.any(Date),
      ultimoUsoEm: expect.any(Date),
    });
    expect(sessionData.tokenHash).not.toBe(sessionToken);
    expect(sessionData.csrfTokenHash).not.toBe(csrfToken);
  });

  it("returns 500 when the administrator query fails", async () => {
    adminFindUnique.mockRejectedValue(new Error("database failure"));

    const response = await loginRequest();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: LOGIN_INTERNAL_ERROR_MESSAGE });
    expectAdminLookupOnce();
    expect(bcryptCompare).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it("returns 500 when the session transaction fails", async () => {
    adminFindUnique.mockResolvedValue(ADMIN);
    bcryptCompare.mockResolvedValue(true);
    sessionCreate.mockResolvedValue({});
    adminUpdate.mockResolvedValue(ADMIN);
    transaction.mockRejectedValue(new Error("transaction failure"));

    const response = await loginRequest();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: LOGIN_INTERNAL_ERROR_MESSAGE });
    expectAdminLookupOnce();
    expect(sessionCreate).toHaveBeenCalledTimes(1);
    expect(adminUpdate).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });
});

describe("POST /auth/logout", () => {
  beforeEach(() => {
    adminFindUnique.mockReset();
    adminUpdate.mockReset();
    sessionCreate.mockReset();
    sessionFindUnique.mockReset();
    sessionUpdateMany.mockReset();
    transaction.mockReset();
    bcryptCompare.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects an invalid Origin before querying Prisma", async () => {
    const response = await request(app)
      .post("/auth/logout")
      .set("Origin", "https://invalid.example")
      .set("Cookie", `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_ORIGIN_MESSAGE });
    expect(adminFindUnique).not.toHaveBeenCalled();
    expect(adminUpdate).not.toHaveBeenCalled();
    expect(sessionCreate).not.toHaveBeenCalled();
    expect(sessionFindUnique).not.toHaveBeenCalled();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(bcryptCompare).not.toHaveBeenCalled();
  });

  it("clears the cookie and returns 204 when the session cookie is absent", async () => {
    const response = await logoutRequest();

    expect(response.status).toBe(204);
    expectClearedSessionCookie(response.get("Set-Cookie"));
    expect(sessionFindUnique).not.toHaveBeenCalled();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("clears the cookie when the session does not exist", async () => {
    sessionFindUnique.mockResolvedValue(null);

    const response = await logoutRequestWithSession();

    expect(response.status).toBe(204);
    expectClearedSessionCookie(response.get("Set-Cookie"));
    expectSessionLookupOnce();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("clears the cookie when the session is revoked", async () => {
    sessionFindUnique.mockResolvedValue({
      ...createActiveSession(),
      revogadaEm: new Date("2026-01-01T00:00:00.000Z"),
    });

    const response = await logoutRequestWithSession();

    expect(response.status).toBe(204);
    expectClearedSessionCookie(response.get("Set-Cookie"));
    expectSessionLookupOnce();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("clears the cookie when the session is expired", async () => {
    sessionFindUnique.mockResolvedValue({
      ...createActiveSession(),
      expiraEm: new Date("2000-01-01T00:00:00.000Z"),
    });

    const response = await logoutRequestWithSession();

    expect(response.status).toBe(204);
    expectClearedSessionCookie(response.get("Set-Cookie"));
    expectSessionLookupOnce();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects a missing CSRF token for an active session", async () => {
    sessionFindUnique.mockResolvedValue(createActiveSession());

    const response = await logoutRequestWithSession();

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_TOKEN_MESSAGE });
    expectSessionLookupOnce();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects an invalid CSRF token without revoking the session", async () => {
    sessionFindUnique.mockResolvedValue(createActiveSession());

    const response = await logoutRequestWithSession().set(
      "x-csrf-token",
      "invalid-csrf-token",
    );

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_TOKEN_MESSAGE });
    expectSessionLookupOnce();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("logs out successfully and clears the session cookie", async () => {
    sessionFindUnique.mockResolvedValue(createActiveSession());
    sessionUpdateMany.mockResolvedValue({ count: 1 });

    const response = await logoutRequestWithSession().set("x-csrf-token", CSRF_TOKEN);

    expect(response.status).toBe(204);
    expectClearedSessionCookie(response.get("Set-Cookie"));
    expectSessionLookupOnce();
    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "session-id",
        revogadaEm: null,
        expiraEm: { gt: expect.any(Date) },
      },
      data: { revogadaEm: expect.any(Date) },
    });
  });

  it("returns 500 when the session query fails", async () => {
    sessionFindUnique.mockRejectedValue(new Error("database failure"));

    const response = await logoutRequestWithSession();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: LOGOUT_INTERNAL_ERROR_MESSAGE });
    expectSessionLookupOnce();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 500 when revoking the session fails", async () => {
    sessionFindUnique.mockResolvedValue(createActiveSession());
    sessionUpdateMany.mockRejectedValue(new Error("revocation failure"));

    const response = await logoutRequestWithSession().set("x-csrf-token", CSRF_TOKEN);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: LOGOUT_INTERNAL_ERROR_MESSAGE });
    expectSessionLookupOnce();
    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
  });
});
