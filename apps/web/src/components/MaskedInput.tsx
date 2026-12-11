import { flushSync } from "react-dom";
import {
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ClipboardEvent,
  type ChangeEvent,
  type InputEvent as ReactInputEvent,
  type KeyboardEvent,
} from "react";
import {
  countMaskCharacters,
  countFormattedCaretCharacters,
  decimalToCents,
  deleteMaskCharacter,
  deleteMaskSelection,
  formatCurrencyDigits,
  formatMaskEdit,
  formatMaskValue,
  isCurrencyWithinPrecision,
  normalizeMaskedValue,
  positionForMaskCharacterCount,
  replaceMaskSelection,
  type InputMaskKind,
} from "../utils/formatters";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  | "defaultValue"
  | "inputMode"
  | "onChange"
  | "type"
  | "value"
> & {
  kind: InputMaskKind;
  value?: string;
  defaultValue?: string;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  onValueChange?: (value: string) => void;
};

const invalidFormatMessage: Record<InputMaskKind, string> = {
  cpf: "Informe um CPF válido.",
  cnpj: "Informe um CNPJ válido.",
  document: "Informe um CPF ou CNPJ válido.",
  cep: "Informe um CEP válido.",
  phone: "Informe um telefone válido.",
  currency: "Informe um valor monetário válido com até duas casas decimais.",
  percentage: "Informe um percentual válido com até duas casas decimais.",
};

function getValidationMessage(
  kind: InputMaskKind,
  value: string,
  min?: number | string,
  max?: number | string,
  step?: number | string,
): string {
  if (!value) return "";
  const normalized = normalizeMaskedValue(kind, value);
  if (normalized === null) return invalidFormatMessage[kind];
  if (kind !== "currency" && kind !== "percentage") return "";

  const cents = decimalToCents(normalized);
  if (cents === null) return "Informe um valor válido.";
  if (kind === "currency" && !isCurrencyWithinPrecision(normalized)) {
    return "O valor não pode exceder 12 dígitos inteiros.";
  }
  if (kind === "percentage" && cents > 10000n) {
    return "O percentual não pode exceder 100,00%.";
  }
  if (min !== undefined) {
    const minimum = decimalToCents(String(min));
    if (minimum !== null && cents < minimum) {
      return `O valor deve ser maior ou igual a ${min}.`;
    }
  }
  if (max !== undefined) {
    const maximum = decimalToCents(String(max));
    if (maximum !== null && cents > maximum) {
      return `O valor deve ser menor ou igual a ${max}.`;
    }
  }
  if (step !== undefined && Number(step) > 0) {
    const stepCents = decimalToCents(String(step));
    if (stepCents && cents % stepCents !== 0n) {
      return `Informe um valor em incrementos de ${step}.`;
    }
  }
  return "";
}

export function MaskedInput({
  kind,
  value,
  defaultValue = "",
  inputMode,
  onValueChange,
  min,
  max,
  step,
  onBlur,
  onKeyDown,
  onPaste,
  onBeforeInput,
  ...props
}: Props) {
  const initialValue = value ?? defaultValue;
  const [draft, setDraft] = useState(() => formatMaskValue(kind, initialValue));
  const inputRef = useRef<HTMLInputElement>(null);
  const previousValueRef = useRef(value);
  const previousDefaultValueRef = useRef(defaultValue);
  const previousKindRef = useRef(kind);
  const resetValueRef = useRef(initialValue);
  resetValueRef.current = value ?? defaultValue;

  useEffect(() => {
    const kindChanged = previousKindRef.current !== kind;
    const valueChanged = value !== previousValueRef.current;
    const defaultChanged = defaultValue !== previousDefaultValueRef.current;
    previousKindRef.current = kind;
    previousValueRef.current = value;
    previousDefaultValueRef.current = defaultValue;

    if (kindChanged) {
      const source = value ?? (defaultChanged ? defaultValue : draft);
      setDraft(formatMaskValue(kind, source));
    } else if (valueChanged) {
      setDraft(formatMaskValue(kind, value ?? defaultValue));
    } else if (value === undefined && defaultChanged) {
      setDraft(formatMaskValue(kind, defaultValue));
    }
  }, [defaultValue, kind, value]);

  useEffect(() => {
    inputRef.current?.setCustomValidity(
      getValidationMessage(kind, draft, min, max, step),
    );
  }, [draft, kind, max, min, step]);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.defaultValue = formatMaskValue(
        kind,
        resetValueRef.current,
      );
    }
  }, [defaultValue, kind, value]);

  const updateValue = (nextValue: string, startOffset: number, endOffset: number) => {
    inputRef.current?.setCustomValidity(getValidationMessage(kind, nextValue, min, max, step));
    const commitValue = () => {
      setDraft(nextValue);
      onValueChange?.(nextValue);
    };

    const restoreSelection = () => {
      const input = inputRef.current;
      if (!input) return;
      input.setSelectionRange(
        positionForMaskCharacterCount(kind, nextValue, startOffset),
        positionForMaskCharacterCount(kind, nextValue, endOffset),
      );
    };
    if (kind === "currency") {
      flushSync(commitValue);
      restoreSelection();
    } else {
      commitValue();
      requestAnimationFrame(restoreSelection);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const rawValue = input.value;
    const selectionStart = input.selectionStart ?? rawValue.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const native = event.nativeEvent as InputEvent;
    const digit = native.inputType === "insertText" ? native.data : null;
    const nextValue = kind === "currency" && native.inputType?.startsWith("delete")
      ? formatCurrencyDigits(rawValue)
      : formatMaskEdit(kind, rawValue, draft, digit);
    updateValue(
      nextValue,
      countFormattedCaretCharacters(kind, rawValue, nextValue, selectionStart),
      countFormattedCaretCharacters(kind, rawValue, nextValue, selectionEnd),
    );
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    onPaste?.(event);
    if (event.defaultPrevented) return;

    const input = event.currentTarget;
    const pastedText = event.clipboardData.getData("text");
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    const replacement = replaceMaskSelection(
      kind,
      input.value,
      start,
      end,
      pastedText,
    );
    if (replacement === null) {
      event.preventDefault();
      input.setCustomValidity(invalidFormatMessage[kind]);
      input.reportValidity();
      input.setCustomValidity(
        getValidationMessage(kind, draft, min, max, step),
      );
      return;
    }

    event.preventDefault();
    updateValue(
      replacement.value,
      replacement.caretOffset,
      replacement.caretOffset,
    );
  };

  const handleBeforeInput = (event: ReactInputEvent<HTMLInputElement>) => {
    onBeforeInput?.(event);
    if (event.defaultPrevented) return;

    if (kind === "currency") return; // A exclusão monetária tem listener nativo abaixo.
    const inputEvent = event.nativeEvent;
    const inputType = inputEvent.inputType;
    if (typeof inputType !== "string" || !inputType.startsWith("delete")) return;
    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    if (start !== end) {
      const changed = deleteMaskSelection(kind, input.value, start, end);
      event.preventDefault();
      const caretOffset = countMaskCharacters(
        kind,
        changed.value,
        changed.caret,
      );
      updateValue(changed.value, caretOffset, caretOffset);
      return;
    }

    const direction = inputType.includes("Backward")
      ? "backward"
      : "forward";
    const changed = deleteMaskCharacter(kind, input.value, start, direction);
    if (!changed) {
      return;
    }

    event.preventDefault();
    const caretOffset = countMaskCharacters(kind, changed.value, changed.caret);
    updateValue(changed.value, caretOffset, caretOffset);
  };

  useEffect(() => {
    if (kind !== "currency") return;
    const input = inputRef.current;
    if (!input) return;
    const excluir = (event: Event) => {
      const native = event as InputEvent;
      if (!native.cancelable || native.defaultPrevented || !native.inputType?.startsWith("delete")) return;
      const start = input.selectionStart ?? 0, end = input.selectionEnd ?? start;
      // Recorte preserva o comportamento nativo da área de transferência.
      if (native.inputType === "deleteByCut") return;
      const changed = start !== end
        ? deleteMaskSelection(kind, input.value, start, end)
        : deleteMaskCharacter(kind, input.value, start, native.inputType.includes("Backward") ? "backward" : "forward");
      native.preventDefault();
      if (changed) {
        const offset = countMaskCharacters(kind, changed.value, changed.caret);
        updateValue(changed.value, offset, offset);
      }
    };
    input.addEventListener("beforeinput", excluir);
    return () => input.removeEventListener("beforeinput", excluir);
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || (event.key !== "Backspace" && event.key !== "Delete")) {
      return;
    }

    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    if (start !== end && kind !== "currency") return;

    const direction = event.key === "Backspace" ? "backward" : "forward";
    const changed = start !== end
      ? deleteMaskSelection(kind, input.value, start, end)
      : deleteMaskCharacter(kind, input.value, start, direction);
    if (!changed) {
      if (kind === "currency") event.preventDefault();
      return;
    }

    event.preventDefault();
    const caretOffset = countMaskCharacters(kind, changed.value, changed.caret);
    updateValue(changed.value, caretOffset, caretOffset);
  };

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const reset = () => {
      const resetValue = formatMaskValue(kind, resetValueRef.current);
      setDraft(resetValue);
      inputRef.current?.setCustomValidity(getValidationMessage(kind, resetValue, min, max, step));
      onValueChange?.(resetValue);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue, kind, max, min, onValueChange, step, value]);

  const handleBlur: NonNullable<Props["onBlur"]> = (event) => {
    if (kind === "currency" || kind === "percentage") {
      const normalized = normalizeMaskedValue(kind, draft);
      if (normalized !== null) {
        const finalValue = formatMaskValue(kind, normalized);
        setDraft(finalValue);
        onValueChange?.(finalValue);
      }
    }
    onBlur?.(event);
  };

  const resolvedInputMode =
    inputMode ??
    (kind === "phone"
      ? "tel"
      : kind === "currency" || kind === "percentage"
        ? "decimal"
        : "numeric");

  return (
    <input
      {...props}
      ref={inputRef}
      type="text"
      inputMode={resolvedInputMode}
      value={draft}
      min={undefined}
      max={undefined}
      step={undefined}
      onChange={handleChange}
      onPaste={handlePaste}
      onBeforeInput={handleBeforeInput}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    />
  );
}
