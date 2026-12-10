import { Prisma } from "@prisma/client";

import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { buscarDadosImobiliaria } from "./dados-imobiliaria.service.js";
import { ImovelNaoEncontradoError } from "./imovel-publicacao.service.js";

function whatsappInternacional(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  let numero = digitos;
  if (digitos.startsWith("00")) {
    numero = digitos.slice(2);
  } else if (!valor.trimStart().startsWith("+") && /^\d{10,11}$/.test(digitos)) {
    numero = "55" + digitos;
  }
  if (!/^[1-9]\d{7,14}$/.test(numero)) throw new Error("WhatsApp institucional inválido.");
  return numero;
}

interface CursorRodizio {
  ultimoCorretorId: string | null;
  ultimoCorretorCriadoEm: Date | null;
}

async function escolherDestino(tx: Prisma.TransactionClient) {
  const [cursor] = await tx.$queryRaw<CursorRodizio[]>(Prisma.sql`
    SELECT ultimo_corretor_id::text AS "ultimoCorretorId",
           ultimo_corretor_criado_em AS "ultimoCorretorCriadoEm"
    FROM estado_rodizio WHERE id = 1 FOR UPDATE
  `);
  if (!cursor) throw new Error("Estado do rodízio indisponível.");

  const corretores = await tx.corretor.findMany({
    where: { ativo: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { id: true, nome: true, whatsapp: true, criadoEm: true },
  });
  const { ultimoCorretorCriadoEm, ultimoCorretorId } = cursor;
  const proximo = ultimoCorretorCriadoEm && ultimoCorretorId
    ? corretores.find(({ criadoEm, id }) => criadoEm > ultimoCorretorCriadoEm ||
        (criadoEm.getTime() === ultimoCorretorCriadoEm.getTime() && id > ultimoCorretorId))
    : undefined;
  const corretor = proximo ?? corretores[0];
  if (corretor) {
    await tx.estadoRodizio.update({
      where: { id: 1 },
      data: { ultimoCorretorId: corretor.id, ultimoCorretorCriadoEm: corretor.criadoEm },
    });
    return {
      tipoDestino: "CORRETOR" as const, corretorId: corretor.id,
      nomeDestino: corretor.nome, whatsappDestino: corretor.whatsapp,
    };
  }

  const institucional = await buscarDadosImobiliaria();
  return {
    tipoDestino: "INSTITUCIONAL" as const, corretorId: null,
    nomeDestino: institucional.nome || "Imobiliária", whatsappDestino: whatsappInternacional(institucional.whatsapp),
  };
}

async function registrarContato(chaveIdempotencia: string, slug?: string) {
  const select = { linkWhatsapp: true, nomeDestino: true } as const;
  try {
    return await prisma.$transaction(async (tx) => {
      const existente = await tx.lead.findUnique({ where: { chaveIdempotencia }, select });
      if (existente?.linkWhatsapp && existente.nomeDestino) return { url: existente.linkWhatsapp, nomeDestino: existente.nomeDestino };

      const imovel = slug === undefined ? null : await tx.imovel.findFirst({
        where: { slug, publicado: true },
        select: {
          id: true, titulo: true, slug: true, finalidade: true, precoTotal: true,
          cidade: true, bairro: true, estado: true, categoria: { select: { nome: true } },
        },
      });
      if (slug !== undefined && !imovel) throw new ImovelNaoEncontradoError();

      await tx.chaveIdempotenciaLead.create({ data: { chave: chaveIdempotencia } });
      const destino = await escolherDestino(tx);
      const texto = imovel
        ? `Olá! Tenho interesse no imóvel ${imovel.titulo}: ${env.WEB_ORIGIN.replace(/\/$/, "")}/imoveis/${encodeURIComponent(imovel.slug)}`
        : "Olá! Gostaria de falar com um corretor.";
      const linkWhatsapp = `https://wa.me/${destino.whatsappDestino}?text=${encodeURIComponent(texto)}`;
      await tx.lead.create({
        data: {
          chaveIdempotencia, ...destino, responsavelId: destino.corretorId, linkWhatsapp, imovelId: imovel?.id,
          imovelIdSnapshot: imovel?.id, tituloImovel: imovel?.titulo, slugImovel: imovel?.slug,
          categoriaImovel: imovel?.categoria.nome, cidadeImovel: imovel?.cidade, bairroImovel: imovel?.bairro,
          estadoImovel: imovel?.estado, precoImovel: imovel?.precoTotal, finalidadeImovel: imovel?.finalidade,
        },
      });
      return { url: linkWhatsapp, nomeDestino: destino.nomeDestino };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existente = await prisma.lead.findUnique({ where: { chaveIdempotencia }, select });
      if (existente?.linkWhatsapp && existente.nomeDestino) return { url: existente.linkWhatsapp, nomeDestino: existente.nomeDestino };
    }
    throw error;
  }
}

export function registrarLeadDeContato(slug: string, chaveIdempotencia: string) {
  return registrarContato(chaveIdempotencia, slug);
}

export function registrarLeadDeContatoGeral(chaveIdempotencia: string) {
  return registrarContato(chaveIdempotencia);
}
