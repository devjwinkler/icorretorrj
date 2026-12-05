import { Router } from "express";

import {
  ativarCategoriaController,
  atualizarCategoriaController,
  buscarCategoriaController,
  criarCategoriaController,
  desativarCategoriaController,
  listarCategoriasController,
} from "../controllers/categoria.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const categoriaRoutes = Router();

categoriaRoutes.use(requireAuthenticatedAdmin);

categoriaRoutes.post("/admin/categorias", requireCsrfToken, criarCategoriaController);
categoriaRoutes.get("/admin/categorias", listarCategoriasController);
categoriaRoutes.get("/admin/categorias/:id", buscarCategoriaController);
categoriaRoutes.patch("/admin/categorias/:id", requireCsrfToken, atualizarCategoriaController);
categoriaRoutes.patch("/admin/categorias/:id/ativar", requireCsrfToken, ativarCategoriaController);
categoriaRoutes.patch(
  "/admin/categorias/:id/desativar",
  requireCsrfToken,
  desativarCategoriaController,
);
