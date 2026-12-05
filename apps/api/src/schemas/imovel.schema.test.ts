import { FinalidadeImovel } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  atualizarImovelSchema,
  criarImovelSchema,
  imovelIdSchema,
  listarImoveisSchema,
} from "./imovel.schema.js";

const CATEGORIA_ID = "550e8400-e29b-41d4-a716-446655440000";

const IMOVEL_VALIDO = {
  titulo: "Casa para venda",
  descricao: "Imóvel de teste.",
  categoriaId: CATEGORIA_ID,
  finalidade: FinalidadeImovel.VENDA,
  precoTotal: "250000.00",
  entrada: "50000.00",
  cidade: "São Paulo",
  estado: "SP",
  quartos: 2,
  banheiros: 1,
  vagas: 1,
};

function criarImovelValido(overrides: Record<string, unknown> = {}) {
  return { ...IMOVEL_VALIDO, ...overrides };
}

describe("imovelIdSchema", () => {
  it("accepts a valid UUID", () => {
    expect(imovelIdSchema.parse("770e8400-e29b-41d4-a716-446655440000")).toBe(
      "770e8400-e29b-41d4-a716-446655440000",
    );
  });

  it.each(["nao-e-uuid", ""])("rejects an invalid ID: %j", (id) => {
    expect(imovelIdSchema.safeParse(id).success).toBe(false);
  });
});

describe("criarImovelSchema", () => {
  it("accepts a valid property with optional fields omitted", () => {
    expect(criarImovelSchema.parse(IMOVEL_VALIDO)).toEqual(IMOVEL_VALIDO);
  });

  it("accepts a cash sale without entry and does not add a default", () => {
    const input: Record<string, unknown> = { ...IMOVEL_VALIDO };
    delete input.entrada;

    const resultado = criarImovelSchema.parse(input);

    expect(resultado).not.toHaveProperty("entrada");
    expect(resultado.precoTotal).toBe("250000.00");
  });

  it("accepts an entry equal to the total price", () => {
    expect(
      criarImovelSchema.parse(
        criarImovelValido({ precoTotal: "250000.00", entrada: "250000.00" }),
      ),
    ).toMatchObject({
      precoTotal: "250000.00",
      entrada: "250000.00",
    });
  });

  it("trims text fields and converts the state to uppercase", () => {
    const resultado = criarImovelSchema.parse(
      criarImovelValido({
        titulo: "  Casa para venda  ",
        descricao: "  Imóvel de teste.  ",
        logradouro: "  Rua das Flores  ",
        cidade: "  São Paulo  ",
        estado: "  sp  ",
      }),
    );

    expect(resultado).toMatchObject({
      titulo: "Casa para venda",
      descricao: "Imóvel de teste.",
      logradouro: "Rua das Flores",
      cidade: "São Paulo",
      estado: "SP",
    });
  });

  it("accepts null for nullable optional address fields", () => {
    expect(
      criarImovelSchema.safeParse(
        criarImovelValido({
          cep: null,
          logradouro: null,
          numero: null,
          complemento: null,
          bairro: null,
          areaPrivativa: null,
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    "titulo",
    "descricao",
    "categoriaId",
    "finalidade",
    "precoTotal",
    "cidade",
    "estado",
    "quartos",
    "banheiros",
    "vagas",
  ])("requires the %s field", (field) => {
    const input: Record<string, unknown> = { ...IMOVEL_VALIDO };
    delete input[field];

    expect(criarImovelSchema.safeParse(input).success).toBe(false);
  });

  it.each([null, []])("rejects a non-object property input: %j", (input) => {
    expect(criarImovelSchema.safeParse(input).success).toBe(false);
  });

  it.each([
    ["A".repeat(180), true],
    ["A".repeat(181), false],
    ["   ", false],
  ])("validates the title length for %j", (titulo, expectedSuccess) => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ titulo })).success).toBe(
      expectedSuccess,
    );
  });

  it("rejects a description containing only whitespace", () => {
    expect(
      criarImovelSchema.safeParse(criarImovelValido({ descricao: "   " })).success,
    ).toBe(false);
  });

  it.each([
    ["A".repeat(100), true],
    ["A".repeat(101), false],
    ["   ", false],
  ])("validates the city length for %j", (cidade, expectedSuccess) => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ cidade })).success).toBe(
      expectedSuccess,
    );
  });

  const camposDeTextoOpcional = [
    ["logradouro", 180],
    ["numero", 20],
    ["complemento", 100],
    ["bairro", 100],
  ] as const;

  it.each(camposDeTextoOpcional)(
    "accepts %s at its maximum length",
    (field, maxLength) => {
      expect(
        criarImovelSchema.safeParse(
          criarImovelValido({ [field]: "A".repeat(maxLength) }),
        ).success,
      ).toBe(true);
    },
  );

  it.each(camposDeTextoOpcional)(
    "rejects %s above its maximum length",
    (field, maxLength) => {
      expect(
        criarImovelSchema.safeParse(
          criarImovelValido({ [field]: "A".repeat(maxLength + 1) }),
        ).success,
      ).toBe(false);
    },
  );

  it("rejects an optional text field containing only whitespace", () => {
    expect(
      criarImovelSchema.safeParse(criarImovelValido({ logradouro: "   " })).success,
    ).toBe(false);
  });

  it.each(["nao-e-uuid", ""])("rejects an invalid category UUID: %j", (categoriaId) => {
    expect(
      criarImovelSchema.safeParse(criarImovelValido({ categoriaId })).success,
    ).toBe(false);
  });

  it("rejects a non-string category ID", () => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ categoriaId: 123 })).success).toBe(
      false,
    );
  });

  it("accepts VENDA", () => {
    expect(criarImovelSchema.safeParse(IMOVEL_VALIDO).success).toBe(true);
  });

  it.each(["ARRENDAMENTO", "VENDA_E_ALUGUEL"])(
    "rejects the unsupported finalidade %s",
    (finalidade) => {
      expect(
        criarImovelSchema.safeParse(criarImovelValido({ finalidade })).success,
      ).toBe(false);
    },
  );

  it("accepts a rental property without entry", () => {
    const input: Record<string, unknown> = {
      ...IMOVEL_VALIDO,
      finalidade: FinalidadeImovel.ALUGUEL,
    };
    delete input.entrada;

    expect(criarImovelSchema.safeParse(input).success).toBe(true);
  });

  it("rejects a rental property with entry", () => {
    expect(
      criarImovelSchema.safeParse(
        criarImovelValido({
          finalidade: FinalidadeImovel.ALUGUEL,
          entrada: "50000.00",
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts a property without CEP", () => {
    expect(criarImovelSchema.safeParse(IMOVEL_VALIDO).success).toBe(true);
  });

  it.each(["12345678", "12345-678"])("accepts the CEP %s", (cep) => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ cep })).success).toBe(true);
  });

  it.each(["1234-567", "123456789", " 12345-678"])(
    "rejects the invalid CEP %j",
    (cep) => {
      expect(criarImovelSchema.safeParse(criarImovelValido({ cep })).success).toBe(false);
    },
  );

  it("rejects a non-string CEP", () => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ cep: 12345678 })).success).toBe(
      false,
    );
  });

  it("trims and uppercases the state", () => {
    expect(
      criarImovelSchema.parse(criarImovelValido({ estado: "  rj  " })).estado,
    ).toBe("RJ");
  });

  it.each(["S", "SPX", "S1"])("rejects the invalid state %j", (estado) => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ estado })).success).toBe(false);
  });

  it("accepts zero for all property quantities", () => {
    expect(
      criarImovelSchema.safeParse(
        criarImovelValido({ quartos: 0, banheiros: 0, vagas: 0 }),
      ).success,
    ).toBe(true);
  });

  it.each([
    ["quartos", -1],
    ["banheiros", -1],
    ["vagas", -1],
    ["quartos", 1.5],
    ["banheiros", 1.5],
    ["vagas", 1.5],
  ])("rejects %s with the invalid quantity %s", (field, value) => {
    expect(criarImovelSchema.safeParse(criarImovelValido({ [field]: value })).success).toBe(
      false,
    );
  });

  it.each(["quartos", "banheiros", "vagas"])(
    "rejects a string value for %s",
    (field) => {
      expect(
        criarImovelSchema.safeParse(criarImovelValido({ [field]: "1" })).success,
      ).toBe(false);
    },
  );

  it.each(["0", "99999999.99"])(
    "accepts the private area %s",
    (areaPrivativa) => {
      expect(
        criarImovelSchema.safeParse(criarImovelValido({ areaPrivativa })).success,
      ).toBe(true);
    },
  );

  it.each(["100000000", "1.234", "-1", ""])(
    "rejects the invalid private area %j",
    (areaPrivativa) => {
      expect(
        criarImovelSchema.safeParse(criarImovelValido({ areaPrivativa })).success,
      ).toBe(false);
    },
  );

  it("rejects a numeric private area", () => {
    expect(
      criarImovelSchema.safeParse(criarImovelValido({ areaPrivativa: 80 })).success,
    ).toBe(false);
  });

  it.each([
    { precoTotal: "0", entrada: "0" },
    { precoTotal: "100", entrada: "100.01" },
  ])("rejects invalid property financial data: %o", (financialData) => {
    expect(criarImovelSchema.safeParse(criarImovelValido(financialData)).success).toBe(
      false,
    );
  });

  it("rejects fields that are not accepted in property creation", () => {
    expect(
      criarImovelSchema.safeParse(criarImovelValido({ slug: "casa-para-venda" }))
        .success,
    ).toBe(false);
  });
});

describe("atualizarImovelSchema", () => {
  it("accepts and trims a single-field update", () => {
    expect(atualizarImovelSchema.parse({ titulo: "  Novo título  " })).toEqual({
      titulo: "Novo título",
    });
  });

  it("accepts a nullable field in a partial update", () => {
    expect(atualizarImovelSchema.parse({ cep: null })).toEqual({ cep: null });
  });

  it("rejects an entry when the update sets the purpose to rental", () => {
    expect(
      atualizarImovelSchema.safeParse({
        finalidade: FinalidadeImovel.ALUGUEL,
        entrada: "50000.00",
      }).success,
    ).toBe(false);
  });

  it("rejects an empty update", () => {
    expect(atualizarImovelSchema.safeParse({}).success).toBe(false);
  });

  it("accepts null to clear the entry", () => {
    expect(atualizarImovelSchema.parse({ entrada: null })).toEqual({
      entrada: null,
    });
  });

  it.each([
    ["id", "770e8400-e29b-41d4-a716-446655440000"],
    ["slug", "casa"],
    ["criadoPorId", "660e8400-e29b-41d4-a716-446655440000"],
    ["publicado", true],
    ["publicadoEm", "2026-01-01T00:00:00.000Z"],
    ["criadoEm", "2026-01-01T00:00:00.000Z"],
    ["atualizadoEm", "2026-01-01T00:00:00.000Z"],
    ["fotos", []],
  ])("rejects the internal field %s", (field, value) => {
    expect(
      atualizarImovelSchema.safeParse({
        titulo: "Novo título",
        [field]: value,
      }).success,
    ).toBe(false);
  });

  it("accepts valid financial values when both are updated", () => {
    expect(
      atualizarImovelSchema.parse({ precoTotal: "100", entrada: "100" }),
    ).toEqual({ precoTotal: "100", entrada: "100" });
  });

  it("rejects an entry above the updated total price", () => {
    expect(
      atualizarImovelSchema.safeParse({ precoTotal: "100", entrada: "100.01" })
        .success,
    ).toBe(false);
  });

  it("rejects a non-positive total price when it is the only financial field", () => {
    expect(atualizarImovelSchema.safeParse({ precoTotal: "0" }).success).toBe(false);
  });

  it("accepts a positive total price when it is the only financial field", () => {
    expect(atualizarImovelSchema.parse({ precoTotal: "100" })).toEqual({
      precoTotal: "100",
    });
  });

  it("accepts a syntactically valid entry-only update without comparing persisted values", () => {
    expect(atualizarImovelSchema.parse({ entrada: "999999" })).toEqual({
      entrada: "999999",
    });
  });

  it("rejects a negative entry", () => {
    expect(atualizarImovelSchema.safeParse({ entrada: "-1" }).success).toBe(false);
  });
});

describe("listarImoveisSchema", () => {
  it("uses the default pagination values", () => {
    expect(listarImoveisSchema.parse({})).toEqual({ pagina: 1, limite: 20 });
  });

  it("coerces pagination and normalizes the provided filters", () => {
    expect(
      listarImoveisSchema.parse({
        pagina: "2",
        limite: "100",
        titulo: "  casa  ",
        categoriaId: CATEGORIA_ID,
        finalidade: FinalidadeImovel.VENDA,
        publicado: "true",
        cidade: "  São Paulo  ",
        estado: "  sp ",
      }),
    ).toEqual({
      pagina: 2,
      limite: 100,
      titulo: "casa",
      categoriaId: CATEGORIA_ID,
      finalidade: FinalidadeImovel.VENDA,
      publicado: true,
      cidade: "São Paulo",
      estado: "SP",
    });
  });

  it("converts publicado=false to a boolean", () => {
    expect(listarImoveisSchema.parse({ publicado: "false" })).toEqual({
      pagina: 1,
      limite: 20,
      publicado: false,
    });
  });

  it.each([
    ["1", "1"],
    ["2", "100"],
  ])("accepts pagination boundaries pagina=%s and limite=%s", (pagina, limite) => {
    expect(listarImoveisSchema.parse({ pagina, limite })).toMatchObject({
      pagina: Number(pagina),
      limite: Number(limite),
    });
  });

  it.each([
    { pagina: "0" },
    { pagina: "1.5" },
    { pagina: "invalid" },
    { pagina: "" },
    { limite: "0" },
    { limite: "101" },
    { limite: "1.5" },
    { titulo: "   " },
    { titulo: "A".repeat(181) },
  ])("rejects invalid pagination input %o", (pagination) => {
    expect(listarImoveisSchema.safeParse(pagination).success).toBe(false);
  });

  it.each([
    { categoriaId: "nao-e-uuid" },
    { finalidade: "ARRENDAMENTO" },
    { finalidade: "VENDA_E_ALUGUEL" },
    { publicado: "yes" },
    { cidade: "   " },
    { cidade: "A".repeat(101) },
    { estado: "SPX" },
    { desconhecido: "valor" },
  ])("rejects an invalid filter set: %o", (filters) => {
    expect(listarImoveisSchema.safeParse(filters).success).toBe(false);
  });
});
