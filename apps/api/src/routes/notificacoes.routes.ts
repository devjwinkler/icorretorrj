import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { requireAuthenticatedUser } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import { listarNotificacoes, marcarNotificacoesLidas } from "../services/notificacoes.service.js";

const consulta = z.strictObject({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  filtro: z.enum(["todas", "nao-lidas"]).default("todas"),
});
const leitura = z.strictObject({ chave: z.string().min(1).max(120).optional() });
const run = (fn: RequestHandler): RequestHandler => async (req, res, next) => {
  try { await fn(req, res, next); }
  catch (e) {
    if (e instanceof z.ZodError) { res.status(400).json({ message: "Parâmetros inválidos." }); return; }
    res.status(500).json({ message: "Não foi possível consultar ou atualizar as notificações." });
  }
};
export const notificacoesRoutes = Router();
notificacoesRoutes.use(requireAuthenticatedUser, (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
notificacoesRoutes.get("/", run(async (req, res) => {
  const q = consulta.parse(req.query);
  res.json(await listarNotificacoes(req.authenticatedAdmin!, q.pagina, q.filtro === "nao-lidas"));
}));
notificacoesRoutes.post("/leituras", requireCsrfToken, run(async (req, res) => {
  const { chave } = leitura.parse(req.body);
  res.json(await marcarNotificacoesLidas(req.authenticatedAdmin!, chave));
}));
