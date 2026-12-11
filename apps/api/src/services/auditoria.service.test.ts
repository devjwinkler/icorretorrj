import { describe, expect, it, vi } from "vitest";
import { consultaAuditoriaSchema, filtrosAuditoria, listarAtividades } from "./auditoria.service.js";

const mocks=vi.hoisted(()=>{
  const atividadeAuditoria={findMany:vi.fn(),count:vi.fn(),groupBy:vi.fn()};
  return {atividadeAuditoria,transaction:vi.fn(async fn=>fn({atividadeAuditoria}))};
});
vi.mock("../lib/prisma.js",()=>({prisma:{$transaction:mocks.transaction}}));
const agora=new Date("2026-12-12T01:00:00Z");
describe("Consulta de auditoria",()=>{
  it("usa sete dias civis de São Paulo inclusive, sem depender do fuso do servidor",()=>{
    expect(filtrosAuditoria(consultaAuditoriaSchema.parse({}),agora)).toEqual({criadoEm:{gte:new Date("2026-12-05T03:00:00Z"),lt:new Date("2026-12-12T03:00:00Z")}});
  });
  it("combina filtros e período de um dia",()=>{
    const q=consultaAuditoriaSchema.parse({inicio:"2026-12-11",fim:"2026-12-11",ator:"sistema",modulo:"CRM",acao:"CADASTRO"});
    expect(filtrosAuditoria(q,agora)).toEqual({criadoEm:{gte:new Date("2026-12-11T03:00:00Z"),lt:new Date("2026-12-12T03:00:00Z")},atorTipo:"SISTEMA",modulo:"CRM",acao:"CADASTRO"});
  });
  it.each([{pagina:0},{pagina:100001},{modulo:"X"},{acao:"X"},{ator:"outro"},{inicio:"2026-12-11"},{inicio:"2026-12-11",fim:"2026-12-10"},{inicio:"2025-01-01",fim:"2026-12-11"},{inicio:"2026-02-30",fim:"2026-03-01"},{adminId:"x"}])("rejeita filtro inválido %j",q=>{
    expect(consultaAuditoriaSchema.safeParse(q).success).toBe(false);
  });
  it("retorna paginação, indicadores de hoje e atores sem depender dos filtros",async()=>{
    const m=mocks.atividadeAuditoria;
    m.findMany.mockResolvedValue([]);
    m.count.mockResolvedValueOnce(61).mockResolvedValueOnce(10).mockResolvedValueOnce(2).mockResolvedValueOnce(5);
    m.groupBy.mockResolvedValueOnce([{atorId:"a"},{atorId:"b"}]).mockResolvedValueOnce([{atorId:"a",_max:{atorNome:"Carlos",atorTipo:"CORRETOR"}}]);
    const q=consultaAuditoriaSchema.parse({pagina:2,modulo:"CRM"});
    const r=await listarAtividades(q,agora);
    expect(r).toEqual({registros:[],paginacao:{pagina:2,limite:30,total:61},resumo:{atividadesHoje:10,usuariosHoje:2,cadastrosHoje:2,alteracoesHoje:5},atores:[{id:"a",nome:"Carlos",tipo:"CORRETOR"}]});
    expect(m.findMany).toHaveBeenCalledWith({where:filtrosAuditoria(q,agora),orderBy:[{criadoEm:"desc"},{id:"desc"}],take:30,skip:30});
    expect(m.count.mock.calls[1][0].where.modulo).toBeUndefined();
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"RepeatableRead"});
  });
});
