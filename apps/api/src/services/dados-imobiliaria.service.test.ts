import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    configuracao: {
      findUnique: prismaMocks.findUnique,
      upsert: prismaMocks.upsert,
    },
  },
}));

const dadosImobiliariaService = await import("./dados-imobiliaria.service.js");

const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const DADOS_VALIDOS = {
  nome: "Imobiliária Central",
  whatsapp: "+55 (11) 99999-8888",
};
const DADOS_COMPLETOS = {
  nome: "Imobiliária Central",
  telefone: "",
  whatsapp: "+55 (11) 99999-8888",
  email: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
};
beforeEach(() => {
  prismaMocks.findUnique.mockReset();
  prismaMocks.upsert.mockReset();
});

describe("buscarDadosImobiliaria", () => {
  it("returns an empty form structure when no configuration exists", async () => {
    prismaMocks.findUnique.mockResolvedValue(null);

    await expect(
      dadosImobiliariaService.buscarDadosImobiliaria(),
    ).resolves.toEqual({
      nome: "",
      telefone: "",
      whatsapp: "",
      email: "",
      cep: "",
      rua: "",
      numero: "",
      complemento: "",
      bairro: "",
      cidade: "",
      estado: "",
    });

    expect(prismaMocks.findUnique).toHaveBeenCalledWith({
      where: { chave: "dados_imobiliaria" },
      select: { valor: true },
    });
  });

  it("returns an existing configuration with all form fields", async () => {
    prismaMocks.findUnique.mockResolvedValue({ valor: DADOS_VALIDOS });

    await expect(
      dadosImobiliariaService.buscarDadosImobiliaria(),
    ).resolves.toEqual(DADOS_COMPLETOS);

    expect(prismaMocks.findUnique).toHaveBeenCalledTimes(1);
  });

  it("rejects a stored value that does not match the data contract", async () => {
    prismaMocks.findUnique.mockResolvedValue({
      valor: { nome: "Imobiliária sem WhatsApp" },
    });

    await expect(
      dadosImobiliariaService.buscarDadosImobiliaria(),
    ).rejects.toBeInstanceOf(
      dadosImobiliariaService.DadosImobiliariaConfiguracaoInvalidaError,
    );
  });

  it("does not expose Prisma details when a database query fails", async () => {
    prismaMocks.findUnique.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("sensitive database detail", {
        code: "P1000",
        clientVersion: "test",
      }),
    );

    await expect(
      dadosImobiliariaService.buscarDadosImobiliaria(),
    ).rejects.toMatchObject({
      name: "DadosImobiliariaPersistenciaError",
      message: "Não foi possível acessar os dados da imobiliária. Tente novamente.",
    });
  });
});

describe("salvarDadosImobiliaria", () => {
  it("creates the first record with the unique key and responsible administrator", async () => {
    prismaMocks.upsert.mockResolvedValue({ valor: DADOS_VALIDOS });

    await expect(
      dadosImobiliariaService.salvarDadosImobiliaria(ADMIN_ID, DADOS_VALIDOS),
    ).resolves.toEqual(DADOS_COMPLETOS);

    expect(prismaMocks.upsert).toHaveBeenCalledWith({
      where: { chave: "dados_imobiliaria" },
      create: {
        chave: "dados_imobiliaria",
        valor: DADOS_COMPLETOS,
        atualizadoPorId: ADMIN_ID,
      },
      update: {
        valor: DADOS_COMPLETOS,
        atualizadoPorId: ADMIN_ID,
      },
      select: { valor: true },
    });
  });

  it("updates an existing record without changing its unique key", async () => {
    const dadosAtualizados = {
      nome: "Imobiliária Nova",
      whatsapp: "+55 (21) 98888-7777",
      cidade: "Rio de Janeiro",
    };
    const valorAtualizado = {
      ...DADOS_COMPLETOS,
      nome: "Imobiliária Nova",
      whatsapp: "+55 (21) 98888-7777",
      cidade: "Rio de Janeiro",
    };
    prismaMocks.upsert.mockResolvedValue({ valor: dadosAtualizados });

    await expect(
      dadosImobiliariaService.salvarDadosImobiliaria(
        ADMIN_ID,
        dadosAtualizados,
      ),
    ).resolves.toEqual(valorAtualizado);

    expect(prismaMocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chave: "dados_imobiliaria" },
        create: expect.objectContaining({ chave: "dados_imobiliaria" }),
        update: {
          valor: valorAtualizado,
          atualizadoPorId: ADMIN_ID,
        },
      }),
    );
    expect(prismaMocks.upsert.mock.calls[0][0].update).not.toHaveProperty("chave");
  });

  it("rejects invalid data before accessing Prisma", async () => {
    await expect(
      dadosImobiliariaService.salvarDadosImobiliaria(ADMIN_ID, {
        nome: "Imobiliária Central",
        whatsapp: " ",
        email: "email-invalido",
      }),
    ).rejects.toBeInstanceOf(ZodError);

    expect(prismaMocks.upsert).not.toHaveBeenCalled();
  });

  it("does not expose Prisma details when saving fails", async () => {
    prismaMocks.upsert.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("sensitive database detail", {
        code: "P2003",
        clientVersion: "test",
      }),
    );

    await expect(
      dadosImobiliariaService.salvarDadosImobiliaria(ADMIN_ID, DADOS_VALIDOS),
    ).rejects.toMatchObject({
      name: "DadosImobiliariaPersistenciaError",
      message: "Não foi possível acessar os dados da imobiliária. Tente novamente.",
    });
  });
});
