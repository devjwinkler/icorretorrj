import { z } from "zod";

const BCRYPT_PASSWORD_MAX_BYTES = 72;

export const loginSchema = z
  .strictObject({
    email: z
      .string()
      .trim()
      .min(1, "Informe e-mail e senha.")
      .email("Informe e-mail e senha.")
      .max(255, "Informe e-mail e senha.")
      .toLowerCase(),
    senha: z
      .string()
      .min(1, "Informe e-mail e senha.")
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= BCRYPT_PASSWORD_MAX_BYTES,
        "Informe e-mail e senha.",
      ),
  }, { error: (issue) => issue.code === "unrecognized_keys" ? "Informe e-mail e senha." : undefined });
