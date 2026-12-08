import { describe, expect, it } from "vitest";

import { calcularParcelas, apresentarParcela } from "./plano-parcelas.service.js";

describe("cronograma de parcelas", () => {
  it.each([
    ["1000.00", "300.00", ["300", "300", "300", "100"]],
    ["0.30", "0.10", ["0.1", "0.1", "0.1"]],
    ["0.02", "1.00", ["0.02"]],
  ] as const)("distribui %s em parcelas de %s", (valorTotal, valorMensal, esperado) => {
    const parcelas = calcularParcelas({ valorTotal, valorMensal, primeiroVencimento: "2028-01-31" });
    expect(parcelas.map((p) => p.valor.toString())).toEqual(esperado);
  });

  it.each([["2027", "28"], ["2028", "29"]])("mantém o dia original após fevereiro de %s", (ano, dia) => {
    const parcelas = calcularParcelas({ valorTotal: "3", valorMensal: "1", primeiroVencimento: ano + "-01-31" });
    expect(parcelas.map((p) => p.vencimento.toISOString().slice(0, 10))).toEqual([
      ano + "-01-31", ano + "-02-" + dia, ano + "-03-31",
    ]);
  });

  it("recalcula a situação ao reabrir, inclusive no dia do vencimento", () => {
    const [dados] = calcularParcelas({ valorTotal: "1", valorMensal: "1", primeiroVencimento: "2027-01-31" });
    const parcela = { ...dados, id: "p", planoId: "plano", paga: false };
    expect(apresentarParcela(parcela, "2027-01-31").status).toBe("aberta");
    expect(apresentarParcela({ ...parcela, paga: true }, "2027-02-01").status).toBe("paga");
    expect(apresentarParcela(parcela, "2027-02-01").status).toBe("vencida");
  });
});
