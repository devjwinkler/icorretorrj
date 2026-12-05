import bcrypt from "bcrypt";
import { input, password } from "@inquirer/prompts";
import { z } from "zod";

import { loadAdminEnv } from "../config/load-admin-env.js";
import {
  emailAdministradorSchema,
  senhaAdministradorSchema,
} from "../schemas/admin-bootstrap.schema.js";

const BCRYPT_SALT_ROUNDS = 12;

class AdministradorNaoEncontradoError extends Error {}
class ConfirmacaoDeSenhaInvalidaError extends Error {}

loadAdminEnv();

const { adminPrisma } = await import("../lib/admin-prisma.js");

function getValidationMessage(
  schema: z.ZodType<string, z.ZodTypeDef, string>,
  value: string,
): true | string {
  const result = schema.safeParse(value);

  return result.success ? true : result.error.issues[0].message;
}

async function redefinirSenhaAdministrador(email: string, novaSenha: string): Promise<void> {
  await adminPrisma.$transaction(async (transaction) => {
    const administrador = await transaction.admin.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!administrador) {
      throw new AdministradorNaoEncontradoError();
    }

    const senhaHash = await bcrypt.hash(novaSenha, BCRYPT_SALT_ROUNDS);
    const revogadaEm = new Date();

    await transaction.admin.update({
      where: { id: administrador.id },
      data: { senhaHash },
    });

    await transaction.sessao.updateMany({
      where: {
        adminId: administrador.id,
        revogadaEm: null,
      },
      data: { revogadaEm },
    });
  });
}

async function executar(): Promise<void> {
  const email = emailAdministradorSchema.parse(
    await input({
      message: "E-mail do administrador:",
      validate: (value) => getValidationMessage(emailAdministradorSchema, value),
    }),
  );
  let novaSenha = "";
  let confirmacaoSenha = "";

  try {
    novaSenha = await password({
      message: "Nova senha:",
      mask: "*",
      validate: (value) => getValidationMessage(senhaAdministradorSchema, value),
    });
    confirmacaoSenha = await password({
      message: "Confirme a nova senha:",
      mask: "*",
      validate: (value) => getValidationMessage(senhaAdministradorSchema, value),
    });

    if (novaSenha !== confirmacaoSenha) {
      throw new ConfirmacaoDeSenhaInvalidaError();
    }

    await redefinirSenhaAdministrador(email, novaSenha);
    console.info("Senha do administrador redefinida com sucesso. Sessões ativas foram revogadas.");
  } finally {
    novaSenha = "";
    confirmacaoSenha = "";
  }
}

try {
  await executar();
} catch (error) {
  const cancelamento = error instanceof Error && error.name === "ExitPromptError";

  if (error instanceof AdministradorNaoEncontradoError) {
    console.error("Nenhum administrador foi encontrado para o e-mail informado.");
  } else if (error instanceof ConfirmacaoDeSenhaInvalidaError) {
    console.error("A confirmação da nova senha não corresponde à senha informada.");
  } else if (cancelamento) {
    console.info("Redefinição de senha cancelada.");
  } else {
    console.error("Não foi possível redefinir a senha do administrador. Tente novamente.");
  }

  if (!cancelamento) {
    process.exitCode = 1;
  }
} finally {
  await adminPrisma.$disconnect();
}
