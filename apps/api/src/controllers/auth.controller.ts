import bcrypt from "bcrypt";
import type { RequestHandler } from "express";

import {
  SESSION_COOKIE_NAME,
  clearSessionCookieOptions,
  sessionCookieOptions,
} from "../config/auth.js";
import { env } from "../config/env.js";
import { csrfTokenCorrespondeAoHash } from "../lib/csrf.js";
import { contextoAuditoria } from "../lib/auditoria-contexto.js";
import { prisma } from "../lib/prisma.js";
import {
  calculateSessionExpiration,
  generateCsrfToken,
  generateSessionToken,
  hashToken,
} from "../lib/session.js";
import { loginSchema } from "../schemas/login.schema.js";

const INVALID_CREDENTIALS_MESSAGE = "E-mail ou senha inválidos.";
const INVALID_LOGIN_DATA_MESSAGE = "Informe e-mail e senha válidos.";
const INVALID_ORIGIN_MESSAGE = "Origem não permitida.";
const INVALID_CSRF_TOKEN_MESSAGE = "Token CSRF inválido.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível concluir o login. Tente novamente.";
const SESSION_CHECK_INTERNAL_ERROR_MESSAGE = "Não foi possível verificar a sessão. Tente novamente.";
const LOGOUT_INTERNAL_ERROR_MESSAGE = "Não foi possível concluir o logout. Tente novamente.";
const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";

// Mantém tempo de comparação semelhante quando o e-mail não está cadastrado.
const DUMMY_PASSWORD_HASH = "$2b$12$jTPBvDQnL7FbOv7.eeJRze2jX17hqSSwlbUFVOcsSRPfr2OOkswR.";

export const loginController: RequestHandler = async (request, response) => {
  if (request.get("origin") !== env.WEB_ORIGIN) {
    response.status(403).json({ message: INVALID_ORIGIN_MESSAGE });
    return;
  }

  const parsedBody = loginSchema.safeParse(request.body);

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_LOGIN_DATA_MESSAGE });
    return;
  }

  try {
    const administrador = await prisma.admin.findUnique({
      where: { email: parsedBody.data.email },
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

    const senhaCorreta = await bcrypt.compare(
      parsedBody.data.senha,
      administrador?.senhaHash ?? DUMMY_PASSWORD_HASH,
    );

    if (!administrador || !administrador.ativo || !senhaCorreta) {
      response.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
      return;
    }

    const sessionToken = generateSessionToken();
    const csrfToken = generateCsrfToken();
    const now = new Date();
    const expiraEm = calculateSessionExpiration(now);

    await prisma.$transaction([
      prisma.sessao.create({
        data: {
          adminId: administrador.id,
          tokenHash: hashToken(sessionToken),
          csrfTokenHash: hashToken(csrfToken),
          expiraEm,
          ultimoUsoEm: now,
        },
      }),
      prisma.admin.update({
        where: { id: administrador.id },
        data: { ultimoLoginEm: now },
      }),
    ]);

    response
      .cookie(SESSION_COOKIE_NAME, sessionToken, sessionCookieOptions)
      .status(200)
      .json({
        admin: {
          id: administrador.id,
          nome: administrador.nome,
          email: administrador.email,
          ...(administrador.corretorId ? {corretorId: administrador.corretorId, permissoes: administrador.permissoes} : {}),
        },
        csrfToken,
      });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};

export const authenticatedAdminController: RequestHandler = async (request, response) => {
  const authenticatedAdmin = request.authenticatedAdmin;

  if (!authenticatedAdmin) {
    response.status(401).json({ message: INVALID_SESSION_MESSAGE });
    return;
  }

  try {
    const administrador = await prisma.admin.findUnique({
      where: { id: authenticatedAdmin.id },
      select: {
        id: true,
        nome: true,
        email: true,
        ativo: true,
        corretorId: true,
        permissoes: true,
      },
    });

    if (!administrador || !administrador.ativo) {
      response.status(401).json({ message: INVALID_SESSION_MESSAGE });
      return;
    }

    response.status(200).json({
      admin: {
        id: administrador.id,
        nome: administrador.nome,
        email: administrador.email,
        ...(administrador.corretorId ? {corretorId: administrador.corretorId, permissoes: administrador.permissoes} : {}),
      },
    });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};

function concluirLogout(response: Parameters<RequestHandler>[1]): void {
  response.clearCookie(SESSION_COOKIE_NAME, clearSessionCookieOptions).status(204).send();
}

export const logoutController: RequestHandler = async (request, response) => {
  if (request.get("origin") !== env.WEB_ORIGIN) {
    response.status(403).json({ message: INVALID_ORIGIN_MESSAGE });
    return;
  }

  const sessionToken = request.cookies[SESSION_COOKIE_NAME];

  if (typeof sessionToken !== "string" || sessionToken.length === 0) {
    concluirLogout(response);
    return;
  }

  try {
    const now = new Date();
    const sessao = await prisma.sessao.findUnique({
      where: { tokenHash: hashToken(sessionToken) },
      select: {
        id: true,
        adminId: true,
        csrfTokenHash: true,
        expiraEm: true,
        revogadaEm: true,
      },
    });

    if (!sessao || sessao.revogadaEm || sessao.expiraEm <= now) {
      concluirLogout(response);
      return;
    }

    const csrfToken = request.get("x-csrf-token");

    if (!csrfToken || !csrfTokenCorrespondeAoHash(csrfToken, sessao.csrfTokenHash)) {
      response.status(403).json({ message: INVALID_CSRF_TOKEN_MESSAGE });
      return;
    }

    await contextoAuditoria.run({ adminId: sessao.adminId, logout: true }, () => prisma.sessao.updateMany({
      where: {
        id: sessao.id,
        revogadaEm: null,
        expiraEm: { gt: now },
      },
      data: { revogadaEm: now },
    }));

    concluirLogout(response);
  } catch {
    response.status(500).json({ message: LOGOUT_INTERNAL_ERROR_MESSAGE });
  }
};
