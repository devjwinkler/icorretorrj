import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { CrmError } from "./crm.service.js";
import { z } from "zod";
import { idSchema } from "../schemas/crm.schema.js";

const dataHora=z.iso.datetime({offset:true});
export const visitaSchema=z.strictObject({
  leadId:idSchema, corretorId:idSchema.nullable().optional(), imovelId:idSchema.nullable().optional(),
  inicio:dataHora,fim:dataHora,observacoes:z.string().trim().max(2000).nullable().optional(),
  atualizarEtapa:z.boolean().optional(),
  status:z.enum(["AGENDADA","REALIZADA","CANCELADA","NAO_COMPARECEU"]).default("AGENDADA"),
}).refine(d=>Date.parse(d.fim)>Date.parse(d.inicio),"O fim deve ser posterior ao início.");
export const lembreteSchema=z.strictObject({leadId:idSchema,titulo:z.string().trim().min(1).max(160),descricao:z.string().trim().max(2000).nullable().optional(),prazo:dataHora});
export const lembretePatchSchema=lembreteSchema.omit({leadId:true}).partial().extend({concluido:z.boolean().optional()});
export const periodoSchema=z.strictObject({inicio:dataHora,fim:dataHora}).refine(d=>Date.parse(d.fim)>Date.parse(d.inicio)&&Date.parse(d.fim)-Date.parse(d.inicio)<=366*86400000,"Informe um período válido de até 366 dias.");
export async function listarVisitas(p:z.infer<typeof periodoSchema>){
 return prisma.leadVisita.findMany({where:{inicio:{lt:new Date(p.fim)},fim:{gt:new Date(p.inicio)}},include:{lead:{include:{cliente:true}},corretor:{select:{id:true,nome:true}}},orderBy:{inicio:"asc"},take:1000});
}
export async function salvarVisita(d:z.infer<typeof visitaSchema>,adminId:string,id?:string){
 return prisma.$transaction(async tx=>{
  const anterior=id?await tx.leadVisita.findUnique({where:{id}}):null;
  if(id&&(!anterior||anterior.leadId!==d.leadId))throw new CrmError(404,"Visita não encontrada.");
  const lead=await tx.lead.findUnique({where:{id:d.leadId}});
  if(!lead)throw new CrmError(404,"Lead não encontrado.");
  if(d.atualizarEtapa&&(lead.etapa==="FECHADO"||lead.etapa==="PERDIDO"))throw new CrmError(409,"Reabra a oportunidade antes de agendar.");
  if(d.corretorId&&!await tx.corretor.findUnique({where:{id:d.corretorId}}))throw new CrmError(404,"Corretor não encontrado.");
  const imovel=d.imovelId?await tx.imovel.findUnique({where:{id:d.imovelId}}):null;
  if(d.imovelId&&!imovel)throw new CrmError(404,"Imóvel não encontrado.");
  const inicio=new Date(d.inicio),fim=new Date(d.fim);
  const conflito=d.corretorId&&d.status==="AGENDADA"?await tx.leadVisita.findFirst({where:{id:id?{not:id}:undefined,corretorId:d.corretorId,status:"AGENDADA",inicio:{lt:fim},fim:{gt:inicio}},select:{id:true}}):null;
  const {atualizarEtapa,...campos}=d;
  if(atualizarEtapa&&d.status!=="AGENDADA")throw new CrmError(400,"Selecione uma visita agendada.");
  const data={...campos,inicio,fim,tituloImovel:imovel?.titulo??(d.imovelId===undefined?anterior?.tituloImovel:null)??null};
  const visita=id?await tx.leadVisita.update({where:{id},data}):await tx.leadVisita.create({data});
  await tx.leadHistorico.create({data:{leadId:d.leadId,adminId,tipo:"VISITA",descricao:id?"Visita atualizada: "+d.status:"Visita cadastrada."}});
  if(atualizarEtapa){
    await tx.lead.update({where:{id:d.leadId},data:{etapa:"VISITA_AGENDADA",status:"EM_ATENDIMENTO",atendimentoIniciadoEm:lead.atendimentoIniciadoEm??new Date()}});
    if(lead.etapa!=="VISITA_AGENDADA")await tx.leadHistorico.create({data:{leadId:d.leadId,adminId,tipo:"ETAPA",descricao:lead.etapa+" → VISITA_AGENDADA"}});
  }
  return {visita,conflito:!!conflito};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function listarLembretes(){
 return prisma.leadLembrete.findMany({include:{lead:{include:{cliente:true}}},orderBy:[{concluidoEm:"asc"},{prazo:"asc"}],take:1000});
}
export async function criarLembrete(d:z.infer<typeof lembreteSchema>){
 return prisma.leadLembrete.create({data:{...d,prazo:new Date(d.prazo)}});
}
export async function editarLembrete(id:string,d:z.infer<typeof lembretePatchSchema>){
 const {concluido,prazo,...campos}=d;
 return prisma.leadLembrete.update({where:{id},data:{...campos,prazo:prazo?new Date(prazo):undefined,concluidoEm:concluido===undefined?undefined:concluido?new Date():null}});
}
export async function excluirLembrete(id:string){
 if(!(await prisma.leadLembrete.deleteMany({where:{id}})).count)throw new CrmError(404,"Lembrete não encontrado.");
}
export async function indicadores(p:z.infer<typeof periodoSchema>){
 const criadoEm={gte:new Date(p.inicio),lt:new Date(p.fim)};
 const [total,etapas,confirmados,fechados,visitas,corretores,origens,finalidades,imoveis,bairros]=await prisma.$transaction([
  prisma.lead.count({where:{criadoEm}}),
  prisma.lead.groupBy({by:["etapa"],orderBy:{etapa:"asc"},where:{criadoEm},_count:{_all:true}}),
  prisma.lead.count({where:{criadoEm,atendimentoIniciadoEm:{not:null}}}),
  prisma.lead.aggregate({where:{criadoEm,etapa:"FECHADO",fechadoEm:{not:null},valorNegociado:{not:null}},_count:{_all:true},_sum:{valorNegociado:true,comissao:true}}),
  prisma.leadVisita.count({where:{inicio:criadoEm,status:"REALIZADA"}}),
  prisma.lead.groupBy({by:["responsavelId"],orderBy:{responsavelId:"asc"},where:{criadoEm},_count:{_all:true}}),
  prisma.lead.groupBy({by:["origem"],orderBy:{origem:"asc"},where:{criadoEm},_count:{_all:true}}),
  prisma.lead.groupBy({by:["finalidadeImovel"],orderBy:{finalidadeImovel:"asc"},where:{criadoEm},_count:{_all:true}}),
  prisma.lead.groupBy({by:["imovelIdSnapshot","tituloImovel"],where:{criadoEm,imovelIdSnapshot:{not:null}},_count:{_all:true},orderBy:{_count:{imovelIdSnapshot:"desc"}},take:10}),
  prisma.lead.groupBy({by:["bairroImovel"],orderBy:{bairroImovel:"asc"},where:{criadoEm,bairroImovel:{not:null}},_count:{_all:true}}),
 ]);
 return {total,etapas,confirmados,fechados:fechados._count._all,valorNegociado:fechados._sum.valorNegociado,comissao:fechados._sum.comissao,visitas,corretores,origens,finalidades,imoveis,bairros,conversao:total?fechados._count._all/total*100:0};
}

export async function contarLembretesPendentes(){return prisma.leadLembrete.count({where:{concluidoEm:null}});}
