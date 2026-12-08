import { Prisma } from "@prisma/client";

import { prisma } from "../lib/prisma.js";
import {
  DADOS_IMOBILIARIA_CONFIG_KEY,
  dadosImobiliariaSchema,
  type DadosImobiliaria,
} from "../schemas/dados-imobiliaria.schema.js";

type DadosImobiliariaCompletos = Required<DadosImobiliaria>;

const DADOS_IMOBILIARIA_INICIAIS: DadosImobiliariaCompletos = {
  nome: "",
  telefone: "",
  whatsapp: "",
  email: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
};

export class DadosImobiliariaPersistenciaError extends Error {
  constructor() {
    super("Não foi possível acessar os dados da imobiliária. Tente novamente.");
    this.name = "DadosImobiliariaPersistenciaError";
  }
}

export class DadosImobiliariaConfiguracaoInvalidaError extends Error {
  constructor() {
    super("Os dados salvos da imobiliária estão inválidos.");
    this.name = "DadosImobiliariaConfiguracaoInvalidaError";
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
    throw new DadosImobiliariaPersistenciaError();
  }

  throw error;
}

function completarDados(dados: DadosImobiliaria): DadosImobiliariaCompletos {
  return {
    nome: dados.nome,
    telefone: dados.telefone ?? "",
    whatsapp: dados.whatsapp,
    email: dados.email ?? "",
    cep: dados.cep ?? "",
    rua: dados.rua ?? "",
    numero: dados.numero ?? "",
    complemento: dados.complemento ?? "",
    bairro: dados.bairro ?? "",
    cidade: dados.cidade ?? "",
    estado: dados.estado ?? "",
  };
}

function validarDadosSalvos(valor: Prisma.JsonValue): DadosImobiliariaCompletos {
  const resultado = dadosImobiliariaSchema.safeParse(valor);

  if (!resultado.success) {
    throw new DadosImobiliariaConfiguracaoInvalidaError();
  }

  return completarDados(resultado.data);
}

export async function buscarDadosImobiliaria(): Promise<DadosImobiliariaCompletos> {
  let configuracao;

  try {
    configuracao = await prisma.configuracao.findUnique({
      where: { chave: DADOS_IMOBILIARIA_CONFIG_KEY },
      select: { valor: true },
    });
  } catch (error) {
    tratarErroPrisma(error);
  }

  if (!configuracao) {
    return { ...DADOS_IMOBILIARIA_INICIAIS };
  }

  return validarDadosSalvos(configuracao.valor);
}

export async function buscarEnderecoImobiliariaPublico() {
  const dados = await buscarDadosImobiliaria();
  return {
    cep: dados.cep,
    rua: dados.rua,
    numero: dados.numero,
    complemento: dados.complemento,
    bairro: dados.bairro,
    cidade: dados.cidade,
    estado: dados.estado,
  };
}

export async function salvarDadosImobiliaria(
  atualizadoPorId: string,
  dados: unknown,
): Promise<DadosImobiliariaCompletos> {
  const dadosValidados = completarDados(dadosImobiliariaSchema.parse(dados));
  let configuracao;

  try {
    configuracao = await prisma.configuracao.upsert({
      where: { chave: DADOS_IMOBILIARIA_CONFIG_KEY },
      create: {
        chave: DADOS_IMOBILIARIA_CONFIG_KEY,
        valor: dadosValidados,
        atualizadoPorId,
      },
      update: {
        valor: dadosValidados,
        atualizadoPorId,
      },
      select: { valor: true },
    });
  } catch (error) {
    tratarErroPrisma(error);
  }

  return validarDadosSalvos(configuracao.valor);
}
