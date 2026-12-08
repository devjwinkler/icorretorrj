import type { RequestHandler, ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { criarPlanoSchema, pagamentoSchema, parcelaParams, planoParams } from "../schemas/plano-parcelas.schema.js";
import {
  alterarPagamento, buscarPlano, criarPlano, CronogramaInvalido,
  listarImoveisParaPlano, listarPlanos,
} from "../services/plano-parcelas.service.js";

export const listar: RequestHandler = async (_req, res) => {
  res.json({ planos: await listarPlanos() });
};

export const listarImoveis: RequestHandler = async (_req, res) => {
  res.json({ imoveis: await listarImoveisParaPlano() });
};

export const criar: RequestHandler = async (req, res) => {
  const plano = await criarPlano(criarPlanoSchema.parse(req.body));
  res.status(201).json({ plano });
};

export const detalhar: RequestHandler = async (req, res) => {
  const { id } = planoParams.parse(req.params);
  res.json({ plano: await buscarPlano(id) });
};

export const atualizar: RequestHandler = async (req, res) => {
  const { id, parcelaId } = parcelaParams.parse(req.params);
  const { paga } = pagamentoSchema.parse(req.body);
  res.json({ parcela: await alterarPagamento(id, parcelaId, paga) });
};

export const tratarErro: ErrorRequestHandler = (erro, _req, res, next) => {
  if (erro instanceof ZodError || erro instanceof CronogramaInvalido) {
    res.status(400).json({ message: erro instanceof ZodError ? "Confira os campos informados." : erro.message });
  } else if (erro instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2003"].includes(erro.code)) {
    res.status(404).json({ message: "O registro solicitado não está mais disponível." });
  } else {
    next(erro);
  }
};
