import { Router } from "express";
import { atualizarCorretorController, criarCorretorController, listarCorretoresController } from "../controllers/corretor.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";

export const corretorRoutes = Router();
corretorRoutes.use("/admin/corretores", requireAuthenticatedAdmin);
corretorRoutes.get("/admin/corretores", listarCorretoresController);
corretorRoutes.post("/admin/corretores", requireCsrfToken, criarCorretorController);
corretorRoutes.patch("/admin/corretores/:id", requireCsrfToken, atualizarCorretorController);
