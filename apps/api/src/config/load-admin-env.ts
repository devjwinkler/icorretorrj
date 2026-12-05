import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const adminEnvPath = resolve(currentDirectory, "../../../../", ".env.admin");

export function loadAdminEnv(): void {
  delete process.env.ADMIN_DATABASE_URL;

  const result = loadEnv({ path: adminEnvPath, override: true });

  if (result.error) {
    throw new Error("Não foi possível ler .env.admin na raiz do projeto.");
  }

  if (!result.parsed?.ADMIN_DATABASE_URL?.trim()) {
    throw new Error(".env.admin deve definir ADMIN_DATABASE_URL.");
  }
}
