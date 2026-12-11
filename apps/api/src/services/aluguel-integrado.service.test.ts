import { describe,it,expect,vi,beforeEach } from "vitest";
import {Prisma} from "@prisma/client";
const {create,findMany,count,aggregate,transaction}=vi.hoisted(()=>({create:vi.fn(),findMany:vi.fn(),count:vi.fn(),aggregate:vi.fn(),transaction:vi.fn()}));
vi.mock("../lib/prisma.js",()=>({prisma:{contratoAluguel:{create},mensalidadeAluguel:{findMany,count,aggregate},$transaction:transaction}}));
import {criarContrato} from "./aluguel.service.js";
import {listarMensalidades} from "./aluguel-financeiro.service.js";
import {contratoAluguelSchema} from "../schemas/aluguel.schema.js";
const pessoa={nome:"Teste",cpf:"52998224725",whatsapp:"21999999999"};
const campos={rua:"Rua Teste",numero:"10",bairro:"Centro",cidade:"Rio de Janeiro",uf:"RJ",inicio:"2027-01-01",termino:"2027-03-31",primeiroVencimento:"2027-01-31",valorAluguel:"2000",tipoTaxaLocacao:"PERCENTUAL",taxaLocacao:"100",tipoTaxaAdministracao:"PERCENTUAL",taxaAdministracao:"10",multaImobiliariaPercentual:"50"};
describe("contrato integrado e resumo mensal",()=>{
 beforeEach(()=>vi.resetAllMocks());
 it("cria as duas pessoas, contrato e mensalidades na mesma operação aninhada",async()=>{
  await criarContrato(contratoAluguelSchema.parse({...campos,proprietario:pessoa,inquilino:pessoa}));
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({proprietario:{create:pessoa},inquilino:{create:pessoa},mensalidades:{create:expect.arrayContaining([expect.objectContaining({numero:1})])}})}));
 });
 it("permite misturar pessoa existente com cadastro novo",async()=>{
  const id="12345678-1234-4234-8234-123456789abc";
  await criarContrato(contratoAluguelSchema.parse({...campos,proprietarioId:id,inquilino:pessoa}));
  expect(create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({proprietario:{connect:{id}},inquilino:{create:pessoa}})}));
 });
 it("filtra antes da paginação sem restringir os totais mensais",async()=>{
  findMany.mockResolvedValue([]);count.mockResolvedValueOnce(2).mockResolvedValueOnce(3);
  aggregate.mockResolvedValueOnce({_sum:{valorAluguel:new Prisma.Decimal(3000)}})
    .mockResolvedValueOnce({_sum:{valorAluguel:new Prisma.Decimal(5000),multaCobrada:new Prisma.Decimal(100)}})
    .mockResolvedValueOnce({_sum:{}}).mockResolvedValueOnce({_count:{_all:1},_sum:{valorAluguel:new Prisma.Decimal(1000)}})
    .mockResolvedValueOnce({_count:{_all:2},_sum:{valorAluguel:new Prisma.Decimal(2000)}});
  transaction.mockImplementation((ops:Promise<unknown>[])=>Promise.all(ops));
  const r=await listarMensalidades({mes:"2027-01",pagina:1,limite:30,situacao:"VENCIDA"});
  expect(findMany.mock.calls[0][0].where.AND[0].vencimento).toEqual({gte:new Date("2027-01-01"),lt:new Date("2027-02-01")});
  expect(findMany.mock.calls[0][0].where.AND[1]).toMatchObject({cancelada:false,pagaEm:null,vencimento:{lt:expect.any(Date)}});
  expect(r.paginacao.total).toBe(2);expect(r.resumo.situacoes.EM_ABERTO.quantidade).toBe(1);expect(r.resumo.situacoes.PAGA.valor.toFixed(2)).toBe("5100.00");
 });
});
