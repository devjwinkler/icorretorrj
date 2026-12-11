import { restaurarContextoAuditoria } from "../middlewares/auth.middleware.js";
import { Router } from "express";

import {
  buscarLogotipoAdminController,
  buscarLogotipoPublicoController,
  removerLogotipoController,
  salvarLogotipoController,
} from "../controllers/logotipo-imobiliaria.controller.js";
import { requireAuthenticatedAdmin, requireAuthenticatedUser } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import { receberLogotipoImobiliaria } from "../middlewares/logotipo-upload.middleware.js";

export const logotipoImobiliariaRoutes = Router();

logotipoImobiliariaRoutes.get(
  "/configuracoes/logotipo",
  buscarLogotipoPublicoController,
);
logotipoImobiliariaRoutes.get(
  "/admin/configuracoes/logotipo",
  requireAuthenticatedUser,
  buscarLogotipoAdminController,
);
logotipoImobiliariaRoutes.put(
  "/admin/configuracoes/logotipo",
  requireAuthenticatedAdmin,
  requireCsrfToken,
  receberLogotipoImobiliaria,
  restaurarContextoAuditoria,
  salvarLogotipoController,
);
logotipoImobiliariaRoutes.delete(
  "/admin/configuracoes/logotipo",
  requireAuthenticatedAdmin,
  requireCsrfToken,
  removerLogotipoController,
);
