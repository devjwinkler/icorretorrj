import { z } from "zod";
import { valorMonetarioSchema } from "./decimal.schema.js";

const positivo = valorMonetarioSchema.refine((valor) => Number(valor) > 0, "Informe um valor positivo.");

export const criarPlanoSchema = z.object({
  comprador: z.string().trim().min(1, "Informe o nome do comprador.").max(160),
  imovelId: z.string().uuid("Selecione um imóvel válido."),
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
