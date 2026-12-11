import assert from "node:assert/strict";
import test from "node:test";
import {
  centsToDecimal,
  countMaskCharacters,
  countFormattedCaretCharacters,
  decimalToCents,
  deleteMaskCharacter,
  deleteMaskSelection,
  formatCpf,
  formatCpfCnpj,
  formatCurrency,
  formatCurrencyDuringInput,
  formatMaskEdit,
  formatMaskValue,
  formatMaskPaste,
  formatPercentage,
  formatPercentageDuringInput,
  formatPhone,
  formatCep,
  formatCnpj,
  isCurrencyWithinPrecision,
  normalizeCpf,
  normalizeCurrency,
  normalizeMaskedValue,
  normalizePercentage,
  replaceMaskSelection,
} from "./formatters.ts";

test("CPF formata valores completos, parciais e vazios", () => {
  assert.equal(formatCpf("12345678909"), "123.456.789-09");
  assert.equal(formatCpf("1234"), "123.4");
  assert.equal(formatCpf(""), "");
  assert.equal(normalizeCpf("123.456.789-09"), "12345678909");
  assert.equal(formatCpf("123456789099"), "123456789099");
  assert.equal(normalizeCpf("123456789099"), "123456789099");
  assert.equal(normalizeMaskedValue("cpf", "123456789099"), null);
  assert.equal(formatMaskEdit("cpf", "1..2"), "1..2");
  assert.equal(formatCpf("abc12345678909"), "abc12345678909");
});

test("CNPJ formata números e preserva documentos alfanuméricos", () => {
  assert.equal(formatCnpj("12345678000195"), "12.345.678/0001-95");
  assert.equal(formatCnpj("12345"), "12.345");
  assert.equal(formatCpfCnpj("12345678909"), "123.456.789-09");
  assert.equal(formatCpfCnpj("12345678000195"), "12.345.678/0001-95");
  assert.equal(formatCnpj("12ABC345"), "12ABC345");
  assert.equal(formatCnpj("123456780001951"), "123456780001951");
  assert.equal(normalizeMaskedValue("cnpj", "123456780001951"), null);
  assert.equal(formatCep("230000001"), "230000001");
  assert.equal(normalizeMaskedValue("cep", "230000001"), null);
  assert.equal(formatMaskEdit("cep", "2--3"), "2--3");
});

test("telefone mantém formatos nacionais e números internacionais", () => {
  assert.equal(formatPhone("2133334444"), "(21) 3333-4444");
  assert.equal(formatPhone("21999999999"), "(21) 99999-9999");
  assert.equal(formatPhone("+5521999999999"), "+55 (21) 99999-9999");
  assert.equal(formatPhone("+442079460000"), "+442079460000");
  assert.equal(formatMaskEdit("phone", "442079460000", "+442079460000"), "+442079460000");
  assert.equal(formatMaskEdit("phone", "+44", "+442079460000"), "+44");
  assert.equal(formatMaskEdit("phone", "", "+442079460000"), "");
});

test("CEP aceita valores completos e parciais", () => {
  assert.equal(formatCep("23000000"), "23000-000");
  assert.equal(formatCep("23000"), "23000");
});

test("moeda mantém centavos, agrupamento e valores grandes sem ponto flutuante", () => {
  assert.equal(formatCurrency("0.01"), "R$ 0,01");
  assert.equal(formatCurrency("1.00"), "R$ 1,00");
  assert.equal(formatCurrency("1500.50"), "R$ 1.500,50");
  assert.equal(formatCurrency("350000.00"), "R$ 350.000,00");
  assert.equal(formatCurrency("1250000.00"), "R$ 1.250.000,00");
  assert.equal(formatCurrencyDuringInput("1"), "R$ 0,01");
  assert.equal(formatCurrencyDuringInput("100"), "R$ 1,00");
  assert.equal(normalizeCurrency("R$ 1.500,50"), "1500.50");
  assert.equal(normalizeCurrency("350000"), "350000.00");
  assert.equal(normalizeCurrency(""), "");
  assert.equal(formatCurrency("0.00"), "R$ 0,00");
  assert.equal(decimalToCents("1250000.01"), 125000001n);
  assert.equal(centsToDecimal(125000001n), "1250000.01");
  assert.equal(normalizeCurrency("1,234"), null);
  assert.equal(normalizeCurrency("1,,23"), null);
  assert.equal(normalizeCurrency("1.2.3,45"), null);
  assert.equal(normalizeCurrency("12.34,56"), null);
  assert.equal(normalizeCurrency("12.34"), "12.34");
  assert.equal(normalizeCurrency("-1.00"), null);
  assert.equal(formatCurrencyDuringInput("-1"), "-1");
  assert.equal(formatCurrencyDuringInput("abc1"), "abc1");
  assert.equal(formatCurrencyDuringInput(","), ",");
  assert.equal(formatCurrencyDuringInput("1,234"), "1,234");
  assert.equal(formatCurrencyDuringInput("12.34,56"), "12.34,56");
  assert.equal(formatCurrencyDuringInput("R$ ,23"), "R$ 0,23");
  assert.equal(normalizeMaskedValue("currency", "999999999999.99"), "999999999999.99");
  assert.equal(normalizeMaskedValue("currency", "1000000000000.00"), "1000000000000.00");
});

test("percentual usa vírgula e preserva precisão decimal", () => {
  assert.equal(formatPercentage("5.00"), "5,00%");
  assert.equal(formatPercentage("10.50"), "10,50%");
  assert.equal(formatPercentage("100.00"), "100,00%");
  assert.equal(formatMaskValue("currency", "10,50%"), "R$ 10,50");
  assert.equal(formatMaskValue("percentage", "R$ 10,50"), "10,50%");
  assert.equal(normalizePercentage("10,50%"), "10.50");
  assert.equal(normalizePercentage(""), "");
  assert.equal(normalizePercentage("10,555%"), null);
  assert.equal(formatPercentageDuringInput("-10"), "-10");
  assert.equal(formatPercentageDuringInput("10,5"), "10,5%");
  assert.equal(formatPercentageDuringInput("10,50"), "10,50%");
  assert.equal(formatPercentageDuringInput("10,"), "10,%");
  assert.equal(countMaskCharacters("percentage", "10,50%", 3), 3);
  assert.equal(
    normalizeMaskedValue("percentage", "-10"),
    null,
  );
  assert.deepEqual(
    replaceMaskSelection("percentage", "10,50%", 3, 4, "7"),
    { value: "10,70%", caretOffset: 4 },
  );
  assert.deepEqual(
    deleteMaskCharacter("percentage", "10,50%", 4, "backward"),
    { value: "10,0%", caret: 3 },
  );
});

test("valores existentes são formatados sem mudar a normalização do payload", () => {
  assert.equal(formatMaskValue("cpf", "12345678909"), "123.456.789-09");
  assert.equal(formatMaskValue("currency", "350000.00"), "R$ 350.000,00");
  assert.equal(
    normalizeMaskedValue("currency", "R$ 350.000,00"),
    "350000.00",
  );
  assert.equal(normalizeMaskedValue("phone", "+55 (21) 99999-9999"), "+5521999999999");
  assert.equal(normalizeMaskedValue("phone", "+"), null);
  assert.equal(formatMaskEdit("phone", "442079460000", "+442079460000"), "+442079460000");
  assert.equal(formatMaskEdit("phone", "", "+442079460000"), "");
  assert.equal(isCurrencyWithinPrecision("999999999999.99"), true);
  assert.equal(isCurrencyWithinPrecision("1000000000000.00"), false);
});

test("colagem interpreta moeda formatada e substitui apenas a seleção", () => {
  assert.equal(formatMaskPaste("currency", "R$ 1.500,50"), "R$ 1.500,50");
  assert.equal(formatMaskPaste("currency", "350000"), "R$ 350.000,00");
  assert.equal(formatMaskPaste("cpf", "sem números"), null);
  assert.deepEqual(
    replaceMaskSelection("currency", "R$ 1.234,56", 5, 7, "99"),
    { value: "R$ 1.994,56", caretOffset: 3 },
  );
  assert.deepEqual(
    replaceMaskSelection("currency", "", 0, 0, "R$ 0,01"),
    { value: "R$ 0,01", caretOffset: 3 },
  );
});

test("edição preserva a posição lógica do cursor ao remover separadores", () => {
  assert.equal(
    countFormattedCaretCharacters("currency", "1", "R$ 0,01", 1),
    3,
  );
  assert.equal(countMaskCharacters("cpf", "123.456", 4), 3);
  assert.deepEqual(deleteMaskCharacter("cpf", "123.456", 4, "backward"), {
    value: "124.56",
    caret: 2,
  });
  assert.deepEqual(deleteMaskCharacter("cpf", "123.456", 3, "forward"), {
    value: "123.56",
    caret: 3,
  });
  assert.deepEqual(deleteMaskCharacter("currency", "R$ 1,23", 5, "backward"), {
    value: "R$ 0,23",
    caret: 3,
  });
  assert.deepEqual(deleteMaskCharacter("currency", "R$ 0,00", 7, "backward"), {
    value: "",
    caret: 0,
  });
  assert.deepEqual(deleteMaskCharacter("currency", "R$ 0,00", 3, "forward"), {
    value: "",
    caret: 0,
  });
  assert.deepEqual(
    deleteMaskSelection("currency", "R$ 0,00", 0, 7),
    { value: "", caret: 0 },
  );
});

test("cada dígito digitado desloca os centavos da moeda já formatada", () => {
  for (const [digits, expected] of [
    ["100000", ["0,01", "0,10", "1,00", "10,00", "100,00", "1.000,00"]],
    ["35000000", ["0,03", "0,35", "3,50", "35,00", "350,00", "3.500,00", "35.000,00", "350.000,00"]],
  ]) {
    let value = "";
    for (const [index, digit] of [...digits].entries()) {
      value = formatMaskEdit("currency", value + digit, value, digit);
      assert.equal(value, "R$ " + expected[index]);
    }
  }
});

test("backspace consecutivo com centavos permanece no fim até limpar", () => {
  let value = "R$ 0,12";
  let caret = value.length;
  for (const expected of ["R$ 0,01", "R$ 0,00", ""]) {
    const result = deleteMaskCharacter("currency", value, caret, "backward");
    assert.equal(result.value, expected);
    assert.equal(result.caret, expected.length);
    ({ value, caret } = result);
  }
});
