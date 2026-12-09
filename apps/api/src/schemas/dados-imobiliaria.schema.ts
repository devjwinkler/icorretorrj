import { z } from "zod";

export const DADOS_IMOBILIARIA_CONFIG_KEY = "dados_imobiliaria";

const textoOpcionalSchema = z.string().trim().optional();

const emailOpcionalSchema = z
  .string()
  .trim()
  .pipe(
    z.union([
      z.literal(""),
      z.string().email("Informe um e-mail válido."),
    ]),
  )
  .optional();

const cepOpcionalSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^\d{5}-?\d{3}$/.test(value),
    "Informe um CEP válido.",
  )
  .optional();

const estadoOpcionalSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^[a-zA-Z]{2}$/.test(value),
    "Informe a sigla do estado com duas letras.",
  )
  .transform((value) => value.toUpperCase())
  .optional();

export const dadosImobiliariaSchema = z
  .strictObject({
    nome: z
      .string()
      .trim()
      .min(1, "O nome da imobiliária é obrigatório."),
    telefone: textoOpcionalSchema,
    whatsapp: z
      .string()
      .trim()
      .min(1, "O WhatsApp da imobiliária é obrigatório."),
    email: emailOpcionalSchema,
    cep: cepOpcionalSchema,
    rua: textoOpcionalSchema,
    numero: textoOpcionalSchema,
    complemento: textoOpcionalSchema,
    bairro: textoOpcionalSchema,
    cidade: textoOpcionalSchema,
    estado: estadoOpcionalSchema,
  }, { error: (issue) => issue.code === "unrecognized_keys" ? "A requisição contém campos não permitidos." : undefined });

export type DadosImobiliaria = z.infer<typeof dadosImobiliariaSchema>;
