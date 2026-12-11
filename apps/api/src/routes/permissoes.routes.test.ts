import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";

const corretorId="12345678-1234-4234-8234-123456789abc";
const outro="22345678-1234-4234-8234-123456789abc";
const mocks=vi.hoisted(()=>{
  const lead={findUnique:vi.fn(),findMany:vi.fn(),count:vi.fn(),update:vi.fn(),updateMany:vi.fn()};
  const cliente={findMany:vi.fn(),count:vi.fn(),findUnique:vi.fn()};
  const sessao={findUnique:vi.fn(),findFirst:vi.fn()};
  const leadVisita={findMany:vi.fn()};
  const leadLembrete={count:vi.fn(),findMany:vi.fn()};
  const agendaCompromisso={count:vi.fn(),findMany:vi.fn(),findUnique:vi.fn(),create:vi.fn(),update:vi.fn()};
  const admin={findMany:vi.fn(),findUnique:vi.fn()};
  const imovel={findMany:vi.fn(),count:vi.fn()};
  const tx={lead,cliente,leadVisita,leadLembrete,admin,sessao,imovel,agendaCompromisso};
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
  mocks.leadVisita.findMany.mockResolvedValue([]);mocks.leadLembrete.count.mockResolvedValue(0);mocks.agendaCompromisso.count.mockResolvedValue(0);
  mocks.leadLembrete.findMany.mockResolvedValue([]);mocks.agendaCompromisso.findMany.mockResolvedValue([]);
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
    mocks.leadLembrete.count.mockResolvedValue(2);mocks.agendaCompromisso.count.mockResolvedValue(3);
    const pendentes=await auth(request(app).get("/admin/crm/lembretes/pendentes"));
    expect(pendentes.status).toBe(200);
    expect(pendentes.body).toEqual({total:2,totalAgenda:5});
    expect(mocks.agendaCompromisso.count).toHaveBeenCalledWith({where:{tipo:"LEMBRETE",status:"AGENDADO",corretorId}});
    expect(mocks.leadLembrete.count).toHaveBeenCalledWith({where:{concluidoEm:null,lead:{responsavelId:corretorId}}});
  });
  it("nega acesso ao CRM sem permissão mesmo com sessão válida",async()=>{
    session(["imoveis"]);expect((await auth(request(app).get("/admin/crm/leads"))).status).toBe(403);
    expect(mocks.lead.findMany).not.toHaveBeenCalled();
  });
  it("exige CRM e imóveis para consultar e salvar o perfil",async()=>{
    const path="/admin/crm/leads/"+outro;
    session(["crm"]);
    expect((await auth(request(app).get(path+"/perfil-busca"))).status).toBe(403);
    expect((await auth(request(app).patch(path+"/perfil-busca")).send({finalidade:"VENDA"})).status).toBe(403);
    expect((await auth(request(app).post(path+"/imoveis-compativeis")).send({perfil:{finalidade:"VENDA"}})).status).toBe(403);
    expect(mocks.lead.updateMany).not.toHaveBeenCalled();
    session(["imoveis"]);
    expect((await auth(request(app).get(path+"/perfil-busca"))).status).toBe(403);
  });
  it("exige CSRF e impede busca e alteração de perfil de lead alheio",async()=>{
    const path="/admin/crm/leads/"+outro;
    const body={finalidade:"VENDA"};
    expect((await request(app).patch(path+"/perfil-busca").set("Cookie",SESSION_COOKIE_NAME+"=token").set("Origin",env.WEB_ORIGIN).send(body)).status).toBe(403);
    mocks.lead.findUnique.mockResolvedValue(null);
    mocks.lead.updateMany.mockResolvedValue({count:0});
    expect((await auth(request(app).get(path+"/perfil-busca"))).status).toBe(404);
    expect((await auth(request(app).patch(path+"/perfil-busca")).send(body)).status).toBe(404);
    expect((await auth(request(app).post(path+"/imoveis-compativeis")).send({perfil:body})).status).toBe(404);
    expect(mocks.imovel.findMany).not.toHaveBeenCalled();
  });
  it("permite consultar e salvar perfil próprio e pesquisar sem alterar negociação",async()=>{
    const path="/admin/crm/leads/"+outro;
    const perfil={finalidade:"VENDA",bairros:["Realengo"],entradaMaxima:"20000"};
    mocks.lead.findUnique.mockResolvedValue({id:outro,perfilBusca:perfil});
    mocks.lead.updateMany.mockResolvedValue({count:1});
    mocks.imovel.findMany.mockResolvedValue([]);
    mocks.imovel.count.mockResolvedValue(0);
    expect((await auth(request(app).get(path+"/perfil-busca"))).body).toEqual({perfil});
    expect((await auth(request(app).patch(path+"/perfil-busca")).send(perfil)).status).toBe(200);
    expect(mocks.lead.updateMany).toHaveBeenCalledWith({where:{id:outro,responsavelId:corretorId},data:{perfilBusca:perfil}});
    const r=await auth(request(app).post(path+"/imoveis-compativeis")).send({perfil});
    expect(r.status).toBe(200);
    expect(r.body.paginacao.total).toBe(0);
    expect(mocks.imovel.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({publicado:true,entrada:{not:null,lte:"20000"}})}));
  });
  it("agenda integrada exige sessão, CRM, agenda e CSRF para escrita",async()=>{
    const path="/admin/crm/agenda-integrada";
    const query="?inicio=2026-12-10T03:00:00Z&fim=2026-12-17T03:00:00Z";
    expect((await request(app).get(path+query)).status).toBe(401);
    session(["crm"]);
    expect((await auth(request(app).get(path+query))).status).toBe(403);
    session(["agenda"]);
    expect((await auth(request(app).get(path+query))).status).toBe(403);
    session(["crm","agenda"]);
    expect((await request(app).post(path+"/compromissos").set("Cookie",SESSION_COOKIE_NAME+"=token").set("Origin",env.WEB_ORIGIN).send({})).status).toBe(403);
    expect((await auth(request(app).get(path+query))).status).toBe(200);
    expect((await auth(request(app).get(path+query+"&corretorId="+outro))).status).toBe(403);
    expect(mocks.agendaCompromisso.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId})}));
    const dados={titulo:"Reunião",tipo:"REUNIAO",corretorId:outro,inicio:"2026-12-11T13:00:00Z",fim:"2026-12-11T14:00:00Z",local:null,observacoes:null};
    expect((await auth(request(app).post(path+"/compromissos")).send(dados)).status).toBe(403);
    mocks.agendaCompromisso.findUnique.mockResolvedValue(null);
    expect((await auth(request(app).patch(path+"/compromissos/"+outro)).send({...dados,corretorId})).status).toBe(404);
    expect(mocks.agendaCompromisso.create).not.toHaveBeenCalled();
    expect(mocks.agendaCompromisso.update).not.toHaveBeenCalled();
  });
  it("aceita a sessão de um corretor em /auth/me e informa permissões",async()=>{
    mocks.admin.findUnique.mockResolvedValue({id:"user",nome:"Corretor",email:"teste@example.com",ativo:true,corretorId,permissoes:["imoveis","crm","agenda"]});
    const r=await auth(request(app).get("/auth/me"));
    expect(r.status).toBe(200);
    expect(r.body.admin).toMatchObject({corretorId,permissoes:["imoveis","crm","agenda"]});
  });
});
