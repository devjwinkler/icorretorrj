import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { perfilBuscaSchema, type PerfilBusca } from "../schemas/crm-busca.schema.js";
import { CrmError } from "./crm.service.js";

const LIMITE = 12;
const escopo = (id: string, corretorId?: string) => ({
  id, ...(corretorId ? { responsavelId: corretorId } : {}),
});
const naoEncontrado = () => new CrmError(404, "Registro não encontrado.");

export function filtrosCompativeis(perfil: PerfilBusca): Prisma.ImovelWhereInput {
  return {
    publicado: true,
    finalidade: perfil.finalidade,
    ...(perfil.categoriaId ? { categoriaId: perfil.categoriaId } : {}),
    ...(perfil.bairros.length ? {
      OR: perfil.bairros.map(bairro => ({ bairro: { equals: bairro, mode: "insensitive" } })),
    } : {}),
    ...(perfil.precoMinimo !== undefined || perfil.precoMaximo !== undefined ? {
      precoTotal: { ...(perfil.precoMinimo !== undefined ? { gte: perfil.precoMinimo } : {}), ...(perfil.precoMaximo !== undefined ? { lte: perfil.precoMaximo } : {}) },
    } : {}),
    ...(perfil.finalidade === "VENDA" && perfil.entradaMaxima !== undefined ? {
      entrada: { not: null, lte: perfil.entradaMaxima },
    } : {}),
    ...(perfil.quartos !== undefined ? { quartos: { gte: perfil.quartos } } : {}),
    ...(perfil.banheiros !== undefined ? { banheiros: { gte: perfil.banheiros } } : {}),
    ...(perfil.vagas !== undefined ? { vagas: { gte: perfil.vagas } } : {}),
    ...(perfil.areaMinima !== undefined ? { areaPrivativa: { gte: perfil.areaMinima } } : {}),
  };
}

export async function obterPerfilBusca(id: string, corretorId?: string) {
  const lead = await prisma.lead.findUnique({
    where: escopo(id, corretorId),
    select: { perfilBusca: true, finalidadeImovel: true, orcamento: true, bairrosInteresse: true },
  });
  if (!lead) throw naoEncontrado();
  const salvo = perfilBuscaSchema.safeParse(lead.perfilBusca);
  if (salvo.success) return { perfil: salvo.data };
  return { perfil: {
    finalidade: lead.finalidadeImovel,
    precoMaximo: lead.orcamento?.toString(),
    bairros: (lead.bairrosInteresse ?? "").split(/[,;\n]/).map(b => b.trim()).filter(Boolean),
  } };
}

export async function salvarPerfilBusca(id: string, perfil: PerfilBusca, corretorId?: string) {
  // O filtro de autorização faz parte da própria escrita.
  const atualizado = await prisma.lead.updateMany({
    where: escopo(id, corretorId),
    data: { perfilBusca: perfil },
  });
  if (!atualizado.count) throw naoEncontrado();
  return { perfil };
}

export async function buscarImoveisCompativeis(id: string, perfil: PerfilBusca, pagina: number, corretorId?: string) {
  return prisma.$transaction(async tx => {
    const lead = await tx.lead.findUnique({ where: escopo(id, corretorId), select: { id: true } });
    if (!lead) throw naoEncontrado();
    const where = filtrosCompativeis(perfil);
    const [imoveis, total] = await Promise.all([
      tx.imovel.findMany({
        where, skip: (pagina - 1) * LIMITE, take: LIMITE,
        orderBy: [{ precoTotal: "asc" }, { id: "asc" }],
        select: {
          titulo: true, slug: true, finalidade: true, precoTotal: true, entrada: true,
          categoria: { select: { nome: true, slug: true } },
          logradouro: true, bairro: true, cidade: true, estado: true,
          quartos: true, banheiros: true, vagas: true, areaPrivativa: true,
          fotos: {
            take: 1, orderBy: [{ principal: "desc" }, { ordem: "asc" }],
            select: { url: true, textoAlternativo: true },
          },
        },
      }),
      tx.imovel.count({ where }),
    ]);
    return {
      imoveis: imoveis.map(({ fotos, ...imovel }) => ({
        ...imovel, fotoPrincipal: fotos[0] ?? null, origem: "MINHA_IMOBILIARIA" as const,
      })),
      paginacao: { pagina, limite: LIMITE, total, totalPaginas: Math.ceil(total / LIMITE) },
    };
  });
}
