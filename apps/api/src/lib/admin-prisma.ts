import { PrismaClient } from "@prisma/client";

import { adminEnv } from "../config/admin-env.js";

export const adminPrisma = new PrismaClient({
  datasources: {
    db: {
      url: adminEnv.ADMIN_DATABASE_URL,
    },
  },
});
