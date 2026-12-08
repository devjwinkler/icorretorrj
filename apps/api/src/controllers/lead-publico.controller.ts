import type { RequestHandler } from "express";
import { z } from "zod";
import {
  registrarLeadDeContato,
  registrarLeadDeContatoGeral,
} from "../services/lead.service.js";
import { ImovelNaoEncontradoError } from "../services/imovel-publicacao.service.js";

const bodySchema = z.object({ chaveIdempotencia: z.string().uuid() }).strict();
const slugSchema = z.string().trim().min(1).max(200);

export const registrarContatoPublicoController: RequestHandler = async (request, response) => {
  const slug = slugSchema.safeParse(request.params.slug);
  const body = bodySchema.safeParse(request.body);
  if (!slug.success || !body.success) { response.status(400).json({ message: "Não foi possível iniciar o contato." }); return; }
  try { response.json(await registrarLeadDeContato(slug.data, body.data.chaveIdempotencia)); }
  catch (error) {
    if (error instanceof ImovelNaoEncontradoError) { response.status(404).json({ message: "Este imóvel não está disponível." }); return; }
    response.status(500).json({ message: "Não foi possível direcionar seu contato. Tente novamente." });
  }
};

export const registrarContatoGeralPublicoController: RequestHandler = async (request, response) => {
  const body = bodySchema.safeParse(request.body);
  if (!body.success) {
    response.status(400).json({ message: "Não foi possível iniciar o contato." });
    return;
  }
  try {
    response.status(200).json(await registrarLeadDeContatoGeral(body.data.chaveIdempotencia));
  } catch {
    response.status(500).json({ message: "Não foi possível direcionar seu contato. Tente novamente." });
  }
};
