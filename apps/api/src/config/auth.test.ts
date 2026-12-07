import { afterEach, describe, expect, it, vi } from "vitest";

describe("cookie de sessão", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["production", "none", true],
    ["development", "lax", false],
    ["test", "lax", false],
  ] as const)("usa as opções esperadas em %s", async (ambiente, sameSite, secure) => {
    vi.stubEnv("NODE_ENV", ambiente);
    const { sessionCookieOptions, clearSessionCookieOptions } = await import("./auth.js");

    for (const options of [sessionCookieOptions, clearSessionCookieOptions]) {
      expect(options).toMatchObject({ sameSite, secure, httpOnly: true, path: "/" });
    }
  });
});
