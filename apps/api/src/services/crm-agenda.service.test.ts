import {describe,it,expect,vi,beforeEach} from "vitest";
const {tx,transaction}=vi.hoisted(()=>{
 const tx={lead:{findUnique:vi.fn(),update:vi.fn()},leadVisita:{create:vi.fn(),findUnique:vi.fn(),update:vi.fn(),findFirst:vi.fn()},agendaCompromisso:{findFirst:vi.fn()},corretor:{findUnique:vi.fn()},leadHistorico:{create:vi.fn()}};
 return {tx,transaction:vi.fn((fn:(t:typeof tx)=>unknown)=>fn(tx))};
});
vi.mock("../lib/prisma.js",()=>({prisma:{$transaction:transaction}}));
import {salvarVisita,visitaSchema} from "./crm-agenda.service.js";
const leadId="12345678-1234-4234-8234-123456789abc";
const dados=visitaSchema.parse({leadId,inicio:"2027-01-10T13:00:00Z",fim:"2027-01-10T14:00:00Z",atualizarEtapa:true});
describe("agendamento integrado",()=>{
 beforeEach(()=>{vi.clearAllMocks();tx.lead.findUnique.mockResolvedValue({etapa:"NOVO_LEAD"});tx.leadVisita.create.mockResolvedValue({id:"visita"});});
 it("salva visita e etapa na mesma transação",async()=>{
  await salvarVisita(dados,"admin");
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(tx.leadVisita.create).toHaveBeenCalledWith({data:expect.not.objectContaining({atualizarEtapa:true})});
  expect(tx.lead.update).toHaveBeenCalledWith({where:{id:leadId},data:expect.objectContaining({etapa:"VISITA_AGENDADA",status:"EM_ATENDIMENTO"})});
  expect(tx.leadHistorico.create).toHaveBeenCalledTimes(2);
 });
 it("reagenda sem criar nova visita",async()=>{
  tx.leadVisita.findUnique.mockResolvedValue({id:"visita",leadId});tx.leadVisita.update.mockResolvedValue({id:"visita"});
  await salvarVisita(dados,"admin","visita");
  expect(tx.leadVisita.update).toHaveBeenCalled();expect(tx.leadVisita.create).not.toHaveBeenCalled();
 });
 it("avisa conflito de visita com compromisso da agenda integrada sem impedir a gravação",async()=>{
  tx.corretor.findUnique.mockResolvedValue({id:leadId});
  tx.leadVisita.findFirst.mockResolvedValue(null);
  tx.agendaCompromisso.findFirst.mockResolvedValue({id:"compromisso"});
  const r=await salvarVisita({...dados,corretorId:leadId},"admin");
  expect(r.conflito).toBe(true);
  expect(tx.agendaCompromisso.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({corretorId:leadId,status:"AGENDADO"})}));
  expect(tx.leadVisita.create).toHaveBeenCalled();
 });
 it("rejeita intervalo inverso",()=>expect(visitaSchema.safeParse({...dados,fim:"2027-01-10T12:00:00Z"}).success).toBe(false));
});
