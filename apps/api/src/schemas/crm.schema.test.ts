import {describe,it,expect} from "vitest";
import {clienteSchema,leadCreateSchema,etapaPatchSchema,listaSchema,notaSchema} from "./crm.schema.js";
const id="12345678-1234-4234-8234-123456789abc";
describe("Validação CRM",()=>{
 it.each(["(21) 99999-9999","+55 21 99999-9999","5521999999999","005521999999999"])("normaliza %s",whatsapp=>{
  expect(clienteSchema.parse({nome:"Cliente teste",whatsapp}).whatsapp).toBe("5521999999999");
 });
 it("rejeita telefone inválido e campos desconhecidos",()=>{
  expect(clienteSchema.safeParse({nome:"Teste",whatsapp:"123"}).success).toBe(false);
  expect(clienteSchema.safeParse({nome:"Teste",whatsapp:"5521999999999",admin:true}).success).toBe(false);
 });
 it("exige cliente e origem manual",()=>{
  expect(leadCreateSchema.safeParse({clienteId:id,origem:"WHATSAPP"}).success).toBe(true);
  expect(leadCreateSchema.safeParse({origem:"WHATSAPP"}).success).toBe(false);
  expect(leadCreateSchema.safeParse({clienteId:id,origem:"SITE"}).success).toBe(false);
 });
 it("aceita cliente novo e dados da oportunidade em uma requisição",()=>{
  const d={cliente:{nome:"Cliente teste",whatsapp:"(21) 99999-9999",cpf:"12345678901"},origem:"WHATSAPP",finalidadeImovel:"VENDA",orcamento:"250000.50",bairrosInteresse:"Tijuca",observacao:"Primeiro contato",imovelId:null};
  expect(leadCreateSchema.parse(d)).toMatchObject({...d,cliente:{...d.cliente,whatsapp:"5521999999999"}});
  expect(leadCreateSchema.safeParse({...d,clienteId:id}).success).toBe(false);
  expect(leadCreateSchema.safeParse({...d,orcamento:"-1"}).success).toBe(false);
  expect(leadCreateSchema.safeParse({...d,observacao:" ".repeat(3)}).success).toBe(false);
  expect(leadCreateSchema.safeParse({...d,cliente:{nome:"",whatsapp:"123"}}).success).toBe(false);
 });
 it("exige dados financeiros para fechamento",()=>{
  expect(etapaPatchSchema.safeParse({etapa:"FECHADO"}).success).toBe(false);
  expect(etapaPatchSchema.safeParse({etapa:"FECHADO",valorNegociado:"0.00",comissao:"0",fechadoEm:"2026-12-10"}).success).toBe(false);
  expect(etapaPatchSchema.safeParse({etapa:"FECHADO",valorNegociado:"100000.01",comissao:"0",fechadoEm:"2026-12-10"}).success).toBe(true);
  expect(etapaPatchSchema.safeParse({etapa:"FECHADO",valorNegociado:"100",comissao:"-1",fechadoEm:"2026-12-10"}).success).toBe(false);
 });
 it("permite perda sem motivo",()=>expect(etapaPatchSchema.safeParse({etapa:"PERDIDO"}).success).toBe(true));
 it("limita paginação e observações",()=>{
  expect(listaSchema.safeParse({limite:"101"}).success).toBe(false);
  expect(listaSchema.parse({}).limite).toBe(30);
  expect(notaSchema.safeParse({descricao:" ".repeat(10)}).success).toBe(false);
  expect(notaSchema.safeParse({descricao:"a".repeat(2001)}).success).toBe(false);
 });
});
