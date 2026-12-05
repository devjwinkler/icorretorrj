import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  transactionFindFirst: vi.fn(),
  transactionFindUnique: vi.fn(),
  transactionCreate: vi.fn(),
  transactionUpdate: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    categoriaImovel: {
      findMany: prismaMocks.findMany,
      findUnique: prismaMocks.findUnique,
      update: prismaMocks.update,
    },
    $transaction: prismaMocks.transaction,
  },
}));

const categoriaService = await import("./categoria.service.js");

type TransactionOperation = (
  transaction: Prisma.TransactionClient,
) => Promise<unknown>;

const transactionClient = {
  categoriaImovel: {
    findFirst: prismaMocks.transactionFindFirst,
    findUnique: prismaMocks.transactionFindUnique,
    create: prismaMocks.transactionCreate,
    update: prismaMocks.transactionUpdate,
  },
} as unknown as Prisma.TransactionClient;

const CATEGORIA_ID = "550e8400-e29b-41d4-a716-446655440000";
const CATEGORIA = {
  id: CATEGORIA_ID,
  nome: "Casas",
  slug: "casas",
  ativa: true,
};
const SERIALIZABLE_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};

function expectSerializableTransactions(count: number) {
  expect(prismaMocks.transaction).toHaveBeenCalledTimes(count);

  for (const [operation, options] of prismaMocks.transaction.mock.calls) {
    expect(operation).toEqual(expect.any(Function));
    expect(options).toEqual(SERIALIZABLE_OPTIONS);
  }
}

function createPrismaConflict(code: "P2002" | "P2034") {
  return new Prisma.PrismaClientKnownRequestError("transaction conflict", {
    code,
    clientVersion: "test",
  });
}

beforeEach(() => {
  prismaMocks.findMany.mockReset();
  prismaMocks.findUnique.mockReset();
  prismaMocks.update.mockReset();
  prismaMocks.transaction.mockReset();
  prismaMocks.transactionFindFirst.mockReset();
  prismaMocks.transactionFindUnique.mockReset();
  prismaMocks.transactionCreate.mockReset();
  prismaMocks.transactionUpdate.mockReset();

  prismaMocks.transaction.mockImplementation(
    async (operation: TransactionOperation) => operation(transactionClient),
  );
});

describe("criarCategoria", () => {
  it("creates a category in a serializable transaction", async () => {
    prismaMocks.transactionFindFirst.mockResolvedValue(null);
    prismaMocks.transactionFindUnique.mockResolvedValue(null);
    prismaMocks.transactionCreate.mockResolvedValue(CATEGORIA);

    await expect(categoriaService.criarCategoria({ nome: "Casas" })).resolves.toBe(
      CATEGORIA,
    );

    expectSerializableTransactions(1);
    expect(prismaMocks.transactionFindFirst).toHaveBeenCalledWith({
      where: {
        nome: { equals: "Casas", mode: "insensitive" },
      },
      select: { id: true },
    });
    expect(prismaMocks.transactionFindUnique).toHaveBeenCalledWith({
      where: { slug: "casas" },
      select: { id: true },
    });
    expect(prismaMocks.transactionCreate).toHaveBeenCalledWith({
      data: { nome: "Casas", slug: "casas" },
    });
  });

  it("normalizes accents, spaces, and punctuation in the slug", async () => {
    const nome = "Imóveis & casas 2026!";
    const categoria = { ...CATEGORIA, nome, slug: "imoveis-casas-2026" };

    prismaMocks.transactionFindFirst.mockResolvedValue(null);
    prismaMocks.transactionFindUnique.mockResolvedValue(null);
    prismaMocks.transactionCreate.mockResolvedValue(categoria);

    await expect(categoriaService.criarCategoria({ nome })).resolves.toBe(categoria);

    expect(prismaMocks.transactionCreate).toHaveBeenCalledWith({
      data: { nome, slug: "imoveis-casas-2026" },
    });
  });

  it("uses the categoria fallback when the normalized slug is empty", async () => {
    prismaMocks.transactionFindFirst.mockResolvedValue(null);
    prismaMocks.transactionFindUnique.mockResolvedValue(null);
    prismaMocks.transactionCreate.mockResolvedValue({ ...CATEGORIA, nome: "!!!" });

    await categoriaService.criarCategoria({ nome: "!!!" });

    expect(prismaMocks.transactionFindUnique).toHaveBeenCalledWith({
      where: { slug: "categoria" },
      select: { id: true },
    });
    expect(prismaMocks.transactionCreate).toHaveBeenCalledWith({
      data: { nome: "!!!", slug: "categoria" },
    });
  });

  it("tries slug suffixes until it finds an available slug", async () => {
    prismaMocks.transactionFindFirst.mockResolvedValue(null);
    prismaMocks.transactionFindUnique
      .mockResolvedValueOnce({ id: "existing-category" })
      .mockResolvedValueOnce({ id: "existing-category-2" })
      .mockResolvedValueOnce(null);
    prismaMocks.transactionCreate.mockResolvedValue({
      ...CATEGORIA,
      slug: "casas-3",
    });

    await categoriaService.criarCategoria({ nome: "Casas" });

    expect(prismaMocks.transactionFindUnique).toHaveBeenNthCalledWith(1, {
      where: { slug: "casas" },
      select: { id: true },
    });
    expect(prismaMocks.transactionFindUnique).toHaveBeenNthCalledWith(2, {
      where: { slug: "casas-2" },
      select: { id: true },
    });
    expect(prismaMocks.transactionFindUnique).toHaveBeenNthCalledWith(3, {
      where: { slug: "casas-3" },
      select: { id: true },
    });
    expect(prismaMocks.transactionCreate).toHaveBeenCalledWith({
      data: { nome: "Casas", slug: "casas-3" },
    });
  });

  it("rejects a name that already exists, ignoring letter case", async () => {
    const nome = "CASAS";
    prismaMocks.transactionFindFirst.mockResolvedValue({ id: "existing-category" });

    await expect(categoriaService.criarCategoria({ nome })).rejects.toBeInstanceOf(
      categoriaService.CategoriaNomeDuplicadoError,
    );

    expect(prismaMocks.transactionFindFirst).toHaveBeenCalledWith({
      where: {
        nome: { equals: nome, mode: "insensitive" },
      },
      select: { id: true },
    });
    expect(prismaMocks.transactionFindUnique).not.toHaveBeenCalled();
    expect(prismaMocks.transactionCreate).not.toHaveBeenCalled();
  });
});

describe("transações de categoria", () => {
  it.each(["P2002", "P2034"] as const)(
    "retries after a %s conflict and succeeds",
    async (code) => {
      prismaMocks.transactionFindFirst.mockResolvedValue(null);
      prismaMocks.transactionFindUnique.mockResolvedValue(null);
      prismaMocks.transactionCreate.mockResolvedValue(CATEGORIA);
      prismaMocks.transaction.mockRejectedValueOnce(createPrismaConflict(code));

      await expect(categoriaService.criarCategoria({ nome: "Casas" })).resolves.toBe(
        CATEGORIA,
      );

      expectSerializableTransactions(2);
      expect(prismaMocks.transactionCreate).toHaveBeenCalledWith({
        data: { nome: "Casas", slug: "casas" },
      });
    },
  );

  it("throws CategoriaConflitoError after three conflicting attempts", async () => {
    prismaMocks.transaction.mockRejectedValue(createPrismaConflict("P2034"));

    await expect(categoriaService.criarCategoria({ nome: "Casas" })).rejects.toBeInstanceOf(
      categoriaService.CategoriaConflitoError,
    );

    expectSerializableTransactions(3);
  });

  it("propagates unexpected transaction errors without retrying", async () => {
    const error = new Error("unexpected transaction error");
    prismaMocks.transaction.mockRejectedValue(error);

    await expect(categoriaService.criarCategoria({ nome: "Casas" })).rejects.toBe(error);

    expectSerializableTransactions(1);
    expect(prismaMocks.transactionCreate).not.toHaveBeenCalled();
  });
});

describe("listarCategorias", () => {
  it("lists all categories without a filter in name order", async () => {
    const categorias = [CATEGORIA];
    prismaMocks.findMany.mockResolvedValue(categorias);

    await expect(categoriaService.listarCategorias()).resolves.toBe(categorias);

    expect(prismaMocks.findMany).toHaveBeenCalledWith({
      where: undefined,
      orderBy: { nome: "asc" },
    });
  });

  it("filters active categories and orders by name", async () => {
    prismaMocks.findMany.mockResolvedValue([CATEGORIA]);

    await categoriaService.listarCategorias({ ativa: true });

    expect(prismaMocks.findMany).toHaveBeenCalledWith({
      where: { ativa: true },
      orderBy: { nome: "asc" },
    });
  });

  it("filters inactive categories and orders by name", async () => {
    prismaMocks.findMany.mockResolvedValue([{ ...CATEGORIA, ativa: false }]);

    await categoriaService.listarCategorias({ ativa: false });

    expect(prismaMocks.findMany).toHaveBeenCalledWith({
      where: { ativa: false },
      orderBy: { nome: "asc" },
    });
  });

  it("propagates unexpected Prisma errors", async () => {
    const error = new Error("category query failed");
    prismaMocks.findMany.mockRejectedValue(error);

    await expect(categoriaService.listarCategorias()).rejects.toBe(error);
  });
});

describe("buscarCategoriaPorId", () => {
  it("returns an existing category by ID", async () => {
    prismaMocks.findUnique.mockResolvedValue(CATEGORIA);

    await expect(categoriaService.buscarCategoriaPorId(CATEGORIA_ID)).resolves.toBe(
      CATEGORIA,
    );

    expect(prismaMocks.findUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
    });
  });

  it("throws CategoriaNaoEncontradaError when the category does not exist", async () => {
    prismaMocks.findUnique.mockResolvedValue(null);

    await expect(
      categoriaService.buscarCategoriaPorId(CATEGORIA_ID),
    ).rejects.toBeInstanceOf(categoriaService.CategoriaNaoEncontradaError);

    expect(prismaMocks.findUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
    });
  });
});

describe("atualizarCategoria", () => {
  it("updates the name while preserving the slug", async () => {
    const nome = "Casas e apartamentos";
    const categoria = { ...CATEGORIA, nome };
    prismaMocks.transactionFindUnique.mockResolvedValue({ id: CATEGORIA_ID });
    prismaMocks.transactionFindFirst.mockResolvedValue(null);
    prismaMocks.transactionUpdate.mockResolvedValue(categoria);

    await expect(
      categoriaService.atualizarCategoria(CATEGORIA_ID, { nome }),
    ).resolves.toBe(categoria);

    expectSerializableTransactions(1);
    expect(prismaMocks.transactionFindUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      select: { id: true },
    });
    expect(prismaMocks.transactionFindFirst).toHaveBeenCalledWith({
      where: {
        nome: { equals: nome, mode: "insensitive" },
        id: { not: CATEGORIA_ID },
      },
      select: { id: true },
    });
    expect(prismaMocks.transactionUpdate).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      data: { nome },
    });
    expect(prismaMocks.transactionUpdate.mock.calls[0][0].data).not.toHaveProperty(
      "slug",
    );
  });

  it("throws CategoriaNaoEncontradaError when the category does not exist", async () => {
    prismaMocks.transactionFindUnique.mockResolvedValue(null);

    await expect(
      categoriaService.atualizarCategoria(CATEGORIA_ID, { nome: "Casas" }),
    ).rejects.toBeInstanceOf(categoriaService.CategoriaNaoEncontradaError);

    expect(prismaMocks.transactionFindUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      select: { id: true },
    });
    expect(prismaMocks.transactionFindFirst).not.toHaveBeenCalled();
    expect(prismaMocks.transactionUpdate).not.toHaveBeenCalled();
  });

  it("rejects a name used by another category", async () => {
    const nome = "CASAS";
    prismaMocks.transactionFindUnique.mockResolvedValue({ id: CATEGORIA_ID });
    prismaMocks.transactionFindFirst.mockResolvedValue({ id: "other-category" });

    await expect(
      categoriaService.atualizarCategoria(CATEGORIA_ID, { nome }),
    ).rejects.toBeInstanceOf(categoriaService.CategoriaNomeDuplicadoError);

    expect(prismaMocks.transactionFindFirst).toHaveBeenCalledWith({
      where: {
        nome: { equals: nome, mode: "insensitive" },
        id: { not: CATEGORIA_ID },
      },
      select: { id: true },
    });
    expect(prismaMocks.transactionUpdate).not.toHaveBeenCalled();
  });
});

describe("ativarCategoria e desativarCategoria", () => {
  it("activates an existing category", async () => {
    const categoriaAtiva = { ...CATEGORIA, ativa: true };
    prismaMocks.findUnique.mockResolvedValue({ ...CATEGORIA, ativa: false });
    prismaMocks.update.mockResolvedValue(categoriaAtiva);

    await expect(categoriaService.ativarCategoria(CATEGORIA_ID)).resolves.toBe(
      categoriaAtiva,
    );

    expect(prismaMocks.findUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
    });
    expect(prismaMocks.update).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      data: { ativa: true },
    });
  });

  it("deactivates an existing category", async () => {
    const categoriaInativa = { ...CATEGORIA, ativa: false };
    prismaMocks.findUnique.mockResolvedValue(CATEGORIA);
    prismaMocks.update.mockResolvedValue(categoriaInativa);

    await expect(categoriaService.desativarCategoria(CATEGORIA_ID)).resolves.toBe(
      categoriaInativa,
    );

    expect(prismaMocks.findUnique).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
    });
    expect(prismaMocks.update).toHaveBeenCalledWith({
      where: { id: CATEGORIA_ID },
      data: { ativa: false },
    });
  });

  it("does not activate a category that does not exist", async () => {
    prismaMocks.findUnique.mockResolvedValue(null);

    await expect(
      categoriaService.ativarCategoria(CATEGORIA_ID),
    ).rejects.toBeInstanceOf(categoriaService.CategoriaNaoEncontradaError);

    expect(prismaMocks.update).not.toHaveBeenCalled();
  });

  it("does not deactivate a category that does not exist", async () => {
    prismaMocks.findUnique.mockResolvedValue(null);

    await expect(
      categoriaService.desativarCategoria(CATEGORIA_ID),
    ).rejects.toBeInstanceOf(categoriaService.CategoriaNaoEncontradaError);

    expect(prismaMocks.update).not.toHaveBeenCalled();
  });
});
