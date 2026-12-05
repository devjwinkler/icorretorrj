import { Router } from "express";

import {
  buscarDadosImobiliariaController,
  salvarDadosImobiliariaController,
} from "../controllers/configuracao.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const configuracaoRoutes = Router();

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
