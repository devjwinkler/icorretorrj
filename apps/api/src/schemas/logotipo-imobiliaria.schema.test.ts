import { describe, expect, it } from "vitest";

import { logotipoImobiliariaSchema } from "./logotipo-imobiliaria.schema.js";

const validMetadata = {
  storageKey: "imobiliarias/logotipos/0a1b2c3d-4e5f-6789-abcd-ef0123456789.webp",
  url: "https://images.example.com/imobiliarias/logotipos/logo.webp",
  format: "webp",
  width: 640,
  height: 320,
};

describe("logotipoImobiliariaSchema", () => {
  it("accepts valid normalized logo metadata", () => {
    expect(logotipoImobiliariaSchema.parse(validMetadata)).toEqual(validMetadata);
  });

  it.each([
    ["storage key outside the logo namespace", { storageKey: "imoveis/logo.webp" }],
    ["non-HTTPS public URL", { url: "http://images.example.com/logo.webp" }],
    ["public URL with credentials", { url: "https://user:pass@images.example.com/logo.webp" }],
    ["unsupported output format", { format: "png" }],
    ["non-integer width", { width: 640.5 }],
    ["width below the output minimum", { width: 31 }],
    ["height above the output maximum", { height: 1_025 }],
    ["extra client-controlled field", { key: "chosen-by-client" }],
  ])("rejects %s", (_description, invalidFields) => {
    expect(
      logotipoImobiliariaSchema.safeParse({ ...validMetadata, ...invalidFields })
        .success,
    ).toBe(false);
  });
});
