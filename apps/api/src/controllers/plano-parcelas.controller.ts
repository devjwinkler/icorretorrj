import type { RequestHandler, ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { impressaoParcelaSchema, arquivoPdfSchema, criarPlanoSchema, pagamentoSchema, parcelaParams, planoParams } from "../schemas/plano-parcelas.schema.js";
import {
  buscarImpressao, salvarImpressao, alterarPagamento, buscarPlano, criarPlano, CronogramaInvalido,
  atualizarNomeArquivo, excluirPlano, listarImoveisParaPlano, listarPlanos,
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

export const renomearArquivo: RequestHandler = async (req, res) => {
  const { id } = planoParams.parse(req.params);
  const { nomeArquivoPdf } = arquivoPdfSchema.parse(req.body);
  res.json(await atualizarNomeArquivo(id, nomeArquivoPdf));
};

export const excluir: RequestHandler = async (req, res) => {
  const { id } = planoParams.parse(req.params);
  await excluirPlano(id);
  res.sendStatus(204);
};

export const tratarErro: ErrorRequestHandler = (erro, _req, res, next) => {
  if (erro instanceof ZodError) {
    const campo = erro.issues[0]?.path[0];
    const mensagens: Record<string, string> = {
      cpf: "Informe um CPF válido.",
      nomeArquivoPdf: "Informe um nome de arquivo válido, com até 120 caracteres.",
    };
    res.status(400).json({ message: mensagens[String(campo)] ?? "Confira os campos informados." });
  } else if (erro instanceof CronogramaInvalido) {
    res.status(400).json({ message: erro.message });
  } else if (erro instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2003"].includes(erro.code)) {
    res.status(404).json({ message: "O registro solicitado não está mais disponível." });
  } else {
    next(erro);
  }
};

export const consultarImpressao: RequestHandler = async (req, res) => {
  const { id, parcelaId } = parcelaParams.parse(req.params);
  res.json(await buscarImpressao(id, parcelaId));
};

export const gravarImpressao: RequestHandler = async (req, res) => {
  const { id, parcelaId } = parcelaParams.parse(req.params);
  res.json(await salvarImpressao(id, parcelaId, impressaoParcelaSchema.parse(req.body)));
};
