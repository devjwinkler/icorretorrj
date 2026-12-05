import { z } from "zod";

import { postgresUrlSchema } from "./postgres-url.schema.js";

function isSafeHttpsBaseUrl(value: string): boolean {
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
}

const httpsBaseUrlSchema = z.string().trim().url().refine(isSafeHttpsBaseUrl, {
  message: "A URL base deve usar HTTPS e não pode conter credenciais, query ou fragmento.",
});

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(3333),
    WEB_ORIGIN: z.string().url(),
    DATABASE_URL: postgresUrlSchema("DATABASE_URL"),
    R2_ACCOUNT_ID: z.string().trim().min(1).optional(),
    R2_BUCKET_NAME: z.string().trim().min(1).optional(),
    R2_ENDPOINT: httpsBaseUrlSchema.optional(),
    R2_PUBLIC_URL: httpsBaseUrlSchema.optional(),
    R2_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
  })
  .superRefine((config, context) => {
    const r2Fields = [
      "R2_ACCOUNT_ID",
      "R2_BUCKET_NAME",
      "R2_ENDPOINT",
      "R2_PUBLIC_URL",
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
    ] as const;
    const hasR2Configuration = r2Fields.some(
      (field) => config[field] !== undefined,
    );

    if (!hasR2Configuration) {
      return;
    }

    for (const field of r2Fields) {
      if (config[field] === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: "As variáveis do Cloudflare R2 devem ser configuradas em conjunto.",
        });
      }
    }

  });

export const env = envSchema.parse(process.env);
