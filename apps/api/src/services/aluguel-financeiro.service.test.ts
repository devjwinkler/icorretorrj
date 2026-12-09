import { Prisma } from "@prisma/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ findUniqueOrThrow: vi.fn(), updateMany: vi.fn(), transaction: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({ prisma: { $transaction: mocks.transaction } }));
import { registrarPagamento, registrarRepasse, reabrirPagamento, reabrirRepasse } from "./aluguel-financeiro.service.js";
import { diaUtc } from "./aluguel-calculo.js";

const D = (v: string) => new Prisma.Decimal(v);
function registro() {
  return {
    id: "mensalidade", contratoId: "contrato", numero: 2, vencimento: diaUtc("2027-01-08"),
    valorAluguel: D("2000"), valorTaxa: D("200"), tipoTaxa: "ADMIN", multaPercentual: D("10"),
    toleranciaDias: 5, tipoTolerancia: "UTEIS", multaImobiliariaPercentual: D("50"),
    pagaEm: null as Date | null, multaCobrada: null as Prisma.Decimal | null,
    multaImobiliaria: null as Prisma.Decimal | null, repassadaEm: null as Date | null, cancelada: false,
    contrato: { id: "contrato", feriados: [diaUtc("2027-01-11")] },
  };
}
let m: ReturnType<typeof registro>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-25T12:00:00Z"));
  m = registro();
  mocks.findUniqueOrThrow.mockImplementation(async () => ({ ...m }));
  mocks.updateMany.mockImplementation(async ({ data }) => { m = { ...m, ...data }; return { count: 1 }; });
  mocks.transaction.mockImplementation(async fn => fn({ mensalidadeAluguel: { findUniqueOrThrow: mocks.findUniqueOrThrow, updateMany: mocks.updateMany } }));
});
afterEach(() => vi.useRealTimers());

describe("pagamentos de aluguel", () => {
  it("grava a multa efetiva e mantém valores do pagamento após alterar o calendário", async () => {
    const r = await registrarPagamento(m.id, { dataPagamento: "2027-01-19", multaCobrada: "150" });
    expect(r.situacao).toBe("PAGA");
    expect(r.total.toFixed(2)).toBe("2150.00");
    expect(r.imobiliaria.toFixed(2)).toBe("275.00");
    expect(r.repasse.toFixed(2)).toBe("1875.00");
    m.contrato.feriados.push(diaUtc("2027-01-12"));
    const rep = await registrarRepasse(m.id, "2027-01-20");
    expect(rep.total.toFixed(2)).toBe("2150.00");
    expect(rep.situacaoRepasse).toBe("REPASSADO");
  });
  it("não permite multa acima do cálculo nem pagamento duplicado", async () => {
    await expect(registrarPagamento(m.id, { dataPagamento: "2027-01-18", multaCobrada: "1" })).rejects.toThrow("excede");
    await registrarPagamento(m.id, { dataPagamento: "2027-01-19", multaCobrada: "0" });
    await expect(registrarPagamento(m.id, { dataPagamento: "2027-01-19" })).rejects.toThrow("já paga");
    expect(m.multaCobrada?.isZero()).toBe(true);
  });
  it("não permite repasse antes do pagamento, nem reabertura sem estorno do repasse", async () => {
    await expect(registrarRepasse(m.id, "2027-01-20")).rejects.toThrow("indisponível");
    await registrarPagamento(m.id, { dataPagamento: "2027-01-19" });
    await expect(registrarRepasse(m.id, "2027-01-18")).rejects.toThrow("inválida");
    await registrarRepasse(m.id, "2027-01-20");
    await expect(reabrirPagamento(m.id)).rejects.toThrow("Estorne");
    await reabrirRepasse(m.id);
    const reaberta = await reabrirPagamento(m.id);
    expect(reaberta.situacao).toBe("VENCIDA");
    expect(m.multaCobrada).toBeNull();
  });
  it("rejeita pagamento futuro e mensalidade cancelada", async () => {
    await expect(registrarPagamento(m.id, { dataPagamento: "2027-01-26" })).rejects.toThrow("futura");
    m.cancelada = true;
    await expect(registrarPagamento(m.id, { dataPagamento: "2027-01-19" })).rejects.toThrow("cancelada");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("não grava se outra operação já modificou a linha", async () => {
    mocks.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(registrarPagamento(m.id, { dataPagamento: "2027-01-19" })).rejects.toThrow("outra operação");
  });
});
