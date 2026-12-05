import { parse as parseEnv } from "dotenv";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { postgresUrlSchema } from "./postgres-url.schema.js";

export type MigrationEnvironment = {
  DATABASE_URL: string;
  MIGRATION_DATABASE_URL: string;
};

const projectRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../",
);
const envPath = resolve(projectRoot, ".env");
const migrationEnvPath = resolve(projectRoot, ".env.migrate");

async function readEnvironmentFile(
  filePath: string,
  fileName: string,
): Promise<Record<string, string>> {
  let contents: Buffer;

  try {
    contents = await readFile(filePath);
  } catch {
    throw new Error(`Não foi possível ler ${fileName} na raiz do projeto.`);
  }

  try {
    return parseEnv(contents);
  } catch {
    throw new Error(`O arquivo ${fileName} é inválido.`);
  }
}

function requirePostgresUrl(
  environment: Record<string, string>,
  variableName: keyof MigrationEnvironment,
  fileName: string,
): string {
  const value = environment[variableName];

  if (!value || !postgresUrlSchema(variableName).safeParse(value).success) {
    throw new Error(
      `${variableName} está ausente ou inválida em ${fileName}.`,
    );
  }

  return value;
}

export async function loadMigrationEnv(): Promise<MigrationEnvironment> {
  const [runtimeEnvironment, migrationEnvironment] = await Promise.all([
    readEnvironmentFile(envPath, ".env"),
    readEnvironmentFile(migrationEnvPath, ".env.migrate"),
  ]);

  return {
    DATABASE_URL: requirePostgresUrl(
      runtimeEnvironment,
      "DATABASE_URL",
      ".env",
    ),
    MIGRATION_DATABASE_URL: requirePostgresUrl(
      migrationEnvironment,
      "MIGRATION_DATABASE_URL",
      ".env.migrate",
    ),
  };
}
