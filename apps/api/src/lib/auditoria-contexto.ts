import { AsyncLocalStorage } from "node:async_hooks";

export type ContextoAuditoria = { adminId: string; logout?: boolean };
export const contextoAuditoria = new AsyncLocalStorage<ContextoAuditoria>();
