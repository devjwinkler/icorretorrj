import { describe, expect, it } from "vitest";
import { contratoAluguelSchema, pessoaAluguelSchema, aluguelListaSchema, mensalidadesListaSchema } from "./aluguel.schema.js";

const pessoa = { nome: "Pessoa Teste", cpf: "529.982.247-25", whatsapp: "(21) 99999-9999" };
const contrato = {
  proprietarioId: "00000000-0000-4000-8000-000000000001",
  inquilinoId: "00000000-0000-4000-8000-000000000002",
  rua: "Rua Teste", numero: "10", bairro: "Centro", cidade: "Rio de Janeiro", uf: "RJ",
  inicio: "2027-01-01", termino: "2027-12-31", primeiroVencimento: "2027-01-31",
  valorAluguel: "2000.00", tipoTaxaLocacao: "PERCENTUAL", taxaLocacao: "100",
  tipoTaxaAdministracao: "PERCENTUAL", taxaAdministracao: "10",
  multaImobiliariaPercentual: "50",
};
describe("cadastros de aluguel", () => {
  it("normaliza CPF e WhatsApp", () => {
    expect(pessoaAluguelSchema.parse(pessoa)).toMatchObject({ cpf: "52998224725", whatsapp: "21999999999" });
  });
  it("rejeita CPF inválido", () => {
    expect(pessoaAluguelSchema.safeParse({ ...pessoa, cpf: "11111111111" }).success).toBe(false);
  });
  it("aplica os padrões de multa e tolerância", () => {
    expect(contratoAluguelSchema.parse(contrato)).toMatchObject({ multaPercentual: "10", toleranciaDias: 5, tipoTolerancia: "UTEIS" });
  });
  it("aceita multa desativada e taxas fixas", () => {
    expect(contratoAluguelSchema.safeParse({ ...contrato, multaPercentual: "0", tipoTaxaLocacao: "FIXA", taxaLocacao: "1500" }).success).toBe(true);
  });
  it.each([
    { valorAluguel: "abc" }, { valorAluguel: "0" }, { taxaLocacao: "abc" },
    { multaPercentual: "abc" }, { taxaAdministracao: "101" },
    { tipoTaxaLocacao: "FIXA", taxaLocacao: "2000.01" },
    { multaImobiliariaPercentual: "101" }, { toleranciaDias: -1 },
    { primeiroVencimento: "2028-01-01" }, { termino: "2026-12-31" },
  ])("rejeita contrato inválido: %j", (alteracao) => {
    expect(contratoAluguelSchema.safeParse({ ...contrato, ...alteracao }).success).toBe(false);
  });
  it("limita paginação", () => {
    expect(aluguelListaSchema.safeParse({ limite: "101" }).success).toBe(false);
    expect(aluguelListaSchema.parse({})).toEqual({ pagina: 1, limite: 30 });
  });
});

it("permite cadastro integrado e exige exatamente uma opção por pessoa",()=>{
 const {proprietarioId,inquilinoId,...campos}=contrato;
 expect(contratoAluguelSchema.safeParse({...campos,proprietario:pessoa,inquilino:pessoa}).success).toBe(true);
 expect(contratoAluguelSchema.safeParse({...campos,proprietarioId,inquilino:pessoa}).success).toBe(true);
 expect(contratoAluguelSchema.safeParse({...contrato,proprietario:pessoa}).success).toBe(false);
 expect(contratoAluguelSchema.safeParse({...campos,inquilinoId}).success).toBe(false);
});
it("valida filtro de situação do aluguel",()=>{
 expect(mensalidadesListaSchema.parse({mes:"2027-01",situacao:"VENCIDA"}).situacao).toBe("VENCIDA");
 expect(mensalidadesListaSchema.safeParse({situacao:"INVALIDA"}).success).toBe(false);
});
