import { spawnSync } from "node:child_process";
import { constants as osConstants } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadMigrationEnv } from "../config/load-migration-env.js";

const migrationAction = process.argv[2];
const inheritedEnvironmentKeys = [
  "PATH",
  "HOME",
  "TMPDIR",
  "TMP",
  "TEMP",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "LANG",
  "LC_ALL",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
] as const;

if (migrationAction !== "deploy" && migrationAction !== "status") {
  console.error("Uso: informe a ação Prisma migrate deploy ou status.");
  process.exitCode = 2;
} else {
  const migrationEnvironment = await loadMigrationEnv();
  const childEnvironment: NodeJS.ProcessEnv = {
    DATABASE_URL: migrationEnvironment.DATABASE_URL,
    MIGRATION_DATABASE_URL: migrationEnvironment.MIGRATION_DATABASE_URL,
  };

  for (const key of inheritedEnvironmentKeys) {
    const value = process.env[key];

    if (value !== undefined) {
      childEnvironment[key] = value;
    }
  }

  const apiDirectory = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const projectRoot = resolve(apiDirectory, "../..");
  const prismaCliPath = resolve(
    projectRoot,
    "node_modules/prisma/build/index.js",
  );
  const result = spawnSync(
    process.execPath,
    [
      prismaCliPath,
      "migrate",
      migrationAction,
      "--config",
      "prisma.config.ts",
    ],
    {
      cwd: apiDirectory,
      env: childEnvironment,
      stdio: "inherit",
    },
  );

  if (result.error) {
    throw new Error("Não foi possível iniciar o Prisma CLI local.");
  }

  process.exitCode =
    result.status ??
    (result.signal
      ? 128 + (osConstants.signals[result.signal] ?? 1)
      : 1);
}
