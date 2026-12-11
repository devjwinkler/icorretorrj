import { prisma } from "../lib/prisma.js";
import type { RequestHandler } from "express";
import { atualizarCorretorSchema, corretorIdSchema, salvarCorretorSchema } from "../schemas/corretor.schema.js";
import { atualizarCorretor, CorretorNaoEncontradoError, criarCorretor, listarCorretores } from "../services/corretor.service.js";

export const listarCorretoresController: RequestHandler = async (request, response) => {
  try { const id=request.authenticatedAdmin?.corretorId; response.json({ corretores: id ? await prisma.corretor.findMany({where:{id},select:{id:true,nome:true,ativo:true,whatsapp:true,criadoEm:true,atualizadoEm:true}}) : await listarCorretores() }); }
  catch { response.status(500).json({ message: "Não foi possível listar os corretores." }); }
};

export const criarCorretorController: RequestHandler = async (request, response) => {
  const dados = salvarCorretorSchema.safeParse(request.body);
  if (!dados.success) { response.status(400).json({ message: dados.error.issues[0]?.message ?? "Dados do corretor inválidos." }); return; }
  try { response.status(201).json({ corretor: await criarCorretor(dados.data) }); }
  catch { response.status(500).json({ message: "Não foi possível cadastrar o corretor." }); }
};

export const atualizarCorretorController: RequestHandler = async (request, response) => {
  const id = corretorIdSchema.safeParse(request.params.id);
  const dados = atualizarCorretorSchema.safeParse(request.body);
  if (!id.success || !dados.success) { response.status(400).json({ message: "Confira os dados do corretor." }); return; }
  try { response.json({ corretor: await atualizarCorretor(id.data, dados.data) }); }
  catch (error) {
    if (error instanceof CorretorNaoEncontradoError) { response.status(404).json({ message: error.message }); return; }
    response.status(500).json({ message: "Não foi possível atualizar o corretor." });
  }
};
