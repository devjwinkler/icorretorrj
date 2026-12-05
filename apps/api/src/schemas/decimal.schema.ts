import { Prisma } from "@prisma/client";
import { z } from "zod";

/**
 * Decimal compatível com PostgreSQL Decimal(14, 2): até 12 dígitos inteiros
 * e até duas casas decimais. O contrato HTTP mantém o valor como string.
 */
export const valorMonetarioSchema = z
  .string()
  .regex(
    /^\d{1,12}(?:\.\d{1,2})?$/,
    "Informe um valor decimal com até 12 dígitos inteiros e 2 casas decimais.",
  );

const valorMonetarioPositivoSchema = valorMonetarioSchema.refine(
  (value) => new Prisma.Decimal(value).greaterThan(0),
  "O preço total deve ser maior que zero.",
);

/**
 * Mantém os valores financeiros como strings no limite HTTP; a entrada é
 * opcional e, quando informada, respeita a relação protegida pelo PostgreSQL.
 */
export const dadosFinanceirosImovelSchema = z
  .object({
    precoTotal: valorMonetarioPositivoSchema,
    entrada: valorMonetarioSchema.optional(),
  })
  .superRefine(({ precoTotal, entrada }, context) => {
    if (
      entrada !== undefined &&
      new Prisma.Decimal(entrada).greaterThan(new Prisma.Decimal(precoTotal))
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A entrada não pode ser superior ao preço total.",
        path: ["entrada"],
      });
    }
  });
