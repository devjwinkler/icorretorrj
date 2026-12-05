import type { Express } from "express";
import request from "supertest";

import { validarUrlDoBancoDeTeste } from "./database.js";

type CredenciaisDeAdministrador = {
  email: string;
  senha: string;
};

export type SessaoDeTeste = {
  cookie: string;
  csrfToken: string;
};

type LoginResponse = {
  csrfToken?: unknown;
};

export async function autenticarAdministradorParaTeste(
  app: Express,
  { email, senha }: CredenciaisDeAdministrador,
): Promise<SessaoDeTeste> {
  const webOrigin = process.env.WEB_ORIGIN;

  if (!webOrigin) {
    throw new Error("WEB_ORIGIN de testes não foi definida.");
  }

  validarUrlDoBancoDeTeste(process.env.DATABASE_URL);

  const response = await request(app)
    .post("/auth/login")
    .set("Origin", webOrigin)
    .send({ email, senha });

  const body = response.body as LoginResponse;
  const cookie = response.headers["set-cookie"]?.[0]?.split(";", 1)[0];

  if (response.status !== 200 || !cookie || typeof body.csrfToken !== "string") {
    throw new Error("Não foi possível autenticar o administrador de teste.");
  }

  return {
    cookie,
    csrfToken: body.csrfToken,
  };
}
