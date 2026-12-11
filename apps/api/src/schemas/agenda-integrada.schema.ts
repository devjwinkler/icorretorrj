import { z } from "zod";
import { idSchema } from "./crm.schema.js";

const dataHora = z.iso.datetime({ offset: true });
export const agendaPeriodoSchema = z.strictObject({
  inicio: dataHora,
  fim: dataHora,
  corretorId: idSchema.optional(),
}).refine(d => Date.parse(d.fim) > Date.parse(d.inicio) &&
  Date.parse(d.fim) - Date.parse(d.inicio) <= 42 * 86400000 + 3600000,
  "Informe um período válido de até 42 dias.");

export const compromissoSchema = z.strictObject({
  titulo: z.string().trim().min(1).max(160),
  tipo: z.enum(["REUNIAO", "PESSOAL", "LEMBRETE"]),
  corretorId: idSchema.nullable(),
  inicio: dataHora,
  fim: dataHora,
  local: z.string().trim().max(250).nullable(),
  observacoes: z.string().trim().max(2000).nullable(),
  status: z.enum(["AGENDADO", "CONCLUIDO", "CANCELADO"]).default("AGENDADO"),
}).refine(d => Date.parse(d.fim) > Date.parse(d.inicio), "O fim deve ser posterior ao início.");

export type AgendaPeriodo = z.infer<typeof agendaPeriodoSchema>;
export type CompromissoInput = z.infer<typeof compromissoSchema>;
