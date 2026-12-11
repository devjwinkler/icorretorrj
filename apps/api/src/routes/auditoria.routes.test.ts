import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { contextoAuditoria } from "../lib/auditoria-contexto.js";

const mocks=vi.hoisted(()=>({sessao:{findUnique:vi.fn()},listar:vi.fn()}));
vi.mock("../lib/prisma.js",()=>({prisma:{sessao:mocks.sessao}}));
vi.mock("../services/auditoria.service.js",async importOriginal=>({...await importOriginal<typeof import("../services/auditoria.service.js")>(),listarAtividades:mocks.listar}));
const id="12345678-1234-4234-8234-123456789abc", caminho="/admin/auditoria";
const auth=(r:request.Test)=>r.set("Cookie",SESSION_COOKIE_NAME+"=token").set("Origin",env.WEB_ORIGIN);
function sessao(corretorId:string|null,ativo=true){
  mocks.sessao.findUnique.mockResolvedValue({id:"session",expiraEm:new Date(Date.now()+60000),revogadaEm:null,admin:{id,ativo,corretorId,permissoes:["crm","imoveis","agenda","financeiro","parcelas","alugueis","historico"]}});
}
beforeEach(()=>{
  vi.resetAllMocks();sessao(null);
  mocks.listar.mockImplementation(async()=>({registros:[],ator:contextoAuditoria.getStore()?.adminId}));
});
describe("Acesso ao histórico",()=>{
  it("exige autenticação e administrador ativo",async()=>{
    expect((await request(app).get(caminho)).status).toBe(401);
    sessao(null,false);
    expect((await auth(request(app).get(caminho))).status).toBe(401);
    sessao(id);
    expect((await auth(request(app).get(caminho))).status).toBe(403);
    expect(mocks.listar).not.toHaveBeenCalled();
  });
  it("consulta apenas com a identidade autenticada, sem cache",async()=>{
    const r=await auth(request(app).get(caminho+"?pagina=2&modulo=CRM"));
    expect(r.status).toBe(200);expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.body.ator).toBe(id);
    expect(mocks.listar).toHaveBeenCalledWith({pagina:2,modulo:"CRM"});
  });
  it("rejeita filtro não validados e não oferece mutações",async()=>{
    expect((await auth(request(app).get(caminho+"?ator=inválido"))).status).toBe(400);
    for(const method of ["post","patch","delete"] as const)expect((await auth(request(app)[method](caminho)).send({})).status).toBe(404);
    expect(mocks.listar).not.toHaveBeenCalled();
  });
});
