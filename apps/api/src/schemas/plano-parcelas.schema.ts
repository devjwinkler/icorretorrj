import { z } from "zod";
import { valorMonetarioSchema } from "./decimal.schema.js";

const positivo = valorMonetarioSchema.refine((valor) => Number(valor) > 0, "Informe um valor positivo.");

function cpfValido(cpf: string) {
  if (/^(\d)\1+$/.test(cpf)) return false;
  for (const tamanho of [9, 10]) {
    const soma = Array.from(cpf.slice(0, tamanho)).reduce(
      (total, digito, indice) => total + Number(digito) * (tamanho + 1 - indice), 0,
    );
    if ((soma * 10 % 11) % 10 !== Number(cpf[tamanho])) return false;
  }
  return true;
}

const texto = (limite: number) => z.string().trim().min(1).max(limite);
export const arquivoPdfSchema = z.object({
  nomeArquivoPdf: texto(120).regex(/^[^<>:"/\\|?*\x00-\x1F]+$/u, "Informe um nome de arquivo válido."),
}).strict();

export const criarPlanoSchema = z.object({
  impressao: z.object({
    titulo: texto(120),
    expressao: texto(120),
    imobiliaria: texto(180),
    valorExtenso: texto(300),
    ultimoValorExtenso: texto(300).optional(),
  }).strict(),
  comprador: z.string().trim().min(1, "Informe o nome do comprador.").max(160),
  cpf: z.string().trim().regex(/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/, "Informe um CPF válido.")
    .transform((valor) => valor.replace(/\D/g, "")).refine(cpfValido, "Informe um CPF válido."),
  rua: texto(180),
  numero: texto(20),
  complemento: z.string().trim().max(100).optional(),
  bairro: texto(100),
  cidade: texto(100),
  uf: z.string().trim().toUpperCase().regex(/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/, "Informe uma UF válida."),
  valorTotal: positivo,
  valorMensal: positivo,
  primeiroVencimento: z.string().date("Informe uma data válida.").refine(
    (data) => !data.startsWith("0000"), "Informe um ano válido.",
  ),
}).strict();

export type DadosPlano = z.infer<typeof criarPlanoSchema>;
export const planoParams = z.object({ id: z.string().uuid() });
export const parcelaParams = planoParams.extend({ parcelaId: z.string().uuid() });
export const pagamentoSchema = z.object({ paga: z.boolean() }).strict();

export const impressaoParcelaSchema = arquivoPdfSchema.extend({
  titulo: texto(120),
  expressao: texto(120).default("nota promissória"),
  valorExtenso: z.string().trim().max(300).default(""),
  imobiliaria: z.string().trim().max(180),
  comprador: texto(160),
  cpf: z.union([z.literal(""), criarPlanoSchema.shape.cpf]),
  endereco: z.string().trim().max(650),
  cidade: z.string().trim().max(100),
  numero: z.number().int().positive().max(999999),
  valor: positivo,
  vencimento: criarPlanoSchema.shape.primeiroVencimento,
}).strict();

export type ImpressaoParcela = z.infer<typeof impressaoParcelaSchema>;
