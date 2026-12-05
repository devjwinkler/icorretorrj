import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { config as loadEnv, parse as parseEnv } from "dotenv";

import { validarUrlDoBancoDeTeste } from "./helpers/database.js";

const testEnvPath = resolve(process.cwd(), "../../.env.test");

if (!existsSync(testEnvPath)) {
  throw new Error("Arquivo .env.test não encontrado. Crie-o a partir de .env.test.example.");
}

const testEnv = parseEnv(readFileSync(testEnvPath, "utf8"));

if (!testEnv.DATABASE_URL) {
  throw new Error("DATABASE_URL deve estar definida no próprio arquivo .env.test.");
}

loadEnv({ path: testEnvPath, override: true });
process.env.NODE_ENV = "test";

if (!process.env.WEB_ORIGIN) {
  throw new Error("WEB_ORIGIN de testes não foi definida.");
}

validarUrlDoBancoDeTeste(testEnv.DATABASE_URL);
