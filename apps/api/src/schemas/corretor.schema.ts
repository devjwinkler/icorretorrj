import { z } from "zod";

const nome = z.string().trim().min(1).max(120);
const whatsapp = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ""))
  .refine((value) => /^[1-9][0-9]{7,14}$/.test(value), "Informe o WhatsApp com código do país e DDD, usando de 8 a 15 dígitos.");

export const corretorIdSchema = z.string().uuid();
export const salvarCorretorSchema = z.object({ nome, whatsapp }).strict();
export const atualizarCorretorSchema = z.object({ nome, whatsapp, ativo: z.boolean() }).strict();

export type SalvarCorretorInput = z.infer<typeof salvarCorretorSchema>;
export type AtualizarCorretorInput = z.infer<typeof atualizarCorretorSchema>;
