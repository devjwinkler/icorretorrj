import { z } from "zod";
import { valorMonetarioSchema } from "./decimal.schema.js";

export const idSchema = z.string().uuid();
export const etapaSchema = z.enum(["NOVO_LEAD","EM_ATENDIMENTO","VISITA_AGENDADA","VISITA_REALIZADA","EM_NEGOCIACAO","FECHADO","PERDIDO"]);
export const origemSchema = z.enum(["SITE","INDICACAO","PRESENCIAL","WHATSAPP","OUTROS"]);
const texto = (max: number) => z.string().trim().min(1).max(max);
const cpf = z.string().regex(/^\d{11}$/);
export const clienteSchema = z.strictObject({
  nome: texto(160), whatsapp: z.string().trim().max(40).regex(/^[+\d\s().-]+$/).transform(v=>{const d=v.replace(/\D/g,"");return d.startsWith("00")?d.slice(2):!v.startsWith("+")&&/^\d{10,11}$/.test(d)?"55"+d:d;}).pipe(z.string().regex(/^[1-9]\d{7,14}$/)),
  cpf: cpf.nullable().optional(), email: z.email().max(255).nullable().optional(),
});
export const clientePatchSchema = clienteSchema.partial();
const camposLead = {
  responsavelId: idSchema.nullable().optional(),
  imovelId: idSchema.nullable().optional(), finalidadeImovel: z.enum(["VENDA","ALUGUEL"]).nullable().optional(),
  orcamento: valorMonetarioSchema.nullable().optional(), bairrosInteresse: texto(500).nullable().optional(),
};
const camposCriacao = {
  ...camposLead,
  origem: origemSchema.exclude(["SITE"]),
  observacao: texto(2000).optional(),
};
// Exatamente uma forma de identificar o cliente, mantendo o contrato anterior.
export const leadCreateSchema = z.union([
  z.strictObject({ ...camposCriacao, clienteId: idSchema }),
  z.strictObject({ ...camposCriacao, cliente: clienteSchema }),
]);
export const leadPatchSchema = z.strictObject({ ...camposLead, clienteId: idSchema.nullable().optional() });
export const etapaPatchSchema = z.strictObject({
  etapa: etapaSchema, motivoPerda: texto(500).nullable().optional(),
  valorNegociado: valorMonetarioSchema.optional(), comissao: valorMonetarioSchema.optional(),
  fechadoEm: z.iso.date().optional(),
}).superRefine((v,ctx)=>{
  if(v.etapa==="FECHADO" && (!v.valorNegociado || !/[1-9]/.test(v.valorNegociado) || v.comissao===undefined || !v.fechadoEm))
    ctx.addIssue({code:"custom",message:"Informe valor negociado positivo, comissão e data de fechamento."});
});
export const notaSchema = z.strictObject({descricao:texto(2000)});
export const listaSchema = z.strictObject({
  busca: z.string().trim().max(160).optional(), etapa: etapaSchema.optional(),
  responsavelId: idSchema.optional(), pagina: z.coerce.number().int().min(1).max(10000).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(30),
});
