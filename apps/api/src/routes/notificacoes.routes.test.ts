import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { SESSION_COOKIE_NAME } from "../config/auth.js";
import { env } from "../config/env.js";
import { hashToken } from "../lib/session.js";

const mocks = vi.hoisted(() => ({
  sessao: { findUnique: vi.fn(), findFirst: vi.fn() },
  listar: vi.fn(), marcar: vi.fn(),
}));
vi.mock("../lib/prisma.js", () => ({ prisma: { sessao: mocks.sessao } }));
vi.mock("../services/notificacoes.service.js", () => ({
  listarNotificacoes: mocks.listar, marcarNotificacoesLidas: mocks.marcar,
}));
const conta = { id: "12345678-1234-4234-8234-123456789abc", corretorId: "22345678-1234-4234-8234-123456789abc", permissoes: ["crm"] };
const caminho = "/admin/notificacoes";
const auth = (r: request.Test) => r.set("Cookie", SESSION_COOKIE_NAME + "=token").set("Origin", env.WEB_ORIGIN);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.sessao.findUnique.mockResolvedValue({ id: "session", expiraEm: new Date(Date.now() + 60000), revogadaEm: null, admin: { ...conta, ativo: true } });
  mocks.sessao.findFirst.mockResolvedValue({ expiraEm: new Date(Date.now() + 60000), revogadaEm: null, csrfTokenHash: hashToken("csrf") });
  mocks.listar.mockResolvedValue({ registros: [], total: 0, naoLidas: 0, pagina: 1, limite: 30 });
  mocks.marcar.mockResolvedValue({ inseridas: 1 });
});

describe("rotas de notificações", () => {
  it("exige sessão válida para consultar e marcar", async () => {
    expect((await request(app).get(caminho)).status).toBe(401);
    expect((await request(app).post(caminho+"/leituras").send({})).status).toBe(401);
    expect(mocks.listar).not.toHaveBeenCalled();
    expect(mocks.marcar).not.toHaveBeenCalled();
  });
  it("obtém a identidade da sessão e desativa cache", async () => {
    const r = await auth(request(app).get(caminho+"?pagina=2&filtro=nao-lidas"));
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(mocks.listar).toHaveBeenCalledWith({ ...conta, sessionId: "session" }, 2, true);
  });
  it("rejeita parâmetros de identidade e paginação inválida", async () => {
    for (const query of ["?adminId=outro", "?pagina=0", "?filtro=inválido"]) {
      expect((await auth(request(app).get(caminho+query))).status).toBe(400);
    }
    expect(mocks.listar).not.toHaveBeenCalled();
  });
  it("exige CSRF e não permite sobrescrever a identidade na escrita", async () => {
    expect((await auth(request(app).post(caminho+"/leituras")).send({})).status).toBe(403);
    expect((await auth(request(app).post(caminho+"/leituras")).set("x-csrf-token","csrf").send({ adminId: "outro" })).status).toBe(400);
    expect(mocks.marcar).not.toHaveBeenCalled();
  });
  it("permite marcar uma ou todas as notificações na própria conta", async () => {
    const post = (body: object) => auth(request(app).post(caminho+"/leituras")).set("x-csrf-token","csrf").send(body);
    expect((await post({ chave: "LEAD:exemplo" })).status).toBe(200);
    expect(mocks.marcar).toHaveBeenLastCalledWith({ ...conta, sessionId: "session" }, "LEAD:exemplo");
    expect((await post({})).status).toBe(200);
    expect(mocks.marcar).toHaveBeenLastCalledWith({ ...conta, sessionId: "session" }, undefined);
  });
});
