import { z } from "zod";

export const IDENTIDADE_VISUAL_CONFIG_KEY = "identidade_visual";

export const IDENTIDADE_VISUAL_DEFAULTS = {
  primaryColor: "#10243B",
  secondaryColor: "#FFFFFF",
  highlightColor: "#C69A45",
} as const;

const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Informe uma cor HEX no formato #RRGGBB.")
  .transform((value) => value.toUpperCase());

// A referência do logotipo é gerenciada pelo backend após o upload, nunca pelo cliente.
export const identidadeVisualSchema = z
  .strictObject({
    primaryColor: hexColorSchema.default(
      IDENTIDADE_VISUAL_DEFAULTS.primaryColor,
    ),
    secondaryColor: hexColorSchema.default(
      IDENTIDADE_VISUAL_DEFAULTS.secondaryColor,
    ),
    highlightColor: hexColorSchema.default(
      IDENTIDADE_VISUAL_DEFAULTS.highlightColor,
    ),
  }, { error: (issue) => issue.code === "unrecognized_keys" ? "A requisição contém campos não permitidos." : undefined });

export type IdentidadeVisual = z.infer<typeof identidadeVisualSchema>;
