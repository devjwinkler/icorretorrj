import type { RequestHandler, ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { aluguelIdSchema, aluguelListaSchema, pessoaAluguelSchema, contratoAluguelSchema } from "../schemas/aluguel.schema.js";
import { mensalidadesListaSchema, pagamentoAluguelSchema, repasseAluguelSchema, reajusteAluguelSchema, encerrarAluguelSchema, feriadosAluguelSchema } from "../schemas/aluguel.schema.js";
import * as financeiro from "../services/aluguel-financeiro.service.js";
import * as service from "../services/aluguel.service.js";

export const listarProprietarios: RequestHandler = async (req, res) => {
  res.json(await service.listarProprietarios(aluguelListaSchema.parse(req.query)));
};
export const buscarProprietario: RequestHandler = async (req, res) => {
  res.json(await service.buscarProprietario(aluguelIdSchema.parse(req.params).id));
};
export const criarProprietario: RequestHandler = async (req, res) => {
  res.status(201).json(await service.criarProprietario(pessoaAluguelSchema.parse(req.body)));
};
export const editarProprietario: RequestHandler = async (req, res) => {
  res.json(await service.editarProprietario(aluguelIdSchema.parse(req.params).id, pessoaAluguelSchema.parse(req.body)));
};
export const listarInquilinos: RequestHandler = async (req, res) => {
  res.json(await service.listarInquilinos(aluguelListaSchema.parse(req.query)));
};
export const buscarInquilino: RequestHandler = async (req, res) => {
  res.json(await service.buscarInquilino(aluguelIdSchema.parse(req.params).id));
};
export const criarInquilino: RequestHandler = async (req, res) => {
  res.status(201).json(await service.criarInquilino(pessoaAluguelSchema.parse(req.body)));
};
export const editarInquilino: RequestHandler = async (req, res) => {
  res.json(await service.editarInquilino(aluguelIdSchema.parse(req.params).id, pessoaAluguelSchema.parse(req.body)));
};
export const listarContratos: RequestHandler = async (req, res) => {
  res.json(await service.listarContratos(aluguelListaSchema.parse(req.query)));
};
export const buscarContrato: RequestHandler = async (req, res) => {
  res.json(await service.buscarContrato(aluguelIdSchema.parse(req.params).id));
};
export const criarContrato: RequestHandler = async (req, res) => {
  res.status(201).json(await service.criarContrato(contratoAluguelSchema.parse(req.body)));
};
export const tratarErro: ErrorRequestHandler = (erro, _req, res, next) => {
  if (erro instanceof financeiro.AluguelConflitoError) {
    res.status(409).json({ message: erro.message });
  } else if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2034") {
    res.status(409).json({ message: "Operação concorrente. Atualize a tela e tente novamente." });
  } else if (erro instanceof ZodError) {
    res.status(400).json({ message: "Confira os campos informados.", campos: erro.issues.map(i => ({ campo: i.path.join("."), mensagem: i.message })) });
  } else if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
    res.status(409).json({ message: "Já existe um cadastro com esse CPF." });
  } else if (erro instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2003"].includes(erro.code)) {
    res.status(404).json({ message: "Registro solicitado não encontrado." });
  } else {
    next(erro);
  }
};

export const listarMensalidades: RequestHandler = async (req, res) => {
  res.json(await financeiro.listarMensalidades(mensalidadesListaSchema.parse(req.query)));
};
export const buscarMensalidade: RequestHandler = async (req, res) => {
  res.json(await financeiro.buscarMensalidade(aluguelIdSchema.parse(req.params).id));
};
export const registrarPagamento: RequestHandler = async (req, res) => {
  res.json(await financeiro.registrarPagamento(aluguelIdSchema.parse(req.params).id, pagamentoAluguelSchema.parse(req.body)));
};
export const reabrirPagamento: RequestHandler = async (req, res) => {
  res.json(await financeiro.reabrirPagamento(aluguelIdSchema.parse(req.params).id));
};
export const registrarRepasse: RequestHandler = async (req, res) => {
  res.json(await financeiro.registrarRepasse(aluguelIdSchema.parse(req.params).id, repasseAluguelSchema.parse(req.body).dataRepasse));
};
export const reabrirRepasse: RequestHandler = async (req, res) => {
  res.json(await financeiro.reabrirRepasse(aluguelIdSchema.parse(req.params).id));
};
export const atualizarFeriados: RequestHandler = async (req, res) => {
  res.json(await financeiro.atualizarFeriados(aluguelIdSchema.parse(req.params).id, feriadosAluguelSchema.parse(req.body).feriados));
};
export const reajustarContrato: RequestHandler = async (req, res) => {
  res.json(await financeiro.reajustarContrato(aluguelIdSchema.parse(req.params).id, reajusteAluguelSchema.parse(req.body)));
};
export const encerrarContrato: RequestHandler = async (req, res) => {
  res.json(await financeiro.encerrarContrato(aluguelIdSchema.parse(req.params).id, encerrarAluguelSchema.parse(req.body).termino));
};
