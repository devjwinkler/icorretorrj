import { Router } from "express";
import * as controller from "../controllers/plano-parcelas.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const planoParcelasRoutes = Router();
planoParcelasRoutes.use(requireAuthenticatedAdmin);
planoParcelasRoutes.get("/", controller.listar);
planoParcelasRoutes.get("/imoveis", controller.listarImoveis);
planoParcelasRoutes.get("/:id", controller.detalhar);
planoParcelasRoutes.post("/", requireCsrfToken, controller.criar);
planoParcelasRoutes.patch("/:id/parcelas/:parcelaId", requireCsrfToken, controller.atualizar);
planoParcelasRoutes.patch("/:id/arquivo-pdf", requireCsrfToken, controller.renomearArquivo);
planoParcelasRoutes.delete("/:id", requireCsrfToken, controller.excluir);
planoParcelasRoutes.get("/:id/parcelas/:parcelaId/impressao", controller.consultarImpressao);
planoParcelasRoutes.put("/:id/parcelas/:parcelaId/impressao", requireCsrfToken, controller.gravarImpressao);
planoParcelasRoutes.use(controller.tratarErro);
