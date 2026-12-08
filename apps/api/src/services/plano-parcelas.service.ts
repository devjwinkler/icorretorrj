import { Prisma, type Parcela } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { DadosPlano } from "../schemas/plano-parcelas.schema.js";

export class CronogramaInvalido extends Error {}

export function calcularParcelas(dados: Pick<DadosPlano, "valorTotal" | "valorMensal" | "primeiroVencimento">) {
  const total = new Prisma.Decimal(dados.valorTotal);
  const mensal = new Prisma.Decimal(dados.valorMensal);
  const quantidade = total.div(mensal).ceil().toNumber();
  if (quantidade > 1200) throw new CronogramaInvalido("O plano pode ter até 1.200 parcelas.");

  const primeira = new Date(dados.primeiroVencimento + "T00:00:00Z");
  return Array.from({ length: quantidade }, (_, indice) => {
    const vencimento = new Date(primeira);
    vencimento.setUTCMonth(primeira.getUTCMonth() + indice + 1, 0);
    vencimento.setUTCDate(Math.min(primeira.getUTCDate(), vencimento.getUTCDate()));
    if (vencimento.getUTCFullYear() > 9999) throw new CronogramaInvalido("O último vencimento ultrapassa o ano 9999.");
    const valor = indice === quantidade - 1 ? total.minus(mensal.times(indice)) : mensal;
    return { numero: indice + 1, vencimento, valor };
  });
}

export function listarImoveisParaPlano() {
  return prisma.imovel.findMany({
    select: { id: true, titulo: true, cidade: true, estado: true, logradouro: true, numero: true },
    orderBy: [{ titulo: "asc" }, { id: "asc" }],
  });
}

export function listarPlanos() {
  return prisma.planoParcelas.findMany({ orderBy: [{ criadoEm: "desc" }, { id: "asc" }] });
}

export async function criarPlano(dados: DadosPlano) {
  const parcelas = calcularParcelas(dados);
  return prisma.$transaction(async (tx) => {
    const imovel = await tx.imovel.findUniqueOrThrow({ where: { id: dados.imovelId } });
    const endereco = [imovel.logradouro, imovel.numero, imovel.complemento, imovel.bairro,
      imovel.cidade, imovel.estado, imovel.cep].filter(Boolean).join(", ");
    return tx.planoParcelas.create({
      data: {
        ...dados, primeiroVencimento: parcelas[0].vencimento,
        tituloImovel: imovel.titulo, enderecoImovel: endereco,
        parcelas: { createMany: { data: parcelas } },
      },
    });
  });
}

const calendario = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function apresentarParcela(parcela: Parcela, hoje: string) {
  const vencimento = parcela.vencimento.toISOString().slice(0, 10);
  const status = parcela.paga ? "paga" : vencimento < hoje ? "vencida" : "aberta";
  return { ...parcela, vencimento, status };
}

export async function buscarPlano(id: string) {
  const plano = await prisma.planoParcelas.findUniqueOrThrow({
    where: { id }, include: { parcelas: { orderBy: { numero: "asc" } } },
  });
  const hoje = calendario.format(new Date());
  return { ...plano, parcelas: plano.parcelas.map((parcela) => apresentarParcela(parcela, hoje)) };
}

export async function alterarPagamento(planoId: string, id: string, paga: boolean) {
  const parcela = await prisma.parcela.update({ where: { id, planoId }, data: { paga } });
  return apresentarParcela(parcela, calendario.format(new Date()));
}
