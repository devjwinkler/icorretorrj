import { z } from "zod";

export const LOGOTIPO_FORMAT = "webp" as const;
export const MIN_LOGOTIPO_OUTPUT_DIMENSION = 32;
export const MAX_LOGOTIPO_OUTPUT_DIMENSION = 1_024;

const storageKeySchema = z
  .string()
  .regex(
    /^imobiliarias\/logotipos\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.webp$/i,
    "A chave do logotipo é inválida.",
  );

const publicUrlSchema = z.string().url().refine(
  (value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        url.username === "" &&
        url.password === "" &&
        url.search === "" &&
        url.hash === ""
      );
    } catch {
      return false;
    }
  },
  "A URL pública do logotipo deve usar HTTPS e não conter credenciais, query ou fragmento.",
);

export const logotipoImobiliariaSchema = z
  .strictObject({
    storageKey: storageKeySchema,
    url: publicUrlSchema,
    format: z.literal(LOGOTIPO_FORMAT),
    width: z
      .number()
      .int()
      .min(MIN_LOGOTIPO_OUTPUT_DIMENSION)
      .max(MAX_LOGOTIPO_OUTPUT_DIMENSION),
    height: z
      .number()
      .int()
      .min(MIN_LOGOTIPO_OUTPUT_DIMENSION)
      .max(MAX_LOGOTIPO_OUTPUT_DIMENSION),
  }, { error: (issue) => issue.code === "unrecognized_keys" ? "Os metadados do logotipo contêm campos não permitidos." : undefined });

export type LogotipoImobiliaria = z.infer<typeof logotipoImobiliariaSchema>;
