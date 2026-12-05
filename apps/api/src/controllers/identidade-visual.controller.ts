import type { RequestHandler } from "express";

import { identidadeVisualSchema } from "../schemas/identidade-visual.schema.js";
import {
  buscarIdentidadeVisual,
  salvarIdentidadeVisual,
} from "../services/identidade-visual.service.js";

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INVALID_DATA_MESSAGE = "Dados da identidade visual inválidos.";
const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a operação de identidade visual. Tente novamente.";

export const buscarIdentidadeVisualController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    const identidadeVisual = await buscarIdentidadeVisual();

    response.status(200).json({ identidadeVisual });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};

export const salvarIdentidadeVisualController: RequestHandler = async (
  request,
  response,
) => {
  const authenticatedAdmin = request.authenticatedAdmin;

  if (!authenticatedAdmin) {
    response.status(401).json({ message: INVALID_SESSION_MESSAGE });
    return;
  }

  const parsedBody = identidadeVisualSchema.safeParse(request.body);

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_DATA_MESSAGE });
    return;
  }

  try {
    const identidadeVisual = await salvarIdentidadeVisual(
      authenticatedAdmin.id,
      parsedBody.data,
    );

    response.status(200).json({ identidadeVisual });
  } catch {
    response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
  }
};
