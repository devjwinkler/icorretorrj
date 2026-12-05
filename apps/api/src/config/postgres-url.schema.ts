import { z } from "zod";

export function postgresUrlSchema(variableName: string) {
  return z
    .string()
    .url()
    .refine(
      (value) => {
        const protocol = new URL(value).protocol;

        return protocol === "postgres:" || protocol === "postgresql:";
      },
      { message: `${variableName} deve utilizar o protocolo PostgreSQL.` },
    );
}
