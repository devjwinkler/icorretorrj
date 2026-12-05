import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const rootEnvPath = resolve(currentDirectory, "../../../..", ".env");
const taskIdSchema = z.string().uuid();
const r2ConfigurationFields = new Set([
  "R2_ACCOUNT_ID",
  "R2_BUCKET_NAME",
  "R2_ENDPOINT",
  "R2_PUBLIC_URL",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
]);

loadEnv({ path: rootEnvPath });

async function executar(): Promise<void> {
  const taskIds = process.argv.slice(2);

  if (
    taskIds.length === 0 ||
    taskIds.some((taskId) => !taskIdSchema.safeParse(taskId).success)
  ) {
    console.error(
      "Informe um ou mais IDs UUID explícitos: npm run images:cleanup-rearm -- <id> [id...]",
    );
    process.exitCode = 1;
    return;
  }

  let r2Configured: boolean;

  try {
    const r2StorageService = await import("../services/r2-storage.service.js");
    r2Configured = r2StorageService.isR2Configured();
  } catch (error) {
    if (error instanceof z.ZodError) {
      const hasR2ConfigurationIssue = error.issues.some(({ path }) =>
        path.some(
          (field) =>
            typeof field === "string" && r2ConfigurationFields.has(field),
        ),
      );

      console.error(
        hasR2ConfigurationIssue
          ? "Rearmamento cancelado: configure corretamente as variáveis do Cloudflare R2."
          : "Rearmamento cancelado: verifique a configuração do ambiente da API.",
      );
      process.exitCode = 1;
      return;
    }

    throw error;
  }

  if (!r2Configured) {
    console.error(
      "Rearmamento cancelado: configure o Cloudflare R2 antes de reprocessar tarefas.",
    );
    process.exitCode = 1;
    return;
  }

  let desconectarPrisma: (() => Promise<void>) | undefined;

  try {
    const { prisma } = await import("../lib/prisma.js");
    desconectarPrisma = () => prisma.$disconnect();
    const { rearmarTarefasTerminaisDeLimpeza } = await import(
      "../services/image-cleanup.worker.js"
    );
    const idsUnicos = [...new Set(taskIds)];
    const rearmados = await rearmarTarefasTerminaisDeLimpeza(idsUnicos);
    const rearmadosSet = new Set(rearmados);
    const ignorados = idsUnicos.filter((id) => !rearmadosSet.has(id));

    console.info("Operação de reprocessamento de limpeza concluída.", {
      rearmados: rearmados.length,
      tarefaIds: rearmados,
    });

    if (ignorados.length > 0) {
      console.warn(
        "Alguns IDs não foram rearmados por não estarem terminais, não existirem ou possuírem lease ativa.",
        { tarefaIds: ignorados },
      );
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("Não foi possível rearmar as tarefas de limpeza selecionadas.", {
      codigoErro: error instanceof Error ? error.name : "UnknownError",
    });
    process.exitCode = 1;
  } finally {
    if (desconectarPrisma) {
      try {
        await desconectarPrisma();
      } catch (error) {
        console.error("Não foi possível encerrar a conexão com o banco de dados.", {
          codigoErro: error instanceof Error ? error.name : "UnknownError",
        });
        process.exitCode = 1;
      }
    }
  }
}

await executar();
