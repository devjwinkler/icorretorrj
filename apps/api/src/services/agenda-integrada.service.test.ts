import { beforeEach, describe, expect, it, vi } from "vitest";
import { agendaPeriodoSchema, compromissoSchema } from "../schemas/agenda-integrada.schema.js";
import { listarAgendaIntegrada, salvarCompromisso } from "./agenda-integrada.service.js";

const { tx, transaction } = vi.hoisted(() => {
  const tx = {
    leadVisita: { findMany: vi.fn(), findFirst: vi.fn() },
    leadLembrete: { findMany: vi.fn() },
    agendaCompromisso: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    corretor: { findUnique: vi.fn() },
  };
  return { tx, transaction: vi.fn((a: unknown)=>typeof a==="function"?a(tx):Promise.all(a as Promise<unknown>[])) };
});
vi.mock("../lib/prisma.js",()=>({prisma:{...tx,$transaction:transaction}}));
const corretorId="12345678-1234-4234-8234-123456789abc";
const outro="22345678-1234-4234-8234-123456789abc";
const id="32345678-1234-4234-8234-123456789abc";
const admin={id};
const corretor={id,corretorId};
const periodo={inicio:"2026-12-10T03:00:00Z",fim:"2026-12-17T03:00:00Z"};
const dados=compromissoSchema.parse({titulo:"Reunião",tipo:"REUNIAO",corretorId,inicio:"2026-12-11T13:00:00Z",fim:"2026-12-11T14:00:00Z",local:null,observacoes:null});
beforeEach(()=>{
  vi.clearAllMocks();
  tx.leadVisita.findMany.mockResolvedValue([]);
  tx.leadLembrete.findMany.mockResolvedValue([]);
  tx.agendaCompromisso.findMany.mockResolvedValue([]);
  tx.agendaCompromisso.findUnique.mockResolvedValue(null);
  tx.agendaCompromisso.findFirst.mockResolvedValue(null);
  tx.leadVisita.findFirst.mockResolvedValue(null);
  tx.corretor.findUnique.mockResolvedValue({id:corretorId});
  tx.agendaCompromisso.create.mockResolvedValue({id});
  tx.agendaCompromisso.update.mockResolvedValue({id});
});
describe("agenda integrada",()=>{
  it("retorna as três fontes sem copiar registros, inclusive eventos que cruzam o início do período",async()=>{
    tx.leadVisita.findMany.mockResolvedValue([{id:"visita"}]);
    tx.leadLembrete.findMany.mockResolvedValue([{id:"lembrete"}]);
    tx.agendaCompromisso.findMany.mockResolvedValue([{id:"compromisso"}]);
    expect(await listarAgendaIntegrada(periodo,admin)).toEqual({visitas:[{id:"visita"}],lembretes:[{id:"lembrete"}],compromissos:[{id:"compromisso"}]});
    expect(tx.leadVisita.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{inicio:{lt:new Date(periodo.fim)},fim:{gt:new Date(periodo.inicio)}}}));
    expect(tx.leadLembrete.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{prazo:{gte:new Date(periodo.inicio),lt:new Date(periodo.fim)}}}));
  });
  it("restringe as três fontes ao corretor autenticado e rejeita filtro alheio",async()=>{
    await listarAgendaIntegrada(periodo,corretor);
    expect(tx.leadVisita.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId,lead:{responsavelId:corretorId}})}));
    expect(tx.leadLembrete.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({lead:{responsavelId:corretorId}})}));
    expect(tx.agendaCompromisso.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId})}));
    await expect(listarAgendaIntegrada({...periodo,corretorId:outro},corretor)).rejects.toMatchObject({status:403});
  });
  it("permite filtro de corretor ao administrador",async()=>{
    await listarAgendaIntegrada({...periodo,corretorId:outro},admin);
    expect(tx.agendaCompromisso.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId:outro})}));
  });
  it("avisa sobre sobreposição com visita e permite salvar",async()=>{
    tx.leadVisita.findFirst.mockResolvedValue({id:"visita"});
    expect(await salvarCompromisso(dados,corretor)).toEqual({compromisso:{id},conflito:true});
    expect(tx.leadVisita.findFirst).toHaveBeenCalledWith({where:{corretorId,status:"AGENDADA",inicio:{lt:new Date(dados.fim)},fim:{gt:new Date(dados.inicio)}},select:{id:true}});
    expect(tx.agendaCompromisso.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({corretorId,adminId:id})}));
  });
  it("avisa sobre outro compromisso, sem considerar contatos de início/fim iguais como sobreposição",async()=>{
    tx.agendaCompromisso.findFirst.mockResolvedValue({id:"outro"});
    expect((await salvarCompromisso(dados,admin)).conflito).toBe(true);
    expect(tx.agendaCompromisso.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({status:"AGENDADO",inicio:{lt:new Date(dados.fim)},fim:{gt:new Date(dados.inicio)}})}));
  });
  it("não permite criar para outro corretor ou editar compromisso alheio",async()=>{
    await expect(salvarCompromisso({...dados,corretorId:outro},corretor)).rejects.toMatchObject({status:403});
    await expect(salvarCompromisso(dados,corretor,outro)).rejects.toMatchObject({status:404});
    expect(tx.agendaCompromisso.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{id:outro,corretorId}}));
    expect(tx.agendaCompromisso.create).not.toHaveBeenCalled();
    expect(tx.agendaCompromisso.update).not.toHaveBeenCalled();
  });
  it("reagenda o mesmo registro e ignora o próprio compromisso na verificação",async()=>{
    tx.agendaCompromisso.findUnique.mockResolvedValue({id:outro,corretorId,adminId:id});
    await salvarCompromisso(dados,corretor,outro);
    expect(tx.agendaCompromisso.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({id:{not:outro}})}));
    expect(tx.agendaCompromisso.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:outro,corretorId}}));
    expect(tx.agendaCompromisso.create).not.toHaveBeenCalled();
  });
  it.each(["CONCLUIDO","CANCELADO"] as const)("altera situação para %s sem checar conflito",async status=>{
    tx.agendaCompromisso.findUnique.mockResolvedValue({id:outro,corretorId,adminId:id});
    expect((await salvarCompromisso({...dados,status},corretor,outro)).conflito).toBe(false);
    expect(tx.agendaCompromisso.findFirst).not.toHaveBeenCalled();
    expect(tx.agendaCompromisso.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status})}));
  });
  it("mantém compromissos administrativos sem corretor separados por conta",async()=>{
    await salvarCompromisso({...dados,corretorId:null},admin);
    expect(tx.agendaCompromisso.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId:null,adminId:id})}));
    expect(tx.leadVisita.findFirst).not.toHaveBeenCalled();
  });
  it("cria lembrete livre, sem lead e sem bloquear outros compromissos",async()=>{
    const livre=compromissoSchema.parse({...dados,tipo:"LEMBRETE",titulo:"Ligar para cliente",fim:"2026-12-11T13:01:00Z"});
    expect(await salvarCompromisso(livre,corretor)).toEqual({compromisso:{id},conflito:false});
    expect(tx.agendaCompromisso.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({tipo:"LEMBRETE",corretorId,adminId:id})}));
    expect(tx.agendaCompromisso.findFirst).not.toHaveBeenCalled();
    expect(tx.leadVisita.findFirst).not.toHaveBeenCalled();
  });
  it("rejeita períodos inválidos e campos não permitidos",()=>{
    expect(compromissoSchema.safeParse({...dados,fim:dados.inicio}).success).toBe(false);
    expect(compromissoSchema.safeParse({...dados,tipo:"VISITA"}).success).toBe(false);
    expect(compromissoSchema.safeParse({...dados,adminId:id}).success).toBe(false);
    expect(agendaPeriodoSchema.safeParse({...periodo,fim:"2027-12-10T03:00:00Z"}).success).toBe(false);
    expect(agendaPeriodoSchema.safeParse(periodo).success).toBe(true);
  });
  it("não trunca silenciosamente uma agenda sobrecarregada",async()=>{
    tx.leadVisita.findMany.mockResolvedValue(Array.from({length:2001},()=>({id})));
    await expect(listarAgendaIntegrada(periodo,admin)).rejects.toMatchObject({status:400});
  });
});
