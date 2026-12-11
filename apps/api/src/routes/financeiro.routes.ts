import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuthenticatedUser, requirePermissao } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import { valorMonetarioSchema } from "../schemas/decimal.schema.js";
import { hojeSaoPaulo } from "../services/aluguel-calculo.js";
import { dashboard, despesasDoMes, mesInicio, deslocarMes, pagarDespesa } from "../services/financeiro.service.js";
export const financeiroRoutes = Router();
financeiroRoutes.use(requireAuthenticatedUser, requirePermissao("financeiro"), (_req,res,next)=>{res.set("Cache-Control","no-store");next();});
const mes=z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const id=z.string().uuid();
const valor=valorMonetarioSchema.refine(v=>Number(v)>0,"Valor deve ser positivo.");
const data=z.iso.date().transform(v=>new Date(v+"T00:00:00Z"));
const recebimento=data.refine(d=>d<=hojeSaoPaulo(),"Data futura não permitida.");
const descricao=z.string().trim().min(1).max(160);
const despesa=z.strictObject({descricao,categoria:z.string().trim().min(1).max(80),valor,vencimento:data,recorrente:z.boolean()});
const run=(fn:RequestHandler):RequestHandler=>async(req,res,next)=>{try{await fn(req,res,next);}catch(e){if(e instanceof z.ZodError){res.status(400).json({message:e.issues[0]?.message});return;}if(e instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2025","P2034","P2003"].includes(e.code)){res.status(409).json({message:"Registro inexistente ou conflito com outro lançamento."});return;}next(e);}};
financeiroRoutes.get("/dashboard",run(async(req,res)=>{res.json(await dashboard(mes.parse(req.query.mes)));}));
financeiroRoutes.get("/lancamentos",run(async(req,res)=>{
 const m=mes.parse(req.query.mes),a=mesInicio(m),b=deslocarMes(a,1);
 const [despesas,receitas,comissoes,alugueis,pagamentos]=await Promise.all([despesasDoMes(m),prisma.receitaFinanceira.findMany({where:{recebidaEm:{gte:a,lt:b}},orderBy:{recebidaEm:"desc"}}),prisma.lead.findMany({where:{etapa:"FECHADO",finalidadeImovel:"VENDA",comissao:{gt:0},receitaFinanceira:null},select:{id:true,comissao:true,tituloImovel:true,cliente:{select:{nome:true}}},orderBy:{fechadoEm:"desc"},take:100}),
 prisma.mensalidadeAluguel.findMany({where:{cancelada:false,pagaEm:{gte:a,lt:b}},select:{id:true,pagaEm:true,tipoTaxa:true,valorTaxa:true,multaImobiliaria:true,contrato:{select:{rua:true,numero:true,inquilino:{select:{nome:true}}}}},orderBy:{pagaEm:"desc"}}),
 prisma.pagamentoDespesa.findMany({where:{pagaEm:{gte:a,lt:b}},orderBy:{pagaEm:"desc"}})]);
 const taxas=alugueis.map(x=>({id:x.id,descricao:(x.tipoTaxa==="LOCACAO"?"Taxa de locação":"Taxa de administração")+" · "+x.contrato.rua+", "+x.contrato.numero+" · "+x.contrato.inquilino.nome,valor:x.valorTaxa.plus(x.multaImobiliaria??0),recebidaEm:x.pagaEm,tipo:"ALUGUEL"}));
 const soma=(registros:{valor:Prisma.Decimal}[])=>registros.reduce((total,x)=>total.plus(x.valor),new Prisma.Decimal(0));
 const totalReceitas=soma([...receitas,...taxas]), totalDespesas=soma(pagamentos);
 res.json({despesas,receitas,comissoes,taxas,pagamentos,resumo:{receitas:totalReceitas,despesas:totalDespesas,pendentes:soma(despesas.filter(x=>!x.pagamento)),resultado:totalReceitas.minus(totalDespesas)}});
}));
financeiroRoutes.post("/despesas",requireCsrfToken,run(async(req,res)=>{res.status(201).json(await prisma.despesaFinanceira.create({data:despesa.parse(req.body)}));}));
financeiroRoutes.patch("/despesas/:id",requireCsrfToken,run(async(req,res)=>{
 const dados=despesa.parse(req.body);
 const r=await prisma.despesaFinanceira.updateMany({where:{id:id.parse(req.params.id),pagamentos:{none:{}}},data:dados});
 if(!r.count){res.status(409).json({message:"Despesas com pagamentos não podem ser alteradas. Encerre a recorrência e crie uma nova."});return;}res.json({ok:true});
}));
financeiroRoutes.delete("/despesas/:id",requireCsrfToken,run(async(req,res)=>{
 const d=id.parse(req.params.id),m=mes.parse(req.query.mes);
 const r=await prisma.despesaFinanceira.updateMany({where:{id:d},data:{encerradaEm:mesInicio(m)}});
 if(!r.count){res.status(404).json({message:"Despesa não encontrada."});return;}res.status(204).end();
}));
financeiroRoutes.post("/despesas/:id/pagamentos",requireCsrfToken,run(async(req,res)=>{
 const d=z.strictObject({mes, pagaEm:recebimento}).parse(req.body);
 const despesaId=id.parse(req.params.id);
 if(!(await despesasDoMes(d.mes)).some(x=>x.id===despesaId&&!x.pagamento)){res.status(409).json({message:"Despesa indisponível ou já paga."});return;}
 res.status(201).json(await pagarDespesa(despesaId,d.mes,d.pagaEm));
}));
financeiroRoutes.delete("/pagamentos/:id",requireCsrfToken,run(async(req,res)=>{await prisma.pagamentoDespesa.delete({where:{id:id.parse(req.params.id)}});res.status(204).end();}));
financeiroRoutes.post("/receitas",requireCsrfToken,run(async(req,res)=>{
 const d=z.union([z.strictObject({tipo:z.literal("OUTRA"),descricao,valor,recebidaEm:recebimento}),z.strictObject({tipo:z.literal("VENDA"),leadId:id,valor,recebidaEm:recebimento}),z.strictObject({tipo:z.literal("VENDA"),descricao,valor,recebidaEm:recebimento})]).parse(req.body);
 if(!("leadId" in d)){res.status(201).json(await prisma.receitaFinanceira.create({data:d}));return;}
 const resultado=await prisma.$transaction(async tx=>{
 const l=await tx.lead.findFirst({where:{id:d.leadId,etapa:"FECHADO",finalidadeImovel:"VENDA",comissao:{gt:0}}});
 if(!l)return null;
 return tx.receitaFinanceira.create({data:{...d,descricao:("Comissão: "+(l.tituloImovel??"Venda")).slice(0,160)}});
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(!resultado){res.status(409).json({message:"Venda não concluída ou sem comissão."});return;}res.status(201).json(resultado);
}));
financeiroRoutes.delete("/receitas/:id",requireCsrfToken,run(async(req,res)=>{await prisma.receitaFinanceira.delete({where:{id:id.parse(req.params.id)}});res.status(204).end();}));
