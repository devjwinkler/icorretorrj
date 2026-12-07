import type { CookieOptions } from "express";

import { env } from "./env.js";

export const SESSION_DURATION_DAYS = 7;
export const SESSION_DURATION_MS = SESSION_DURATION_DAYS * 24 * 60 * 60 * 1_000;

export const SESSION_TOKEN_BYTES = 32;
export const CSRF_TOKEN_BYTES = 32;

export const SESSION_COOKIE_NAME =
  env.NODE_ENV === "production" ? "__Host-icorretor_session" : "icorretor_session";

const baseSessionCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: env.NODE_ENV === "production" ? "none" : "lax",
  path: "/",
};

export const sessionCookieOptions: CookieOptions = {
  ...baseSessionCookieOptions,
  maxAge: SESSION_DURATION_MS,
};

export const clearSessionCookieOptions: CookieOptions = baseSessionCookieOptions;
