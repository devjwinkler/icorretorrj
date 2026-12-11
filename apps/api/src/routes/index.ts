import { Router } from "express";
import { administradoresRoutes } from "./administradores.routes.js";
import { financeiroRoutes } from "./financeiro.routes.js";

import { crmRoutes } from "./crm.routes.js";
import { aluguelRoutes } from "./aluguel.routes.js";
import { authRoutes } from "./auth.routes.js";
import { categoriaRoutes } from "./categoria.routes.js";
import { corretorRoutes } from "./corretor.routes.js";
import { configuracaoRoutes } from "./configuracao.routes.js";
import { healthRoutes } from "./health.routes.js";
import { identidadeVisualRoutes } from "./identidade-visual.routes.js";
import { imovelRoutes } from "./imovel.routes.js";
import { logotipoImobiliariaRoutes } from "./logotipo-imobiliaria.routes.js";

import { planoParcelasRoutes } from "./plano-parcelas.routes.js";

import { auditoriaRoutes } from "./auditoria.routes.js";
import { notificacoesRoutes } from "./notificacoes.routes.js";

export const routes = Router();

routes.use(healthRoutes);
routes.use("/admin/alugueis", aluguelRoutes);
routes.use("/admin/planos-parcelas", planoParcelasRoutes);
routes.use(authRoutes);
routes.use(imovelRoutes);
routes.use(identidadeVisualRoutes);
routes.use(logotipoImobiliariaRoutes);
routes.use(configuracaoRoutes);
routes.use(categoriaRoutes);
routes.use(corretorRoutes);

routes.use("/admin/crm", crmRoutes);
routes.use("/admin/financeiro", financeiroRoutes);
routes.use("/admin/administradores", administradoresRoutes);

routes.use("/admin/notificacoes", notificacoesRoutes);

routes.use("/admin/auditoria", auditoriaRoutes);
