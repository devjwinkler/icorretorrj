export type InputMaskKind =
  | "cpf"
  | "cnpj"
  | "document"
  | "phone"
  | "cep"
  | "currency"
  | "percentage";

type DecimalParts = {
  integer: string;
  fraction: string;
};

const onlyDigits = (value: string) => value.replace(/\D/g, "");

function formatCpfDigits(digits: string): string {
  let formatted = digits.slice(0, 3);
  if (digits.length > 3) formatted += `.${digits.slice(3, 6)}`;
  if (digits.length > 6) formatted += `.${digits.slice(6, 9)}`;
  if (digits.length > 9) formatted += `-${digits.slice(9, 11)}`;
  return formatted;
}

export function normalizeCpf(value: string): string {
  const digits = onlyDigits(value);
  if (
    !/^[\d.-]*$/.test(value) ||
    digits.length > 11 ||
    (value !== digits && value !== formatCpfDigits(digits))
  ) {
    return value;
  }
  return digits;
}

export function formatCpf(value: string): string {
  const digits = onlyDigits(value);
  return digits.length <= 11 && normalizeCpf(value) === digits
    ? formatCpfDigits(digits)
    : value;
}

function formatCnpjDigits(digits: string): string {
  let formatted = digits.slice(0, 2);
  if (digits.length > 2) formatted += `.${digits.slice(2, 5)}`;
  if (digits.length > 5) formatted += `.${digits.slice(5, 8)}`;
  if (digits.length > 8) formatted += `/${digits.slice(8, 12)}`;
  if (digits.length > 12) formatted += `-${digits.slice(12, 14)}`;
  return formatted;
}

export function normalizeCnpj(value: string): string {
  if (/[a-z]/i.test(value)) return value.trim();
  const digits = onlyDigits(value);
  if (
    !/^[\d./-]*$/.test(value) ||
    digits.length > 14 ||
    (value !== digits && value !== formatCnpjDigits(digits))
  ) {
    return value;
  }
  return digits;
}

export function formatCnpj(value: string): string {
  if (/[a-z]/i.test(value)) return value;
  const digits = onlyDigits(value);
  return digits.length <= 14 && normalizeCnpj(value) === digits
    ? formatCnpjDigits(digits)
    : value;
}

export function formatCpfCnpj(value: string): string {
  const digits = onlyDigits(value);
  if (/[a-z]/i.test(value) || value.includes("/") || digits.length > 11) {
    return formatCnpj(value);
  }
  return formatCpf(value);
}

export function normalizePhone(value: string): string {
  const trimmed = value.trim();
  if (!/^\+?[\d ()-]*$/.test(trimmed)) return value;
  const digits = onlyDigits(trimmed);
  return trimmed.startsWith("+") ? `+${digits}` : digits;
}

function formatNationalPhone(digits: string): string {
  if (digits.length <= 2) return digits ? `(${digits}` : "";
  const areaCode = digits.slice(0, 2);
  const localNumber = digits.slice(2);
  const splitAt = digits.length > 10 ? 5 : 4;
  const formattedLocal =
    localNumber.length > splitAt
      ? `${localNumber.slice(0, splitAt)}-${localNumber.slice(splitAt)}`
      : localNumber;
  return `(${areaCode}) ${formattedLocal}`;
}

export function formatPhone(value: string): string {
  if (!/^\+?[\d ()-]*$/.test(value.trim())) return value;
  const hasPlus = value.trim().startsWith("+");
  const digits = onlyDigits(value);
  if (!digits) return hasPlus ? "+" : "";

  const hasBrazilCountryCode =
    digits.startsWith("55") &&
    ((hasPlus && digits.length > 2) || (!hasPlus && digits.length > 11));

  if (hasBrazilCountryCode) {
    const nationalNumber = digits.slice(2);
    return nationalNumber
      ? `+55 ${formatNationalPhone(nationalNumber)}`
      : "+55";
  }

  if (hasPlus || digits.length > 11) return `+${digits}`;
  return formatNationalPhone(digits);
}

export function formatPhoneDuringEdit(value: string, previousValue = ""): string {
  if (!value) return "";
  const preservesInternationalPrefix =
    previousValue.trim().startsWith("+") && !value.trim().startsWith("+");
  return formatPhone(
    preservesInternationalPrefix ? `+${value.trim()}` : value,
  );
}

function formatCepDigits(digits: string): string {
  return digits.length > 5
    ? `${digits.slice(0, 5)}-${digits.slice(5)}`
    : digits;
}

function isSingleCharacterEdit(previousValue: string, value: string): boolean {
  const previous = previousValue;
  const next = value;
  if (Math.abs(previous.length - next.length) > 1) return false;
  if (previous.length === next.length) {
    let differences = 0;
    for (let index = 0; index < previous.length; index += 1) {
      if (previous[index] !== next[index]) differences += 1;
    }
    return differences <= 1;
  }
  const longer = previous.length > next.length ? previous : next;
  const shorter = previous.length > next.length ? next : previous;
  return [...longer].some(
    (_, index) => longer.slice(0, index) + longer.slice(index + 1) === shorter,
  );
}

export function normalizeCep(value: string): string {
  const digits = onlyDigits(value);
  if (
    !/^[\d-]*$/.test(value) ||
    digits.length > 8 ||
    (value !== digits && value !== formatCepDigits(digits))
  ) {
    return value;
  }
  return digits;
}

export function formatCep(value: string): string {
  const digits = onlyDigits(value);
  return digits.length <= 8 && normalizeCep(value) === digits
    ? formatCepDigits(digits)
    : value;
}

function parseDecimal(value: string, suffix = ""): DecimalParts | null {
  let input = value.trim().replace(/\u00a0/g, " ");
  if (!input) return { integer: "0", fraction: "00" };
  if (suffix) {
    const suffixCount = [...input].filter((character) => character === suffix).length;
    if (suffixCount > 1 || (suffixCount === 1 && !input.endsWith(suffix))) {
      return null;
    }
    if (suffixCount === 1) input = input.slice(0, -suffix.length).trim();
  } else if (input.includes("%")) {
    return null;
  }
  const currencyPrefixCount = (input.match(/R\$/gi) ?? []).length;
  if (currencyPrefixCount > 1 || (currencyPrefixCount === 1 && !/^R\$/i.test(input))) {
    return null;
  }
  input = input.replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!input || /[^\d.,]/.test(input)) return null;

  const commaIndex = input.lastIndexOf(",");
  let integerPart = input;
  let fractionPart = "";

  if (commaIndex >= 0) {
    if ((input.match(/,/g) ?? []).length !== 1) return null;
    integerPart = input.slice(0, commaIndex);
    fractionPart = input.slice(commaIndex + 1);
    if (!/^\d{1,2}$/.test(fractionPart) || !isValidGroupedInteger(integerPart)) {
      return null;
    }
    integerPart = integerPart.replace(/\./g, "");
  } else if (input.includes(".")) {
    const groups = input.split(".");
    const finalPartLength = input.length - input.lastIndexOf(".") - 1;
    if (groups.length === 2 && finalPartLength > 0 && finalPartLength <= 2) {
      [integerPart, fractionPart] = input.split(".");
      if (!/^\d+$/.test(integerPart) || !/^\d{1,2}$/.test(fractionPart)) {
        return null;
      }
    } else {
      if (!isValidGroupedInteger(input)) return null;
      integerPart = groups.join("");
    }
  }

  if (!/^\d+$/.test(integerPart)) return null;
  const integer = integerPart;
  const fraction = onlyDigits(fractionPart);
  if (fraction.length > 2) return null;
  return { integer: integer.replace(/^0+(?=\d)/, ""), fraction: fraction.padEnd(2, "0") };
}

function isValidGroupedInteger(value: string): boolean {
  if (!value.includes(".")) return /^\d+$/.test(value);
  const groups = value.split(".");
  return (
    /^\d{1,3}$/.test(groups[0]) &&
    groups.slice(1).every((group) => /^\d{3}$/.test(group))
  );
}

function decimalToString(parts: DecimalParts): string {
  return `${parts.integer}.${parts.fraction}`;
}

export function normalizeCurrency(value: string): string | null {
  if (!value.trim()) return "";
  const parts = parseDecimal(value);
  return parts ? decimalToString(parts) : null;
}

export function normalizePercentage(value: string): string | null {
  if (!value.trim()) return "";
  const parts = parseDecimal(value, "%");
  return parts ? decimalToString(parts) : null;
}

export function decimalToCents(value: string): bigint | null {
  const normalized = normalizeCurrency(value);
  if (normalized === null) return null;
  if (!normalized) return null;
  const [integer, fraction] = normalized.split(".");
  return BigInt(integer) * 100n + BigInt(fraction);
}

export function centsToDecimal(cents: bigint): string {
  const isNegative = cents < 0n;
  const absolute = isNegative ? -cents : cents;
  const integer = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${isNegative ? "-" : ""}${integer}.${fraction}`;
}

export function formatCurrency(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const normalized = normalizeCurrency(value);
  if (normalized === null) return String(value);
  const [integer, fraction] = normalized.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${grouped},${fraction}`;
}

export function formatCurrencyDigits(value: string): string {
  const digits = onlyDigits(value);
  return digits ? formatCurrency(centsToDecimal(BigInt(digits))) : "";
}

export function formatCurrencyDuringInput(value: string): string {
  const trimmed = value.trim();
  if (!/^[\dR$.,\s]*$/i.test(trimmed)) return value;
  if (trimmed.includes("R$") && !/^R\$\s*/i.test(trimmed)) return value;

  if (!trimmed.includes("R$") && /^\d*$/.test(trimmed)) {
    if (!trimmed) return "";
    return formatCurrency(centsToDecimal(BigInt(trimmed)));
  }

  const normalized = normalizeCurrency(trimmed);
  if (normalized !== null) return normalized ? formatCurrency(normalized) : "";

  const withoutPrefix = trimmed.replace(/^R\$\s*/i, "");
  const commaCount = (withoutPrefix.match(/,/g) ?? []).length;
  const [integer = "", fraction = ""] = withoutPrefix.split(",");
  if (
    commaCount === 1 &&
    !integer.includes(".") &&
    integer === "" &&
    /^\d{1,2}$/.test(fraction)
  ) {
    const digits = onlyDigits(withoutPrefix);
    return formatCurrency(centsToDecimal(BigInt(digits || "0")));
  }

  if (!onlyDigits(trimmed)) return trimmed ? value : "";
  return value;
}

export function formatPercentage(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const normalized = normalizePercentage(value);
  if (normalized === null) return String(value);
  return `${normalized.replace(".", ",")}%`;
}

export function formatPercentageDuringInput(value: string): string {
  const input = value.trim();
  if (!input) return "";
  if (!/^[\d,.%]*$/.test(input)) return value;
  const percentCount = (input.match(/%/g) ?? []).length;
  if (percentCount > 1 || (percentCount === 1 && !input.endsWith("%"))) return value;
  const withoutSuffix = input.endsWith("%") ? input.slice(0, -1) : input;

  const commaCount = (withoutSuffix.match(/,/g) ?? []).length;
  const dotCount = (withoutSuffix.match(/\./g) ?? []).length;
  if (commaCount > 1 || dotCount > 1 || (commaCount > 0 && dotCount > 0)) {
    return value;
  }
  const lastComma = withoutSuffix.lastIndexOf(",");
  const lastDot = withoutSuffix.lastIndexOf(".");
  const separatorIndex = Math.max(lastComma, lastDot);
  if (separatorIndex < 0) {
    const digits = onlyDigits(withoutSuffix);
    return digits ? `${digits}%` : "";
  }

  const integerPart = withoutSuffix.slice(0, separatorIndex);
  const fractionPart = withoutSuffix.slice(separatorIndex + 1);
  if (
    (integerPart && !/^\d+$/.test(integerPart)) ||
    !/^\d{0,2}$/.test(fractionPart)
  ) {
    return value;
  }
  const integer = integerPart || "0";
  const fraction = fractionPart;
  return `${integer || "0"},${fraction}%`;
}

export function formatMaskValue(kind: InputMaskKind, value: string): string {
  switch (kind) {
    case "cpf":
      return formatCpf(value);
    case "cnpj":
      return formatCnpj(value);
    case "document":
      return formatCpfCnpj(value);
    case "phone":
      return formatPhone(value);
    case "cep":
      return formatCep(value);
    case "currency": {
      const normalized = normalizeCurrency(value);
      if (normalized !== null) return formatCurrency(normalized);
      const percentageValue = normalizePercentage(value);
      return percentageValue === null ? value : formatCurrency(percentageValue);
    }
    case "percentage": {
      const normalized = normalizePercentage(value);
      if (normalized !== null) return formatPercentage(normalized);
      const currencyValue = normalizeCurrency(value);
      return currencyValue === null ? value : formatPercentage(currencyValue);
    }
  }
}

export function formatMaskEdit(
  kind: InputMaskKind,
  value: string,
  previousValue = "",
  insertedText?: string | null,
): string {
  switch (kind) {
    case "cpf": {
      const digits = onlyDigits(value);
      const canonical =
        value === digits || value === formatCpfDigits(digits);
      return (
        /^[\d.-]*$/.test(value) &&
        digits.length <= 11 &&
        (canonical || isSingleCharacterEdit(previousValue, value))
      )
        ? formatCpfDigits(digits)
        : value;
    }
    case "cnpj": {
      if (/[a-z]/i.test(value)) return value;
      const digits = onlyDigits(value);
      const canonical =
        value === digits || value === formatCnpjDigits(digits);
      return (
        /^[\d./-]*$/.test(value) &&
        digits.length <= 14 &&
        (canonical || isSingleCharacterEdit(previousValue, value))
      )
        ? formatCnpjDigits(digits)
        : value;
    }
    case "document": {
      if (/[a-z]/i.test(value)) return value;
      const digits = onlyDigits(value);
      if (!/^[\d./-]*$/.test(value)) return value;
      const canonical =
        value === digits ||
        value === formatCpfDigits(digits) ||
        value === formatCnpjDigits(digits);
      if (!canonical && !isSingleCharacterEdit(previousValue, value)) {
        return value;
      }
      return value.includes("/") || digits.length > 11
        ? digits.length <= 14
          ? formatCnpjDigits(digits)
          : value
        : digits.length <= 11
          ? formatCpfDigits(digits)
          : value;
    }
    case "phone":
      return formatPhoneDuringEdit(value, previousValue);
    case "cep": {
      const digits = onlyDigits(value);
      const canonical =
        value === digits || value === formatCepDigits(digits);
      return (
        /^[\d-]*$/.test(value) &&
        digits.length <= 8 &&
        (canonical || isSingleCharacterEdit(previousValue, value))
      )
        ? formatCepDigits(digits)
        : value;
    }
    case "currency":
      // A typed digit edits the cent stream, including when the DOM already
      // contains the formatted prefix and decimal separator.
      if (insertedText && /^\d$/.test(insertedText) &&
          normalizeCurrency(previousValue) !== null) {
        return formatCurrencyDigits(value);
      }
      return formatCurrencyDuringInput(value);
    case "percentage":
      return formatPercentageDuringInput(value);
  }
}

export function formatMaskPaste(
  kind: InputMaskKind,
  pastedValue: string,
): string | null {
  switch (kind) {
    case "cpf":
      return /\d/.test(pastedValue) ? formatCpf(pastedValue) : null;
    case "cnpj":
      return /[a-z\d]/i.test(pastedValue) ? formatCnpj(pastedValue) : null;
    case "document":
      return /[a-z\d]/i.test(pastedValue) ? formatCpfCnpj(pastedValue) : null;
    case "phone":
      return /\d/.test(pastedValue) ? formatPhone(pastedValue) : null;
    case "cep":
      return /\d/.test(pastedValue) ? formatCep(pastedValue) : null;
    case "currency": {
      const normalized = normalizeCurrency(pastedValue);
      return normalized === null ? null : formatCurrency(normalized);
    }
    case "percentage": {
      const normalized = normalizePercentage(pastedValue);
      return normalized === null ? null : formatPercentage(normalized);
    }
  }
}

export function replaceMaskSelection(
  kind: InputMaskKind,
  currentValue: string,
  selectionStart: number,
  selectionEnd: number,
  pastedValue: string,
): { value: string; caretOffset: number } | null {
  if (kind === "percentage") {
    const partial = pastedValue.trim().replace(/%$/, "").replace(".", ",");
    if (!/^\d*(,\d{0,2})?$/.test(partial) || !/\d/.test(partial)) return null;
    const source = currentValue.replace(/%$/, "");
    const startOffset = countMaskCharacters(kind, source, selectionStart);
    const endOffset = countMaskCharacters(kind, source, selectionEnd);
    const logicalCharacters = source.replace(/[^\d,]/g, "");
    const nextRaw =
      logicalCharacters.slice(0, startOffset) +
      partial +
      logicalCharacters.slice(endOffset);
    const formatted = formatMaskEdit(kind, nextRaw, currentValue);
    const caretOffset = startOffset + countMaskCharacters(kind, partial, partial.length);
    return { value: formatted, caretOffset };
  }

  const formattedPaste = formatMaskPaste(kind, pastedValue);
  if (formattedPaste === null) return null;

  const replacesWholeValue =
    selectionStart === 0 && selectionEnd === currentValue.length;
  if (replacesWholeValue || !currentValue) {
    return {
      value: formattedPaste,
      caretOffset: countMaskCharacters(
        kind,
        formattedPaste,
        formattedPaste.length,
      ),
    };
  }

  const alphaNumeric = kind === "cnpj" || kind === "document";
  const existingCharacters = currentValue.replace(
    alphaNumeric ? /[^a-z\d]/gi : /\D/g,
    "",
  );
  const insertedCharacters = pastedValue.replace(
    alphaNumeric ? /[^a-z\d]/gi : /\D/g,
    "",
  );
  const startOffset = countMaskCharacters(kind, currentValue, selectionStart);
  const endOffset = countMaskCharacters(kind, currentValue, selectionEnd);
  const inserted =
    kind === "phone" &&
    pastedValue.trim().startsWith("+") &&
    startOffset === 0
      ? `+${insertedCharacters}`
      : insertedCharacters;
  const nextRaw = `${existingCharacters.slice(0, startOffset)}${inserted}${existingCharacters.slice(endOffset)}`;

  return {
    value: formatMaskEdit(kind, nextRaw, currentValue),
    caretOffset: startOffset + insertedCharacters.length,
  };
}

export function normalizeMaskedValue(
  kind: InputMaskKind,
  value: string,
): string | null {
  switch (kind) {
    case "cpf":
      return normalizeCpf(value) === onlyDigits(value) &&
        onlyDigits(value).length <= 11
        ? normalizeCpf(value)
        : null;
    case "cnpj": {
      if (/[a-z]/i.test(value)) return normalizeCnpj(value);
      const normalized = normalizeCnpj(value);
      return normalized === onlyDigits(value) && onlyDigits(value).length <= 14
        ? normalized
        : null;
    }
    case "document": {
      if (/[a-z]/i.test(value)) return normalizeCnpj(value);
      const digits = onlyDigits(value);
      if (value.includes("/") || digits.length > 11) {
        const normalized = normalizeCnpj(value);
        return normalized === digits && digits.length <= 14 ? normalized : null;
      }
      const normalized = normalizeCpf(value);
      return normalized === digits && digits.length <= 11 ? normalized : null;
    }
    case "phone":
      return /^\+?[\d ()-]*$/.test(value.trim()) &&
        (onlyDigits(value).length > 0 || !value.trim())
        ? normalizePhone(value)
        : null;
    case "cep": {
      const normalized = normalizeCep(value);
      return normalized === onlyDigits(value) && onlyDigits(value).length <= 8
        ? normalized
        : null;
    }
    case "currency":
      return normalizeCurrency(value);
    case "percentage":
      return normalizePercentage(value);
  }
}

function isMaskCharacter(kind: InputMaskKind, character: string): boolean {
  if ((kind === "cnpj" || kind === "document") && /[a-z]/i.test(character)) {
    return true;
  }
  if (kind === "percentage" && character === ",") return true;
  return /\d/.test(character);
}

export function countMaskCharacters(
  kind: InputMaskKind,
  value: string,
  position: number,
): number {
  return [...value.slice(0, position)].filter((character) =>
    isMaskCharacter(kind, character),
  ).length;
}

export function countFormattedCaretCharacters(
  kind: InputMaskKind,
  sourceValue: string,
  formattedValue: string,
  position: number,
): number {
  if (kind === "currency") {
    const digitsToRight = onlyDigits(sourceValue.slice(position)).length;
    return Math.max(0, onlyDigits(formattedValue).length - digitsToRight);
  }
  return countMaskCharacters(kind, sourceValue, position);
}

export function positionForMaskCharacterCount(
  kind: InputMaskKind,
  value: string,
  count: number,
): number {
  if (count <= 0) {
    if (kind === "currency" && value.startsWith("R$ ")) return 3;
    if (kind === "phone" && value.startsWith("+")) return 1;
    if (kind === "phone" && value.startsWith("(")) return 1;
    return 0;
  }

  let found = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (isMaskCharacter(kind, value[index])) {
      found += 1;
      if (found === count) return index + 1;
    }
  }
  return value.length;
}

export function deleteMaskCharacter(
  kind: InputMaskKind,
  value: string,
  position: number,
  direction: "backward" | "forward",
): { value: string; caret: number } | null {
  let index = direction === "backward" ? position - 1 : position;
  const increment = direction === "backward" ? -1 : 1;
  while (index >= 0 && index < value.length && !isMaskCharacter(kind, value[index])) {
    index += increment;
  }
  if (index < 0 || index >= value.length) return null;

  if (kind === "currency") return deleteMaskSelection(kind, value, index, index + 1);

  const characterOffset = countMaskCharacters(kind, value, index);
  const edited = `${value.slice(0, index)}${value.slice(index + 1)}`;
  const formatted = formatMaskEdit(kind, edited, value);
  return {
    value: formatted,
    caret: positionForMaskCharacterCount(kind, formatted, characterOffset),
  };
}

export function deleteMaskSelection(
  kind: InputMaskKind,
  value: string,
  start: number,
  end: number,
): { value: string; caret: number } {
  if (kind === "currency" && /\d/.test(value.slice(start, end)) && decimalToCents(value) === 0n) {
    return { value: "", caret: 0 };
  }
  const edited = `${value.slice(0, start)}${value.slice(end)}`;
  const formatted = kind === "currency" ? formatCurrencyDigits(edited) : formatMaskEdit(kind, edited, value);
  // Ao apagar os últimos dígitos, o preenchimento automático de zeros
  // pode aumentar a quantidade de dígitos à esquerda do cursor.
  const logicalCaret = kind === "currency" && !onlyDigits(edited.slice(start))
    ? onlyDigits(formatted).length
    : countMaskCharacters(kind, edited, start);
  return {
    value: formatted,
    caret: positionForMaskCharacterCount(kind, formatted, logicalCaret),
  };
}

export function isCurrencyWithinPrecision(value: string): boolean {
  const normalized = normalizeCurrency(value);
  if (!normalized) return false;
  return normalized.split(".")[0].length <= 12;
}
