import { FinalidadeImovel } from "@prisma/client";
import { z } from "zod";

import { dadosFinanceirosImovelSchema, valorMonetarioSchema } from "./decimal.schema.js";

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

const textoObrigatorio = (maximo: number, mensagem: string) =>
  z.string().trim().min(1, mensagem).max(maximo, `O campo deve ter no máximo ${maximo} caracteres.`);

const textoOpcional = (maximo: number) => z.string().trim().min(1).max(maximo).optional();

const estadoSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z]{2}$/, "Informe a sigla do estado com duas letras.")
  .transform((value) => value.toUpperCase());

const cepSchema = z
  .string()
  .regex(/^\d{5}-?\d{3}$/, "Informe um CEP válido.")
  .max(9, "O CEP deve ter no máximo 9 caracteres.");

const quantidadeSchema = z.number().int().min(0, "Informe um número inteiro não negativo.");

const categoriaIdSchema = z.string().uuid("Informe uma categoria válida.");
export const imovelIdSchema = z.string().uuid("Informe um imóvel válido.");
export const imovelSlugSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Informe um imóvel válido.");

const areaPrivativaSchema = z
  .string()
  .regex(
    /^\d{1,8}(?:\.\d{1,2})?$/,
    "Informe uma área decimal com até 8 dígitos inteiros e 2 casas decimais.",
  );

const camposImovelSchema = {
  titulo: textoObrigatorio(180, "O título é obrigatório."),
  descricao: z.string().trim().min(1, "A descrição é obrigatória."),
  categoriaId: categoriaIdSchema,
  finalidade: z.nativeEnum(FinalidadeImovel),
  precoTotal: valorMonetarioSchema,
  entrada: valorMonetarioSchema.optional(),
  cep: cepSchema.nullable().optional(),
  logradouro: textoOpcional(180).nullable(),
  numero: textoOpcional(20).nullable(),
  complemento: textoOpcional(100).nullable(),
  bairro: textoOpcional(100).nullable(),
  cidade: textoObrigatorio(100, "A cidade é obrigatória."),
  estado: estadoSchema,
  quartos: quantidadeSchema,
  banheiros: quantidadeSchema,
  vagas: quantidadeSchema,
  areaPrivativa: areaPrivativaSchema.nullable().optional(),
} satisfies z.ZodRawShape;

function adicionarErrosFinanceiros(
  precoTotal: string,
  entrada: string | undefined,
  context: z.RefinementCtx,
): void {
  const resultado = dadosFinanceirosImovelSchema.safeParse({ precoTotal, entrada });

  if (resultado.success) {
    return;
  }

  for (const issue of resultado.error.issues) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: issue.message,
      path: issue.path,
    });
  }
}

function validarEntradaPorFinalidade(
  finalidade: FinalidadeImovel | undefined,
  entrada: string | null | undefined,
  context: z.RefinementCtx,
): void {
  if (finalidade === FinalidadeImovel.ALUGUEL && entrada != null) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Imóveis para aluguel não podem possuir entrada.",
      path: ["entrada"],
    });
  }
}

/** Dados aceitos para criar um imóvel. Slug e campos de auditoria são internos. */
export const criarImovelSchema = z
  .strictObject(camposImovelSchema, { error: (issue) => issue.code === "unrecognized_keys" ? "A requisição contém campos não permitidos." : undefined })
  .superRefine(({ precoTotal, finalidade, entrada }, context) => {
    adicionarErrosFinanceiros(precoTotal, entrada, context);
    validarEntradaPorFinalidade(finalidade, entrada, context);
  });

/**
 * Dados aceitos para atualizar um imóvel. O serviço combina os campos parciais
 * com finalidade e valores financeiros persistidos antes de gravar no banco.
 */
export const atualizarImovelSchema = z
  .strictObject({
    ...camposImovelSchema,
    entrada: valorMonetarioSchema.nullable().optional(),
  }, { error: (issue) => issue.code === "unrecognized_keys" ? "A requisição contém campos não permitidos." : undefined })
  .partial()
  .refine((data) => Object.keys(data).length > 0, "Informe ao menos um campo para atualização.")
  .superRefine(({ precoTotal, finalidade, entrada }, context) => {
    if (precoTotal !== undefined) {
      adicionarErrosFinanceiros(precoTotal, entrada ?? undefined, context);
    }
    validarEntradaPorFinalidade(finalidade, entrada, context);
  });

const paginaSchema = z.coerce.number().int().min(1).default(1);
const limiteSchema = z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE);
const publicadoSchema = z.enum(["true", "false"]).transform((value) => value === "true");

/** Parâmetros de consulta da listagem administrativa de imóveis. */
export const listarImoveisSchema = z
  .strictObject({
    pagina: paginaSchema,
    limite: limiteSchema,
    titulo: textoOpcional(180),
    categoriaId: categoriaIdSchema.optional(),
    finalidade: z.nativeEnum(FinalidadeImovel).optional(),
    publicado: publicadoSchema.optional(),
    cidade: textoOpcional(100),
    estado: estadoSchema.optional(),
    bairro: textoOpcional(100),
    quartos: z.coerce.number().int().min(0).max(100).optional(),
  }, { error: (issue) => issue.code === "unrecognized_keys" ? "A consulta contém parâmetros não permitidos." : undefined });

/** Parâmetros públicos de listagem; publicação é aplicada pelo serviço. */
export const listarImoveisPublicosSchema = listarImoveisSchema.omit({
  publicado: true,
});

export type CriarImovelInput = z.infer<typeof criarImovelSchema>;
export type AtualizarImovelInput = z.infer<typeof atualizarImovelSchema>;
export type ListarImoveisInput = z.infer<typeof listarImoveisSchema>;
export type ListarImoveisPublicosInput = z.infer<
  typeof listarImoveisPublicosSchema
>;
