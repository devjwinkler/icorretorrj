import type { RequestHandler } from "express";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { prisma } from "../lib/prisma.js";
import { hashToken } from "../lib/session.js";

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível autenticar a requisição. Tente novamente.";

export const requireAuthenticatedAdmin: RequestHandler = async (request, response, next) => {
  const sessionToken = request.cookies[SESSION_COOKIE_NAME];

  if (typeof sessionToken !== "string" || sessionToken.length === 0) {
    response.status(401).json({ message: INVALID_SESSION_MESSAGE });
    return;
  }

  try {
    const now = new Date();
    const sessao = await prisma.sessao.findUnique({
      where: { tokenHash: hashToken(sessionToken) },
      select: {
        id: true,
        expiraEm: true,
        revogadaEm: true,
        admin: {
          select: {
            id: true,
            ativo: true,
          },
        },
      },
    });

    if (!sessao || sessao.revogadaEm || sessao.expiraEm <= now || !sessao.admin.ativo) {
      response.status(401).json({ message: INVALID_SESSION_MESSAGE });
      return;
    }

    request.authenticatedAdmin = {
      id: sessao.admin.id,
      sessionId: sessao.id,
    };

    next();
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};
