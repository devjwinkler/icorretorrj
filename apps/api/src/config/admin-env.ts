import { z } from "zod";

import { postgresUrlSchema } from "./postgres-url.schema.js";

const adminEnvSchema = z.object({
  ADMIN_DATABASE_URL: postgresUrlSchema("ADMIN_DATABASE_URL"),
});

export const adminEnv = adminEnvSchema.parse(process.env);
