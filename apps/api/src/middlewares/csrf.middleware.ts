import type { RequestHandler } from "express";

import { env } from "../config/env.js";
import { csrfTokenCorrespondeAoHash } from "../lib/csrf.js";
import { prisma } from "../lib/prisma.js";

const INVALID_ORIGIN_MESSAGE = "Origem não permitida.";
const INVALID_CSRF_TOKEN_MESSAGE = "Token CSRF inválido.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível validar a requisição. Tente novamente.";

export const requireCsrfToken: RequestHandler = async (request, response, next) => {
  if (request.get("origin") !== env.WEB_ORIGIN) {
    response.status(403).json({ message: INVALID_ORIGIN_MESSAGE });
    return;
  }

  const authenticatedAdmin = request.authenticatedAdmin;
  const csrfToken = request.get("x-csrf-token");

  if (!authenticatedAdmin || !csrfToken) {
    response.status(403).json({ message: INVALID_CSRF_TOKEN_MESSAGE });
    return;
  }

  try {
    const now = new Date();
    const sessao = await prisma.sessao.findFirst({
      where: {
        id: authenticatedAdmin.sessionId,
        adminId: authenticatedAdmin.id,
      },
      select: {
        csrfTokenHash: true,
        expiraEm: true,
        revogadaEm: true,
      },
    });

    if (
      !sessao ||
      sessao.revogadaEm ||
      sessao.expiraEm <= now ||
      !csrfTokenCorrespondeAoHash(csrfToken, sessao.csrfTokenHash)
    ) {
      response.status(403).json({ message: INVALID_CSRF_TOKEN_MESSAGE });
      return;
    }

    next();
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};
