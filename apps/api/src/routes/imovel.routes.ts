import { Router } from "express";

import {
  atualizarImovelController,
  adicionarFotosImovelController,
  buscarImovelPorIdController,
  buscarImovelPublicoPorSlugController,
  criarImovelController,
  excluirImovelController,
  listarImoveisController,
  listarImoveisPublicosController,
} from "../controllers/imovel.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import {
  receberFotosParaAdicionar,
  receberImagensDoImovel,
} from "../middlewares/imovel-upload.middleware.js";
import { registrarContatoPublicoController } from "../controllers/lead-publico.controller.js";

export const imovelRoutes = Router();

imovelRoutes.get("/imoveis", listarImoveisPublicosController);
imovelRoutes.get("/imoveis/:slug", buscarImovelPublicoPorSlugController);
imovelRoutes.post(
  "/imoveis/:slug/contato",
  registrarContatoPublicoController,
);

imovelRoutes.use("/admin/imoveis", requireAuthenticatedAdmin);

imovelRoutes.get("/admin/imoveis", listarImoveisController);
imovelRoutes.get("/admin/imoveis/:id", buscarImovelPorIdController);
imovelRoutes.post(
  "/admin/imoveis",
  requireCsrfToken,
  receberImagensDoImovel,
  criarImovelController,
);
imovelRoutes.post(
  "/admin/imoveis/:id/fotos",
  requireCsrfToken,
  receberFotosParaAdicionar,
  adicionarFotosImovelController,
);
imovelRoutes.put("/admin/imoveis/:id", requireCsrfToken, atualizarImovelController);
imovelRoutes.delete("/admin/imoveis/:id", requireCsrfToken, excluirImovelController);
