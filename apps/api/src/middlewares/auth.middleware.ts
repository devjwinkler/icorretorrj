import type { RequestHandler } from "express";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { prisma } from "../lib/prisma.js";
import { contextoAuditoria } from "../lib/auditoria-contexto.js";
import { hashToken } from "../lib/session.js";

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível autenticar a requisição. Tente novamente.";

export const requireAuthenticatedUser: RequestHandler = async (request, response, next) => {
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
            corretorId: true,
            permissoes: true,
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
      ...(sessao.admin.corretorId ? { corretorId: sessao.admin.corretorId, permissoes: sessao.admin.permissoes } : {}),
    };

    contextoAuditoria.run({ adminId: sessao.admin.id }, next);
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};

export const requireAdmin: RequestHandler = (req,res,next) => {
  if (!req.authenticatedAdmin || req.authenticatedAdmin.corretorId) {
    res.status(403).json({message:"Acesso restrito a administradores."}); return;
  }
  next();
};
export const requireAuthenticatedAdmin: RequestHandler = (req,res,next) =>
  requireAuthenticatedUser(req,res,() => requireAdmin(req,res,next));

export function requirePermissao(permissao: string): RequestHandler {
  return (req,res,next) => {
    const conta=req.authenticatedAdmin;
    if(!conta || (conta.corretorId && !conta.permissoes?.includes(permissao))) {
      res.status(403).json({message:"Você não possui permissão para este recurso."}); return;
    }
    next();
  };
}

// Upload multipart pode atravessar callbacks de streams criados antes da
// autenticação. Reestabelece o contexto usando a sessão já validada.
export const restaurarContextoAuditoria: RequestHandler = (req, _res, next) => {
  if (!req.authenticatedAdmin) { next(); return; }
  contextoAuditoria.run({ adminId: req.authenticatedAdmin.id }, next);
};
