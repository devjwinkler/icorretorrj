import { describe, expect, it } from "vitest";

import {
  dadosFinanceirosImovelSchema,
  valorMonetarioSchema,
} from "./decimal.schema.js";

describe("valorMonetarioSchema", () => {
  it.each(["0", "12", "12.3", "12.34", "999999999999.99"])(
    "accepts the valid monetary value %s",
    (value) => {
      expect(valorMonetarioSchema.parse(value)).toBe(value);
    },
  );

  it.each(["", " ", "-1", "1,23", "1e3", "1000000000000", "1.234"])(
    "rejects the invalid monetary value %j",
    (value) => {
      expect(valorMonetarioSchema.safeParse(value).success).toBe(false);
    },
  );

  it("rejects a non-string monetary value", () => {
    expect(valorMonetarioSchema.safeParse(12).success).toBe(false);
  });
});

describe("dadosFinanceirosImovelSchema", () => {
  it.each([
    ["100.00", "0"],
    ["100.00", "99.99"],
    ["100.00", "100.00"],
  ])("accepts preço total %s with entrada %s", (precoTotal, entrada) => {
    expect(dadosFinanceirosImovelSchema.parse({ precoTotal, entrada })).toEqual({
      precoTotal,
      entrada,
    });
  });

  it("accepts a property sold without an entry and preserves its absence", () => {
    const resultado = dadosFinanceirosImovelSchema.parse({
      precoTotal: "250000.00",
    });

    expect(resultado).toEqual({ precoTotal: "250000.00" });
    expect(resultado).not.toHaveProperty("entrada");
  });

  it("accepts an entry of zero", () => {
    expect(
      dadosFinanceirosImovelSchema.parse({
        precoTotal: "250000.00",
        entrada: "0",
      }),
    ).toEqual({ precoTotal: "250000.00", entrada: "0" });
  });

  it("accepts an entry equal to the total price", () => {
    expect(
      dadosFinanceirosImovelSchema.parse({
        precoTotal: "250000.00",
        entrada: "250000.00",
      }),
    ).toEqual({ precoTotal: "250000.00", entrada: "250000.00" });
  });

  it.each([
    ["0", "0"],
    ["100.00", "100.01"],
    ["1.234", "0"],
    ["100.00", "1.234"],
  ])("rejects preço total %s with entrada %s", (precoTotal, entrada) => {
    expect(dadosFinanceirosImovelSchema.safeParse({ precoTotal, entrada }).success).toBe(
      false,
    );
  });
});
