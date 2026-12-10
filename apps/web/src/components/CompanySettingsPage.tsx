import { useEffect, useState, type FormEvent } from "react";

import Icon from "./Icon";
import {
  buscarDadosImobiliariaApi,
  salvarDadosImobiliariaApi,
  type DadosImobiliariaApi,
} from "../services/configuracao-api";
import { MaskedInput } from "./MaskedInput";
import {
  normalizeCep,
  normalizePhone,
  type InputMaskKind,
} from "../utils/formatters";

type FieldName = keyof DadosImobiliariaApi;
type FieldErrors = Partial<Record<FieldName, string>>;
type LoadState = "loading" | "ready" | "error";

const EMPTY_FORM: DadosImobiliariaApi = {
  nome: "",
  telefone: "",
  whatsapp: "",
  email: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
};

const fieldClassName =
  "h-11 w-full rounded-xl border bg-surface px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:ring-4";

function normalizarFormulario(
  form: DadosImobiliariaApi,
): DadosImobiliariaApi {
  return {
    nome: form.nome.trim(),
    telefone: normalizePhone(form.telefone),
    whatsapp: normalizePhone(form.whatsapp),
    email: form.email.trim(),
    cep: normalizeCep(form.cep),
    rua: form.rua.trim(),
    numero: form.numero.trim(),
    complemento: form.complemento.trim(),
    bairro: form.bairro.trim(),
    cidade: form.cidade.trim(),
    estado: form.estado.trim().toLocaleUpperCase("pt-BR"),
  };
}

function validarFormulario(form: DadosImobiliariaApi): FieldErrors {
  const errors: FieldErrors = {};

  if (!form.nome) {
    errors.nome = "Informe o nome da imobiliária.";
  }

  if (!form.whatsapp) {
    errors.whatsapp = "Informe o WhatsApp.";
  }

  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = "Informe um e-mail válido.";
  }

  if (form.cep && !/^\d{5}-?\d{3}$/.test(form.cep)) {
    errors.cep = "Informe um CEP válido.";
  }

  if (form.estado && !/^[A-Z]{2}$/.test(form.estado)) {
    errors.estado = "Informe a UF com duas letras.";
  }

  return errors;
}

function SettingsField({
  name,
  label,
  value,
  onChange,
  onInvalid,
  error,
  required = false,
  type = "text",
  autoComplete,
  maxLength,
  pattern,
  inputMode,
  mask,
  placeholder,
  hint,
  className = "",
  invalidMessage,
}: {
  name: FieldName;
  label: string;
  value: string;
  onChange: (name: FieldName, value: string) => void;
  onInvalid: (name: FieldName, message: string) => void;
  error?: string;
  required?: boolean;
  type?: "email" | "tel" | "text";
  autoComplete?: string;
  maxLength?: number;
  pattern?: string;
  inputMode?: "numeric" | "text" | "tel" | "email";
  mask?: InputMaskKind;
  placeholder?: string;
  hint?: string;
  className?: string;
  invalidMessage?: string;
}) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;

  return (
    <div className={className}>
      <label
        htmlFor={`company-${name}`}
        className="mb-1.5 block text-sm font-medium text-foreground"
      >
        {label}
        {required && <span className="ml-1 text-error-strong">*</span>}
      </label>
      {mask ? (
        <MaskedInput
          id={`company-${name}`}
          name={name}
          kind={mask}
          value={value}
          required={required}
          autoComplete={autoComplete}
          maxLength={maxLength}
          pattern={pattern}
          inputMode={inputMode}
          placeholder={placeholder}
          onValueChange={(nextValue) => onChange(name, nextValue)}
          onInvalid={(event) => {
            const message = event.currentTarget.validity.valueMissing
              ? `Informe ${label.toLocaleLowerCase("pt-BR")}.`
              : invalidMessage ?? "Confira o valor informado.";
            onInvalid(name, message);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`${fieldClassName} ${
            error
              ? "border-error focus:border-error focus:ring-error/15"
              : "border-border focus:border-primary focus:ring-primary/15"
          }`}
        />
      ) : (
        <input
          id={`company-${name}`}
          name={name}
          type={type}
          value={value}
          required={required}
          autoComplete={autoComplete}
          maxLength={maxLength}
          pattern={pattern}
          inputMode={inputMode}
          placeholder={placeholder}
          onChange={(event) => onChange(name, event.target.value)}
          onInvalid={(event) => {
            const message = event.currentTarget.validity.valueMissing
              ? `Informe ${label.toLocaleLowerCase("pt-BR")}.`
              : invalidMessage ?? "Confira o valor informado.";
            onInvalid(name, message);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`${fieldClassName} ${
            error
              ? "border-error focus:border-error focus:ring-error/15"
              : "border-border focus:border-primary focus:ring-primary/15"
          }`}
        />
      )}
      {error ? (
        <p id={errorId} className="mt-1.5 text-xs text-error-strong">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="mt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default function CompanySettingsPage() {
  const [form, setForm] = useState<DadosImobiliariaApi>(EMPTY_FORM);
  const [savedForm, setSavedForm] = useState<DadosImobiliariaApi | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;

    setLoadState("loading");
    setLoadError("");

    void buscarDadosImobiliariaApi()
      .then((dados) => {
        if (active) {
          setForm(dados);
          setSavedForm(dados);
          setLoadState("ready");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar os dados da imobiliária. Tente novamente.",
          );
          setLoadState("error");
        }
      });

    return () => {
      active = false;
    };
  }, [loadVersion]);

  const hasUnsavedChanges =
    savedForm !== null &&
    JSON.stringify(normalizarFormulario(form)) !==
      JSON.stringify(normalizarFormulario(savedForm));

  function updateField(name: FieldName, value: string) {
    setForm((current) => ({
      ...current,
      [name]:
        name === "estado" ? value.toLocaleUpperCase("pt-BR").slice(0, 2) : value,
    }));
    setFieldErrors((current) => {
      if (!(name in current)) {
        return current;
      }

      const next = { ...current };
      delete next[name];
      return next;
    });
    setSaveError("");
    setSuccessMessage("");
  }

  function setFieldError(name: FieldName, message: string) {
    setFieldErrors((current) => ({ ...current, [name]: message }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const dadosNormalizados = normalizarFormulario(form);
    const errors = validarFormulario(dadosNormalizados);
    setFieldErrors(errors);
    setSaveError("");
    setSuccessMessage("");

    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSaving(true);

    try {
      const dadosSalvos = await salvarDadosImobiliariaApi(dadosNormalizados);
      setForm(dadosSalvos);
      setSavedForm(dadosSalvos);
      setFieldErrors({});
      setSuccessMessage("Dados da imobiliária salvos com sucesso.");
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar os dados da imobiliária. Tente novamente.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section aria-labelledby="company-settings-title" className="mx-auto max-w-5xl">
      <div className="mb-7">
        <p className="mb-2 text-sm font-medium text-slate-500">
          Preferências do painel
        </p>
        <h1
          id="company-settings-title"
          className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[30px]"
        >
          Dados da imobiliária
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-500">
          Mantenha atualizadas as informações de contato e endereço exibidas
          pela imobiliária.
        </p>
      </div>

      {loadState === "loading" ? (
        <div
          role="status"
          className="rounded-2xl border border-border/80 bg-surface px-6 py-16 text-center shadow-sm shadow-border/40"
        >
          <span
            aria-hidden="true"
            className="mx-auto block size-8 animate-spin rounded-full border-2 border-primary/20 border-t-primary"
          />
          <p className="mt-4 text-sm font-medium text-muted-foreground">
            Carregando dados da imobiliária...
          </p>
        </div>
      ) : loadState === "error" ? (
        <div
          role="alert"
          className="rounded-2xl border border-error-border bg-surface px-6 py-14 text-center shadow-sm shadow-border/40"
        >
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-error-soft text-error-strong">
            <Icon name="info" />
          </span>
          <p className="mt-4 text-sm font-semibold text-error-strong">
            Não foi possível carregar as configurações
          </p>
          <p className="mx-auto mt-1 max-w-lg text-sm leading-6 text-muted-foreground">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => setLoadVersion((version) => version + 1)}
            className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
          >
            Tentar novamente
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {successMessage && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-xl border border-success-border bg-success-soft px-4 py-3.5 text-sm text-success-strong"
            >
              <Icon name="check" className="mt-0.5 size-4 shrink-0" />
              <p>{successMessage}</p>
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="rounded-xl border border-error-border bg-error-soft px-4 py-3.5 text-sm text-error-strong"
            >
              {saveError}
            </div>
          )}

          <section
            aria-labelledby="company-main-section"
            className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40"
          >
            <div className="flex items-start gap-3.5 border-b border-border-subtle px-5 py-4 sm:px-6">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Icon name="building" className="size-5" />
              </span>
              <div>
                <h2
                  id="company-main-section"
                  className="text-sm font-semibold text-foreground"
                >
                  Informações principais
                </h2>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  Nome e canais de contato da imobiliária.
                </p>
              </div>
            </div>

            <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <SettingsField
                name="nome"
                label="Nome da imobiliária"
                value={form.nome}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.nome}
                required
                autoComplete="organization"
                placeholder="Ex.: Imobiliária Central"
                className="sm:col-span-2"
              />
              <SettingsField
                name="whatsapp"
                label="WhatsApp"
                value={form.whatsapp}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.whatsapp}
                required
                type="tel"
                mask="phone"
                autoComplete="tel"
                placeholder="Ex.: (11) 99999-8888"
              />
              <SettingsField
                name="telefone"
                label="Telefone"
                value={form.telefone}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.telefone}
                type="tel"
                mask="phone"
                autoComplete="tel"
                placeholder="Ex.: (11) 3333-4444"
              />
              <SettingsField
                name="email"
                label="E-mail"
                value={form.email}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.email}
                type="email"
                autoComplete="email"
                placeholder="contato@imobiliaria.com.br"
                invalidMessage="Informe um e-mail válido."
                className="sm:col-span-2"
              />
            </div>
          </section>

          <section
            aria-labelledby="company-address-section"
            className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40"
          >
            <div className="flex items-start gap-3.5 border-b border-border-subtle px-5 py-4 sm:px-6">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-highlight-soft text-highlight-strong">
                <Icon name="map-pin" className="size-5" />
              </span>
              <div>
                <h2
                  id="company-address-section"
                  className="text-sm font-semibold text-foreground"
                >
                  Endereço
                </h2>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  Todos os campos de endereço são opcionais.
                </p>
              </div>
            </div>

            <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <SettingsField
                name="cep"
                label="CEP"
                value={form.cep}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.cep}
                maxLength={9}
                mask="cep"
                pattern="[0-9]{5}-?[0-9]{3}"
                inputMode="numeric"
                placeholder="00000-000"
                hint="Informe oito dígitos, com ou sem hífen."
                invalidMessage="Informe um CEP válido."
              />
              <SettingsField
                name="rua"
                label="Rua"
                value={form.rua}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.rua}
                autoComplete="address-line1"
                placeholder="Nome da rua ou avenida"
              />
              <SettingsField
                name="numero"
                label="Número"
                value={form.numero}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.numero}
                autoComplete="address-line2"
                placeholder="Número"
              />
              <SettingsField
                name="complemento"
                label="Complemento"
                value={form.complemento}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.complemento}
                placeholder="Sala, conjunto, bloco..."
              />
              <SettingsField
                name="bairro"
                label="Bairro"
                value={form.bairro}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.bairro}
                autoComplete="address-level3"
                placeholder="Bairro"
              />
              <SettingsField
                name="cidade"
                label="Cidade"
                value={form.cidade}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.cidade}
                autoComplete="address-level2"
                placeholder="Cidade"
              />
              <SettingsField
                name="estado"
                label="Estado/UF"
                value={form.estado}
                onChange={updateField}
                onInvalid={setFieldError}
                error={fieldErrors.estado}
                maxLength={2}
                pattern="[A-Za-z]{2}"
                autoComplete="address-level1"
                placeholder="SP"
                hint="Use a sigla de duas letras."
                invalidMessage="Informe a UF com duas letras."
              />
            </div>
          </section>

          <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-sm shadow-border/40 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-2 text-sm ${
                hasUnsavedChanges
                  ? "text-highlight-strong"
                  : "text-muted-foreground"
              }`}
            >
              {hasUnsavedChanges ? (
                <Icon name="info" className="size-4 shrink-0" />
              ) : (
                <Icon name="check" className="size-4 shrink-0 text-success" />
              )}
              {hasUnsavedChanges
                ? "Você tem alterações não salvas."
                : "Seus dados estão atualizados."}
            </div>
            <button
              type="submit"
              disabled={isSaving || !hasUnsavedChanges}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary shadow-sm transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight disabled:cursor-not-allowed disabled:opacity-55"
            >
              {isSaving ? (
                <>
                  <span
                    aria-hidden="true"
                    className="size-4 animate-spin rounded-full border-2 border-on-primary/40 border-t-on-primary"
                  />
                  Salvando...
                </>
              ) : (
                <>
                  <Icon name="check" className="size-4" />
                  Salvar alterações
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
