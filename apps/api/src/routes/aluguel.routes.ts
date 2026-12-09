import { Router } from "express";
import * as controller from "../controllers/aluguel.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const aluguelRoutes = Router();
aluguelRoutes.use(requireAuthenticatedAdmin);
aluguelRoutes.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
aluguelRoutes.get("/proprietarios", controller.listarProprietarios);
aluguelRoutes.get("/proprietarios/:id", controller.buscarProprietario);
aluguelRoutes.post("/proprietarios", requireCsrfToken, controller.criarProprietario);
aluguelRoutes.put("/proprietarios/:id", requireCsrfToken, controller.editarProprietario);
aluguelRoutes.get("/inquilinos", controller.listarInquilinos);
aluguelRoutes.get("/inquilinos/:id", controller.buscarInquilino);
aluguelRoutes.post("/inquilinos", requireCsrfToken, controller.criarInquilino);
aluguelRoutes.put("/inquilinos/:id", requireCsrfToken, controller.editarInquilino);
aluguelRoutes.get("/contratos", controller.listarContratos);
aluguelRoutes.get("/contratos/:id", controller.buscarContrato);
aluguelRoutes.post("/contratos", requireCsrfToken, controller.criarContrato);
aluguelRoutes.use(controller.tratarErro);
