import bcrypt from "bcrypt";
import { input, password } from "@inquirer/prompts";
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { loadAdminEnv } from "../config/load-admin-env.js";
import {
  bootstrapAdministradorSchema,
  emailAdministradorSchema,
  nomeAdministradorSchema,
  senhaAdministradorSchema,
} from "../schemas/admin-bootstrap.schema.js";

const BCRYPT_SALT_ROUNDS = 12;
const MAX_SERIALIZATION_ATTEMPTS = 3;

class AdministradorInicialJaExisteError extends Error {}
class EmailAdministradorDuplicadoError extends Error {}
class ConflitoDeConcorrenciaError extends Error {}

loadAdminEnv();

const { adminPrisma } = await import("../lib/admin-prisma.js");

function getValidationMessage(
  schema: z.ZodType<string, z.ZodTypeDef, string>,
  value: string,
): true | string {
  const result = schema.safeParse(value);

  return result.success ? true : result.error.issues[0].message;
}

function isPrismaErrorWithCode(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

async function criarAdministradorInicial(dados: z.infer<typeof bootstrapAdministradorSchema>): Promise<void> {
  for (let attempt = 1; attempt <= MAX_SERIALIZATION_ATTEMPTS; attempt += 1) {
    try {
      await adminPrisma.$transaction(
        async (transaction) => {
          const administradorExistente = await transaction.admin.findFirst({
            select: { id: true },
          });

          if (administradorExistente) {
            throw new AdministradorInicialJaExisteError();
          }

          const senhaHash = await bcrypt.hash(dados.senha, BCRYPT_SALT_ROUNDS);

          await transaction.admin.create({
            data: {
              nome: dados.nome,
              email: dados.email,
              senhaHash,
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      return;
    } catch (error) {
      if (error instanceof AdministradorInicialJaExisteError) {
        throw error;
      }

      if (isPrismaErrorWithCode(error, "P2002")) {
        throw new EmailAdministradorDuplicadoError();
      }

      if (isPrismaErrorWithCode(error, "P2034")) {
        if (attempt < MAX_SERIALIZATION_ATTEMPTS) {
          continue;
        }

        throw new ConflitoDeConcorrenciaError();
      }

      throw error;
    }
  }
}

async function executar(): Promise<void> {
  const administradorExistente = await adminPrisma.admin.findFirst({
    select: { id: true },
  });

  if (administradorExistente) {
    throw new AdministradorInicialJaExisteError();
  }

  const respostas = {
    nome: await input({
      message: "Nome do administrador:",
      validate: (value) => getValidationMessage(nomeAdministradorSchema, value),
    }),
    email: await input({
      message: "E-mail do administrador:",
      validate: (value) => getValidationMessage(emailAdministradorSchema, value),
    }),
    senha: await password({
      message: "Senha:",
      mask: "*",
      validate: (value) => getValidationMessage(senhaAdministradorSchema, value),
    }),
  };

  const dados = bootstrapAdministradorSchema.parse(respostas);

  await criarAdministradorInicial(dados);
  console.info("Administrador inicial criado com sucesso.");
}

try {
  await executar();
} catch (error) {
  const cancelamento = error instanceof Error && error.name === "ExitPromptError";

  if (error instanceof AdministradorInicialJaExisteError) {
    console.error("Já existe um administrador cadastrado. Nenhum novo administrador foi criado.");
  } else if (error instanceof EmailAdministradorDuplicadoError) {
    console.error("Não foi possível criar o administrador com este e-mail.");
  } else if (error instanceof ConflitoDeConcorrenciaError) {
    console.error("Não foi possível concluir a criação por concorrência. Tente novamente.");
  } else if (cancelamento) {
    console.info("Criação do administrador cancelada.");
  } else {
    console.error("Não foi possível criar o administrador. Tente novamente.");
  }

  if (!cancelamento) {
    process.exitCode = 1;
  }
} finally {
  await adminPrisma.$disconnect();
}
