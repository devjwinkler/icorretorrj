import { Router, type RequestHandler } from "express";
import bcrypt from "bcrypt";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuthenticatedAdmin } from "../middlewares/auth.middleware.js";
import { requireCsrfToken } from "../middlewares/csrf.middleware.js";
import { nomeAdministradorSchema, emailAdministradorSchema, senhaAdministradorSchema } from "../schemas/admin-bootstrap.schema.js";

export const administradoresRoutes = Router();
const select = { id:true, nome:true, email:true, ativo:true, criadoEm:true, ultimoLoginEm:true } as const;
const cadastro = z.strictObject({ nome:nomeAdministradorSchema, email:emailAdministradorSchema, senha:senhaAdministradorSchema });
class SessaoAdministrativaInativa extends Error {}
const estado = z.strictObject({ ativo:z.boolean() });
administradoresRoutes.use(requireAuthenticatedAdmin, (_req,res,next)=>{res.set("Cache-Control","no-store");next();});
const executar=(fn:RequestHandler):RequestHandler=>async(req,res,next)=>{
  try { await fn(req,res,next); }
  catch(e) {
    if(e instanceof SessaoAdministrativaInativa){res.status(403).json({message:"Conta administrativa inativa."});return;}
    if(e instanceof z.ZodError){res.status(400).json({message:e.issues[0]?.message??"Dados inválidos."});return;}
    if(e instanceof Prisma.PrismaClientKnownRequestError){
      if(e.code==="P2002"){res.status(409).json({message:"Já existe uma conta com esse e-mail."});return;}
      if(e.code==="P2025"){res.status(404).json({message:"Conta não encontrada."});return;}
      if(e.code==="P2034"){res.status(409).json({message:"Outra alteração foi realizada. Atualize e tente novamente."});return;}
    }
    next(e);
  }
};
administradoresRoutes.get("/",executar(async(_req,res)=>{
  res.json({administradores:await prisma.admin.findMany({select,orderBy:[{nome:"asc"},{id:"asc"}]})});
}));
administradoresRoutes.post("/",requireCsrfToken,executar(async(req,res)=>{
  const {nome,email,senha}=cadastro.parse(req.body);
  const senhaHash=await bcrypt.hash(senha,12);
  const administrador=await prisma.$transaction(async tx=>{
    if(!await tx.admin.findFirst({where:{id:req.authenticatedAdmin!.id,ativo:true},select:{id:true}}))throw new SessaoAdministrativaInativa();
    return tx.admin.create({data:{nome,email,senhaHash},select});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  res.status(201).json({administrador});
}));
administradoresRoutes.patch("/:id",requireCsrfToken,executar(async(req,res)=>{
  const id=z.string().uuid().parse(req.params.id),{ativo}=estado.parse(req.body);
  if(id===req.authenticatedAdmin!.id){res.status(400).json({message:"Você não pode alterar a situação da sua própria conta."});return;}
  const administrador=await prisma.$transaction(async tx=>{
    if(!await tx.admin.findFirst({where:{id:req.authenticatedAdmin!.id,ativo:true},select:{id:true}}))throw new SessaoAdministrativaInativa();
    const conta=await tx.admin.update({where:{id},data:{ativo},select});
    if(!ativo)await tx.sessao.updateMany({where:{adminId:id,revogadaEm:null},data:{revogadaEm:new Date()}});
    return conta;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  res.json({administrador});
}));
