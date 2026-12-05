import { Prisma } from "@prisma/client";

import { prisma } from "../lib/prisma.js";
import {
  IDENTIDADE_VISUAL_CONFIG_KEY,
  IDENTIDADE_VISUAL_DEFAULTS,
  identidadeVisualSchema,
  type IdentidadeVisual,
} from "../schemas/identidade-visual.schema.js";

export class IdentidadeVisualPersistenciaError extends Error {
  constructor() {
    super("Não foi possível acessar a identidade visual. Tente novamente.");
    this.name = "IdentidadeVisualPersistenciaError";
  }
}

export class IdentidadeVisualConfiguracaoInvalidaError extends Error {
  constructor() {
    super("A identidade visual salva está inválida.");
    this.name = "IdentidadeVisualConfiguracaoInvalidaError";
  }
}

function isPrismaError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientRustPanicError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientValidationError
  );
}

function tratarErroPrisma(error: unknown): never {
  if (isPrismaError(error)) {
    throw new IdentidadeVisualPersistenciaError();
  }

  throw error;
}

function validarConfiguracaoSalva(
  valor: Prisma.JsonValue,
): IdentidadeVisual {
  const resultado = identidadeVisualSchema.safeParse(valor);

  if (!resultado.success) {
    throw new IdentidadeVisualConfiguracaoInvalidaError();
  }

  return resultado.data;
}

export async function buscarIdentidadeVisual(): Promise<IdentidadeVisual> {
  let configuracao;

  try {
    configuracao = await prisma.configuracao.findUnique({
      where: { chave: IDENTIDADE_VISUAL_CONFIG_KEY },
      select: { valor: true },
    });
  } catch (error) {
    tratarErroPrisma(error);
  }

  if (!configuracao) {
    return { ...IDENTIDADE_VISUAL_DEFAULTS };
  }

  return validarConfiguracaoSalva(configuracao.valor);
}

export async function salvarIdentidadeVisual(
  atualizadoPorId: string,
  dados: unknown,
): Promise<IdentidadeVisual> {
  const identidadeVisual = identidadeVisualSchema.parse(dados);
  let configuracao;

  try {
    configuracao = await prisma.configuracao.upsert({
      where: { chave: IDENTIDADE_VISUAL_CONFIG_KEY },
      create: {
        chave: IDENTIDADE_VISUAL_CONFIG_KEY,
        valor: identidadeVisual,
        atualizadoPorId,
      },
      update: {
        valor: identidadeVisual,
        atualizadoPorId,
      },
      select: { valor: true },
    });
  } catch (error) {
    tratarErroPrisma(error);
  }

  return validarConfiguracaoSalva(configuracao.valor);
}
