import { Prisma } from "@prisma/client";

import type {
  AtualizarCategoriaInput,
  CriarCategoriaInput,
  ListarCategoriasInput,
} from "../schemas/categoria.schema.js";
import { prisma } from "../lib/prisma.js";

const MAX_SLUG_LENGTH = 120;
const MAX_TRANSACTION_ATTEMPTS = 3;

export class CategoriaNaoEncontradaError extends Error {
  constructor() {
    super("Categoria não encontrada.");
    this.name = "CategoriaNaoEncontradaError";
  }
}

export class CategoriaNomeDuplicadoError extends Error {
  constructor() {
    super("Já existe uma categoria com este nome.");
    this.name = "CategoriaNomeDuplicadoError";
  }
}

export class CategoriaConflitoError extends Error {
  constructor() {
    super("Não foi possível concluir a operação na categoria. Tente novamente.");
    this.name = "CategoriaConflitoError";
  }
}

function gerarBaseSlug(nome: string): string {
  const slug = nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");

  return slug || "categoria";
}

function criarSlugComSufixo(baseSlug: string, indice: number): string {
  if (indice === 1) {
    return baseSlug;
  }

  const sufixo = `-${indice}`;
  const limiteBase = MAX_SLUG_LENGTH - sufixo.length;
  const baseTruncada = baseSlug.slice(0, limiteBase).replace(/-+$/g, "");

  return `${baseTruncada || "categoria"}${sufixo}`;
}

function erroDeConflito(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2002" || error.code === "P2034")
  );
}

async function executarEmTransacaoSerializavel<T>(
  operacao: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let tentativa = 1; tentativa <= MAX_TRANSACTION_ATTEMPTS; tentativa += 1) {
    try {
      return await prisma.$transaction(operacao, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!erroDeConflito(error)) {
        throw error;
      }

      if (tentativa === MAX_TRANSACTION_ATTEMPTS) {
        throw new CategoriaConflitoError();
      }
    }
  }

  throw new CategoriaConflitoError();
}

async function garantirNomeDisponivel(
  transaction: Prisma.TransactionClient,
  nome: string,
  categoriaId?: string,
): Promise<void> {
  const categoriaExistente = await transaction.categoriaImovel.findFirst({
    where: {
      nome: {
        equals: nome,
        mode: "insensitive",
      },
      ...(categoriaId ? { id: { not: categoriaId } } : {}),
    },
    select: { id: true },
  });

  if (categoriaExistente) {
    throw new CategoriaNomeDuplicadoError();
  }
}

async function gerarSlugDisponivel(
  transaction: Prisma.TransactionClient,
  nome: string,
): Promise<string> {
  const baseSlug = gerarBaseSlug(nome);

  for (let indice = 1; ; indice += 1) {
    const slug = criarSlugComSufixo(baseSlug, indice);
    const categoriaExistente = await transaction.categoriaImovel.findUnique({
      where: { slug },
      select: { id: true },
    });

    if (!categoriaExistente) {
      return slug;
    }
  }
}

export async function criarCategoria({ nome }: CriarCategoriaInput) {
  return executarEmTransacaoSerializavel(async (transaction) => {
    await garantirNomeDisponivel(transaction, nome);

    const slug = await gerarSlugDisponivel(transaction, nome);

    return transaction.categoriaImovel.create({
      data: { nome, slug },
    });
  });
}

export async function listarCategorias({ ativa }: ListarCategoriasInput = {}) {
  return prisma.categoriaImovel.findMany({
    where: ativa === undefined ? undefined : { ativa },
    orderBy: { nome: "asc" },
  });
}

export async function buscarCategoriaPorId(categoriaId: string) {
  const categoria = await prisma.categoriaImovel.findUnique({
    where: { id: categoriaId },
  });

  if (!categoria) {
    throw new CategoriaNaoEncontradaError();
  }

  return categoria;
}

export async function atualizarCategoria(
  categoriaId: string,
  { nome }: AtualizarCategoriaInput,
) {
  return executarEmTransacaoSerializavel(async (transaction) => {
    const categoria = await transaction.categoriaImovel.findUnique({
      where: { id: categoriaId },
      select: { id: true },
    });

    if (!categoria) {
      throw new CategoriaNaoEncontradaError();
    }

    await garantirNomeDisponivel(transaction, nome, categoria.id);

    return transaction.categoriaImovel.update({
      where: { id: categoria.id },
      data: { nome },
    });
  });
}

export async function ativarCategoria(categoriaId: string) {
  await buscarCategoriaPorId(categoriaId);

  return prisma.categoriaImovel.update({
    where: { id: categoriaId },
    data: { ativa: true },
  });
}

export async function desativarCategoria(categoriaId: string) {
  await buscarCategoriaPorId(categoriaId);

  return prisma.categoriaImovel.update({
    where: { id: categoriaId },
    data: { ativa: false },
  });
}
