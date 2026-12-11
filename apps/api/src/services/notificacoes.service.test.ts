import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { fontesNotificacoes, listarNotificacoes, marcarNotificacoesLidas } from "./notificacoes.service.js";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("../lib/prisma.js", () => ({ prisma: { $transaction: mocks.transaction, $executeRaw: mocks.execute } }));
const admin = { id: "12345678-1234-4234-8234-123456789abc" };
const corretor = { id: "32345678-1234-4234-8234-123456789abc", corretorId: "22345678-1234-4234-8234-123456789abc", permissoes: ["crm", "agenda"] };
const agora = new Date("2026-12-12T01:30:00Z");
beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(async fn => fn({ $queryRaw: mocks.query }));
  mocks.query.mockResolvedValueOnce([{ total: 70, naoLidas: 35 }]).mockResolvedValueOnce([]);
  mocks.execute.mockResolvedValue(1);
});

describe("fontes de notificações", () => {
  it("inclui todas as fontes do administrador com os vencimentos de São Paulo e janela de 24 h", () => {
    const q = fontesNotificacoes(admin, agora);
    expect(q.sql).toContain("FROM leads l");
    expect(q.sql).toContain("FROM parcelas p");
    expect(q.sql).toContain("FROM mensalidades_aluguel m");
    expect(q.sql).toContain("FROM lead_visitas v");
    expect(q.sql).toContain("FROM lead_lembretes r");
    expect(q.sql).toContain("FROM agenda_compromissos a");
    expect(q.sql).toContain("NOT p.paga");
    expect(q.sql).toContain("NOT m.cancelada AND m.paga_em IS NULL");
    expect(q.sql).toContain("r.concluido_em IS NULL");
    expect(q.sql).toContain("a.status = 'AGENDADO'");
    expect(q.values).toContain("2026-12-11");
    expect(q.values).toContain("2026-12-13T01:30:00.000");
    expect(q.values).toContain("2026-11-12T01:30:00.000");
  });
  it("limita o corretor aos próprios leads, visitas e lembretes e não consulta fontes financeiras", () => {
    const q = fontesNotificacoes(corretor, agora);
    expect(q.sql).not.toMatch(/FROM parcelas|FROM mensalidades_aluguel/);
    expect(q.sql).toContain("l.responsavel_id = ?");
    expect(q.sql).toContain("v.corretor_id = ?");
    expect(q.sql).toContain("a.corretor_id = ?");
    expect(q.values.filter(v => v === corretor.corretorId)).toHaveLength(5);
    expect(q.sql).not.toContain(corretor.corretorId);
  });
  it("exige CRM e agenda em conjunto para visitas e lembretes", () => {
    for (const permissoes of [[], ["crm"], ["agenda"]]) {
      const q = fontesNotificacoes({ ...corretor, permissoes }, agora);
      expect(q.sql).not.toMatch(/FROM lead_visitas|FROM lead_lembretes|FROM agenda_compromissos/);
    }
    expect(fontesNotificacoes({ ...corretor, permissoes: [] }).sql).not.toContain("FROM leads");
  });
  it("somente consulta as fontes financeiras explicitamente permitidas", () => {
    const q = fontesNotificacoes({ ...corretor, permissoes: ["parcelas"] }, agora);
    expect(q.sql).toContain("FROM parcelas");
    expect(q.sql).not.toMatch(/FROM mensalidades_aluguel|FROM leads/);
  });
});

describe("leituras e paginação", () => {
  it("isola leituras por usuário e calcula a contagem em uma transação consistente", async () => {
    expect(await listarNotificacoes(admin, 2, true, agora)).toEqual({ registros: [], total: 35, naoLidas: 35, pagina: 2, limite: 30 });
    const [contagem, lista] = mocks.query.mock.calls.map(c => c[0] as Prisma.Sql);
    expect(contagem.sql).toContain("r.admin_id = ?");
    expect(contagem.values).toContain(admin.id);
    expect(lista.sql).toContain("WHERE r.chave IS NULL");
    expect(lista.values.slice(-2)).toEqual([30, 30]);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
  });
  it("lista todas sem aplicar filtro de não lidas", async () => {
    expect((await listarNotificacoes(admin, 1, false, agora)).total).toBe(70);
    expect((mocks.query.mock.calls[1][0] as Prisma.Sql).sql).not.toContain("WHERE r.chave IS NULL");
  });
  it("marca apenas a chave acessível e impede duplicação", async () => {
    const chave = "LEAD:exemplo";
    expect(await marcarNotificacoesLidas(corretor, chave, agora)).toEqual({ inseridas: 1 });
    const q = mocks.execute.mock.calls[0][0] as Prisma.Sql;
    expect(q.sql).toContain("WHERE n.chave = ?");
    expect(q.sql).toContain("ON CONFLICT (admin_id, chave) DO NOTHING");
    expect(q.values).toContain(chave);
    expect(q.values[0]).toBe(corretor.id);
    expect(q.sql).not.toContain("FROM parcelas");
  });
  it("marca todas somente nas fontes autorizadas e sem alterar outros usuários", async () => {
    await marcarNotificacoesLidas({ ...corretor, permissoes: ["parcelas"] }, undefined, agora);
    const q = mocks.execute.mock.calls[0][0] as Prisma.Sql;
    expect(q.sql).not.toContain("WHERE n.chave =");
    expect(q.sql).not.toContain("FROM leads");
    expect(q.sql).toContain("FROM parcelas");
    expect(q.values[0]).toBe(corretor.id);
  });
});
