import { describe, expect, it } from "vitest";

import { loginSchema } from "./login.schema.js";

describe("loginSchema", () => {
  it("accepts a valid email and password", () => {
    expect(
      loginSchema.parse({
        email: "admin@example.com",
        senha: "senha-segura",
      }),
    ).toEqual({
      email: "admin@example.com",
      senha: "senha-segura",
    });
  });

  it("trims and lowercases the email", () => {
    expect(
      loginSchema.parse({
        email: "  Admin@Example.COM  ",
        senha: "senha-segura",
      }).email,
    ).toBe("admin@example.com");
  });

  it("rejects an invalid email", () => {
    expect(
      loginSchema.safeParse({
        email: "email-invalido",
        senha: "senha-segura",
      }).success,
    ).toBe(false);
  });

  it("rejects an empty password", () => {
    expect(
      loginSchema.safeParse({
        email: "admin@example.com",
        senha: "",
      }).success,
    ).toBe(false);
  });

  it("enforces the 72-byte UTF-8 password limit", () => {
    const senhaNoLimite = "é".repeat(36);
    const senhaAcimaDoLimite = "é".repeat(37);

    expect(
      loginSchema.safeParse({
        email: "admin@example.com",
        senha: senhaNoLimite,
      }).success,
    ).toBe(true);

    expect(
      loginSchema.safeParse({
        email: "admin@example.com",
        senha: senhaAcimaDoLimite,
      }).success,
    ).toBe(false);
  });

  it("rejects extra fields", () => {
    expect(
      loginSchema.safeParse({
        email: "admin@example.com",
        senha: "senha-segura",
        extra: true,
      }).success,
    ).toBe(false);
  });

  it.each([
    { email: 123, senha: "senha-segura" },
    { email: "admin@example.com", senha: 123 },
    null,
  ])("rejects invalid input types: %o", (input) => {
    expect(loginSchema.safeParse(input).success).toBe(false);
  });
});
