import { Router } from "express";

import {
  buscarIdentidadeVisualController,
  salvarIdentidadeVisualController,
} from "../controllers/identidade-visual.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const identidadeVisualRoutes = Router();

identidadeVisualRoutes.get(
  "/admin/configuracoes/identidade-visual",
  requireAuthenticatedAdmin,
  buscarIdentidadeVisualController,
);
identidadeVisualRoutes.put(
  "/admin/configuracoes/identidade-visual",
  requireAuthenticatedAdmin,
  requireCsrfToken,
  salvarIdentidadeVisualController,
);
