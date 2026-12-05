import { Router } from "express";

import {
  authenticatedAdminController,
  loginController,
  logoutController,
} from "../controllers/auth.controller.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";

export const authRoutes = Router();

authRoutes.post("/auth/login", loginController);
authRoutes.get("/auth/me", requireAuthenticatedAdmin, authenticatedAdminController);
authRoutes.post("/auth/logout", logoutController);
