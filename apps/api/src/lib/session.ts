import { createHash, randomBytes } from "node:crypto";

import {
  CSRF_TOKEN_BYTES,
  SESSION_DURATION_MS,
  SESSION_TOKEN_BYTES,
} from "../config/auth.js";

export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
}

export function generateCsrfToken(): string {
  return randomBytes(CSRF_TOKEN_BYTES).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function calculateSessionExpiration(now = new Date()): Date {
  return new Date(now.getTime() + SESSION_DURATION_MS);
}
