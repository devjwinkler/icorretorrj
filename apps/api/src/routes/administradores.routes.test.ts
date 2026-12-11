import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { env } from "../config/env.js";
import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { hashToken } from "../lib/session.js";
const mocks=vi.hoisted(()=>{
  const admin={findMany:vi.fn(),findFirst:vi.fn(),create:vi.fn(),update:vi.fn()};
  const corretor={findUnique:vi.fn()};
  const sessao={findUnique:vi.fn(),findFirst:vi.fn(),updateMany:vi.fn()};
  return {admin,sessao,corretor,hash:vi.fn(),transaction:vi.fn((fn:any)=>fn({admin,sessao,corretor}))};
});
vi.mock("../lib/prisma.js",()=>({prisma:{admin:mocks.admin,sessao:mocks.sessao,$transaction:mocks.transaction}}));
vi.mock("bcrypt",()=>({default:{hash:mocks.hash}}));
import { administradoresRoutes } from "./administradores.routes.js";
const app=express();app.use(express.json(),cookieParser(),administradoresRoutes);
const ator="12345678-1234-4234-8234-123456789abc",alvo="22345678-1234-4234-8234-123456789abc";
const dados={nome:"Novo admin",email:"NOVO@example.com",senha:"SenhaTeste1234"};
const conta={id:alvo,nome:"Novo admin",email:"novo@example.com",ativo:true};
const autenticar=(r:request.Test)=>r.set("Cookie",SESSION_COOKIE_NAME+"=token").set("Origin",env.WEB_ORIGIN).set("x-csrf-token","csrf");
beforeEach(()=>{
 vi.clearAllMocks();
 mocks.sessao.findUnique.mockResolvedValue({id:"sessao",expiraEm:new Date(Date.now()+60000),revogadaEm:null,admin:{id:ator,ativo:true}});
 mocks.sessao.findFirst.mockResolvedValue({expiraEm:new Date(Date.now()+60000),revogadaEm:null,csrfTokenHash:hashToken("csrf")});
 mocks.admin.findFirst.mockResolvedValue({id:ator});
 mocks.corretor.findUnique.mockResolvedValue({id:alvo});
 mocks.admin.findMany.mockResolvedValue([conta]);
 mocks.admin.create.mockResolvedValue(conta);
 mocks.admin.update.mockResolvedValue({...conta,ativo:false});
 mocks.hash.mockResolvedValue("hash-seguro");
});
describe("gestão de administradores",()=>{
 it("cadastra corretor vinculado com permissões explícitas",async()=>{
  const r=await autenticar(request(app).post("/")).send({...dados,corretorId:alvo,permissoes:["imoveis","crm","agenda"]});
  expect(r.status).toBe(201);expect(mocks.admin.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({corretorId:alvo,permissoes:["imoveis","crm","agenda"]})}));
 });
 it("recusa permissões inconsistentes",async()=>{expect((await autenticar(request(app).post("/")).send({...dados,corretorId:alvo,permissoes:["agenda"]})).status).toBe(400);});
 it("recusa criação de conta por corretor",async()=>{
  mocks.sessao.findUnique.mockResolvedValue({id:"sessao",expiraEm:new Date(Date.now()+60000),revogadaEm:null,admin:{id:ator,ativo:true,corretorId:alvo,permissoes:["imoveis","crm"]}});
  expect((await autenticar(request(app).post("/")).send(dados)).status).toBe(403);expect(mocks.admin.create).not.toHaveBeenCalled();
 });
 it("revoga sessões ao modificar permissões",async()=>{expect((await autenticar(request(app).patch("/"+alvo+"/permissoes")).send({permissoes:["imoveis"]})).status).toBe(200);expect(mocks.sessao.updateMany).toHaveBeenCalledWith({where:{adminId:alvo,revogadaEm:null},data:{revogadaEm:expect.any(Date)}});});

 it("bloqueia acesso sem sessão",async()=>{expect((await request(app).get("/")).status).toBe(401);expect(mocks.admin.findMany).not.toHaveBeenCalled();});
 it("lista sem selecionar senha",async()=>{expect((await autenticar(request(app).get("/"))).status).toBe(200);expect(mocks.admin.findMany.mock.calls[0][0].select).not.toHaveProperty("senhaHash");});
 it("bloqueia escrita sem CSRF",async()=>{expect((await request(app).post("/").set("Cookie",SESSION_COOKIE_NAME+"=token").set("Origin",env.WEB_ORIGIN).send(dados)).status).toBe(403);});
 it("cadastra com hash e e-mail normalizado",async()=>{const r=await autenticar(request(app).post("/")).send(dados);expect(r.status).toBe(201);expect(mocks.hash).toHaveBeenCalledWith(dados.senha,12);expect(mocks.admin.create.mock.calls[0][0].data).toEqual({nome:dados.nome,email:"novo@example.com",senhaHash:"hash-seguro"});expect(r.body.administrador).not.toHaveProperty("senhaHash");});
 it("rejeita senha curta",async()=>{expect((await autenticar(request(app).post("/")).send({...dados,senha:"123"})).status).toBe(400);expect(mocks.admin.create).not.toHaveBeenCalled();});
 it("não permite desativar a própria conta",async()=>{expect((await autenticar(request(app).patch("/"+ator)).send({ativo:false})).status).toBe(400);expect(mocks.admin.update).not.toHaveBeenCalled();});
 it("revoga sessões ao desativar",async()=>{expect((await autenticar(request(app).patch("/"+alvo)).send({ativo:false})).status).toBe(200);expect(mocks.sessao.updateMany).toHaveBeenCalledWith({where:{adminId:alvo,revogadaEm:null},data:{revogadaEm:expect.any(Date)}});});
 it("nega alteração quando o administrador foi desativado",async()=>{mocks.admin.findFirst.mockResolvedValue(null);expect((await autenticar(request(app).patch("/"+alvo)).send({ativo:false})).status).toBe(403);expect(mocks.admin.update).not.toHaveBeenCalled();});
});
