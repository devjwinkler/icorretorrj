import type { RequestHandler } from "express";

import {
  atualizarCategoriaSchema,
  categoriaIdSchema,
  criarCategoriaSchema,
  listarCategoriasSchema,
} from "../schemas/categoria.schema.js";
import {
  CategoriaConflitoError,
  CategoriaNaoEncontradaError,
  CategoriaNomeDuplicadoError,
  ativarCategoria,
  atualizarCategoria,
  buscarCategoriaPorId,
  criarCategoria,
  desativarCategoria,
  listarCategorias,
} from "../services/categoria.service.js";

const INVALID_CATEGORY_DATA_MESSAGE = "Dados da categoria inválidos.";
const INVALID_CATEGORY_ID_MESSAGE = "Categoria inválida.";
const INVALID_CATEGORY_FILTER_MESSAGE = "Filtros de categorias inválidos.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível concluir a operação na categoria. Tente novamente.";

function responderErroDaCategoria(
  error: unknown,
  response: Parameters<RequestHandler>[1],
): void {
  if (error instanceof CategoriaNaoEncontradaError) {
    response.status(404).json({ message: error.message });
    return;
  }

  if (error instanceof CategoriaNomeDuplicadoError || error instanceof CategoriaConflitoError) {
    response.status(409).json({ message: error.message });
    return;
  }

  response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
}

function obterCategoriaId(request: Parameters<RequestHandler>[0]): string | undefined {
  const parsedId = categoriaIdSchema.safeParse(request.params.id);

  return parsedId.success ? parsedId.data : undefined;
}

export const criarCategoriaController: RequestHandler = async (request, response) => {
  const parsedBody = criarCategoriaSchema.safeParse(request.body);

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_CATEGORY_DATA_MESSAGE });
    return;
  }

  try {
    const categoria = await criarCategoria(parsedBody.data);

    response.status(201).json({ categoria });
  } catch (error) {
    responderErroDaCategoria(error, response);
  }
};

export const listarCategoriasController: RequestHandler = async (request, response) => {
  const parsedQuery = listarCategoriasSchema.safeParse(request.query);

  if (!parsedQuery.success) {
    response.status(400).json({ message: INVALID_CATEGORY_FILTER_MESSAGE });
    return;
  }

  try {
    const categorias = await listarCategorias(parsedQuery.data);

    response.status(200).json({ categorias });
  } catch (error) {
    responderErroDaCategoria(error, response);
  }
};

export const buscarCategoriaController: RequestHandler = async (request, response) => {
  const categoriaId = obterCategoriaId(request);

  if (!categoriaId) {
    response.status(400).json({ message: INVALID_CATEGORY_ID_MESSAGE });
    return;
  }

  try {
    const categoria = await buscarCategoriaPorId(categoriaId);

    response.status(200).json({ categoria });
  } catch (error) {
    responderErroDaCategoria(error, response);
  }
};

export const atualizarCategoriaController: RequestHandler = async (request, response) => {
  const categoriaId = obterCategoriaId(request);
  const parsedBody = atualizarCategoriaSchema.safeParse(request.body);

  if (!categoriaId) {
    response.status(400).json({ message: INVALID_CATEGORY_ID_MESSAGE });
    return;
  }

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_CATEGORY_DATA_MESSAGE });
    return;
  }

  try {
    const categoria = await atualizarCategoria(categoriaId, parsedBody.data);

    response.status(200).json({ categoria });
  } catch (error) {
    responderErroDaCategoria(error, response);
  }
};

export const ativarCategoriaController: RequestHandler = async (request, response) => {
  const categoriaId = obterCategoriaId(request);

  if (!categoriaId) {
    response.status(400).json({ message: INVALID_CATEGORY_ID_MESSAGE });
    return;
  }

  try {
    const categoria = await ativarCategoria(categoriaId);

    response.status(200).json({ categoria });
  } catch (error) {
    responderErroDaCategoria(error, response);
  }
};

export const desativarCategoriaController: RequestHandler = async (request, response) => {
  const categoriaId = obterCategoriaId(request);

  if (!categoriaId) {
    response.status(400).json({ message: INVALID_CATEGORY_ID_MESSAGE });
    return;
  }

  try {
    const categoria = await desativarCategoria(categoriaId);

    response.status(200).json({ categoria });
  } catch (error) {
    responderErroDaCategoria(error, response);
  }
};
