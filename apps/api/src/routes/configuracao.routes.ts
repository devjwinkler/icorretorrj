import { Router } from "express";

import {
  buscarDadosImobiliariaController,
  buscarEnderecoImobiliariaPublicoController,
  salvarDadosImobiliariaController,
} from "../controllers/configuracao.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const configuracaoRoutes = Router();

configuracaoRoutes.get(
  "/configuracoes/dados-imobiliaria/publico",
  buscarEnderecoImobiliariaPublicoController,
);

configuracaoRoutes.use("/admin/configuracoes", requireAuthenticatedAdmin);

configuracaoRoutes.get(
  "/admin/configuracoes/dados-imobiliaria",
  buscarDadosImobiliariaController,
);
configuracaoRoutes.put(
  "/admin/configuracoes/dados-imobiliaria",
  requireCsrfToken,
  salvarDadosImobiliariaController,
);
