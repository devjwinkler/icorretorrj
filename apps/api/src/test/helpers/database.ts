import type { PrismaClient } from "@prisma/client";

const TEST_DATABASE_NAME = "icorretor_test";

export function validarUrlDoBancoDeTeste(databaseUrl: string | undefined): void {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL de testes não foi definida.");
  }

  let url: URL;

  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL de testes é inválida.");
  }

  const nomeDoBanco = decodeURIComponent(url.pathname.slice(1));

  if (nomeDoBanco !== TEST_DATABASE_NAME) {
    throw new Error(
      `Os testes exigem o banco ${TEST_DATABASE_NAME}; a URL informada aponta para outro banco.`,
    );
  }
}

/**
 * Executa uma operação futura somente após confirmar que a conexão aponta para
 * o banco de testes dedicado. Não cria conexões nem modifica dados por conta própria.
 */
export async function executarNoBancoDeTeste<T>(
  operacao: (prisma: PrismaClient) => Promise<T>,
): Promise<T> {
  validarUrlDoBancoDeTeste(process.env.DATABASE_URL);

  const { prisma } = await import("../../lib/prisma.js");

  return operacao(prisma);
}
