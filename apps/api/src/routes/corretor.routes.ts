import { Router } from "express";
import { atualizarCorretorController, criarCorretorController, listarCorretoresController } from "../controllers/corretor.controller.js";
import { requireAuthenticatedUser, requireAdmin, requirePermissao } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const corretorRoutes = Router();
corretorRoutes.use("/admin/corretores", requireAuthenticatedUser);
corretorRoutes.get("/admin/corretores", requirePermissao("crm"), listarCorretoresController);
corretorRoutes.post("/admin/corretores", requireAdmin, requireCsrfToken, criarCorretorController);
corretorRoutes.patch("/admin/corretores/:id", requireAdmin, requireCsrfToken, atualizarCorretorController);
