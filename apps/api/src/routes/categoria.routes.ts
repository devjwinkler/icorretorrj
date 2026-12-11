import { Router } from "express";

import {
  ativarCategoriaController,
  atualizarCategoriaController,
  buscarCategoriaController,
  criarCategoriaController,
  desativarCategoriaController,
  listarCategoriasController,
} from "../controllers/categoria.controller.js";
import { requireAuthenticatedUser, requireAdmin, requirePermissao } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const categoriaRoutes = Router();

categoriaRoutes.use("/admin/categorias", requireAuthenticatedUser);

categoriaRoutes.post("/admin/categorias", requireAdmin, requireCsrfToken, criarCategoriaController);
categoriaRoutes.get("/admin/categorias", requirePermissao("imoveis"), listarCategoriasController);
categoriaRoutes.get("/admin/categorias/:id", requirePermissao("imoveis"), buscarCategoriaController);
categoriaRoutes.patch("/admin/categorias/:id", requireAdmin, requireCsrfToken, atualizarCategoriaController);
categoriaRoutes.patch("/admin/categorias/:id/ativar", requireAdmin, requireCsrfToken, ativarCategoriaController);
categoriaRoutes.patch(
  "/admin/categorias/:id/desativar",
  requireAdmin, requireCsrfToken,
  desativarCategoriaController,
);
