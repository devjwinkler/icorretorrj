import { describe, expect, it } from "vitest";

import {
  atualizarCategoriaSchema,
  categoriaIdSchema,
  criarCategoriaSchema,
  listarCategoriasSchema,
  nomeCategoriaSchema,
} from "./categoria.schema.js";

describe("nomeCategoriaSchema", () => {
  it("accepts a valid category name", () => {
    expect(nomeCategoriaSchema.parse("Apartamentos")).toBe("Apartamentos");
  });

  it("trims leading and trailing spaces", () => {
    expect(nomeCategoriaSchema.parse("  Apartamentos  ")).toBe("Apartamentos");
  });

  it("rejects an empty name", () => {
    expect(nomeCategoriaSchema.safeParse("").success).toBe(false);
  });

  it("rejects a name containing only spaces", () => {
    expect(nomeCategoriaSchema.safeParse("   ").success).toBe(false);
  });

  it("rejects a name with fewer than two characters", () => {
    expect(nomeCategoriaSchema.safeParse("A").success).toBe(false);
  });

  it("accepts a name with exactly two characters", () => {
    expect(nomeCategoriaSchema.parse("AB")).toBe("AB");
  });

  it("accepts a name with exactly 100 characters", () => {
    const nome = "A".repeat(100);

    expect(nomeCategoriaSchema.parse(nome)).toBe(nome);
  });

  it("rejects a name with more than 100 characters", () => {
    expect(nomeCategoriaSchema.safeParse("A".repeat(101)).success).toBe(false);
  });

  it("accepts special characters, accents, and numbers within the length limit", () => {
    const nome = "  Imóveis & casas 2026!  ";

    expect(nomeCategoriaSchema.parse(nome)).toBe("Imóveis & casas 2026!");
  });
});

describe.each([
  ["criarCategoriaSchema", criarCategoriaSchema],
  ["atualizarCategoriaSchema", atualizarCategoriaSchema],
])("%s", (_nome, schema) => {
  it("accepts and normalizes a category name", () => {
    expect(schema.parse({ nome: "  Casas  " })).toEqual({ nome: "Casas" });
  });

  it("rejects extra fields", () => {
    expect(schema.safeParse({ nome: "Casas", slug: "casas" }).success).toBe(false);
  });
});

describe("categoriaIdSchema", () => {
  it("accepts a valid UUID", () => {
    expect(categoriaIdSchema.parse("550e8400-e29b-41d4-a716-446655440000")).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
  });

  it.each(["nao-e-uuid", ""])("rejects an invalid UUID: %j", (id) => {
    expect(categoriaIdSchema.safeParse(id).success).toBe(false);
  });
});

describe("listarCategoriasSchema", () => {
  it.each([
    ["true", true],
    ["false", false],
  ])("converts ativa=%s to %s", (ativa, esperado) => {
    expect(listarCategoriasSchema.parse({ ativa })).toEqual({ ativa: esperado });
  });

  it("accepts filters without ativa", () => {
    expect(listarCategoriasSchema.parse({})).toEqual({});
  });

  it.each(["", "TRUE", "1"])("rejects an invalid ativa filter: %j", (ativa) => {
    expect(listarCategoriasSchema.safeParse({ ativa }).success).toBe(false);
  });

  it("rejects extra query parameters", () => {
    expect(listarCategoriasSchema.safeParse({ ativa: "true", pagina: "1" }).success).toBe(
      false,
    );
  });
});
