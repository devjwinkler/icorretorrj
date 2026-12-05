import { Prisma } from "@prisma/client";

import { prisma } from "../lib/prisma.js";

export class ImovelNaoEncontradoError extends Error {
  constructor() {
    super("Imóvel não encontrado.");
    this.name = "ImovelNaoEncontradoError";
  }
}

export class ImovelSemFotoPrincipalError extends Error {
  constructor() {
    super("Um imóvel precisa de uma foto principal para ser publicado.");
    this.name = "ImovelSemFotoPrincipalError";
  }
}

/**
 * A publicação é isolada para que a verificação da foto principal e a mudança
 * de estado sejam concluídas juntas. A rota que a utilizar será criada em uma
 * etapa posterior, junto com o fluxo de imóveis.
 */
export async function publicarImovel(imovelId: string) {
  return prisma.$transaction(
    async (transaction) => {
      const imovel = await transaction.imovel.findUnique({
        where: { id: imovelId },
        select: {
          id: true,
          fotos: {
            where: { principal: true },
            select: { id: true },
          },
        },
      });

      if (!imovel) {
        throw new ImovelNaoEncontradoError();
      }

      if (imovel.fotos.length !== 1) {
        throw new ImovelSemFotoPrincipalError();
      }

      return transaction.imovel.update({
        where: { id: imovel.id },
        data: {
          publicado: true,
          publicadoEm: new Date(),
        },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
