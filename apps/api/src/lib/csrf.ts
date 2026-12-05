import { timingSafeEqual } from "node:crypto";

import { hashToken } from "./session.js";

export function csrfTokenCorrespondeAoHash(token: string, tokenHashArmazenado: string): boolean {
  const hashRecebido = Buffer.from(hashToken(token), "hex");
  const hashArmazenado = Buffer.from(tokenHashArmazenado, "hex");

  return (
    hashRecebido.length === hashArmazenado.length &&
    timingSafeEqual(hashRecebido, hashArmazenado)
  );
}
