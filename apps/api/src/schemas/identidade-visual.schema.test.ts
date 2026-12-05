import { describe, expect, it } from "vitest";

import {
  IDENTIDADE_VISUAL_CONFIG_KEY,
  IDENTIDADE_VISUAL_DEFAULTS,
  identidadeVisualSchema,
} from "./identidade-visual.schema.js";

describe("identidadeVisualSchema", () => {
  it("uses an independent configuration key", () => {
    expect(IDENTIDADE_VISUAL_CONFIG_KEY).toBe("identidade_visual");
  });

  it("uses the default color for every omitted field", () => {
    expect(identidadeVisualSchema.parse({})).toEqual(
      IDENTIDADE_VISUAL_DEFAULTS,
    );
    expect(
      identidadeVisualSchema.parse({ primaryColor: "#123456" }),
    ).toEqual({
      primaryColor: "#123456",
      secondaryColor: "#FFFFFF",
      highlightColor: "#C69A45",
    });
  });

  it("accepts six-digit HEX colors and normalizes them to uppercase", () => {
    expect(
      identidadeVisualSchema.parse({
        primaryColor: "#a1b2c3",
        secondaryColor: "#dDeEfF",
        highlightColor: "#123abc",
      }),
    ).toEqual({
      primaryColor: "#A1B2C3",
      secondaryColor: "#DDEEFF",
      highlightColor: "#123ABC",
    });
  });

  it.each([
    ["nome da cor", "navy"],
    ["HEX curto", "#FFF"],
    ["HEX sem cerquilha", "FFFFFF"],
    ["HEX longo", "#11223344"],
    ["valor RGB", "rgb(16, 36, 59)"],
    ["dígito inválido", "#12G45Z"],
    ["espaços externos", " #10243B "],
  ])("rejects %s", (_description, value) => {
    expect(
      identidadeVisualSchema.safeParse({ primaryColor: value }).success,
    ).toBe(false);
  });

  it.each(["primaryColor", "secondaryColor", "highlightColor"] as const)(
    "validates %s independently",
    (field) => {
      expect(
        identidadeVisualSchema.safeParse({
          ...IDENTIDADE_VISUAL_DEFAULTS,
          [field]: "blue",
        }).success,
      ).toBe(false);
    },
  );

  it("rejects contact fields and client-controlled logo storage references", () => {
    expect(
      identidadeVisualSchema.safeParse({
        ...IDENTIDADE_VISUAL_DEFAULTS,
        nome: "Imobiliária Central",
      }).success,
    ).toBe(false);
    expect(
      identidadeVisualSchema.safeParse({
        ...IDENTIDADE_VISUAL_DEFAULTS,
        logoStorageKey: "logos/custom-key.png",
      }).success,
    ).toBe(false);
  });
});
