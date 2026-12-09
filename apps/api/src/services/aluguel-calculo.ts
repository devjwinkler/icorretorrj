import { Prisma } from "@prisma/client";

type Dinheiro = string | Prisma.Decimal;
const decimal = (v: Dinheiro) => new Prisma.Decimal(v);
export const percentualDe = (base: Dinheiro, percentual: Dinheiro) =>
  decimal(base).mul(percentual).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const diaUtc = (v: string) => new Date(v + "T00:00:00.000Z");
export const isoDia = (v: Date) => v.toISOString().slice(0, 10);
export function hojeSaoPaulo(agora = new Date()): Date {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(agora);
  const parte = (tipo: string) => partes.find(p => p.type === tipo)!.value;
  return diaUtc(`${parte("year")}-${parte("month")}-${parte("day")}`);
}
export function vencimentoMensal(primeiro: Date, indice: number): Date {
  const data = new Date(primeiro);
  data.setUTCDate(1);
  data.setUTCMonth(data.getUTCMonth() + indice);
  const ultimo = new Date(data);
  ultimo.setUTCMonth(ultimo.getUTCMonth() + 1, 0);
  data.setUTCDate(Math.min(primeiro.getUTCDate(), ultimo.getUTCDate()));
  return data;
}

type Condicoes = {
  valorAluguel: Dinheiro;
  tipoTaxaLocacao: string; taxaLocacao: Dinheiro;
  tipoTaxaAdministracao: string; taxaAdministracao: Dinheiro;
  multaPercentual: Dinheiro; toleranciaDias: number; tipoTolerancia: string;
  multaImobiliariaPercentual: Dinheiro;
};

export function condicoesMensalidade(c: Condicoes, numero: number) {
  const primeira = numero === 1;
  const tipo = primeira ? c.tipoTaxaLocacao : c.tipoTaxaAdministracao;
  const taxa = primeira ? c.taxaLocacao : c.taxaAdministracao;
  return {
    valorAluguel: decimal(c.valorAluguel),
    tipoTaxa: primeira ? "LOCACAO" : "ADMIN",
    valorTaxa: tipo === "FIXA" ? decimal(taxa) : percentualDe(c.valorAluguel, taxa),
    multaPercentual: decimal(c.multaPercentual), toleranciaDias: c.toleranciaDias,
    tipoTolerancia: c.tipoTolerancia, multaImobiliariaPercentual: decimal(c.multaImobiliariaPercentual),
  };
}

export function gerarMensalidades(c: Condicoes, primeiro: Date, termino: Date) {
  const registros = [];
  for (let i = 0; ; i++) {
    const vencimento = vencimentoMensal(primeiro, i);
    if (vencimento > termino) break;
    if (i >= 1200) throw new Error("Contrato excede 1.200 mensalidades.");
    registros.push({ numero: i + 1, vencimento, ...condicoesMensalidade(c, i + 1) });
  }
  return registros;
}

export function limiteTolerancia(vencimento: Date, dias: number, tipo: string, feriados: readonly Date[]) {
  const data = new Date(vencimento);
  const excluidos = new Set(feriados.map(isoDia));
  for (let contagem = 0; contagem < dias;) {
    data.setUTCDate(data.getUTCDate() + 1);
    if (tipo === "CORRIDOS" || (![0, 6].includes(data.getUTCDay()) && !excluidos.has(isoDia(data)))) contagem++;
  }
  return data;
}

export function calcularMulta(m: { vencimento: Date; valorAluguel: Dinheiro; multaPercentual: Dinheiro; toleranciaDias: number; tipoTolerancia: string }, data: Date, feriados: readonly Date[]) {
  return data > limiteTolerancia(m.vencimento, m.toleranciaDias, m.tipoTolerancia, feriados)
    ? percentualDe(m.valorAluguel, m.multaPercentual) : decimal("0");
}

export function totais(m: { valorAluguel: Dinheiro; valorTaxa: Dinheiro; multaImobiliariaPercentual: Dinheiro }, multa: Dinheiro, multaImobiliaria?: Dinheiro) {
  const total = decimal(m.valorAluguel).plus(multa);
  const parteMulta = multaImobiliaria === undefined ? percentualDe(multa, m.multaImobiliariaPercentual) : decimal(multaImobiliaria);
  const imobiliaria = decimal(m.valorTaxa).plus(parteMulta);
  return { total, imobiliaria, repasse: total.minus(imobiliaria), multaImobiliaria: parteMulta };
}
