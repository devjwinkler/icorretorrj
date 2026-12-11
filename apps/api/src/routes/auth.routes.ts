import { Router } from "express";

import {
  authenticatedAdminController,
  loginController,
  logoutController,
} from "../controllers/auth.controller.js";
import { requireAuthenticatedUser } from "../middlewares/auth.middleware.js";

export const authRoutes = Router();

authRoutes.post("/auth/login", loginController);
authRoutes.get("/auth/me", requireAuthenticatedUser, authenticatedAdminController);
authRoutes.post("/auth/logout", logoutController);
