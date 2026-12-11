import { Router } from "express";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { consultaAuditoriaSchema, listarAtividades } from "../services/auditoria.service.js";

export const auditoriaRoutes = Router();
auditoriaRoutes.use(requireAuthenticatedAdmin, (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
auditoriaRoutes.get("/", async (req, res, next) => {
  const q = consultaAuditoriaSchema.safeParse(req.query);
  if (!q.success) {
    res.status(400).json({ message: "Filtros inválidos. Informe um período de até 366 dias." });
    return;
  }
  try { res.json(await listarAtividades(q.data)); }
  catch (erro) { next(erro); }
});
