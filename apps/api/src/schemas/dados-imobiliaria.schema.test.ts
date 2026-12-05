import { describe, expect, it } from "vitest";

import {
  DADOS_IMOBILIARIA_CONFIG_KEY,
  dadosImobiliariaSchema,
} from "./dados-imobiliaria.schema.js";

describe("dadosImobiliariaSchema", () => {
  it("uses the planned configuration key", () => {
    expect(DADOS_IMOBILIARIA_CONFIG_KEY).toBe("dados_imobiliaria");
  });

  it("accepts valid company details and normalizes text fields", () => {
    const result = dadosImobiliariaSchema.parse({
      nome: "  Imobiliária Central  ",
      telefone: "  (11) 3333-4444  ",
      whatsapp: "  +55 (11) 99999-8888  ",
      email: "  contato@example.com  ",
      cep: "  01310-100  ",
      rua: "  Avenida Paulista  ",
      numero: "  1000  ",
      complemento: "  Sala 12  ",
      bairro: "  Bela Vista  ",
      cidade: "  São Paulo  ",
      estado: " sp ",
    });

    expect(result).toEqual({
      nome: "Imobiliária Central",
      telefone: "(11) 3333-4444",
      whatsapp: "+55 (11) 99999-8888",
      email: "contato@example.com",
      cep: "01310-100",
      rua: "Avenida Paulista",
      numero: "1000",
      complemento: "Sala 12",
      bairro: "Bela Vista",
      cidade: "São Paulo",
      estado: "SP",
    });
  });

  it("requires a non-empty name and WhatsApp while allowing other fields to be omitted", () => {
    expect(
      dadosImobiliariaSchema.parse({
        nome: "Imobiliária Central",
        whatsapp: "+55 (11) 99999-8888",
      }),
    ).toEqual({
      nome: "Imobiliária Central",
      whatsapp: "+55 (11) 99999-8888",
    });

    expect(dadosImobiliariaSchema.safeParse({}).success).toBe(false);
    expect(dadosImobiliariaSchema.safeParse({ nome: "   " }).success).toBe(false);
    expect(
      dadosImobiliariaSchema.safeParse({
        nome: "Imobiliária Central",
      }).success,
    ).toBe(false);
    expect(
      dadosImobiliariaSchema.safeParse({
        nome: "Imobiliária Central",
        whatsapp: "   ",
      }).success,
    ).toBe(false);
  });

  it("accepts empty optional fields, including an unfilled email", () => {
    expect(
      dadosImobiliariaSchema.parse({
        nome: "Imobiliária Central",
        whatsapp: "+55 (11) 99999-8888",
        telefone: "",
        email: "",
        cep: "",
        rua: "",
        numero: "",
        complemento: "",
        bairro: "",
        cidade: "",
        estado: "",
      }),
    ).toEqual({
      nome: "Imobiliária Central",
      whatsapp: "+55 (11) 99999-8888",
      telefone: "",
      email: "",
      cep: "",
      rua: "",
      numero: "",
      complemento: "",
      bairro: "",
      cidade: "",
      estado: "",
    });
  });

  it("accepts a CEP with or without a hyphen", () => {
    expect(
      dadosImobiliariaSchema.parse({
        nome: "Imobiliária Central",
        whatsapp: "+55 (11) 99999-8888",
        cep: "01310100",
      }).cep,
    ).toBe("01310100");
  });

  it.each([
    ["email", { email: "email-invalido" }],
    ["CEP", { cep: "1234-567" }],
    ["UF com um caractere", { estado: "S" }],
    ["UF com mais de dois caracteres", { estado: "SPX" }],
    ["UF com número", { estado: "S1" }],
  ])("rejects an invalid %s format", (_campo, dados) => {
    expect(
      dadosImobiliariaSchema.safeParse({
        nome: "Imobiliária Central",
        whatsapp: "+55 (11) 99999-8888",
        ...dados,
      }).success,
    ).toBe(false);
  });

  it.each([
    ["telefone", { telefone: 11999998888 }],
    ["whatsapp", { whatsapp: 11999998888 }],
  ])("rejects a non-string %s", (_campo, campo) => {
    expect(
      dadosImobiliariaSchema.safeParse({
        nome: "Imobiliária Central",
        whatsapp: "+55 (11) 99999-8888",
        ...campo,
      }).success,
    ).toBe(false);
  });

  it("rejects fields outside the data contract", () => {
    expect(
      dadosImobiliariaSchema.safeParse({
        nome: "Imobiliária Central",
        whatsapp: "+55 (11) 99999-8888",
        logotipo: "logo.png",
      }).success,
    ).toBe(false);
  });
});
