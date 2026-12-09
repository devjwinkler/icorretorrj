import { describe, expect, it } from "vitest";
import { arquivoPdfSchema, criarPlanoSchema, impressaoParcelaSchema } from "./plano-parcelas.schema.js";

const dados = {
  impressao: { titulo: "Ficha", expressao: "ficha", imobiliaria: "Teste", valorExtenso: "vinte e cinco reais" },
  comprador: "Comprador de teste", cpf: "529.982.247-25", rua: "Rua A", numero: "S/N",
  bairro: "Centro", cidade: "Cidade", uf: "sp", valorTotal: "100", valorMensal: "25",
  primeiroVencimento: "2028-01-31",
};

describe("cadastro administrativo de parcelas", () => {
  it("aceita endereço sem complemento e normaliza CPF e UF", () => {
    expect(criarPlanoSchema.parse(dados)).toMatchObject({ cpf: "52998224725", uf: "SP" });
  });

  it.each(["11111111111", "52998224724", "", "abc"])("rejeita CPF inválido %s", (cpf) => {
    expect(criarPlanoSchema.safeParse({ ...dados, cpf }).success).toBe(false);
  });

  it("rejeita endereço incompleto e UF inexistente", () => {
    expect(criarPlanoSchema.safeParse({ ...dados, rua: " " }).success).toBe(false);
    expect(criarPlanoSchema.safeParse({ ...dados, uf: "XX" }).success).toBe(false);
  });

  it("exige os dados do PDF no cadastro", () => {
    expect(criarPlanoSchema.safeParse({ ...dados, impressao: undefined }).success).toBe(false);
    expect(criarPlanoSchema.safeParse({ ...dados, impressao: { ...dados.impressao, expressao: " " } }).success).toBe(false);
  });

  it("preserva ajustes anteriores que ainda não tinham expressão editável", () => {
    const salvo = impressaoParcelaSchema.parse({
      nomeArquivoPdf: "Parcela 01", titulo: "Título anterior", imobiliaria: "Empresa",
      comprador: "Teste", cpf: "", endereco: "Rua A", cidade: "Cidade", numero: 1,
      valor: "25.00", valorExtenso: "vinte e cinco reais", vencimento: "2028-01-31",
    });
    expect(salvo).toMatchObject({ titulo: "Título anterior", expressao: "nota promissória" });
  });

  it("aceita um nome de arquivo e rejeita caminhos", () => {
    expect(arquivoPdfSchema.parse({ nomeArquivoPdf: " Plano mensal " }).nomeArquivoPdf).toBe("Plano mensal");
    expect(arquivoPdfSchema.safeParse({ nomeArquivoPdf: "../arquivo" }).success).toBe(false);
  });
});
