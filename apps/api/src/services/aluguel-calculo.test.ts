import { describe, expect, it } from "vitest";
import { calcularMulta, diaUtc, gerarMensalidades, hojeSaoPaulo, isoDia, limiteTolerancia, totais } from "./aluguel-calculo.js";
const condicoes = {
  valorAluguel: "2000", tipoTaxaLocacao: "PERCENTUAL", taxaLocacao: "100",
  tipoTaxaAdministracao: "PERCENTUAL", taxaAdministracao: "10",
  multaPercentual: "10", toleranciaDias: 5, tipoTolerancia: "UTEIS",
  multaImobiliariaPercentual: "50",
};
describe("motor de aluguel", () => {
  it("gera datas ancoradas e não acumula taxa de locação e administração", () => {
    const parcelas = gerarMensalidades(condicoes, diaUtc("2028-01-31"), diaUtc("2028-04-30"));
    expect(parcelas.map(p => isoDia(p.vencimento))).toEqual(["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"]);
    expect(parcelas.map(p => [p.tipoTaxa, p.valorTaxa.toFixed(2)])).toEqual([["LOCACAO","2000.00"],["ADMIN","200.00"],["ADMIN","200.00"],["ADMIN","200.00"]]);
  });
  it("aceita taxas fixas e não gera depois do fim", () => {
    const parcelas = gerarMensalidades({ ...condicoes, tipoTaxaLocacao: "FIXA", taxaLocacao: "500", tipoTaxaAdministracao: "FIXA", taxaAdministracao: "110" }, diaUtc("2027-01-10"), diaUtc("2027-03-09"));
    expect(parcelas.map(p => p.valorTaxa.toString())).toEqual(["500", "110"]);
  });
  it("exclui fins de semana e feriados do prazo", () => {
    const vencimento = diaUtc("2027-01-08"); // sexta
    const feriados = [diaUtc("2027-01-11")];
    expect(isoDia(limiteTolerancia(vencimento, 5, "UTEIS", feriados))).toBe("2027-01-18");
    const m = { ...condicoes, vencimento };
    expect(calcularMulta(m, diaUtc("2027-01-18"), feriados).toString()).toBe("0");
    expect(calcularMulta(m, diaUtc("2027-01-19"), feriados).toString()).toBe("200");
  });
  it("permite dias corridos, tolerância zero e multa desativada", () => {
    const vencimento = diaUtc("2027-01-08");
    expect(isoDia(limiteTolerancia(vencimento, 5, "CORRIDOS", []))).toBe("2027-01-13");
    expect(calcularMulta({ ...condicoes, vencimento, toleranciaDias: 0 }, diaUtc("2027-01-09"), []).toString()).toBe("200");
    expect(calcularMulta({ ...condicoes, vencimento, multaPercentual: "0" }, diaUtc("2027-02-01"), []).toString()).toBe("0");
  });
  it("divide multa sem perda de centavos e aceita desconto", () => {
    const m = { valorAluguel: "1000.01", valorTaxa: "100", multaImobiliariaPercentual: "50" };
    const t = totais(m, "9.99");
    expect(t.total.toFixed(2)).toBe("1010.00");
    expect(t.imobiliaria.toFixed(2)).toBe("105.00");
    expect(t.repasse.toFixed(2)).toBe("905.00");
    expect(t.imobiliaria.plus(t.repasse).eq(t.total)).toBe(true);
    expect(totais(m, "0").repasse.toFixed(2)).toBe("900.01");
  });
  it("usa o calendário de São Paulo, não o dia UTC", () => {
    expect(isoDia(hojeSaoPaulo(new Date("2027-01-02T01:00:00Z")))).toBe("2027-01-01");
  });
});
