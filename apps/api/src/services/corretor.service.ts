import { prisma } from "../lib/prisma.js";
import type { AtualizarCorretorInput, SalvarCorretorInput } from "../schemas/corretor.schema.js";

export class CorretorNaoEncontradoError extends Error {
  constructor() {
    super("Corretor não encontrado.");
    this.name = "CorretorNaoEncontradoError";
  }
}

export async function listarCorretores() {
  const corretores = await prisma.corretor.findMany({
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    include: { _count: { select: { leads: true } } },
  });
  return corretores.map(({ _count, ...corretor }) => ({ ...corretor, leads: _count.leads }));
}

export function criarCorretor(dados: SalvarCorretorInput) {
  return prisma.corretor.create({ data: dados });
}

export async function atualizarCorretor(id: string, dados: AtualizarCorretorInput) {
  const resultado = await prisma.corretor.updateMany({ where: { id }, data: dados });
  if (resultado.count === 0) throw new CorretorNaoEncontradoError();
  return prisma.corretor.findUniqueOrThrow({ where: { id } });
}
