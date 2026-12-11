import { request as httpRequest } from "node:http";
import { FinalidadeImovel } from "@prisma/client";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";
import { CategoriaNaoEncontradaError } from "../services/categoria.service.js";
import { StorageOperationError } from "../services/r2-storage.service.js";
import { ImovelNaoEncontradoError } from "../services/imovel-publicacao.service.js";
import {
  CategoriaImovelInativaError,
  DadosFinanceirosImovelInvalidosError,
  FinalidadeEntradaImovelInvalidaError,
  ImovelConflitoError,
  ImovelFotosConflitoError,
  ImovelGaleriaInconsistenteError,
  ImovelGaleriaLimiteError,
} from "../services/imovel.service.js";
import {
  MAX_IMOVEL_IMAGE_PIXELS,
  MAX_IMOVEL_IMAGE_REQUEST_SIZE,
  MAX_IMOVEL_IMAGE_SIZE,
  MAX_IMOVEL_IMAGES,
} from "../lib/imovel-image.validation.js";
import { app } from "../app.js";

const prismaMocks = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  sessionFindFirst: vi.fn(),
}));

const imovelServiceMocks = vi.hoisted(() => ({
  criarImovel: vi.fn(),
  adicionarFotosImovel: vi.fn(),
  listarImoveis: vi.fn(),
  listarImoveisPublicos: vi.fn(),
  buscarImovelPorId: vi.fn(),
  buscarImovelPublicoPorSlug: vi.fn(),
  atualizarImovel: vi.fn(),
  excluirImovel: vi.fn(),
}));

const cleanupWorkerMocks = vi.hoisted(() => ({
  processarTarefasDeLimpezaAgora: vi.fn(),
  consultarEstadoTarefasDeLimpeza: vi.fn(),
  getImageCleanupStatus: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    sessao: {
      findUnique: prismaMocks.sessionFindUnique,
      findFirst: prismaMocks.sessionFindFirst,
    },
  },
}));

vi.mock("../services/imovel.service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/imovel.service.js")>();

  return {
    ...actual,
    criarImovel: imovelServiceMocks.criarImovel,
    adicionarFotosImovel: imovelServiceMocks.adicionarFotosImovel,
    listarImoveis: imovelServiceMocks.listarImoveis,
    listarImoveisPublicos: imovelServiceMocks.listarImoveisPublicos,
    buscarImovelPorId: imovelServiceMocks.buscarImovelPorId,
    buscarImovelPublicoPorSlug: imovelServiceMocks.buscarImovelPublicoPorSlug,
    atualizarImovel: imovelServiceMocks.atualizarImovel,
    excluirImovel: imovelServiceMocks.excluirImovel,
  };
});

vi.mock("../services/image-cleanup.worker.js", () => ({
  processarTarefasDeLimpezaAgora: cleanupWorkerMocks.processarTarefasDeLimpezaAgora,
  consultarEstadoTarefasDeLimpeza: cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza,
  getImageCleanupStatus: cleanupWorkerMocks.getImageCleanupStatus,
}));

const IMOVEIS_PATH = "/admin/imoveis";
const IMOVEIS_PUBLICOS_PATH = "/imoveis";
const CATEGORIA_ID = "550e8400-e29b-41d4-a716-446655440000";
const ADMIN_ID = "660e8400-e29b-41d4-a716-446655440000";
const SESSION_ID = "session-id";
const SESSION_TOKEN = "imovel-routes-session-token";
const CSRF_TOKEN = "imovel-routes-csrf-token";
const SESSION_EXPIRATION = new Date("2099-01-01T00:00:00.000Z");
const SESSION_COOKIE = `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`;

const IMOVEL_BODY = {
  titulo: "  Imóvel para venda  ",
  descricao: "Imóvel de teste.",
  categoriaId: CATEGORIA_ID,
  finalidade: FinalidadeImovel.VENDA,
  precoTotal: "250000.00",
  entrada: "50000.00",
  cidade: "São Paulo",
  estado: "sp",
  quartos: 2,
  banheiros: 1,
  vagas: 1,
};

const IMAGE_SOURCE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="red"/></svg>',
);
let JPEG_IMAGE: Buffer;
let PNG_IMAGE: Buffer;

const IMOVEL = {
  id: "770e8400-e29b-41d4-a716-446655440000",
  ...IMOVEL_BODY,
  titulo: "Imóvel para venda",
  estado: "SP",
  slug: "imovel-para-venda",
  criadoPorId: ADMIN_ID,
  publicado: true,
  publicadoEm: "2026-01-02T03:04:05.000Z",
  fotos: [
    {
      id: "990e8400-e29b-41d4-a716-446655440000",
      url: "https://images.example.com/imoveis/property.jpg",
      textoAlternativo: null,
      ordem: 0,
      principal: true,
      largura: 1200,
      altura: 800,
      criadoEm: "2026-01-02T03:04:05.000Z",
    },
  ],
};

const IMOVEL_DETALHE = {
  id: IMOVEL.id,
  titulo: IMOVEL.titulo,
  slug: IMOVEL.slug,
  descricao: "Imóvel de teste.",
  finalidade: IMOVEL.finalidade,
  precoTotal: IMOVEL.precoTotal,
  entrada: null,
  categoria: {
    id: CATEGORIA_ID,
    nome: "Casas",
    slug: "casas",
    ativa: true,
  },
  cep: "01000-000",
  logradouro: "Rua das Flores",
  numero: "10",
  complemento: null,
  bairro: "Centro",
  cidade: "São Paulo",
  estado: "SP",
  quartos: 2,
  banheiros: 1,
  vagas: 1,
  areaPrivativa: "80.00",
  publicado: false,
  publicadoEm: null,
  fotos: [
    {
      id: "990e8400-e29b-41d4-a716-446655440000",
      url: "https://example.test/photo.jpg",
      textoAlternativo: "Fachada",
      ordem: 0,
      principal: true,
      largura: 1200,
      altura: 800,
      criadoEm: "2026-01-02T03:04:05.000Z",
    },
  ],
  criadoEm: "2026-01-02T03:04:05.000Z",
  atualizadoEm: "2026-01-03T03:04:05.000Z",
};

const INVALID_SESSION_MESSAGE = "Sessão inválida ou expirada.";
const INVALID_ORIGIN_MESSAGE = "Origem não permitida.";
const INVALID_CSRF_MESSAGE = "Token CSRF inválido.";
const INVALID_PROPERTY_DATA_MESSAGE = "Dados do imóvel inválidos.";
const CATEGORY_NOT_FOUND_MESSAGE = "Categoria não encontrada.";
const CATEGORY_INACTIVE_MESSAGE = "A categoria selecionada está inativa.";
const PROPERTY_CONFLICT_MESSAGE =
  "Não foi possível concluir o cadastro do imóvel. Tente novamente.";
const INTERNAL_ERROR_MESSAGE = "Não foi possível cadastrar o imóvel. Tente novamente.";
const INVALID_PROPERTY_ID_MESSAGE = "Imóvel inválido.";
const PROPERTY_NOT_FOUND_MESSAGE = "Imóvel não encontrado.";
const INVALID_FINANCIAL_DATA_MESSAGE = "Os dados financeiros do imóvel são inválidos.";
const INVALID_RENTAL_ENTRY_MESSAGE =
  "Imóveis para aluguel não podem possuir entrada.";
const UPDATE_INTERNAL_ERROR_MESSAGE =
  "Não foi possível atualizar o imóvel. Tente novamente.";
const DELETE_PENDING_MESSAGE =
  "O imóvel foi removido. A limpeza das imagens permanece pendente; o worker foi iniciado, mas isso não confirma que o processamento esteja saudável nem garante sua conclusão.";
const DELETE_WAITING_CONFIGURATION_MESSAGE =
  "O imóvel foi removido. A limpeza das imagens está pendente e aguarda a configuração do armazenamento.";
const DELETE_WAITING_WORKER_MESSAGE =
  "O imóvel foi removido. A limpeza das imagens está pendente; o worker não foi iniciado.";
const DELETE_TERMINAL_MESSAGE =
  "O imóvel foi removido, mas uma etapa adicional requer acompanhamento do suporte.";

function jpegWithDimensions(buffer: Buffer, width: number, height: number): Buffer {
  const imageWithUpdatedDimensions = Buffer.from(buffer);
  const startOfFrameMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  let offset = 2;

  while (offset + 9 < imageWithUpdatedDimensions.length) {
    if (imageWithUpdatedDimensions[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = imageWithUpdatedDimensions[offset + 1];

    if (marker === 0xda || marker === 0xd9) {
      break;
    }

    const segmentLength = imageWithUpdatedDimensions.readUInt16BE(offset + 2);

    if (startOfFrameMarkers.has(marker)) {
      imageWithUpdatedDimensions.writeUInt16BE(height, offset + 5);
      imageWithUpdatedDimensions.writeUInt16BE(width, offset + 7);
      return imageWithUpdatedDimensions;
    }

    if (segmentLength < 2) {
      break;
    }

    offset += segmentLength + 2;
  }

  throw new Error("Não foi possível encontrar as dimensões do JPEG de teste.");
}

function mockAuthenticatedSession() {
  prismaMocks.sessionFindUnique.mockResolvedValue({
    id: SESSION_ID,
    expiraEm: SESSION_EXPIRATION,
    revogadaEm: null,
    admin: {
      id: ADMIN_ID,
      ativo: true,
    },
  });
}

function mockValidCsrfSession() {
  prismaMocks.sessionFindFirst.mockResolvedValue({
    csrfTokenHash: hashToken(CSRF_TOKEN),
    expiraEm: SESSION_EXPIRATION,
    revogadaEm: null,
  });
}

function postWithSession(path: string) {
  return request(app).post(path).set("Cookie", SESSION_COOKIE);
}

function getWithSession(path: string) {
  return request(app).get(path).set("Cookie", SESSION_COOKIE);
}

function postWithValidCsrf(path: string) {
  return postWithSession(path)
    .set("Origin", env.WEB_ORIGIN)
    .set("x-csrf-token", CSRF_TOKEN);
}

function postMultipartProperty(body: object = IMOVEL_BODY) {
  const serializedProperty = JSON.stringify(body);

  if (serializedProperty === undefined) {
    throw new Error("Os dados de teste do imóvel devem ser serializáveis.");
  }

  return postWithValidCsrf(IMOVEIS_PATH)
    .field("imovel", serializedProperty)
    .field("fotoPrincipal", "0")
    .attach("fotos", JPEG_IMAGE, {
      filename: "fachada.jpg",
      contentType: "image/jpeg",
    });
}

function postPhotoAddition() {
  return postWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}/fotos`).attach(
    "fotos",
    JPEG_IMAGE,
    {
      filename: "nova-fachada.jpg",
      contentType: "image/jpeg",
    },
  );
}

function putWithSession(path: string) {
  return request(app).put(path).set("Cookie", SESSION_COOKIE);
}

function putWithValidCsrf(path: string) {
  return putWithSession(path)
    .set("Origin", env.WEB_ORIGIN)
    .set("x-csrf-token", CSRF_TOKEN);
}

function deleteWithSession(path: string) {
  return request(app).delete(path).set("Cookie", SESSION_COOKIE);
}

function deleteWithValidCsrf(path: string) {
  return deleteWithSession(path)
    .set("Origin", env.WEB_ORIGIN)
    .set("x-csrf-token", CSRF_TOKEN);
}

function expectNoImovelServiceCalls() {
  expect(imovelServiceMocks.criarImovel).not.toHaveBeenCalled();
  expect(imovelServiceMocks.adicionarFotosImovel).not.toHaveBeenCalled();
  expect(imovelServiceMocks.listarImoveis).not.toHaveBeenCalled();
  expect(imovelServiceMocks.listarImoveisPublicos).not.toHaveBeenCalled();
  expect(imovelServiceMocks.buscarImovelPorId).not.toHaveBeenCalled();
  expect(imovelServiceMocks.buscarImovelPublicoPorSlug).not.toHaveBeenCalled();
  expect(imovelServiceMocks.excluirImovel).not.toHaveBeenCalled();
}

beforeAll(async () => {
  [JPEG_IMAGE, PNG_IMAGE] = await Promise.all([
    sharp(IMAGE_SOURCE).jpeg().toBuffer(),
    sharp(IMAGE_SOURCE).png().toBuffer(),
  ]);
});

beforeEach(() => {
  prismaMocks.sessionFindUnique.mockReset();
  prismaMocks.sessionFindFirst.mockReset();
  imovelServiceMocks.criarImovel.mockReset();
  imovelServiceMocks.adicionarFotosImovel.mockReset();
  imovelServiceMocks.listarImoveis.mockReset();
  imovelServiceMocks.listarImoveisPublicos.mockReset();
  imovelServiceMocks.buscarImovelPorId.mockReset();
  imovelServiceMocks.buscarImovelPublicoPorSlug.mockReset();
  imovelServiceMocks.atualizarImovel.mockReset();
  imovelServiceMocks.excluirImovel.mockReset();
  cleanupWorkerMocks.processarTarefasDeLimpezaAgora.mockReset();
  cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza.mockReset();
  cleanupWorkerMocks.getImageCleanupStatus.mockReset();
  cleanupWorkerMocks.processarTarefasDeLimpezaAgora.mockResolvedValue(undefined);
  cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza.mockResolvedValue({
    pendentes: 0,
    terminais: 0,
  });
  cleanupWorkerMocks.getImageCleanupStatus.mockReturnValue({
    configured: true,
    workerStarted: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /imoveis", () => {
  it("lists public properties with pagination and supported filters without authentication", async () => {
    const resposta = {
      imoveis: [
        {
          titulo: "Casa publicada",
          slug: "casa-publicada",
          finalidade: FinalidadeImovel.VENDA,
          precoTotal: "250000.00",
          entrada: "50000.00",
          categoria: { nome: "Casas", slug: "casas" },
          bairro: "Centro",
          cidade: "São Paulo",
          estado: "SP",
          quartos: 2,
          banheiros: 1,
          vagas: 1,
          areaPrivativa: "80.00",
          fotoPrincipal: {
            url: "https://images.example.com/casa.jpg",
            textoAlternativo: "Fachada da casa",
          },
        },
      ],
      paginacao: {
        pagina: 2,
        limite: 5,
        total: 6,
        totalPaginas: 2,
      },
    };
    imovelServiceMocks.listarImoveisPublicos.mockResolvedValue(resposta);

    const response = await request(app).get(IMOVEIS_PUBLICOS_PATH).query({
      pagina: "2",
      limite: "5",
      titulo: " casa ",
      categoriaId: CATEGORIA_ID,
      finalidade: FinalidadeImovel.VENDA,
      cidade: "São Paulo",
      estado: "sp",
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(resposta);
    expect(imovelServiceMocks.listarImoveisPublicos).toHaveBeenCalledWith({
      pagina: 2,
      limite: 5,
      titulo: "casa",
      categoriaId: CATEGORIA_ID,
      finalidade: FinalidadeImovel.VENDA,
      cidade: "São Paulo",
      estado: "SP",
    });
    expect(prismaMocks.sessionFindUnique).not.toHaveBeenCalled();
  });

  it("rejects publication-status overrides and invalid pagination", async () => {
    const invalidFilterResponse = await request(app)
      .get(IMOVEIS_PUBLICOS_PATH)
      .query({ publicado: "false" });
    const invalidPageResponse = await request(app)
      .get(IMOVEIS_PUBLICOS_PATH)
      .query({ pagina: "0" });

    expect(invalidFilterResponse.status).toBe(400);
    expect(invalidPageResponse.status).toBe(400);
    expect(imovelServiceMocks.listarImoveisPublicos).not.toHaveBeenCalled();
  });

  it("does not expose public write operations", async () => {
    const unauthenticatedResponse = await request(app)
      .post(IMOVEIS_PUBLICOS_PATH)
      .send({ titulo: "Imóvel não autorizado" });

    mockAuthenticatedSession();
    const authenticatedResponse = await request(app)
      .post(IMOVEIS_PUBLICOS_PATH)
      .set("Cookie", SESSION_COOKIE)
      .send({ titulo: "Imóvel não autorizado" });

    expect(unauthenticatedResponse.status).toBe(404);
    expect(authenticatedResponse.status).toBe(404);
    expect(imovelServiceMocks.criarImovel).not.toHaveBeenCalled();
  });
});

describe("GET /imoveis/:slug", () => {
  it("returns public details without authentication", async () => {
    const imovel = {
      titulo: "Casa publicada",
      slug: "casa-publicada",
      descricao: "Descrição pública.",
      finalidade: FinalidadeImovel.VENDA,
      precoTotal: "250000.00",
      entrada: "50000.00",
      categoria: { nome: "Casas", slug: "casas" },
      bairro: "Centro",
      cidade: "São Paulo",
      estado: "SP",
      quartos: 2,
      banheiros: 1,
      vagas: 1,
      areaPrivativa: "80.00",
      fotos: [
        {
          url: "https://images.example.com/casa.jpg",
          textoAlternativo: "Fachada da casa",
          ordem: 0,
          principal: true,
        },
      ],
    };
    imovelServiceMocks.buscarImovelPublicoPorSlug.mockResolvedValue(imovel);

    const response = await request(app).get(
      `${IMOVEIS_PUBLICOS_PATH}/casa-publicada`,
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ imovel });
    expect(imovelServiceMocks.buscarImovelPublicoPorSlug).toHaveBeenCalledWith(
      "casa-publicada",
    );
    expect(prismaMocks.sessionFindUnique).not.toHaveBeenCalled();
  });

  it("returns 404 for unpublished or missing properties", async () => {
    imovelServiceMocks.buscarImovelPublicoPorSlug.mockRejectedValue(
      new ImovelNaoEncontradoError(),
    );

    const response = await request(app).get(
      `${IMOVEIS_PUBLICOS_PATH}/casa-nao-publicada`,
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: PROPERTY_NOT_FOUND_MESSAGE });
  });

  it("returns 404 for an invalid slug without querying the service", async () => {
    const response = await request(app).get(
      `${IMOVEIS_PUBLICOS_PATH}/slug%20invalido`,
    );

    expect(response.status).toBe(404);
    expect(imovelServiceMocks.buscarImovelPublicoPorSlug).not.toHaveBeenCalled();
  });
});

describe("GET /admin/imoveis", () => {
  it("lists properties with pagination and filters without requiring CSRF", async () => {
    const resposta = {
      imoveis: [
        {
          id: "770e8400-e29b-41d4-a716-446655440000",
          titulo: "Casa à vista",
          slug: "casa-a-vista",
          finalidade: FinalidadeImovel.VENDA,
          precoTotal: "250000.00",
          entrada: null,
          categoria: { id: CATEGORIA_ID, nome: "Casas", slug: "casas" },
          publicado: false,
          publicadoEm: null,
          criadoEm: "2026-01-02T03:04:05.000Z",
        },
      ],
      paginacao: {
        pagina: 2,
        limite: 5,
        total: 6,
        totalPaginas: 2,
      },
    };
    mockAuthenticatedSession();
    imovelServiceMocks.listarImoveis.mockResolvedValue(resposta);

    const response = await getWithSession(IMOVEIS_PATH).query({
      pagina: "2",
      limite: "5",
      titulo: "  casa  ",
      categoriaId: CATEGORIA_ID,
      finalidade: FinalidadeImovel.VENDA,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(resposta);
    expect(imovelServiceMocks.listarImoveis).toHaveBeenCalledWith({
      pagina: 2,
      limite: 5,
      titulo: "casa",
      categoriaId: CATEGORIA_ID,
      finalidade: FinalidadeImovel.VENDA,
    });
    expect(prismaMocks.sessionFindUnique).toHaveBeenCalledTimes(1);
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
  });

  it("returns an empty result from the service", async () => {
    mockAuthenticatedSession();
    imovelServiceMocks.listarImoveis.mockResolvedValue({
      imoveis: [],
      paginacao: {
        pagina: 1,
        limite: 20,
        total: 0,
        totalPaginas: 0,
      },
    });

    const response = await getWithSession(IMOVEIS_PATH);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      imoveis: [],
      paginacao: {
        pagina: 1,
        limite: 20,
        total: 0,
        totalPaginas: 0,
      },
    });
    expect(imovelServiceMocks.listarImoveis).toHaveBeenCalledWith({
      pagina: 1,
      limite: 20,
    });
  });

  it("returns 401 and does not list properties when unauthenticated", async () => {
    const response = await request(app).get(IMOVEIS_PATH);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("returns 400 for invalid query parameters without calling the service", async () => {
    mockAuthenticatedSession();

    const response = await getWithSession(IMOVEIS_PATH).query({
      pagina: "0",
      titulo: "casa",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "Filtros de imóveis inválidos." });
    expect(imovelServiceMocks.listarImoveis).not.toHaveBeenCalled();
  });
});

describe("GET /admin/imoveis/:id", () => {
  it("returns the complete property detail, including an unpublished property with null entry", async () => {
    mockAuthenticatedSession();
    imovelServiceMocks.buscarImovelPorId.mockResolvedValue(IMOVEL_DETALHE);

    const response = await getWithSession(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ imovel: IMOVEL_DETALHE });
    expect(imovelServiceMocks.buscarImovelPorId).toHaveBeenCalledWith(IMOVEL.id);
    expect(prismaMocks.sessionFindUnique).toHaveBeenCalledTimes(1);
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
  });

  it("returns 404 when the property does not exist", async () => {
    mockAuthenticatedSession();
    imovelServiceMocks.buscarImovelPorId.mockRejectedValue(
      new ImovelNaoEncontradoError(),
    );

    const response = await getWithSession(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: PROPERTY_NOT_FOUND_MESSAGE });
  });

  it("returns 400 for an invalid ID without querying the service", async () => {
    mockAuthenticatedSession();

    const response = await getWithSession(`${IMOVEIS_PATH}/nao-e-uuid`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_PROPERTY_ID_MESSAGE });
    expect(imovelServiceMocks.buscarImovelPorId).not.toHaveBeenCalled();
  });

  it("returns 401 and does not query the service when unauthenticated", async () => {
    const response = await request(app).get(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expectNoImovelServiceCalls();
  });
});

describe("POST /admin/imoveis", () => {
  it("creates a property using the authenticated administrator identity", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockResolvedValue(IMOVEL);

    const response = await postMultipartProperty();

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ imovel: IMOVEL });
    expect(prismaMocks.sessionFindUnique).toHaveBeenCalledTimes(1);
    expect(imovelServiceMocks.criarImovel).toHaveBeenCalledWith(
      expect.objectContaining({
        ...IMOVEL_BODY,
        titulo: "Imóvel para venda",
        estado: "SP",
      }),
      ADMIN_ID,
      [
        expect.objectContaining({
          ordem: 0,
          principal: true,
          mimetype: "image/jpeg",
          originalname: "fachada.jpg",
        }),
      ],
    );
  });

  it("accepts multipart data with ordered images and a selected principal image", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockResolvedValue(IMOVEL);

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "1")
      .attach("fotos", JPEG_IMAGE, {
        filename: "fachada.jpg",
        contentType: "image/jpeg",
      })
      .attach("fotos", PNG_IMAGE, {
        filename: "sala.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ imovel: IMOVEL });
    expect(imovelServiceMocks.criarImovel).toHaveBeenCalledWith(
      expect.objectContaining({
        ...IMOVEL_BODY,
        titulo: "Imóvel para venda",
        estado: "SP",
      }),
      ADMIN_ID,
      [
        expect.objectContaining({
          ordem: 0,
          principal: false,
          originalname: "fachada.jpg",
        }),
        expect.objectContaining({
          ordem: 1,
          principal: true,
          originalname: "sala.png",
        }),
      ],
    );
  });

  it("accepts up to 20 photos during property registration", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockResolvedValue(IMOVEL);

    let multipartRequest = postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", String(MAX_IMOVEL_IMAGES - 1));
    for (let index = 0; index < MAX_IMOVEL_IMAGES; index += 1) {
      multipartRequest = multipartRequest.attach("fotos", JPEG_IMAGE, {
        filename: `image-${index}.jpg`,
        contentType: "image/jpeg",
      });
    }

    const response = await multipartRequest;

    expect(response.status).toBe(201);
    expect(imovelServiceMocks.criarImovel).toHaveBeenCalledWith(
      expect.any(Object),
      ADMIN_ID,
      expect.arrayContaining([
        expect.objectContaining({ ordem: 0, principal: false }),
        expect.objectContaining({
          ordem: MAX_IMOVEL_IMAGES - 1,
          principal: true,
        }),
      ]),
    );
    expect(
      imovelServiceMocks.criarImovel.mock.calls[0]?.[2],
    ).toHaveLength(MAX_IMOVEL_IMAGES);
  });

  it("rejects JSON registration without photos", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(IMOVEIS_PATH).send(IMOVEL_BODY);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Os dados multipart do imóvel são inválidos.",
    });
    expectNoImovelServiceCalls();
  });

  it("rejects multipart files whose content does not match their declared MIME type", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0")
      .attach("fotos", JPEG_IMAGE, {
        filename: "spoofed.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "O conteúdo do arquivo não corresponde ao formato informado.",
    });
    expectNoImovelServiceCalls();
  });

  it("returns 400 for an image with a valid signature but corrupt data", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    const corruptedImage = Buffer.concat([
      PNG_IMAGE.subarray(0, 8),
      Buffer.from("corrupted image data"),
    ]);

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0")
      .attach("fotos", corruptedImage, {
        filename: "corrupted.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "O conteúdo do arquivo não corresponde ao formato informado.",
    });
    expectNoImovelServiceCalls();
  });

  it("returns 400 for an image above the 40-megapixel limit", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    const width = 8_000;
    const height = 5_001;
    const oversizedImage = jpegWithDimensions(JPEG_IMAGE, width, height);

    expect(width * height).toBeGreaterThan(MAX_IMOVEL_IMAGE_PIXELS);

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0")
      .attach("fotos", oversizedImage, {
        filename: "oversized-dimensions.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "O conteúdo do arquivo não corresponde ao formato informado.",
    });
    expectNoImovelServiceCalls();
  });

  it("returns 400 for a truncated image", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0")
      .attach("fotos", PNG_IMAGE.subarray(0, 20), {
        filename: "truncated.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "O conteúdo do arquivo não corresponde ao formato informado.",
    });
    expectNoImovelServiceCalls();
  });

  it("rejects multipart requests without a principal image index", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .attach("fotos", JPEG_IMAGE, {
        filename: "fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Os dados multipart do imóvel são inválidos.",
    });
    expectNoImovelServiceCalls();
  });

  it("rejects invalid JSON in the imovel multipart field", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", "{invalid json")
      .field("fotoPrincipal", "0")
      .attach("fotos", JPEG_IMAGE, {
        filename: "fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Os dados multipart do imóvel são inválidos.",
    });
    expectNoImovelServiceCalls();
  });

  it.each(["-1", "not-a-number", "1"])(
    "rejects the multipart principal image index %s",
    async (principalIndex) => {
      mockAuthenticatedSession();
      mockValidCsrfSession();

      const response = await postWithValidCsrf(IMOVEIS_PATH)
        .field("imovel", JSON.stringify(IMOVEL_BODY))
        .field("fotoPrincipal", principalIndex)
        .attach("fotos", JPEG_IMAGE, {
          filename: "fachada.jpg",
          contentType: "image/jpeg",
        });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        message: "Informe uma única foto principal válida.",
      });
      expectNoImovelServiceCalls();
    },
  );

  it("returns 413 when a multipart image exceeds 5 MB", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    const oversizedImage = Buffer.alloc(5 * 1024 * 1024 + 1);
    JPEG_IMAGE.copy(oversizedImage);

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0")
      .attach("fotos", oversizedImage, {
        filename: "large.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      message: "Cada imagem deve ter no máximo 5 MB.",
    });
    expectNoImovelServiceCalls();
  });

  it("returns 413 when the imovel text field exceeds 16 KB", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    const oversizedImovel = JSON.stringify({
      ...IMOVEL_BODY,
      descricao: "x".repeat(16 * 1024),
    });

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", oversizedImovel)
      .field("fotoPrincipal", "0");

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      message: "Cada campo de texto deve ter no máximo 16 KB.",
    });
    expectNoImovelServiceCalls();
  });

  it("rejects multipart requests with more than 20 images", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    let multipartRequest = postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0");

    for (let index = 0; index < MAX_IMOVEL_IMAGES + 1; index += 1) {
      multipartRequest = multipartRequest.attach("fotos", JPEG_IMAGE, {
        filename: `image-${index}.jpg`,
        contentType: "image/jpeg",
      });
    }

    const response = await multipartRequest;

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Os dados multipart do imóvel são inválidos.",
    });
    expectNoImovelServiceCalls();
  });

  it("rejects an image larger than 5 MB", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0")
      .attach("fotos", Buffer.alloc(MAX_IMOVEL_IMAGE_SIZE + 1), {
        filename: "oversized.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      message: "Cada imagem deve ter no máximo 5 MB.",
    });
    expectNoImovelServiceCalls();
  });

  it("rejects requests whose files exceed 40 MB in aggregate during streaming", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const imageChunk = Buffer.alloc(4_700_000);
    let multipartRequest = postWithValidCsrf(IMOVEIS_PATH)
      .field("imovel", JSON.stringify(IMOVEL_BODY))
      .field("fotoPrincipal", "0");
    for (let index = 0; index < 9; index += 1) {
      multipartRequest = multipartRequest.attach("fotos", imageChunk, {
        filename: `oversized-${index}.jpg`,
        contentType: "image/jpeg",
      });
    }

    const response = await multipartRequest;

    expect(9 * imageChunk.length).toBeGreaterThan(MAX_IMOVEL_IMAGE_REQUEST_SIZE);
    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      message: "O total das imagens deve ter no máximo 40 MB.",
    });
    expectNoImovelServiceCalls();
  });

  it("returns 401 and does not create a property when unauthenticated", async () => {
    const response = await request(app).post(IMOVEIS_PATH).send(IMOVEL_BODY);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(prismaMocks.sessionFindUnique).not.toHaveBeenCalled();
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectNoImovelServiceCalls();
  });

  it("returns 400 for an entry greater than the total price", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postMultipartProperty({
      ...IMOVEL_BODY,
      entrada: "250000.01",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_PROPERTY_DATA_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("rejects client-supplied internal fields", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postMultipartProperty({
      ...IMOVEL_BODY,
      criadoPorId: "880e8400-e29b-41d4-a716-446655440000",
      publicado: true,
      publicadoEm: "2026-01-01T00:00:00.000Z",
      slug: "forged-slug",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_PROPERTY_DATA_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("returns a sanitized 502 when image storage fails", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockRejectedValue(
      new StorageOperationError("upload"),
    );

    const response = await postMultipartProperty();

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      message: "Não foi possível enviar as fotos do imóvel. Tente novamente.",
    });
    expect(JSON.stringify(response.body)).not.toContain("StorageOperationError");
  });

  it("returns 404 when the category does not exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockRejectedValue(
      new CategoriaNaoEncontradaError(),
    );

    const response = await postMultipartProperty();

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: CATEGORY_NOT_FOUND_MESSAGE });
  });

  it("returns 409 when the category is inactive", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockRejectedValue(
      new CategoriaImovelInativaError(),
    );

    const response = await postMultipartProperty();

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: CATEGORY_INACTIVE_MESSAGE });
  });

  it("returns 409 for a repeated slug conflict", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.criarImovel.mockRejectedValue(new ImovelConflitoError());

    const response = await postMultipartProperty();

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: PROPERTY_CONFLICT_MESSAGE });
  });

  it("does not expose unexpected Prisma errors", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    const error = new Error("sensitive database detail");
    error.name = "PrismaClientKnownRequestError";
    error.stack = "Error: sensitive stack detail";
    imovelServiceMocks.criarImovel.mockRejectedValue(error);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await postMultipartProperty();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: INTERNAL_ERROR_MESSAGE });
    expect(JSON.stringify(response.body)).not.toContain("sensitive database detail");
    expect(JSON.stringify(response.body)).not.toContain("sensitive stack detail");
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Erro inesperado ao cadastrar imóvel.",
      { method: "POST", errorName: "PrismaClientKnownRequestError" },
    );
    const loggedContent = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(loggedContent).not.toContain("sensitive database detail");
    expect(loggedContent).not.toContain("sensitive stack detail");
  });

  it("returns 403 when a mutation has no CSRF token", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(IMOVEIS_PATH)
      .set("Origin", env.WEB_ORIGIN)
      .send(IMOVEL_BODY);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("returns 403 when a mutation has an invalid Origin", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(IMOVEIS_PATH)
      .set("Origin", "https://invalid.example")
      .set("x-csrf-token", CSRF_TOKEN)
      .send(IMOVEL_BODY);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_ORIGIN_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("checks authentication before processing multipart files", async () => {
    const response = await request(app)
      .post(IMOVEIS_PATH)
      .attach("fotos", JPEG_IMAGE, {
        filename: "fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("checks CSRF before processing multipart files", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(IMOVEIS_PATH)
      .set("Origin", env.WEB_ORIGIN)
      .attach("fotos", JPEG_IMAGE, {
        filename: "fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expect(prismaMocks.sessionFindFirst).not.toHaveBeenCalled();
    expectNoImovelServiceCalls();
  });
});

describe("POST /admin/imoveis/:id/fotos", () => {
  it("adds multiple photos and returns the updated gallery", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    const fotosAtualizadas = [
      ...IMOVEL.fotos,
      {
        id: "aa0e8400-e29b-41d4-a716-446655440001",
        url: "https://images.example.com/new-photo.png",
        textoAlternativo: null,
        ordem: 1,
        principal: false,
        largura: 1200,
        altura: 800,
        criadoEm: "2026-02-01T03:04:05.000Z",
      },
    ];
    imovelServiceMocks.adicionarFotosImovel.mockResolvedValue(fotosAtualizadas);

    const response = await postWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}/fotos`,
    )
      .attach("fotos", JPEG_IMAGE, {
        filename: "nova-fachada.jpg",
        contentType: "image/jpeg",
      })
      .attach("fotos", PNG_IMAGE, {
        filename: "novo-quintal.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ fotos: fotosAtualizadas });
    expect(imovelServiceMocks.adicionarFotosImovel).toHaveBeenCalledWith(
      IMOVEL.id,
      [
        expect.objectContaining({
          mimetype: "image/jpeg",
          originalname: "nova-fachada.jpg",
        }),
        expect.objectContaining({
          mimetype: "image/png",
          originalname: "novo-quintal.png",
        }),
      ],
    );
    expect(response.body.fotos[0]).toMatchObject({
      ordem: 0,
      principal: true,
    });
    expect(response.body.fotos[1]).toMatchObject({
      ordem: 1,
      principal: false,
    });
  });

  it("rejects text fields so clients cannot supply URLs or storage keys", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await postWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}/fotos`,
    )
      .field("storageKey", "imoveis/forged")
      .attach("fotos", JPEG_IMAGE, {
        filename: "nova-fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(400);
    expectNoImovelServiceCalls();
  });

  it("responds as soon as the aggregate streaming limit is crossed", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      throw new Error("Não foi possível iniciar o servidor HTTP de teste.");
    }

    try {
      const resultado = await new Promise<{
        status: number | undefined;
        body: string;
        requestFinished: boolean;
      }>((resolve, reject) => {
        const boundary = "gallery-stream-limit";
        const client = httpRequest({
          hostname: "127.0.0.1",
          port: address.port,
          path: `${IMOVEIS_PATH}/${IMOVEL.id}/fotos`,
          method: "POST",
          headers: {
            Cookie: SESSION_COOKIE,
            Origin: env.WEB_ORIGIN,
            "x-csrf-token": CSRF_TOKEN,
            "Content-Type": `multipart/form-data; boundary=${boundary}`,
          },
        });
        const timeout = setTimeout(() => {
          client.destroy();
          reject(new Error("A API não rejeitou o upload agregado a tempo."));
        }, 10_000);

        client.on("response", (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => {
            clearTimeout(timeout);
            resolve({
              status: response.statusCode,
              body: Buffer.concat(chunks).toString("utf8"),
              requestFinished: client.writableFinished,
            });
          });
        });
        client.on("error", (error) => {
          clearTimeout(timeout);
          reject(error);
        });

        const imageChunk = Buffer.alloc(4_700_000);
        for (let index = 0; index < 9; index += 1) {
          client.write(
            `--${boundary}\r\nContent-Disposition: form-data; name="fotos"; filename="image-${index}.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
          );
          client.write(imageChunk);
          if (index < 8) {
            client.write("\r\n");
          }
        }
      });

      expect(resultado.status).toBe(413);
      expect(JSON.parse(resultado.body)).toEqual({
        message: "O total das imagens deve ter no máximo 40 MB.",
      });
      expect(resultado.requestFinished).toBe(false);
      expectNoImovelServiceCalls();
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it("requires authentication before parsing uploaded photos", async () => {
    const response = await request(app)
      .post(`${IMOVEIS_PATH}/${IMOVEL.id}/fotos`)
      .attach("fotos", JPEG_IMAGE, {
        filename: "nova-fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("requires CSRF before parsing uploaded photos", async () => {
    mockAuthenticatedSession();

    const response = await postWithSession(
      `${IMOVEIS_PATH}/${IMOVEL.id}/fotos`,
    )
      .set("Origin", env.WEB_ORIGIN)
      .attach("fotos", JPEG_IMAGE, {
        filename: "nova-fachada.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expectNoImovelServiceCalls();
  });

  it("returns 404 for an unknown property", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.adicionarFotosImovel.mockRejectedValue(
      new ImovelNaoEncontradoError(),
    );

    const response = await postPhotoAddition();

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: PROPERTY_NOT_FOUND_MESSAGE });
  });

  it("returns 409 when adding photos would exceed the gallery limit", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.adicionarFotosImovel.mockRejectedValue(
      new ImovelGaleriaLimiteError(),
    );

    const response = await postPhotoAddition();

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      message: "A galeria do imóvel não pode ultrapassar 20 fotos.",
    });
  });

  it.each([
    [
      "inconsistent",
      new ImovelGaleriaInconsistenteError(),
      "A galeria atual do imóvel está inconsistente.",
    ],
    [
      "concurrent",
      new ImovelFotosConflitoError(),
      "Não foi possível atualizar a galeria do imóvel. Tente novamente.",
    ],
  ])("returns 409 for %s gallery conflicts", async (_case, error, message) => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.adicionarFotosImovel.mockRejectedValue(error);

    const response = await postPhotoAddition();

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message });
  });

  it("sanitizes unexpected database failures", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.adicionarFotosImovel.mockRejectedValue(
      new Error("sensitive database detail"),
    );

    const response = await postPhotoAddition();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      message: "Não foi possível adicionar fotos ao imóvel. Tente novamente.",
    });
    expect(JSON.stringify(response.body)).not.toContain("sensitive database detail");
  });
});

describe("PUT /admin/imoveis/:id", () => {
  it("updates a property partially and returns the updated detail", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockResolvedValue({
      ...IMOVEL_DETALHE,
      titulo: "Título atualizado",
    });

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ titulo: "  Título atualizado  " });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      imovel: { ...IMOVEL_DETALHE, titulo: "Título atualizado" },
    });
    expect(imovelServiceMocks.atualizarImovel).toHaveBeenCalledWith(
      IMOVEL.id,
      { titulo: "Título atualizado" },
    );
    expect(prismaMocks.sessionFindUnique).toHaveBeenCalledTimes(1);
    expect(prismaMocks.sessionFindFirst).toHaveBeenCalledTimes(1);
  });

  it("accepts null to clear the entry", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockResolvedValue({
      ...IMOVEL_DETALHE,
      entrada: null,
    });

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ entrada: null });

    expect(response.status).toBe(200);
    expect(response.body.imovel.entrada).toBeNull();
    expect(imovelServiceMocks.atualizarImovel).toHaveBeenCalledWith(
      IMOVEL.id,
      { entrada: null },
    );
  });

  it("returns 404 when the property does not exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(
      new ImovelNaoEncontradoError(),
    );

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ titulo: "Título atualizado" });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: PROPERTY_NOT_FOUND_MESSAGE });
  });

  it("returns 400 for an invalid ID without calling the service", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/nao-e-uuid`,
    ).send({ titulo: "Título atualizado" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: "Imóvel inválido." });
    expect(imovelServiceMocks.atualizarImovel).not.toHaveBeenCalled();
  });

  it("returns 404 when the category does not exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(
      new CategoriaNaoEncontradaError(),
    );

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ categoriaId: CATEGORIA_ID });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: CATEGORY_NOT_FOUND_MESSAGE });
  });

  it("returns 409 when the category is inactive", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(
      new CategoriaImovelInativaError(),
    );

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ categoriaId: CATEGORIA_ID });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: CATEGORY_INACTIVE_MESSAGE });
  });

  it("returns 409 for a repeated update conflict", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(new ImovelConflitoError());

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ titulo: "Título atualizado" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: PROPERTY_CONFLICT_MESSAGE });
  });

  it("returns 400 when the persisted entry conflicts with the new total price", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(
      new DadosFinanceirosImovelInvalidosError(),
    );

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ precoTotal: "100000.00" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_FINANCIAL_DATA_MESSAGE });
  });

  it("returns 400 when the persisted rental purpose conflicts with a supplied entry", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(
      new FinalidadeEntradaImovelInvalidaError(),
    );

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ entrada: "50000.00" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_RENTAL_ENTRY_MESSAGE });
    expect(imovelServiceMocks.atualizarImovel).toHaveBeenCalledWith(
      IMOVEL.id,
      { entrada: "50000.00" },
    );
  });

  it("rejects a supplied entry when changing the purpose to rental", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({
      finalidade: FinalidadeImovel.ALUGUEL,
      entrada: "50000.00",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_PROPERTY_DATA_MESSAGE });
    expect(imovelServiceMocks.atualizarImovel).not.toHaveBeenCalled();
  });

  it("rejects a financial combination where entry exceeds the supplied price", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({
      precoTotal: "100000.00",
      entrada: "100000.01",
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_PROPERTY_DATA_MESSAGE });
    expect(imovelServiceMocks.atualizarImovel).not.toHaveBeenCalled();
  });

  it("rejects client-supplied internal fields", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({
      titulo: "Título atualizado",
      publicado: true,
      slug: "slug-forjado",
      criadoPorId: ADMIN_ID,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ message: INVALID_PROPERTY_DATA_MESSAGE });
    expect(imovelServiceMocks.atualizarImovel).not.toHaveBeenCalled();
  });

  it("returns 401 and does not update when unauthenticated", async () => {
    const response = await request(app)
      .put(`${IMOVEIS_PATH}/${IMOVEL.id}`)
      .send({ titulo: "Título atualizado" });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: INVALID_SESSION_MESSAGE });
    expect(imovelServiceMocks.atualizarImovel).not.toHaveBeenCalled();
  });

  it("returns 403 and does not update without a CSRF token", async () => {
    mockAuthenticatedSession();

    const response = await putWithSession(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    )
      .set("Origin", env.WEB_ORIGIN)
      .send({ titulo: "Título atualizado" });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expect(imovelServiceMocks.atualizarImovel).not.toHaveBeenCalled();
  });

  it("does not expose unexpected errors", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.atualizarImovel.mockRejectedValue(
      new Error("sensitive database detail"),
    );

    const response = await putWithValidCsrf(
      `${IMOVEIS_PATH}/${IMOVEL.id}`,
    ).send({ titulo: "Título atualizado" });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: UPDATE_INTERNAL_ERROR_MESSAGE });
    expect(JSON.stringify(response.body)).not.toContain("sensitive database detail");
  });
});

describe("DELETE /admin/imoveis/:id", () => {
  it("returns 404 when neither the property nor pending cleanup tasks exist", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockRejectedValue(new ImovelNaoEncontradoError());

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: PROPERTY_NOT_FOUND_MESSAGE });
    expect(cleanupWorkerMocks.processarTarefasDeLimpezaAgora).not.toHaveBeenCalled();
  });

  it("does not promise cleanup completion merely because the worker was started", async () => {
    const taskIds = ["cleanup-task-1"];
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockResolvedValue(taskIds);
    cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza.mockResolvedValue({
      pendentes: 1,
      terminais: 0,
    });

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(202);
    expect(response.body).toEqual({ message: DELETE_PENDING_MESSAGE });
    expect(response.body.message).toContain(
      "não confirma que o processamento esteja saudável",
    );
    expect(response.body.message).not.toContain("será concluída em segundo plano");
    expect(cleanupWorkerMocks.processarTarefasDeLimpezaAgora).toHaveBeenCalledWith(
      taskIds,
    );
    expect(cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza).toHaveBeenCalledWith(
      taskIds,
    );
    expect(cleanupWorkerMocks.getImageCleanupStatus).toHaveBeenCalled();
  });

  it("does not promise background cleanup when R2 is not configured", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockResolvedValue(["cleanup-task-1"]);
    cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza.mockResolvedValue({
      pendentes: 1,
      terminais: 0,
    });
    cleanupWorkerMocks.getImageCleanupStatus.mockReturnValue({
      configured: false,
      workerStarted: false,
    });

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      message: DELETE_WAITING_CONFIGURATION_MESSAGE,
    });
    expect(response.body.message).not.toContain("segundo plano");
  });

  it("does not promise background cleanup when the worker was not started", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockResolvedValue(["cleanup-task-1"]);
    cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza.mockResolvedValue({
      pendentes: 1,
      terminais: 0,
    });
    cleanupWorkerMocks.getImageCleanupStatus.mockReturnValue({
      configured: true,
      workerStarted: false,
    });

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(202);
    expect(response.body).toEqual({ message: DELETE_WAITING_WORKER_MESSAGE });
    expect(response.body.message).not.toContain("segundo plano");
  });

  it("does not promise automatic cleanup for terminal tasks", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockResolvedValue(["cleanup-task-terminal"]);
    cleanupWorkerMocks.consultarEstadoTarefasDeLimpeza.mockResolvedValue({
      pendentes: 1,
      terminais: 1,
    });
    cleanupWorkerMocks.getImageCleanupStatus.mockReturnValue({
      configured: false,
      workerStarted: false,
    });

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(202);
    expect(response.body).toEqual({ message: DELETE_TERMINAL_MESSAGE });
    expect(response.body.message).not.toContain("segundo plano");
  });

  it("returns 204 after all cleanup tasks have completed", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockResolvedValue(["cleanup-task-1"]);

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(204);
  });

  it("rejects deletion without a CSRF token", async () => {
    mockAuthenticatedSession();

    const response = await deleteWithSession(`${IMOVEIS_PATH}/${IMOVEL.id}`)
      .set("Origin", env.WEB_ORIGIN);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ message: INVALID_CSRF_MESSAGE });
    expect(imovelServiceMocks.excluirImovel).not.toHaveBeenCalled();
  });

  it("does not expose unexpected deletion errors", async () => {
    mockAuthenticatedSession();
    mockValidCsrfSession();
    imovelServiceMocks.excluirImovel.mockRejectedValue(
      new Error("sensitive database detail"),
    );

    const response = await deleteWithValidCsrf(`${IMOVEIS_PATH}/${IMOVEL.id}`);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      message: "Não foi possível excluir o imóvel. Tente novamente.",
    });
    expect(JSON.stringify(response.body)).not.toContain("sensitive database detail");
  });
});
