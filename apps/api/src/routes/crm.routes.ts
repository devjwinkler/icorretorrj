import { Router, type RequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAuthenticatedUser, requireAdmin, requirePermissao } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import * as s from "../schemas/crm.schema.js";
import * as agenda from "../services/crm-agenda.service.js";
import * as crm from "../services/crm.service.js";
import * as integrada from "../services/agenda-integrada.service.js";
import { agendaPeriodoSchema, compromissoSchema } from "../schemas/agenda-integrada.schema.js";
import * as busca from "../services/crm-busca.service.js";
import { consultaPerfilSchema, perfilBuscaSchema } from "../schemas/crm-busca.schema.js";

const temAgenda=(req:Parameters<RequestHandler>[0])=>!req.authenticatedAdmin?.corretorId||!!req.authenticatedAdmin.permissoes?.includes("agenda");
export const crmRoutes=Router();
crmRoutes.use(requireAuthenticatedUser, requirePermissao("crm"), (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
const run=(fn:RequestHandler):RequestHandler=>async(req,res,next)=>{
  try { await fn(req,res,next); }
  catch(e) {
    if(e instanceof z.ZodError) {res.status(400).json({message:e.issues[0]?.message??"Dados inválidos."});return;}
    if(e instanceof crm.ClienteDuplicadoError) {
      res.status(409).json({message:e.message,codigo:"CLIENTE_DUPLICADO",candidatos:e.candidatos});return;
    }
    if(e instanceof crm.CrmError) {res.status(e.status).json({message:e.message});return;}
    if(e instanceof Prisma.PrismaClientKnownRequestError && e.code==="P2025") {res.status(404).json({message:"Registro não encontrado."});return;}
    if(e instanceof Prisma.PrismaClientKnownRequestError && ["P2002","P2034","P2003"].includes(e.code)) {res.status(409).json({message:"Conflito de dados. Confira os registros e tente novamente."});return;}
    res.status(500).json({message:"Não foi possível concluir a operação do CRM."});
  }
};
const clienteLista=s.listaSchema.pick({busca:true,pagina:true,limite:true});
crmRoutes.get("/clientes",run(async(req,res)=>{const f=clienteLista.parse(req.query);res.json(await crm.listarClientes(f.busca??"",f.pagina,f.limite,req.authenticatedAdmin!.corretorId));}));
crmRoutes.post("/clientes",requireAdmin,requireCsrfToken,run(async(req,res)=>{res.status(201).json({cliente:await crm.criarCliente(s.clienteSchema.parse(req.body))});}));
crmRoutes.patch("/clientes/:id",requireCsrfToken,run(async(req,res)=>{res.json({cliente:await crm.editarCliente(s.idSchema.parse(req.params.id),s.clientePatchSchema.parse(req.body),req.authenticatedAdmin!.corretorId)});}));
crmRoutes.delete("/clientes/:id",requireAdmin,requireCsrfToken,run(async(req,res)=>{await crm.excluirCliente(s.idSchema.parse(req.params.id));res.status(204).end();}));
crmRoutes.get("/leads",run(async(req,res)=>{res.json(await crm.listarLeads(s.listaSchema.parse(req.query),req.authenticatedAdmin!.corretorId));}));
crmRoutes.post("/leads",requireCsrfToken,run(async(req,res)=>{res.status(201).json({lead:await crm.criarLead(s.leadCreateSchema.parse(req.body),req.authenticatedAdmin!.id,req.authenticatedAdmin!.corretorId)});}));
crmRoutes.get("/leads/:id",run(async(req,res)=>{res.json({lead:await crm.detalheLead(s.idSchema.parse(req.params.id),req.authenticatedAdmin!.corretorId,temAgenda(req))});}));
crmRoutes.patch("/leads/:id",requireCsrfToken,run(async(req,res)=>{res.json({lead:await crm.editarLead(s.idSchema.parse(req.params.id),s.leadPatchSchema.parse(req.body),req.authenticatedAdmin!.id,req.authenticatedAdmin!.corretorId)});}));
crmRoutes.patch("/leads/:id/status",requireCsrfToken,run(async(req,res)=>{res.json({lead:await crm.alterarEtapa(s.idSchema.parse(req.params.id),s.etapaPatchSchema.parse(req.body),req.authenticatedAdmin!.id,req.authenticatedAdmin!.corretorId)});}));
crmRoutes.post("/leads/:id/historicos",requireCsrfToken,run(async(req,res)=>{await crm.adicionarNota(s.idSchema.parse(req.params.id),s.notaSchema.parse(req.body).descricao,req.authenticatedAdmin!.id,req.authenticatedAdmin!.corretorId);res.status(201).json({ok:true});}));
crmRoutes.delete("/leads/:id",requireAdmin,requireCsrfToken,run(async(req,res)=>{await crm.excluirLead(s.idSchema.parse(req.params.id));res.status(204).end();}));

crmRoutes.get("/visitas",requirePermissao("agenda"),run(async(req,res)=>{res.json({visitas:await agenda.listarVisitas(agenda.periodoSchema.parse(req.query),req.authenticatedAdmin!.corretorId)});}));
crmRoutes.post("/visitas",requirePermissao("agenda"),requireCsrfToken,run(async(req,res)=>{res.status(201).json(await agenda.salvarVisita(agenda.visitaSchema.parse(req.body),req.authenticatedAdmin!.id,undefined,req.authenticatedAdmin!.corretorId));}));
crmRoutes.patch("/visitas/:id",requirePermissao("agenda"),requireCsrfToken,run(async(req,res)=>{res.json(await agenda.salvarVisita(agenda.visitaSchema.parse(req.body),req.authenticatedAdmin!.id,s.idSchema.parse(req.params.id),req.authenticatedAdmin!.corretorId));}));
crmRoutes.get("/lembretes",requirePermissao("agenda"),run(async(req,res)=>{res.json({lembretes:await agenda.listarLembretes(req.authenticatedAdmin!.corretorId)});}));
crmRoutes.post("/lembretes",requirePermissao("agenda"),requireCsrfToken,run(async(req,res)=>{res.status(201).json({lembrete:await agenda.criarLembrete(agenda.lembreteSchema.parse(req.body),req.authenticatedAdmin!.corretorId)});}));
crmRoutes.patch("/lembretes/:id",requirePermissao("agenda"),requireCsrfToken,run(async(req,res)=>{res.json({lembrete:await agenda.editarLembrete(s.idSchema.parse(req.params.id),agenda.lembretePatchSchema.parse(req.body),req.authenticatedAdmin!.corretorId)});}));
crmRoutes.delete("/lembretes/:id",requirePermissao("agenda"),requireCsrfToken,run(async(req,res)=>{await agenda.excluirLembrete(s.idSchema.parse(req.params.id),req.authenticatedAdmin!.corretorId);res.status(204).end();}));
crmRoutes.get("/indicadores",run(async(req,res)=>{res.json(await agenda.indicadores(agenda.periodoSchema.parse(req.query),req.authenticatedAdmin!.corretorId,temAgenda(req)));}));

crmRoutes.get("/lembretes/pendentes",requirePermissao("agenda"),run(async(req,res)=>{res.json({total:await agenda.contarLembretesPendentes(req.authenticatedAdmin!.corretorId)});}));

crmRoutes.post("/leads/:id/cliente", requireCsrfToken, run(async (req, res) => {
  const dados = z.union([z.strictObject({ cliente: s.clienteSchema }), z.strictObject({ clienteId: s.idSchema })]).parse(req.body);
  res.json({ lead: await crm.identificarLead(s.idSchema.parse(req.params.id), dados, req.authenticatedAdmin!.id,req.authenticatedAdmin!.corretorId,temAgenda(req)) });
}));

crmRoutes.get("/leads/:id/perfil-busca", requirePermissao("imoveis"), run(async (req,res) => {
  res.json(await busca.obterPerfilBusca(s.idSchema.parse(req.params.id), req.authenticatedAdmin!.corretorId));
}));
crmRoutes.patch("/leads/:id/perfil-busca", requirePermissao("imoveis"), requireCsrfToken, run(async (req,res) => {
  res.json(await busca.salvarPerfilBusca(s.idSchema.parse(req.params.id), perfilBuscaSchema.parse(req.body), req.authenticatedAdmin!.corretorId));
}));
crmRoutes.post("/leads/:id/imoveis-compativeis", requirePermissao("imoveis"), requireCsrfToken, run(async (req,res) => {
  const { perfil, pagina } = consultaPerfilSchema.parse(req.body);
  res.json(await busca.buscarImoveisCompativeis(s.idSchema.parse(req.params.id), perfil, pagina, req.authenticatedAdmin!.corretorId));
}));


crmRoutes.get("/agenda-integrada", requirePermissao("agenda"), run(async (req,res) => {
  res.json(await integrada.listarAgendaIntegrada(agendaPeriodoSchema.parse(req.query), req.authenticatedAdmin!));
}));
crmRoutes.post("/agenda-integrada/compromissos", requirePermissao("agenda"), requireCsrfToken, run(async (req,res) => {
  res.status(201).json(await integrada.salvarCompromisso(compromissoSchema.parse(req.body), req.authenticatedAdmin!));
}));
crmRoutes.patch("/agenda-integrada/compromissos/:id", requirePermissao("agenda"), requireCsrfToken, run(async (req,res) => {
  res.json(await integrada.salvarCompromisso(compromissoSchema.parse(req.body), req.authenticatedAdmin!, s.idSchema.parse(req.params.id)));
}));
