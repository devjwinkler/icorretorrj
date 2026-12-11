import { z } from "zod";
import { Prisma } from "@prisma/client";
import { idSchema } from "./crm.schema.js";
import { valorMonetarioSchema } from "./decimal.schema.js";

const quantidade = z.number().int().min(0).max(1000).optional();
export const perfilBuscaSchema = z.strictObject({
  finalidade: z.enum(["VENDA", "ALUGUEL"]),
  categoriaId: idSchema.optional(),
  bairros: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  precoMinimo: valorMonetarioSchema.optional(),
  precoMaximo: valorMonetarioSchema.optional(),
  entradaMaxima: valorMonetarioSchema.optional(),
  quartos: quantidade,
  banheiros: quantidade,
  vagas: quantidade,
  areaMinima: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).optional(),
}).superRefine((perfil, ctx) => {
  if (perfil.precoMinimo !== undefined && perfil.precoMaximo !== undefined &&
      valorMonetarioSchema.safeParse(perfil.precoMinimo).success &&
      valorMonetarioSchema.safeParse(perfil.precoMaximo).success &&
      new Prisma.Decimal(perfil.precoMinimo).gt(perfil.precoMaximo)) {
    ctx.addIssue({ code: "custom", path: ["precoMaximo"], message: "O valor máximo deve ser igual ou maior que o mínimo." });
  }
  if (perfil.finalidade === "ALUGUEL" && perfil.entradaMaxima !== undefined) {
    ctx.addIssue({ code: "custom", path: ["entradaMaxima"], message: "O valor de entrada é aplicável somente à venda." });
  }
});

export const consultaPerfilSchema = z.strictObject({
  perfil: perfilBuscaSchema,
  pagina: z.number().int().min(1).max(10000).default(1),
});

export type PerfilBusca = z.infer<typeof perfilBuscaSchema>;
