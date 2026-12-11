import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";

const corretorId="12345678-1234-4234-8234-123456789abc";
const outro="22345678-1234-4234-8234-123456789abc";
const mocks=vi.hoisted(()=>{
  const lead={findUnique:vi.fn(),findMany:vi.fn(),count:vi.fn(),update:vi.fn()};
  const cliente={findMany:vi.fn(),count:vi.fn(),findUnique:vi.fn()};
  const sessao={findUnique:vi.fn(),findFirst:vi.fn()};
  const leadVisita={findMany:vi.fn()};
  const leadLembrete={count:vi.fn()};
  const admin={findMany:vi.fn(),findUnique:vi.fn()};
  const tx={lead,cliente,leadVisita,leadLembrete,admin,sessao};
  return {...tx,transaction:vi.fn((arg:unknown)=>typeof arg==="function"?arg(tx):Promise.all(arg as Promise<unknown>[]))};
});
vi.mock("../lib/prisma.js",()=>({prisma:{...mocks,$transaction:mocks.transaction}}));
function session(permissoes:string[]){
  mocks.sessao.findUnique.mockResolvedValue({id:"session",expiraEm:new Date(Date.now()+60000),revogadaEm:null,admin:{id:"user",ativo:true,corretorId,permissoes}});
}
function auth(r:request.Test){return r.set("Cookie",SESSION_COOKIE_NAME+"=token").set("Origin",env.WEB_ORIGIN).set("x-csrf-token","csrf")}
beforeEach(()=>{
  vi.clearAllMocks();session(["imoveis","crm","agenda"]);
  mocks.sessao.findFirst.mockResolvedValue({expiraEm:new Date(Date.now()+60000),revogadaEm:null,csrfTokenHash:hashToken("csrf")});
  mocks.lead.findMany.mockResolvedValue([]);mocks.lead.count.mockResolvedValue(0);
  mocks.cliente.findMany.mockResolvedValue([]);mocks.cliente.count.mockResolvedValue(0);
  mocks.leadVisita.findMany.mockResolvedValue([]);mocks.leadLembrete.count.mockResolvedValue(0);
});
describe("autorização de corretores — API real",()=>{
  it.each(["/admin/financeiro/dashboard","/admin/planos-parcelas","/admin/alugueis/contratos","/admin/administradores","/admin/configuracoes/dados-imobiliaria"])("nega recurso não autorizado: %s",async path=>{
    expect((await auth(request(app).get(path))).status).toBe(403);
  });
  it("nega exclusão de imóveis, leads, clientes e alteração de categorias",async()=>{
    for(const path of ["/admin/imoveis/"+outro,"/admin/crm/leads/"+outro,"/admin/crm/clientes/"+outro])expect((await auth(request(app).delete(path))).status).toBe(403);
    expect((await auth(request(app).post("/admin/categorias")).send({nome:"Teste"})).status).toBe(403);
  });
  it("nega cadastrar e editar imóveis sem a permissão específica",async()=>{
    expect((await auth(request(app).post("/admin/imoveis"))).status).toBe(403);
    expect((await auth(request(app).put("/admin/imoveis/"+outro))).status).toBe(403);
    expect((await auth(request(app).post("/admin/imoveis/"+outro+"/fotos"))).status).toBe(403);
  });
  it("não permite trocar o filtro para consultar os leads de outro corretor",async()=>{
    expect((await auth(request(app).get("/admin/crm/leads?responsavelId="+outro))).status).toBe(200);
    expect(mocks.lead.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({responsavelId:corretorId})}));
  });
  it("filtra clientes pelos leads próprios",async()=>{
    expect((await auth(request(app).get("/admin/crm/clientes"))).status).toBe(200);
    expect(mocks.cliente.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{leads:{some:{responsavelId:corretorId}}}}));
  });
  it("nega leitura e alteração de uma oportunidade alheia",async()=>{
    mocks.lead.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({responsavelId:outro});
    expect((await auth(request(app).get("/admin/crm/leads/"+outro))).status).toBe(404);
    expect(mocks.lead.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{id:outro,responsavelId:corretorId}}));
    expect((await auth(request(app).patch("/admin/crm/leads/"+outro+"/status")).send({etapa:"EM_ATENDIMENTO"})).status).toBe(404);
    expect(mocks.lead.update).not.toHaveBeenCalled();
  });
  it("não permite consultar visitas sem agenda",async()=>{
    session(["imoveis","crm"]);
    expect((await auth(request(app).get("/admin/crm/visitas"))).status).toBe(403);
    expect((await auth(request(app).get("/admin/crm/lembretes/pendentes"))).status).toBe(403);
    expect(mocks.leadVisita.findMany).not.toHaveBeenCalled();
  });
  it("filtra visitas e lembretes com agenda habilitada",async()=>{
    const p=new URLSearchParams({inicio:"2026-12-01T00:00:00Z",fim:"2027-01-01T00:00:00Z"});
    expect((await auth(request(app).get("/admin/crm/visitas?"+p))).status).toBe(200);
    expect(mocks.leadVisita.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId,lead:{responsavelId:corretorId}})}));
    expect((await auth(request(app).get("/admin/crm/lembretes/pendentes"))).status).toBe(200);
    expect(mocks.leadLembrete.count).toHaveBeenCalledWith({where:{concluidoEm:null,lead:{responsavelId:corretorId}}});
  });
  it("nega acesso ao CRM sem permissão mesmo com sessão válida",async()=>{
    session(["imoveis"]);expect((await auth(request(app).get("/admin/crm/leads"))).status).toBe(403);
    expect(mocks.lead.findMany).not.toHaveBeenCalled();
  });
  it("aceita a sessão de um corretor em /auth/me e informa permissões",async()=>{
    mocks.admin.findUnique.mockResolvedValue({id:"user",nome:"Corretor",email:"teste@example.com",ativo:true,corretorId,permissoes:["imoveis","crm","agenda"]});
    const r=await auth(request(app).get("/auth/me"));
    expect(r.status).toBe(200);
    expect(r.body.admin).toMatchObject({corretorId,permissoes:["imoveis","crm","agenda"]});
  });
});
