import { describe, expect, it } from "vitest";

import {
  bootstrapAdministradorSchema,
  emailAdministradorSchema,
  nomeAdministradorSchema,
  senhaAdministradorSchema,
} from "./admin-bootstrap.schema.js";

describe("nomeAdministradorSchema", () => {
  it("accepts a valid name", () => {
    expect(nomeAdministradorSchema.parse("Maria Silva")).toBe("Maria Silva");
  });

  it("trims leading and trailing spaces", () => {
    expect(nomeAdministradorSchema.parse("  Maria Silva  ")).toBe("Maria Silva");
  });

  it.each(["", "   "])("rejects an empty name: %j", (nome) => {
    expect(nomeAdministradorSchema.safeParse(nome).success).toBe(false);
  });

  it.each([
    ["A".repeat(120), true],
    ["A".repeat(121), false],
  ])("validates the name length for %j", (nome, expectedSuccess) => {
    expect(nomeAdministradorSchema.safeParse(nome).success).toBe(expectedSuccess);
  });
});

describe("emailAdministradorSchema", () => {
  const emailNoLimite =
    `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(58)}.com`;

  it("accepts a valid email", () => {
    expect(emailAdministradorSchema.parse("admin@example.com")).toBe(
      "admin@example.com",
    );
  });

  it("trims and lowercases the email", () => {
    expect(emailAdministradorSchema.parse("  Admin@Example.COM  ")).toBe(
      "admin@example.com",
    );
  });

  it("rejects an invalid email", () => {
    expect(emailAdministradorSchema.safeParse("email-invalido").success).toBe(false);
  });

  it("rejects an empty email", () => {
    expect(emailAdministradorSchema.safeParse("").success).toBe(false);
  });

  it("accepts an email with exactly 255 characters", () => {
    expect(emailNoLimite).toHaveLength(255);
    expect(emailAdministradorSchema.parse(emailNoLimite)).toBe(emailNoLimite);
  });

  it("rejects an email with more than 255 characters", () => {
    const emailAcimaDoLimite = `${emailNoLimite}a`;

    expect(emailAcimaDoLimite).toHaveLength(256);
    expect(emailAdministradorSchema.safeParse(emailAcimaDoLimite).success).toBe(false);
  });
});

describe("senhaAdministradorSchema", () => {
  it("accepts a password with at least 12 characters", () => {
    const senha = "Abcdefgh123!";

    expect(senhaAdministradorSchema.parse(senha)).toBe(senha);
  });

  it("rejects a password below 12 characters", () => {
    expect(senhaAdministradorSchema.safeParse("12345678901").success).toBe(false);
  });

  it("rejects a password containing only spaces", () => {
    expect(senhaAdministradorSchema.safeParse(" ".repeat(12)).success).toBe(false);
  });

  it.each([
    [72, "A".repeat(72), true],
    [73, "A".repeat(73), false],
  ] as const)(
    "validates the ASCII password byte limit at %i bytes",
    (bytes, senha, expectedSuccess) => {
      expect(Buffer.byteLength(senha, "utf8")).toBe(bytes);
      expect(senhaAdministradorSchema.safeParse(senha).success).toBe(expectedSuccess);
    },
  );

  it.each([
    [72, "é".repeat(36), true],
    [74, "é".repeat(37), false],
  ] as const)(
    "validates the UTF-8 byte limit for a multibyte password at %i bytes",
    (bytes, senha, expectedSuccess) => {
      expect(Buffer.byteLength(senha, "utf8")).toBe(bytes);
      expect(senhaAdministradorSchema.safeParse(senha).success).toBe(expectedSuccess);
    },
  );
});

describe("bootstrapAdministradorSchema", () => {
  it("validates and normalizes the administrator data", () => {
    expect(
      bootstrapAdministradorSchema.parse({
        nome: "  Maria Silva  ",
        email: "  Admin@Example.COM  ",
        senha: "Abcdefgh123!",
      }),
    ).toEqual({
      nome: "Maria Silva",
      email: "admin@example.com",
      senha: "Abcdefgh123!",
    });
  });
});
