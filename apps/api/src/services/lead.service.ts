import { Prisma } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { buscarDadosImobiliaria } from "./dados-imobiliaria.service.js";
import { ImovelNaoEncontradoError } from "./imovel-publicacao.service.js";

function montarLink(whatsapp: string, titulo: string, url: string): string {
  const texto = `Olá! Tenho interesse no imóvel ${titulo}: ${url}`;
  return `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`;
}

export async function registrarLeadDeContato(slug: string, chaveIdempotencia: string) {
  try {
    return await prisma.$transaction(async (tx) => {
    const existente = await tx.lead.findUnique({ where: { chaveIdempotencia } });
    if (existente) return { url: existente.linkWhatsapp, nomeDestino: existente.nomeDestino };

    const imovel = await tx.imovel.findFirst({
      where: { slug, publicado: true },
      select: { id: true, titulo: true, slug: true, finalidade: true, precoTotal: true, cidade: true, estado: true, categoria: { select: { nome: true } } },
    });
    if (!imovel) throw new ImovelNaoEncontradoError();

    await tx.chaveIdempotenciaLead.create({ data: { chave: chaveIdempotencia } });
    const [estado] = await tx.$queryRaw<Array<{ ultimoCorretorId: string | null }>>(Prisma.sql`
      SELECT ultimo_corretor_id::text AS "ultimoCorretorId"
      FROM estado_rodizio WHERE id = 1 FOR UPDATE
    `);
    if (!estado) throw new Error("Estado do rodízio indisponível.");
    const corretores = await tx.corretor.findMany({
      where: { ativo: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { id: true, nome: true, whatsapp: true, criadoEm: true },
    });

    let nomeDestino: string;
    let whatsappDestino: string;
    let corretorId: string | null = null;
    let tipoDestino: "CORRETOR" | "INSTITUCIONAL";
    if (corretores.length > 0) {
      const lastIndex = corretores.findIndex(({ id }) => id === estado.ultimoCorretorId);
      const escolhido = corretores[(lastIndex + 1) % corretores.length]!;
      nomeDestino = escolhido.nome;
      whatsappDestino = escolhido.whatsapp;
      corretorId = escolhido.id;
      tipoDestino = "CORRETOR";
      await tx.estadoRodizio.update({ where: { id: 1 }, data: { ultimoCorretorId: escolhido.id, ultimoCorretorCriadoEm: escolhido.criadoEm } });
    } else {
      const institucional = await buscarDadosImobiliaria();
      whatsappDestino = institucional.whatsapp.replace(/\D/g, "");
      if (!whatsappDestino) throw new Error("WhatsApp institucional não configurado.");
      nomeDestino = institucional.nome || "Imobiliária";
      tipoDestino = "INSTITUCIONAL";
    }

    const linkWhatsapp = montarLink(whatsappDestino, imovel.titulo, `${env.WEB_ORIGIN.replace(/\/$/, "")}/imoveis/${encodeURIComponent(imovel.slug)}`);
    await tx.lead.create({ data: {
      chaveIdempotencia, tipoDestino, corretorId, imovelId: imovel.id,
      nomeDestino, whatsappDestino, imovelIdSnapshot: imovel.id,
      tituloImovel: imovel.titulo, slugImovel: imovel.slug,
      categoriaImovel: imovel.categoria.nome, cidadeImovel: imovel.cidade,
      estadoImovel: imovel.estado, precoImovel: imovel.precoTotal,
      finalidadeImovel: imovel.finalidade, linkWhatsapp,
    } });
    return { url: linkWhatsapp, nomeDestino };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const lead = await prisma.lead.findUnique({ where: { chaveIdempotencia } });
      if (lead) return { url: lead.linkWhatsapp, nomeDestino: lead.nomeDestino };
    }
    throw error;
  }
}

export async function registrarLeadDeContatoGeral(chaveIdempotencia: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existente = await tx.lead.findUnique({ where: { chaveIdempotencia } });
      if (existente) return { url: existente.linkWhatsapp, nomeDestino: existente.nomeDestino };

      await tx.chaveIdempotenciaLead.create({ data: { chave: chaveIdempotencia } });
      const [estado] = await tx.$queryRaw<Array<{ ultimoCorretorId: string | null }>>(Prisma.sql`
        SELECT ultimo_corretor_id::text AS "ultimoCorretorId"
        FROM estado_rodizio WHERE id = 1 FOR UPDATE
      `);
      if (!estado) throw new Error("Estado do rodízio indisponível.");

      const corretores = await tx.corretor.findMany({
        where: { ativo: true },
        orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
        select: { id: true, nome: true, whatsapp: true, criadoEm: true },
      });

      let nomeDestino: string;
      let whatsappDestino: string;
      let corretorId: string | null = null;
      let tipoDestino: "CORRETOR" | "INSTITUCIONAL";
      if (corretores.length > 0) {
        const lastIndex = corretores.findIndex(({ id }) => id === estado.ultimoCorretorId);
        const escolhido = corretores[(lastIndex + 1) % corretores.length]!;
        nomeDestino = escolhido.nome;
        whatsappDestino = escolhido.whatsapp;
        corretorId = escolhido.id;
        tipoDestino = "CORRETOR";
        await tx.estadoRodizio.update({
          where: { id: 1 },
          data: {
            ultimoCorretorId: escolhido.id,
            ultimoCorretorCriadoEm: escolhido.criadoEm,
          },
        });
      } else {
        const institucional = await buscarDadosImobiliaria();
        whatsappDestino = institucional.whatsapp.replace(/\D/g, "");
        if (!whatsappDestino) throw new Error("WhatsApp institucional não configurado.");
        nomeDestino = institucional.nome || "Imobiliária";
        tipoDestino = "INSTITUCIONAL";
      }

      const mensagem = encodeURIComponent("Olá! Gostaria de falar com um corretor.");
      const linkWhatsapp = `https://wa.me/${whatsappDestino.replace(/\D/g, "")}?text=${mensagem}`;
      await tx.lead.create({
        data: {
          chaveIdempotencia,
          tipoDestino,
          corretorId,
          imovelId: null,
          nomeDestino,
          whatsappDestino,
          imovelIdSnapshot: null,
          tituloImovel: null,
          slugImovel: null,
          categoriaImovel: null,
          cidadeImovel: null,
          estadoImovel: null,
          precoImovel: null,
          finalidadeImovel: null,
          linkWhatsapp,
        },
      });
      return { url: linkWhatsapp, nomeDestino };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const lead = await prisma.lead.findUnique({ where: { chaveIdempotencia } });
      if (lead) return { url: lead.linkWhatsapp, nomeDestino: lead.nomeDestino };
    }
    throw error;
  }
}
