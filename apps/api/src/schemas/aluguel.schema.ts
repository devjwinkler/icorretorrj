import { z } from "zod";
import { Prisma } from "@prisma/client";
import { valorMonetarioSchema } from "./decimal.schema.js";

const texto = (max: number) => z.string().trim().min(1).max(max);
const cpf = z.string().trim()
  .regex(/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/)
  .transform(v => v.replace(/\D/g, ""))
  .refine(v => {
    if (/^(\d)\1+$/.test(v)) return false;
    return [9, 10].every(n => {
      const soma = [...v.slice(0, n)].reduce((s, d, i) => s + Number(d) * (n + 1 - i), 0);
      return (soma * 10 % 11) % 10 === Number(v[n]);
    });
  }, "Informe um CPF válido.");

export const pessoaAluguelSchema = z.object({
  nome: texto(160),
  cpf,
  whatsapp: z.string().trim().max(30).regex(/^\+?[\d ()-]+$/)
    .transform(v => v.replace(/\D/g, "")).pipe(z.string().regex(/^\d{10,15}$/)),
  email: z.string().trim().email().max(255).nullable().optional(),
}).strict();

const data = z.string().date().refine(v => !v.startsWith("0000"));
const decimalSeguro = (v: string) => /^\d{1,12}(?:\.\d{1,2})?$/.test(v);
const percentual = valorMonetarioSchema.refine(v => decimalSeguro(v) && new Prisma.Decimal(v).lte(100));
const tipoTaxa = z.enum(["PERCENTUAL", "FIXA"]);

export const contratoAluguelSchema = z.object({
  proprietarioId: z.string().uuid().optional(),
  inquilinoId: z.string().uuid().optional(),
  proprietario: pessoaAluguelSchema.optional(),
  inquilino: pessoaAluguelSchema.optional(),
  rua: texto(180),
  numero: texto(20),
  complemento: z.string().trim().max(100).nullable().optional(),
  bairro: texto(100),
  cidade: texto(100),
  uf: z.string().trim().toUpperCase().regex(/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/),
  inicio: data,
  termino: data,
  primeiroVencimento: data,
  valorAluguel: valorMonetarioSchema.refine(v => decimalSeguro(v) && new Prisma.Decimal(v).gt(0)),
  tipoTaxaLocacao: tipoTaxa,
  taxaLocacao: valorMonetarioSchema,
  tipoTaxaAdministracao: tipoTaxa,
  taxaAdministracao: valorMonetarioSchema,
  multaPercentual: percentual.default("10"),
  toleranciaDias: z.number().int().min(0).max(365).default(5),
  tipoTolerancia: z.enum(["UTEIS", "CORRIDOS"]).default("UTEIS"),
  multaImobiliariaPercentual: percentual,
  feriados: z.array(data).max(4000).default([]),
}).strict().superRefine((v, ctx) => {
  for (const [id, pessoa] of [["proprietarioId","proprietario"],["inquilinoId","inquilino"]] as const) {
    if (!!v[id] === !!v[pessoa]) ctx.addIssue({code:"custom",path:[id],message:"Selecione um cadastro existente ou informe uma nova pessoa."});
  }
  const primeiro = new Date(v.primeiroVencimento);
  const fim = new Date(v.termino);
  if ((fim.getUTCFullYear() - primeiro.getUTCFullYear()) * 12 + fim.getUTCMonth() - primeiro.getUTCMonth() >= 1200)
    ctx.addIssue({ code: "custom", path: ["termino"], message: "Limite de 1.200 mensalidades." });
  if (v.termino < v.inicio) ctx.addIssue({ code: "custom", path: ["termino"], message: "O término deve ser posterior ou igual ao início." });
  if (v.primeiroVencimento < v.inicio || v.primeiroVencimento > v.termino)
    ctx.addIssue({ code: "custom", path: ["primeiroVencimento"], message: "O vencimento deve estar dentro do contrato." });
  for (const [campo, tipo, valor] of [
    ["taxaLocacao", v.tipoTaxaLocacao, v.taxaLocacao],
    ["taxaAdministracao", v.tipoTaxaAdministracao, v.taxaAdministracao],
  ] as const) {
    if (decimalSeguro(valor) && decimalSeguro(v.valorAluguel) && new Prisma.Decimal(valor).gt(tipo === "PERCENTUAL" ? "100" : v.valorAluguel))
      ctx.addIssue({ code: "custom", path: [campo], message: "Taxa superior ao limite permitido." });
  }
});

export const aluguelIdSchema = z.object({ id: z.string().uuid() });
export const aluguelListaSchema = z.object({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(30),
});
export type PessoaAluguelDados = z.infer<typeof pessoaAluguelSchema>;
export type ContratoAluguelDados = z.infer<typeof contratoAluguelSchema>;
export type AluguelLista = z.infer<typeof aluguelListaSchema>;

export const mensalidadesListaSchema = aluguelListaSchema.extend({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine(v => !v.startsWith("0000")).optional(),
  contratoId: z.string().uuid().optional(),
  situacao: z.enum(["EM_ABERTO","VENCIDA","PAGA","CANCELADA"]).optional(),
});
export const pagamentoAluguelSchema = z.object({
  dataPagamento: data,
  multaCobrada: valorMonetarioSchema.optional(),
}).strict();
export const repasseAluguelSchema = z.object({ dataRepasse: data }).strict();
export const feriadosAluguelSchema = z.object({ feriados: z.array(data).max(4000) }).strict();
export const reajusteAluguelSchema = z.object({
  vigencia: data,
  valorAluguel: valorMonetarioSchema.refine(v => decimalSeguro(v) && new Prisma.Decimal(v).gt(0)),
  tipoTaxaLocacao: tipoTaxa,
  taxaLocacao: valorMonetarioSchema,
  tipoTaxaAdministracao: tipoTaxa,
  taxaAdministracao: valorMonetarioSchema,
  multaPercentual: percentual,
  toleranciaDias: z.number().int().min(0).max(365),
  tipoTolerancia: z.enum(["UTEIS", "CORRIDOS"]),
  multaImobiliariaPercentual: percentual,
}).strict().superRefine((v, ctx) => {
  for (const [campo, tipo, valor] of [
    ["taxaLocacao", v.tipoTaxaLocacao, v.taxaLocacao],
    ["taxaAdministracao", v.tipoTaxaAdministracao, v.taxaAdministracao],
  ] as const) {
    if (decimalSeguro(valor) && decimalSeguro(v.valorAluguel) && new Prisma.Decimal(valor).gt(tipo === "PERCENTUAL" ? "100" : v.valorAluguel))
      ctx.addIssue({ code: "custom", path: [campo], message: "Taxa superior ao limite permitido." });
  }
});
export const encerrarAluguelSchema = z.object({ termino: data }).strict();
