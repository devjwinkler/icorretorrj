import { Prisma, type Parcela } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { buscarDadosImobiliaria } from "./dados-imobiliaria.service.js";
import { impressaoParcelaSchema, type ImpressaoParcela, type DadosPlano } from "../schemas/plano-parcelas.schema.js";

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
  return prisma.planoParcelas.findMany({
    select: { id: true, comprador: true, tituloImovel: true, cidade: true, uf: true, valorTotal: true },
    orderBy: [{ criadoEm: "desc" }, { id: "asc" }],
  });
}

export function criarPlano({ impressao, ...dados }: DadosPlano) {
  const parcelas = calcularParcelas(dados);
  const endereco = [dados.rua, dados.numero, dados.complemento, dados.bairro, dados.cidade, dados.uf]
    .filter(Boolean).join(", ");
  const linhas = parcelas.map((parcela) => {
    const valorExtenso = parcela.valor.equals(parcelas[0].valor)
      ? impressao.valorExtenso : impressao.ultimoValorExtenso;
    if (!valorExtenso) throw new CronogramaInvalido("Informe o valor por extenso da última parcela.");
    const ajustesImpressao: ImpressaoParcela = {
      titulo: impressao.titulo, expressao: impressao.expressao, imobiliaria: impressao.imobiliaria,
      nomeArquivoPdf: `Parcela ${String(parcela.numero).padStart(2, "0")}`,
      comprador: dados.comprador, cpf: dados.cpf, endereco, cidade: dados.cidade,
      numero: parcela.numero, valor: parcela.valor.toFixed(2), valorExtenso,
      vencimento: parcela.vencimento.toISOString().slice(0, 10),
    };
    return { ...parcela, ajustesImpressao };
  });
  return prisma.planoParcelas.create({
    data: {
      ...dados, primeiroVencimento: parcelas[0].vencimento,
      parcelas: { createMany: { data: linhas } },
    },
  });
}

export function atualizarNomeArquivo(id: string, nomeArquivoPdf: string) {
  return prisma.planoParcelas.update({
    where: { id }, data: { nomeArquivoPdf }, select: { nomeArquivoPdf: true },
  });
}

export function excluirPlano(id: string) {
  return prisma.planoParcelas.delete({ where: { id }, select: { id: true } });
}

const calendario = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function apresentarParcela(parcela: Omit<Parcela, "ajustesImpressao">, hoje: string) {
  const vencimento = parcela.vencimento.toISOString().slice(0, 10);
  const status = parcela.paga ? "paga" : vencimento < hoje ? "vencida" : "aberta";
  return { id: parcela.id, planoId: parcela.planoId, numero: parcela.numero, valor: parcela.valor, paga: parcela.paga, vencimento, status };
}

export async function buscarPlano(id: string) {
  const plano = await prisma.planoParcelas.findUniqueOrThrow({
    where: { id }, include: { parcelas: { omit: { ajustesImpressao: true }, orderBy: { numero: "asc" } } },
  });
  const hoje = calendario.format(new Date());
  return { ...plano, parcelas: plano.parcelas.map((parcela) => apresentarParcela(parcela, hoje)) };
}

export async function alterarPagamento(planoId: string, id: string, paga: boolean) {
  const parcela = await prisma.parcela.update({ where: { id, planoId }, data: { paga } });
  return apresentarParcela(parcela, calendario.format(new Date()));
}

export async function buscarImpressao(planoId: string, id: string) {
  const parcela = await prisma.parcela.findUniqueOrThrow({ where: { id, planoId }, include: { plano: true } });
  const status = apresentarParcela(parcela, calendario.format(new Date())).status;
  if (parcela.ajustesImpressao) {
    return { campos: impressaoParcelaSchema.parse(parcela.ajustesImpressao), status };
  }

  const { plano } = parcela;
  const imobiliaria = await buscarDadosImobiliaria();
  const endereco = plano.rua
    ? [plano.rua, plano.numero, plano.complemento, plano.bairro, plano.cidade, plano.uf].filter(Boolean).join(", ")
    : plano.enderecoImovel ?? "";
  const sufixo = ` - parcela ${parcela.numero}`;
  const campos: ImpressaoParcela = {
    nomeArquivoPdf: plano.nomeArquivoPdf.replace(/\.pdf$/i, "").slice(0, 120 - sufixo.length) + sufixo,
    titulo: "TITULO", expressao: "nota promissória", valorExtenso: "",
    imobiliaria: imobiliaria.nome, comprador: plano.comprador, cpf: plano.cpf ?? "",
    endereco, cidade: plano.cidade ?? imobiliaria.cidade, numero: parcela.numero,
    valor: parcela.valor.toFixed(2), vencimento: parcela.vencimento.toISOString().slice(0, 10),
  };
  return { campos, status };
}

export async function salvarImpressao(planoId: string, id: string, campos: ImpressaoParcela) {
  const parcela = await prisma.parcela.update({ where: { id, planoId }, data: { ajustesImpressao: campos } });
  return { campos, status: apresentarParcela(parcela, calendario.format(new Date())).status };
}
