import { z } from "zod";

const BCRYPT_PASSWORD_MAX_BYTES = 72;

export const nomeAdministradorSchema = z
  .string()
  .trim()
  .min(1, "O nome é obrigatório.")
  .max(120, "O nome deve ter no máximo 120 caracteres.");

export const emailAdministradorSchema = z
  .string()
  .trim()
  .min(1, "O e-mail é obrigatório.")
  .email("Informe um e-mail válido.")
  .max(255, "O e-mail deve ter no máximo 255 caracteres.")
  .toLowerCase();

export const senhaAdministradorSchema = z
  .string()
  .min(12, "A senha deve ter pelo menos 12 caracteres.")
  .refine((value) => value.trim().length > 0, "A senha não pode ser vazia ou conter apenas espaços.")
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= BCRYPT_PASSWORD_MAX_BYTES,
    `A senha deve ter no máximo ${BCRYPT_PASSWORD_MAX_BYTES} bytes em UTF-8.`,
  );

export const bootstrapAdministradorSchema = z.object({
  nome: nomeAdministradorSchema,
  email: emailAdministradorSchema,
  senha: senhaAdministradorSchema,
});
