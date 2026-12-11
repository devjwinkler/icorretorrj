import { PrismaClient } from "@prisma/client";

import { comAuditoria } from "./auditoria-prisma.js";
import { env } from "../config/env.js";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

const client = globalForPrisma.prisma ?? new PrismaClient();
export const prisma = comAuditoria(client);

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = client;
}
