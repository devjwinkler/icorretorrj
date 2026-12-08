import type { RequestHandler } from "express";

import { dadosImobiliariaSchema } from "../schemas/dados-imobiliaria.schema.js";
import {
  buscarEnderecoImobiliariaPublico,
  buscarDadosImobiliaria,
  salvarDadosImobiliaria,
} from "../services/dados-imobiliaria.service.js";

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INVALID_DATA_MESSAGE = "Dados da imobiliária inválidos.";
const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a operação nos dados da imobiliária. Tente novamente.";

export const buscarDadosImobiliariaController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    const dadosImobiliaria = await buscarDadosImobiliaria();

    response.status(200).json({ dadosImobiliaria });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};

export const buscarEnderecoImobiliariaPublicoController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    response.status(200).json({ endereco: await buscarEnderecoImobiliariaPublico() });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};

export const salvarDadosImobiliariaController: RequestHandler = async (
  request,
  response,
) => {
  const authenticatedAdmin = request.authenticatedAdmin;

  if (!authenticatedAdmin) {
    response.status(401).json({ message: INVALID_SESSION_MESSAGE });
    return;
  }

  const parsedBody = dadosImobiliariaSchema.safeParse(request.body);

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_DATA_MESSAGE });
    return;
  }

  try {
    const dadosImobiliaria = await salvarDadosImobiliaria(
      authenticatedAdmin.id,
      parsedBody.data,
    );

    response.status(200).json({ dadosImobiliaria });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};
