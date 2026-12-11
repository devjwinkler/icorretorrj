import { FinalidadeImovel } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  propertyFindMany: vi.fn(),
  propertyCount: vi.fn(),
  propertyFindFirst: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    imovel: {
      findMany: prismaMocks.propertyFindMany,
      count: prismaMocks.propertyCount,
      findFirst: prismaMocks.propertyFindFirst,
    },
  },
}));

const {
  buscarImovelPublicoPorSlug,
  listarImoveisPublicos,
} = await import("./imovel.service.js");
const { ImovelNaoEncontradoError } = await import(
  "./imovel-publicacao.service.js"
);

beforeEach(() => {
  prismaMocks.propertyFindMany.mockReset();
  prismaMocks.propertyCount.mockReset();
  prismaMocks.propertyFindFirst.mockReset();
  prismaMocks.propertyFindMany.mockResolvedValue([]);
  prismaMocks.propertyCount.mockResolvedValue(0);
});

describe("listarImoveisPublicos", () => {
  it("always restricts the query to published properties and returns only visitor fields", async () => {
    prismaMocks.propertyFindMany.mockResolvedValue([
      {
        titulo: "Casa publicada",
        slug: "casa-publicada",
        finalidade: FinalidadeImovel.VENDA,
        precoTotal: "250000.00",
        entrada: "50000.00",
        categoria: { nome: "Casas", slug: "casas" },
        logradouro: "Rua das Flores",
        bairro: "Centro",
        cidade: "São Paulo",
        estado: "SP",
        quartos: 2,
        banheiros: 1,
        vagas: 1,
        areaPrivativa: "80.00",
        fotos: [
          {
            url: "https://images.example.com/casa.jpg",
            textoAlternativo: "Fachada da casa",
          },
        ],
      },
    ]);
    prismaMocks.propertyCount.mockResolvedValue(21);

    const resultado = await listarImoveisPublicos({
      pagina: 2,
      limite: 10,
      titulo: "casa",
      categoriaId: "550e8400-e29b-41d4-a716-446655440000",
      finalidade: FinalidadeImovel.VENDA,
      cidade: "São Paulo",
      estado: "SP",
    });

    const where = {
      publicado: true,
      titulo: { contains: "casa", mode: "insensitive" },
      categoriaId: "550e8400-e29b-41d4-a716-446655440000",
      finalidade: FinalidadeImovel.VENDA,
      cidade: "São Paulo",
      estado: "SP",
    };

    expect(prismaMocks.propertyFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        skip: 10,
        take: 10,
        orderBy: [{ publicadoEm: "desc" }, { id: "desc" }],
        select: expect.objectContaining({
          titulo: true,
          slug: true,
          logradouro: true,
          fotos: {
            where: { principal: true },
            orderBy: { ordem: "asc" },
            take: 1,
            select: { url: true, textoAlternativo: true },
          },
        }),
      }),
    );
    expect(prismaMocks.propertyCount).toHaveBeenCalledWith({ where });
    expect(resultado).toEqual({
      imoveis: [
        {
          titulo: "Casa publicada",
          slug: "casa-publicada",
          finalidade: FinalidadeImovel.VENDA,
          precoTotal: "250000.00",
          entrada: "50000.00",
          categoria: { nome: "Casas", slug: "casas" },
          logradouro: "Rua das Flores",
        bairro: "Centro",
          cidade: "São Paulo",
          estado: "SP",
          quartos: 2,
          banheiros: 1,
          vagas: 1,
          areaPrivativa: "80.00",
          fotoPrincipal: {
            url: "https://images.example.com/casa.jpg",
            textoAlternativo: "Fachada da casa",
          },
        },
      ],
      paginacao: {
        pagina: 2,
        limite: 10,
        total: 21,
        totalPaginas: 3,
      },
    });
    expect(prismaMocks.propertyFindMany.mock.calls[0][0].select).not.toHaveProperty("numero");
    expect(prismaMocks.propertyFindMany.mock.calls[0][0].select).not.toHaveProperty("complemento");
    expect(resultado.imoveis[0]).not.toHaveProperty("id");
    expect(resultado.imoveis[0]).not.toHaveProperty("publicado");
    expect(resultado.imoveis[0]).not.toHaveProperty("criadoPorId");
    expect(resultado.imoveis[0]?.fotoPrincipal).not.toHaveProperty("storageKey");
  });
});

describe("buscarImovelPublicoPorSlug", () => {
  it("queries only published properties and returns the complete display gallery", async () => {
    const imovel = {
      titulo: "Casa publicada",
      slug: "casa-publicada",
      descricao: "Descrição pública.",
      finalidade: FinalidadeImovel.VENDA,
      precoTotal: "250000.00",
      entrada: "50000.00",
      categoria: { nome: "Casas", slug: "casas" },
      bairro: "Centro",
      cidade: "São Paulo",
      estado: "SP",
      quartos: 2,
      banheiros: 1,
      vagas: 1,
      areaPrivativa: "80.00",
      fotos: [
        {
          url: "https://images.example.com/casa.jpg",
          textoAlternativo: "Fachada da casa",
          ordem: 0,
          principal: true,
        },
      ],
    };
    prismaMocks.propertyFindFirst.mockResolvedValue(imovel);

    await expect(buscarImovelPublicoPorSlug("casa-publicada")).resolves.toEqual(
      imovel,
    );

    expect(prismaMocks.propertyFindFirst).toHaveBeenCalledWith({
      where: { slug: "casa-publicada", publicado: true },
      select: {
        titulo: true,
        slug: true,
        descricao: true,
        finalidade: true,
        precoTotal: true,
        entrada: true,
        categoria: { select: { nome: true, slug: true } },
        bairro: true,
        cidade: true,
        estado: true,
        quartos: true,
        banheiros: true,
        vagas: true,
        areaPrivativa: true,
        fotos: {
          orderBy: { ordem: "asc" },
          select: {
            url: true,
            textoAlternativo: true,
            ordem: true,
            principal: true,
          },
        },
      },
    });
    expect(imovel).not.toHaveProperty("id");
    expect(imovel).not.toHaveProperty("publicado");
    expect(imovel).not.toHaveProperty("criadoPorId");
    expect(imovel.fotos[0]).not.toHaveProperty("storageKey");
    expect(imovel.fotos[0]).not.toHaveProperty("largura");
    expect(imovel.fotos[0]).not.toHaveProperty("altura");
  });

  it("treats unpublished and nonexistent properties as not found", async () => {
    prismaMocks.propertyFindFirst.mockResolvedValue(null);

    await expect(
      buscarImovelPublicoPorSlug("casa-nao-publicada"),
    ).rejects.toBeInstanceOf(ImovelNaoEncontradoError);

    expect(prismaMocks.propertyFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { slug: "casa-nao-publicada", publicado: true },
      }),
    );
  });
});
