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

const identidadeVisualService = await import("./identidade-visual.service.js");

const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440000";
const IDENTIDADE_VISUAL = {
  primaryColor: "#10243B",
  secondaryColor: "#FFFFFF",
  highlightColor: "#C69A45",
};
const IDENTIDADE_VISUAL_ATUALIZADA = {
  primaryColor: "#183653",
  secondaryColor: "#F8FAFC",
  highlightColor: "#D4A64A",
};

beforeEach(() => {
  prismaMocks.findUnique.mockReset();
  prismaMocks.upsert.mockReset();
});

describe("buscarIdentidadeVisual", () => {
  it("returns default colors when no configuration exists", async () => {
    prismaMocks.findUnique.mockResolvedValue(null);

    await expect(
      identidadeVisualService.buscarIdentidadeVisual(),
    ).resolves.toEqual(IDENTIDADE_VISUAL);

    expect(prismaMocks.findUnique).toHaveBeenCalledWith({
      where: { chave: "identidade_visual" },
      select: { valor: true },
    });
  });

  it("returns and validates an existing configuration", async () => {
    prismaMocks.findUnique.mockResolvedValue({
      valor: {
        primaryColor: "#aabbcc",
        secondaryColor: "#FFFFFF",
        highlightColor: "#C69A45",
      },
    });

    await expect(
      identidadeVisualService.buscarIdentidadeVisual(),
    ).resolves.toEqual({
      primaryColor: "#AABBCC",
      secondaryColor: "#FFFFFF",
      highlightColor: "#C69A45",
    });
  });

  it("rejects stored configuration with invalid colors", async () => {
    prismaMocks.findUnique.mockResolvedValue({
      valor: {
        ...IDENTIDADE_VISUAL,
        primaryColor: "navy",
      },
    });

    await expect(
      identidadeVisualService.buscarIdentidadeVisual(),
    ).rejects.toBeInstanceOf(
      identidadeVisualService.IdentidadeVisualConfiguracaoInvalidaError,
    );
  });

  it("does not expose Prisma details when loading fails", async () => {
    prismaMocks.findUnique.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("sensitive database detail", {
        code: "P1000",
        clientVersion: "test",
      }),
    );

    await expect(
      identidadeVisualService.buscarIdentidadeVisual(),
    ).rejects.toMatchObject({
      name: "IdentidadeVisualPersistenciaError",
      message: "Não foi possível acessar a identidade visual. Tente novamente.",
    });
  });
});

describe("salvarIdentidadeVisual", () => {
  it("creates the configuration with its key and responsible administrator", async () => {
    prismaMocks.upsert.mockResolvedValue({ valor: IDENTIDADE_VISUAL });

    await expect(
      identidadeVisualService.salvarIdentidadeVisual(
        ADMIN_ID,
        IDENTIDADE_VISUAL,
      ),
    ).resolves.toEqual(IDENTIDADE_VISUAL);

    expect(prismaMocks.upsert).toHaveBeenCalledWith({
      where: { chave: "identidade_visual" },
      create: {
        chave: "identidade_visual",
        valor: IDENTIDADE_VISUAL,
        atualizadoPorId: ADMIN_ID,
      },
      update: {
        valor: IDENTIDADE_VISUAL,
        atualizadoPorId: ADMIN_ID,
      },
      select: { valor: true },
    });
  });

  it("updates the existing configuration without changing its key", async () => {
    prismaMocks.upsert.mockResolvedValue({
      valor: IDENTIDADE_VISUAL_ATUALIZADA,
    });

    await expect(
      identidadeVisualService.salvarIdentidadeVisual(
        ADMIN_ID,
        IDENTIDADE_VISUAL_ATUALIZADA,
      ),
    ).resolves.toEqual(IDENTIDADE_VISUAL_ATUALIZADA);

    expect(prismaMocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chave: "identidade_visual" },
        create: expect.objectContaining({ chave: "identidade_visual" }),
        update: {
          valor: IDENTIDADE_VISUAL_ATUALIZADA,
          atualizadoPorId: ADMIN_ID,
        },
      }),
    );
    expect(prismaMocks.upsert.mock.calls[0][0].update).not.toHaveProperty(
      "chave",
    );
  });

  it("rejects invalid colors before persisting", async () => {
    await expect(
      identidadeVisualService.salvarIdentidadeVisual(ADMIN_ID, {
        ...IDENTIDADE_VISUAL,
        highlightColor: "gold",
      }),
    ).rejects.toBeInstanceOf(ZodError);

    expect(prismaMocks.upsert).not.toHaveBeenCalled();
  });

  it("normalizes lowercase colors before persisting", async () => {
    prismaMocks.upsert.mockResolvedValue({
      valor: IDENTIDADE_VISUAL,
    });

    await identidadeVisualService.salvarIdentidadeVisual(ADMIN_ID, {
      ...IDENTIDADE_VISUAL,
      primaryColor: "#10243b",
    });

    expect(prismaMocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          valor: IDENTIDADE_VISUAL,
        }),
      }),
    );
  });

  it("does not expose Prisma details when saving fails", async () => {
    prismaMocks.upsert.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("sensitive database detail", {
        code: "P2003",
        clientVersion: "test",
      }),
    );

    await expect(
      identidadeVisualService.salvarIdentidadeVisual(
        ADMIN_ID,
        IDENTIDADE_VISUAL,
      ),
    ).rejects.toMatchObject({
      name: "IdentidadeVisualPersistenciaError",
      message: "Não foi possível acessar a identidade visual. Tente novamente.",
    });
  });
});
