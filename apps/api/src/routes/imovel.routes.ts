import { restaurarContextoAuditoria } from "../middlewares/auth.middleware.js";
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
  listarOpcoesFiltrosImoveisController,
  listarOpcoesFiltrosImoveisPublicosController,
} from "../controllers/imovel.controller.js";
import { requireAuthenticatedUser, requireAdmin, requirePermissao } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import {
  receberFotosParaAdicionar,
  receberImagensDoImovel,
} from "../middlewares/imovel-upload.middleware.js";
import {
  registrarContatoGeralPublicoController,
  registrarContatoPublicoController,
} from "../controllers/lead-publico.controller.js";

export const imovelRoutes = Router();

imovelRoutes.get("/imoveis", listarImoveisPublicosController);
imovelRoutes.get(
  "/imoveis/opcoes-filtro",
  listarOpcoesFiltrosImoveisPublicosController,
);
imovelRoutes.get("/imoveis/:slug", buscarImovelPublicoPorSlugController);
imovelRoutes.post(
  "/imoveis/:slug/contato",
  registrarContatoPublicoController,
);
imovelRoutes.post("/contato", registrarContatoGeralPublicoController);

imovelRoutes.use("/admin/imoveis", requireAuthenticatedUser, requirePermissao("imoveis"));

imovelRoutes.get("/admin/imoveis", listarImoveisController);
imovelRoutes.get(
  "/admin/imoveis/opcoes-filtro",
  listarOpcoesFiltrosImoveisController,
);
imovelRoutes.get("/admin/imoveis/:id", buscarImovelPorIdController);
imovelRoutes.post(
  "/admin/imoveis",
  requirePermissao("imoveis_criar"),
  requireCsrfToken,
  receberImagensDoImovel,
  restaurarContextoAuditoria,
  criarImovelController,
);
imovelRoutes.post(
  "/admin/imoveis/:id/fotos",
  requirePermissao("imoveis_editar"),
  requireCsrfToken,
  receberFotosParaAdicionar,
  restaurarContextoAuditoria,
  adicionarFotosImovelController,
);
imovelRoutes.put("/admin/imoveis/:id", requirePermissao("imoveis_editar"), requireCsrfToken, atualizarImovelController);
imovelRoutes.delete("/admin/imoveis/:id", requireAdmin, requireCsrfToken, excluirImovelController);
