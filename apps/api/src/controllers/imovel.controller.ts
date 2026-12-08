import type { RequestHandler } from "express";

import {
  atualizarImovelSchema,
  criarImovelSchema,
  imovelIdSchema,
  imovelSlugSchema,
  listarImoveisPublicosSchema,
  listarImoveisSchema,
} from "../schemas/imovel.schema.js";
import { ImovelImageValidationError } from "../lib/imovel-image.validation.js";
import { CategoriaNaoEncontradaError } from "../services/categoria.service.js";
import {
  StorageConfigurationError,
  StorageHttpError,
  StorageOperationError,
  StorageResponseError,
} from "../services/r2-storage.service.js";
import { ImovelNaoEncontradoError } from "../services/imovel-publicacao.service.js";
import {
  CategoriaImovelInativaError,
  DadosFinanceirosImovelInvalidosError,
  FinalidadeEntradaImovelInvalidaError,
  ImovelConflitoError,
  ImovelExclusaoConflitoError,
  ImovelFotosConflitoError,
  ImovelGaleriaInconsistenteError,
  ImovelGaleriaLimiteError,
  atualizarImovel,
  adicionarFotosImovel,
  buscarImovelPorId,
  criarImovel,
  excluirImovel,
  listarImoveis,
  listarImoveisPublicos,
  listarOpcoesFiltrosImoveis,
  buscarImovelPublicoPorSlug,
} from "../services/imovel.service.js";
import {
  consultarEstadoTarefasDeLimpeza,
  getImageCleanupStatus,
  processarTarefasDeLimpezaAgora,
} from "../services/image-cleanup.worker.js";

const INVALID_PROPERTY_DATA_MESSAGE = "Dados do imóvel inválidos.";
const INVALID_MULTIPART_MESSAGE = "Os dados multipart do imóvel são inválidos.";
const INVALID_PROPERTY_ID_MESSAGE = "Imóvel inválido.";
const INVALID_PROPERTY_FILTERS_MESSAGE = "Filtros de imóveis inválidos.";
const INVALID_PUBLIC_PROPERTY_FILTERS_MESSAGE = "Filtros de imóveis inválidos.";
const INVALID_PUBLIC_PROPERTY_SLUG_MESSAGE = "Imóvel não encontrado.";
const INVALID_FINANCIAL_DATA_MESSAGE = "Os dados financeiros do imóvel são inválidos.";
const UNAUTHENTICATED_MESSAGE = "Sessão inválida ou expirada.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível cadastrar o imóvel. Tente novamente.";
const STORAGE_ERROR_MESSAGE = "Não foi possível enviar as fotos do imóvel. Tente novamente.";
const LIST_INTERNAL_ERROR_MESSAGE = "Não foi possível listar os imóveis. Tente novamente.";
const DETAIL_INTERNAL_ERROR_MESSAGE = "Não foi possível consultar o imóvel. Tente novamente.";
const PUBLIC_LIST_INTERNAL_ERROR_MESSAGE =
  "Não foi possível listar os imóveis publicados. Tente novamente.";
const PUBLIC_DETAIL_INTERNAL_ERROR_MESSAGE =
  "Não foi possível consultar o imóvel publicado. Tente novamente.";
const UPDATE_INTERNAL_ERROR_MESSAGE = "Não foi possível atualizar o imóvel. Tente novamente.";
const DELETE_INTERNAL_ERROR_MESSAGE = "Não foi possível excluir o imóvel. Tente novamente.";
const DELETE_PENDING_MESSAGE =
  "O imóvel foi removido. A limpeza das imagens permanece pendente; o worker foi iniciado, mas isso não confirma que o processamento esteja saudável nem garante sua conclusão.";
const DELETE_WAITING_CONFIGURATION_MESSAGE =
  "O imóvel foi removido. A limpeza das imagens está pendente e aguarda a configuração do armazenamento.";
const DELETE_WAITING_WORKER_MESSAGE =
  "O imóvel foi removido. A limpeza das imagens está pendente; o worker não foi iniciado.";
const DELETE_TERMINAL_MESSAGE =
  "O imóvel foi removido, mas uma etapa adicional requer acompanhamento do suporte.";
const ADD_PHOTOS_INTERNAL_ERROR_MESSAGE =
  "Não foi possível adicionar fotos ao imóvel. Tente novamente.";

function responderErroDoCadastro(
  error: unknown,
  response: Parameters<RequestHandler>[1],
  method: string,
): void {
  if (error instanceof ImovelImageValidationError) {
    response
      .status(error.code === "too_large" ? 413 : 400)
      .json({ message: error.message });
    return;
  }

  if (
    error instanceof StorageConfigurationError ||
    error instanceof StorageHttpError ||
    error instanceof StorageOperationError ||
    error instanceof StorageResponseError
  ) {
    response.status(502).json({ message: STORAGE_ERROR_MESSAGE });
    return;
  }

  if (error instanceof CategoriaNaoEncontradaError) {
    response.status(404).json({ message: error.message });
    return;
  }

  if (error instanceof CategoriaImovelInativaError || error instanceof ImovelConflitoError) {
    response.status(409).json({ message: error.message });
    return;
  }

  if (error instanceof DadosFinanceirosImovelInvalidosError) {
    response.status(400).json({ message: INVALID_FINANCIAL_DATA_MESSAGE });
    return;
  }

  console.error("Erro inesperado ao cadastrar imóvel.", {
    method,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
}

export const criarImovelController: RequestHandler = async (request, response) => {
  const authenticatedAdmin = request.authenticatedAdmin;

  if (!authenticatedAdmin) {
    response.status(401).json({ message: UNAUTHENTICATED_MESSAGE });
    return;
  }

  const parsedBody = criarImovelSchema.safeParse(request.body);

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_PROPERTY_DATA_MESSAGE });
    return;
  }

  const imagens = request.imagensImovel;

  if (!imagens?.length) {
    response.status(400).json({ message: INVALID_MULTIPART_MESSAGE });
    return;
  }

  try {
    const imovel = await criarImovel(parsedBody.data, authenticatedAdmin.id, imagens);

    response.status(201).json({ imovel });
  } catch (error) {
    responderErroDoCadastro(error, response, request.method);
  }
};

export const adicionarFotosImovelController: RequestHandler = async (
  request,
  response,
) => {
  const parsedId = imovelIdSchema.safeParse(request.params.id);
  if (!parsedId.success) {
    response.status(400).json({ message: INVALID_PROPERTY_ID_MESSAGE });
    return;
  }

  const imagens = request.fotosImovelParaAdicionar;
  if (!imagens?.length) {
    response.status(400).json({ message: INVALID_MULTIPART_MESSAGE });
    return;
  }

  try {
    const fotos = await adicionarFotosImovel(parsedId.data, imagens);
    response.status(200).json({ fotos });
  } catch (error) {
    if (error instanceof ImovelImageValidationError) {
      response
        .status(
          error.code === "too_large" || error.code === "total_too_large"
            ? 413
            : 400,
        )
        .json({ message: error.message });
      return;
    }

    if (error instanceof ImovelNaoEncontradoError) {
      response.status(404).json({ message: error.message });
      return;
    }

    if (
      error instanceof ImovelGaleriaLimiteError ||
      error instanceof ImovelGaleriaInconsistenteError ||
      error instanceof ImovelFotosConflitoError
    ) {
      response.status(409).json({ message: error.message });
      return;
    }

    if (
      error instanceof StorageConfigurationError ||
      error instanceof StorageHttpError ||
      error instanceof StorageOperationError ||
      error instanceof StorageResponseError
    ) {
      response.status(502).json({ message: STORAGE_ERROR_MESSAGE });
      return;
    }

    response.status(500).json({ message: ADD_PHOTOS_INTERNAL_ERROR_MESSAGE });
  }
};

export const listarImoveisController: RequestHandler = async (request, response) => {
  const parsedQuery = listarImoveisSchema.safeParse(request.query);

  if (!parsedQuery.success) {
    response.status(400).json({ message: INVALID_PROPERTY_FILTERS_MESSAGE });
    return;
  }

  try {
    const resultado = await listarImoveis(parsedQuery.data);

    response.status(200).json(resultado);
  } catch {
    response.status(500).json({ message: LIST_INTERNAL_ERROR_MESSAGE });
  }
};

export const listarImoveisPublicosController: RequestHandler = async (
  request,
  response,
) => {
  const parsedQuery = listarImoveisPublicosSchema.safeParse(request.query);

  if (!parsedQuery.success) {
    response
      .status(400)
      .json({ message: INVALID_PUBLIC_PROPERTY_FILTERS_MESSAGE });
    return;
  }

  try {
    const resultado = await listarImoveisPublicos(parsedQuery.data);
    response.status(200).json(resultado);
  } catch {
    response.status(500).json({ message: PUBLIC_LIST_INTERNAL_ERROR_MESSAGE });
  }
};

export const listarOpcoesFiltrosImoveisController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    const opcoes = await listarOpcoesFiltrosImoveis(false);
    response.status(200).json(opcoes);
  } catch {
    response.status(500).json({ message: LIST_INTERNAL_ERROR_MESSAGE });
  }
};

export const listarOpcoesFiltrosImoveisPublicosController: RequestHandler = async (
  _request,
  response,
) => {
  try {
    const opcoes = await listarOpcoesFiltrosImoveis(true);
    response.status(200).json(opcoes);
  } catch {
    response.status(500).json({ message: PUBLIC_LIST_INTERNAL_ERROR_MESSAGE });
  }
};

export const buscarImovelPublicoPorSlugController: RequestHandler = async (
  request,
  response,
) => {
  const parsedSlug = imovelSlugSchema.safeParse(request.params.slug);

  if (!parsedSlug.success) {
    response.status(404).json({ message: INVALID_PUBLIC_PROPERTY_SLUG_MESSAGE });
    return;
  }

  try {
    const imovel = await buscarImovelPublicoPorSlug(parsedSlug.data);
    response.status(200).json({ imovel });
  } catch (error) {
    if (error instanceof ImovelNaoEncontradoError) {
      response.status(404).json({ message: error.message });
      return;
    }

    response
      .status(500)
      .json({ message: PUBLIC_DETAIL_INTERNAL_ERROR_MESSAGE });
  }
};

export const buscarImovelPorIdController: RequestHandler = async (request, response) => {
  const parsedId = imovelIdSchema.safeParse(request.params.id);

  if (!parsedId.success) {
    response.status(400).json({ message: INVALID_PROPERTY_ID_MESSAGE });
    return;
  }

  try {
    const imovel = await buscarImovelPorId(parsedId.data);

    response.status(200).json({ imovel });
  } catch (error) {
    if (error instanceof ImovelNaoEncontradoError) {
      response.status(404).json({ message: error.message });
      return;
    }

    response.status(500).json({ message: DETAIL_INTERNAL_ERROR_MESSAGE });
  }
};

export const atualizarImovelController: RequestHandler = async (request, response) => {
  const parsedId = imovelIdSchema.safeParse(request.params.id);

  if (!parsedId.success) {
    response.status(400).json({ message: INVALID_PROPERTY_ID_MESSAGE });
    return;
  }

  const parsedBody = atualizarImovelSchema.safeParse(request.body);

  if (!parsedBody.success) {
    response.status(400).json({ message: INVALID_PROPERTY_DATA_MESSAGE });
    return;
  }

  try {
    const imovel = await atualizarImovel(parsedId.data, parsedBody.data);

    response.status(200).json({ imovel });
  } catch (error) {
    if (
      error instanceof ImovelNaoEncontradoError ||
      error instanceof CategoriaNaoEncontradaError
    ) {
      response.status(404).json({ message: error.message });
      return;
    }

    if (
      error instanceof CategoriaImovelInativaError ||
      error instanceof ImovelConflitoError
    ) {
      response.status(409).json({ message: error.message });
      return;
    }

    if (error instanceof DadosFinanceirosImovelInvalidosError) {
      response.status(400).json({ message: INVALID_FINANCIAL_DATA_MESSAGE });
      return;
    }

    if (error instanceof FinalidadeEntradaImovelInvalidaError) {
      response.status(400).json({ message: error.message });
      return;
    }

    response.status(500).json({ message: UPDATE_INTERNAL_ERROR_MESSAGE });
  }
};

export const excluirImovelController: RequestHandler = async (request, response) => {
  const parsedId = imovelIdSchema.safeParse(request.params.id);

  if (!parsedId.success) {
    response.status(400).json({ message: INVALID_PROPERTY_ID_MESSAGE });
    return;
  }

  try {
    const tarefaIds = await excluirImovel(parsedId.data);
    await processarTarefasDeLimpezaAgora(tarefaIds);
    const estadoLimpeza = await consultarEstadoTarefasDeLimpeza(tarefaIds);

    if (estadoLimpeza.pendentes > 0) {
      let message = DELETE_PENDING_MESSAGE;

      if (estadoLimpeza.terminais > 0) {
        message = DELETE_TERMINAL_MESSAGE;
      } else {
        const estadoWorker = getImageCleanupStatus();

        if (!estadoWorker.configured) {
          message = DELETE_WAITING_CONFIGURATION_MESSAGE;
        } else if (!estadoWorker.workerStarted) {
          message = DELETE_WAITING_WORKER_MESSAGE;
        }
      }

      response.status(202).json({ message });
      return;
    }

    response.status(204).end();
  } catch (error) {
    if (error instanceof ImovelNaoEncontradoError) {
      response.status(404).json({ message: error.message });
      return;
    }

    if (error instanceof ImovelExclusaoConflitoError) {
      response.status(409).json({ message: DELETE_INTERNAL_ERROR_MESSAGE });
      return;
    }

    response.status(500).json({ message: DELETE_INTERNAL_ERROR_MESSAGE });
  }
};
