import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const rootEnvPath = resolve(currentDirectory, "../../..", ".env");

delete process.env.ADMIN_DATABASE_URL;
delete process.env.MIGRATION_DATABASE_URL;

loadEnv({ path: rootEnvPath });

delete process.env.ADMIN_DATABASE_URL;
delete process.env.MIGRATION_DATABASE_URL;

const { env } = await import("./config/env.js");
const { app } = await import("./app.js");
const { prisma } = await import("./lib/prisma.js");
const { iniciarWorkerDeLimpezaImagens } = await import(
  "./services/image-cleanup.worker.js"
);

const server = app.listen(env.API_PORT, () => {
  console.info(`API disponível em http://localhost:${env.API_PORT}`);
});
const workerDeLimpeza = iniciarWorkerDeLimpezaImagens();

let encerramentoEmAndamento: Promise<void> | undefined;

async function encerrarServidor(signal: NodeJS.Signals): Promise<void> {
  if (encerramentoEmAndamento) {
    return encerramentoEmAndamento;
  }

  console.info(`Sinal ${signal} recebido. Encerrando a API.`);
  encerramentoEmAndamento = (async () => {
    try {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) {
              reject(error);
              return;
            }

            resolve();
          });
        }),
        workerDeLimpeza.parar(),
      ]);
    } finally {
      await prisma.$disconnect();
    }
  })();

  return encerramentoEmAndamento;
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void encerrarServidor(signal).catch((error: unknown) => {
      console.error("Falha ao encerrar a API corretamente.", {
        codigoErro: error instanceof Error ? error.name : "UnknownError",
      });
    });
  });
}
