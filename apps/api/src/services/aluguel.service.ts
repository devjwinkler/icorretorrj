import { gerarMensalidades, diaUtc } from "./aluguel-calculo.js";
import { prisma } from "../lib/prisma.js";
import type { PessoaAluguelDados, ContratoAluguelDados, AluguelLista } from "../schemas/aluguel.schema.js";

const paginar = ({ pagina, limite }: AluguelLista) => ({
  skip: (pagina - 1) * limite, take: limite,
});
const pessoaOrdem = [{ nome: "asc" }, { id: "asc" }] as const;
const pessoasOrdem = () => pessoaOrdem.map(v => ({ ...v }));

export async function listarProprietarios(q: AluguelLista) {
  const [registros, total] = await prisma.$transaction([
    prisma.proprietarioAluguel.findMany({ ...paginar(q), orderBy: pessoasOrdem() }),
    prisma.proprietarioAluguel.count(),
  ]);
  return { registros, paginacao: { ...q, total } };
}
export const buscarProprietario = (id: string) => prisma.proprietarioAluguel.findUniqueOrThrow({ where: { id } });
export const criarProprietario = (data: PessoaAluguelDados) => prisma.proprietarioAluguel.create({ data });
export const editarProprietario = (id: string, data: PessoaAluguelDados) =>
  prisma.proprietarioAluguel.update({ where: { id }, data: { ...data, email: data.email ?? null } });

export async function listarInquilinos(q: AluguelLista) {
  const [registros, total] = await prisma.$transaction([
    prisma.inquilinoAluguel.findMany({ ...paginar(q), orderBy: pessoasOrdem() }),
    prisma.inquilinoAluguel.count(),
  ]);
  return { registros, paginacao: { ...q, total } };
}
export const buscarInquilino = (id: string) => prisma.inquilinoAluguel.findUniqueOrThrow({ where: { id } });
export const criarInquilino = (data: PessoaAluguelDados) => prisma.inquilinoAluguel.create({ data });
export const editarInquilino = (id: string, data: PessoaAluguelDados) =>
  prisma.inquilinoAluguel.update({ where: { id }, data: { ...data, email: data.email ?? null } });

const pessoaResumo = { select: { id: true, nome: true } } as const;
const include = { proprietario: pessoaResumo, inquilino: pessoaResumo };
export async function listarContratos(q: AluguelLista) {
  const [registros, total] = await prisma.$transaction([
    prisma.contratoAluguel.findMany({ ...paginar(q), include, orderBy: [{ criadoEm: "desc" }, { id: "asc" }] }),
    prisma.contratoAluguel.count(),
  ]);
  return { registros, paginacao: { ...q, total } };
}
export const buscarContrato = (id: string) => prisma.contratoAluguel.findUniqueOrThrow({ where: { id }, include });

export function criarContrato(dados: ContratoAluguelDados) {
  const data = diaUtc;
  const { proprietarioId, inquilinoId, proprietario, inquilino, ...campos } = dados;
  return prisma.contratoAluguel.create({
    data: {
      ...campos,
      proprietario: proprietario ? { create: proprietario } : { connect: { id: proprietarioId! } },
      inquilino: inquilino ? { create: inquilino } : { connect: { id: inquilinoId! } },
      inicio: data(dados.inicio),
      termino: data(dados.termino),
      primeiroVencimento: data(dados.primeiroVencimento),
      feriados: [...new Set(dados.feriados)].map(data),
      mensalidades: { create: gerarMensalidades(dados, data(dados.primeiroVencimento), data(dados.termino)) },
    },
    include,
  });
}
