import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dotenvMocks = vi.hoisted(() => ({
  config: vi.fn(),
}));

vi.mock("dotenv", () => ({
  config: dotenvMocks.config,
}));

import { loadAdminEnv } from "./load-admin-env.js";

const ADMIN_DATABASE_URL =
  "postgresql://admin:test@localhost:5432/icorretor_admin_test";
const RUNTIME_DATABASE_URL =
  "postgresql://runtime:test@localhost:5432/icorretor_test";

let originalAdminDatabaseUrl: string | undefined;
let originalRuntimeDatabaseUrl: string | undefined;

function restoreEnvironmentVariable(
  name: "ADMIN_DATABASE_URL" | "DATABASE_URL",
  value: string | undefined,
): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }

  process.env[name] = value;
}

beforeEach(() => {
  originalAdminDatabaseUrl = process.env.ADMIN_DATABASE_URL;
  originalRuntimeDatabaseUrl = process.env.DATABASE_URL;
  delete process.env.ADMIN_DATABASE_URL;
  delete process.env.DATABASE_URL;
  dotenvMocks.config.mockReset();
});

afterEach(() => {
  restoreEnvironmentVariable("ADMIN_DATABASE_URL", originalAdminDatabaseUrl);
  restoreEnvironmentVariable("DATABASE_URL", originalRuntimeDatabaseUrl);
});

describe("loadAdminEnv", () => {
  it("loads the administrative URL without changing the runtime database URL", () => {
    process.env.DATABASE_URL = RUNTIME_DATABASE_URL;
    process.env.ADMIN_DATABASE_URL = "postgresql://stale:test@localhost/old";
    let adminUrlDuringLoad: string | undefined;

    dotenvMocks.config.mockImplementation(() => {
      adminUrlDuringLoad = process.env.ADMIN_DATABASE_URL;
      process.env.ADMIN_DATABASE_URL = ADMIN_DATABASE_URL;
      return { parsed: { ADMIN_DATABASE_URL } };
    });

    expect(() => loadAdminEnv()).not.toThrow();

    expect(adminUrlDuringLoad).toBeUndefined();
    expect(process.env.ADMIN_DATABASE_URL).toBe(ADMIN_DATABASE_URL);
    expect(process.env.DATABASE_URL).toBe(RUNTIME_DATABASE_URL);
    expect(dotenvMocks.config).toHaveBeenCalledWith({
      path: expect.stringMatching(/[/\\]\.env\.admin$/),
      override: true,
    });
  });

  it("reports an error when the environment file cannot be loaded", () => {
    process.env.ADMIN_DATABASE_URL = "postgresql://stale:test@localhost/old";
    dotenvMocks.config.mockReturnValue({
      error: Object.assign(new Error("file not found"), { code: "ENOENT" }),
    });

    expect(() => loadAdminEnv()).toThrow(
      "Não foi possível ler .env.admin na raiz do projeto.",
    );
    expect(process.env.ADMIN_DATABASE_URL).toBeUndefined();
  });

  it("does not use the runtime database URL when the admin URL is absent", () => {
    process.env.DATABASE_URL = RUNTIME_DATABASE_URL;
    dotenvMocks.config.mockReturnValue({
      parsed: { DATABASE_URL: RUNTIME_DATABASE_URL },
    });

    expect(() => loadAdminEnv()).toThrow(
      ".env.admin deve definir ADMIN_DATABASE_URL.",
    );
    expect(process.env.ADMIN_DATABASE_URL).toBeUndefined();
    expect(process.env.DATABASE_URL).toBe(RUNTIME_DATABASE_URL);
  });
});
