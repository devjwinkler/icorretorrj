import { Router } from "express";

import {
  buscarDadosImobiliariaController,
  buscarEnderecoImobiliariaPublicoController,
  salvarDadosImobiliariaController,
} from "../controllers/configuracao.controller.js";
import { requireAuthenticatedAdmin, requireAuthenticatedUser, requirePermissao } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const configuracaoRoutes = Router();

configuracaoRoutes.get(
  "/configuracoes/dados-imobiliaria/publico",
  buscarEnderecoImobiliariaPublicoController,
);

configuracaoRoutes.get(
  "/admin/configuracoes/dados-imobiliaria",
  requireAuthenticatedUser,
  requirePermissao("parcelas"),
  buscarDadosImobiliariaController,
);
configuracaoRoutes.put(
  "/admin/configuracoes/dados-imobiliaria",
  requireAuthenticatedAdmin,
  requireCsrfToken,
  salvarDadosImobiliariaController,
);
