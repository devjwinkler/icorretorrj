import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
vi.mock("../lib/prisma.js",()=>({prisma:{}}));
import { mesInicio, deslocarMes, vencimentoNoMes } from "./financeiro.service.js";
const d={id:"teste",descricao:"Internet",categoria:"Serviços",valor:new Prisma.Decimal("50.00"),vencimento:new Date("2027-01-31T00:00:00Z"),recorrente:true,encerradaEm:null};
describe("competência financeira",()=>{
 it("ajusta fevereiro sem perder o dia original",()=>{
  expect(vencimentoNoMes(d,mesInicio("2027-02"))?.toISOString().slice(0,10)).toBe("2027-02-28");
  expect(vencimentoNoMes(d,mesInicio("2027-03"))?.toISOString().slice(0,10)).toBe("2027-03-31");
 });
 it("não gera despesas anteriores ou após encerramento",()=>{
  expect(vencimentoNoMes(d,mesInicio("2026-12"))).toBeNull();
  expect(vencimentoNoMes({...d,encerradaEm:mesInicio("2027-03")},mesInicio("2027-03"))).toBeNull();
 });
 it("avulsa não repete e mês atravessa ano",()=>{
  expect(vencimentoNoMes({...d,recorrente:false},mesInicio("2027-02"))).toBeNull();
  expect(deslocarMes(mesInicio("2026-12"),1)).toEqual(mesInicio("2027-01"));
 });
});
