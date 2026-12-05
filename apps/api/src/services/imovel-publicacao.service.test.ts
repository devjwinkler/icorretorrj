import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  transactionFindUnique: vi.fn(),
  transactionUpdate: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    imovel: {
      findUnique: prismaMocks.findUnique,
      update: prismaMocks.update,
    },
    $transaction: prismaMocks.transaction,
  },
}));

const imovelPublicacaoService = await import("./imovel-publicacao.service.js");

type TransactionOperation = (
  transaction: Prisma.TransactionClient,
) => Promise<unknown>;

const transactionClient = {
  imovel: {
    findUnique: prismaMocks.transactionFindUnique,
    update: prismaMocks.transactionUpdate,
  },
} as unknown as Prisma.TransactionClient;

const IMOVEL_ID = "550e8400-e29b-41d4-a716-446655440000";
const FOTO_PRINCIPAL_ID = "660e8400-e29b-41d4-a716-446655440000";
const SERIALIZABLE_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};

function mockImovelComFotoPrincipal() {
  prismaMocks.transactionFindUnique.mockResolvedValue({
    id: IMOVEL_ID,
    fotos: [{ id: FOTO_PRINCIPAL_ID }],
  });
}

function expectSerializableTransaction() {
  expect(prismaMocks.transaction).toHaveBeenCalledTimes(1);

  const transactionCall = prismaMocks.transaction.mock.calls[0];
  expect(transactionCall?.[0]).toEqual(expect.any(Function));
  expect(transactionCall?.[1]).toEqual(SERIALIZABLE_OPTIONS);
}

function expectImovelConsultadoNaTransacao() {
  expect(prismaMocks.transactionFindUnique).toHaveBeenCalledWith({
    where: { id: IMOVEL_ID },
    select: {
      id: true,
      fotos: {
        where: { principal: true },
        select: { id: true },
      },
    },
  });
}

function expectPrismaGlobalNaoUtilizado() {
  expect(prismaMocks.findUnique).not.toHaveBeenCalled();
  expect(prismaMocks.update).not.toHaveBeenCalled();
}

beforeEach(() => {
  prismaMocks.findUnique.mockReset();
  prismaMocks.update.mockReset();
  prismaMocks.transaction.mockReset();
  prismaMocks.transactionFindUnique.mockReset();
  prismaMocks.transactionUpdate.mockReset();

  prismaMocks.transaction.mockImplementation(
    async (operation: TransactionOperation) => operation(transactionClient),
  );
});

describe("publicarImovel", () => {
  it("throws ImovelNaoEncontradoError when the property does not exist", async () => {
    prismaMocks.transactionFindUnique.mockResolvedValue(null);

    await expect(imovelPublicacaoService.publicarImovel(IMOVEL_ID)).rejects.toBeInstanceOf(
      imovelPublicacaoService.ImovelNaoEncontradoError,
    );

    expectSerializableTransaction();
    expectImovelConsultadoNaTransacao();
    expect(prismaMocks.transactionUpdate).not.toHaveBeenCalled();
    expectPrismaGlobalNaoUtilizado();
  });

  it("throws ImovelSemFotoPrincipalError when the property has no photos", async () => {
    prismaMocks.transactionFindUnique.mockResolvedValue({
      id: IMOVEL_ID,
      fotos: [],
    });

    await expect(imovelPublicacaoService.publicarImovel(IMOVEL_ID)).rejects.toBeInstanceOf(
      imovelPublicacaoService.ImovelSemFotoPrincipalError,
    );

    expectSerializableTransaction();
    expectImovelConsultadoNaTransacao();
    expect(prismaMocks.transactionUpdate).not.toHaveBeenCalled();
    expectPrismaGlobalNaoUtilizado();
  });

  it("publishes the property in a serializable transaction and returns the update result", async () => {
    const publicadoEm = new Date("2026-01-02T03:04:05.000Z");
    const imovelPublicado = {
      id: IMOVEL_ID,
      publicado: true,
      publicadoEm,
    };

    vi.useFakeTimers();

    try {
      vi.setSystemTime(publicadoEm);
      mockImovelComFotoPrincipal();
      prismaMocks.transactionUpdate.mockResolvedValue(imovelPublicado);

      await expect(imovelPublicacaoService.publicarImovel(IMOVEL_ID)).resolves.toBe(
        imovelPublicado,
      );

      expectSerializableTransaction();
      expectImovelConsultadoNaTransacao();
      expect(prismaMocks.transactionUpdate).toHaveBeenCalledTimes(1);
      expect(prismaMocks.transactionUpdate).toHaveBeenCalledWith({
        where: { id: IMOVEL_ID },
        data: {
          publicado: true,
          publicadoEm,
        },
      });
      expectPrismaGlobalNaoUtilizado();
    } finally {
      vi.useRealTimers();
    }
  });

  it("throws ImovelSemFotoPrincipalError when more than one principal photo is returned", async () => {
    prismaMocks.transactionFindUnique.mockResolvedValue({
      id: IMOVEL_ID,
      fotos: [{ id: "foto-principal-1" }, { id: "foto-principal-2" }],
    });

    await expect(imovelPublicacaoService.publicarImovel(IMOVEL_ID)).rejects.toBeInstanceOf(
      imovelPublicacaoService.ImovelSemFotoPrincipalError,
    );

    expectSerializableTransaction();
    expectImovelConsultadoNaTransacao();
    expect(prismaMocks.transactionUpdate).not.toHaveBeenCalled();
    expectPrismaGlobalNaoUtilizado();
  });

  it("propagates a query error without updating the property", async () => {
    const error = new Error("property query failed");
    prismaMocks.transactionFindUnique.mockRejectedValue(error);

    await expect(imovelPublicacaoService.publicarImovel(IMOVEL_ID)).rejects.toBe(error);

    expectSerializableTransaction();
    expect(prismaMocks.transactionFindUnique).toHaveBeenCalledTimes(1);
    expect(prismaMocks.transactionUpdate).not.toHaveBeenCalled();
    expectPrismaGlobalNaoUtilizado();
  });

  it("propagates an update error", async () => {
    const error = new Error("property update failed");
    mockImovelComFotoPrincipal();
    prismaMocks.transactionUpdate.mockRejectedValue(error);

    await expect(imovelPublicacaoService.publicarImovel(IMOVEL_ID)).rejects.toBe(error);

    expectSerializableTransaction();
    expectImovelConsultadoNaTransacao();
    expect(prismaMocks.transactionUpdate).toHaveBeenCalledWith({
      where: { id: IMOVEL_ID },
      data: {
        publicado: true,
        publicadoEm: expect.any(Date),
      },
    });
    expectPrismaGlobalNaoUtilizado();
  });
});
