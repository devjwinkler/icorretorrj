import { useEffect, useRef, useState, type FormEvent } from "react";

import Icon from "./Icon";
import {
  buscarIdentidadeVisualApi,
  salvarIdentidadeVisualApi,
} from "../services/identidade-visual-api";
import {
  IDENTIDADE_VISUAL_PADRAO,
  obterCorTextoContraste,
  type IdentidadeVisual,
} from "../services/identidade-visual-theme";

type ColorField = keyof IdentidadeVisual;
type ColorErrors = Partial<Record<ColorField, string>>;
type LoadState = "loading" | "ready" | "error";

const COLOR_FIELDS = [
  {
    key: "primaryColor",
    label: "Cor principal",
    description: "Aplicada em elementos principais, como cabeçalhos e botões.",
  },
  {
    key: "secondaryColor",
    label: "Cor secundária",
    description: "Usada em superfícies, áreas de apoio e detalhes do painel.",
  },
  {
    key: "highlightColor",
    label: "Cor de destaque",
    description: "Realça indicadores, seleções e elementos de ênfase.",
  },
] as const satisfies readonly {
  key: ColorField;
  label: string;
  description: string;
}[];

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

function isHexColor(value: string): boolean {
  return HEX_COLOR_PATTERN.test(value);
}

function normalizeColor(value: string): string {
  return value.toUpperCase();
}

function normalizeIdentity(identity: IdentidadeVisual): IdentidadeVisual {
  return {
    primaryColor: normalizeColor(identity.primaryColor),
    secondaryColor: normalizeColor(identity.secondaryColor),
    highlightColor: normalizeColor(identity.highlightColor),
  };
}

function getColorErrors(identity: IdentidadeVisual): ColorErrors {
  const errors: ColorErrors = {};

  for (const field of COLOR_FIELDS) {
    if (!isHexColor(identity[field.key])) {
      errors[field.key] = "Use o formato HEX #RRGGBB.";
    }
  }

  return errors;
}

function hasChanges(current: IdentidadeVisual, saved: IdentidadeVisual | null) {
  return (
    saved !== null &&
    COLOR_FIELDS.some((field) => current[field.key] !== saved[field.key])
  );
}

export default function IdentityVisualSettingsPage() {
  const [identity, setIdentity] = useState<IdentidadeVisual>(
    IDENTIDADE_VISUAL_PADRAO,
  );
  const [savedIdentity, setSavedIdentity] = useState<IdentidadeVisual | null>(
    null,
  );
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<ColorErrors>({});
  const [saveError, setSaveError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const saveLock = useRef(false);

  useEffect(() => {
    let active = true;

    setLoadState("loading");
    setLoadError("");

    void buscarIdentidadeVisualApi()
      .then((result) => {
        if (!active) {
          return;
        }

        const normalized = normalizeIdentity(result);
        setIdentity(normalized);
        setSavedIdentity(normalized);
        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar a identidade visual. Tente novamente.",
        );
        setLoadState("error");
      });

    return () => {
      active = false;
    };
  }, [loadVersion]);

  const unsavedChanges = hasChanges(identity, savedIdentity);

  function updateColor(field: ColorField, value: string) {
    const normalized = normalizeColor(value);
    setIdentity((current) => ({ ...current, [field]: normalized }));
    setFieldErrors((current) => {
      if (isHexColor(normalized)) {
        const next = { ...current };
        delete next[field];
        return next;
      }

      return { ...current, [field]: "Use o formato HEX #RRGGBB." };
    });
    setSaveError("");
    setSuccessMessage("");
  }

  function restoreDefaults() {
    const defaults = { ...IDENTIDADE_VISUAL_PADRAO };
    setIdentity(defaults);
    setFieldErrors({});
    setSaveError("");
    setSuccessMessage("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saveLock.current) {
      return;
    }

    const normalized = normalizeIdentity(identity);
    const errors = getColorErrors(normalized);
    setFieldErrors(errors);
    setSaveError("");
    setSuccessMessage("");

    if (Object.keys(errors).length > 0) {
      return;
    }

    saveLock.current = true;
    setIsSaving(true);

    try {
      const saved = normalizeIdentity(
        await salvarIdentidadeVisualApi(normalized),
      );
      setIdentity(saved);
      setSavedIdentity(saved);
      setFieldErrors({});
      setSuccessMessage("Identidade visual salva com sucesso.");
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a identidade visual. Tente novamente.",
      );
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  }

  const previewIdentity = {
    primaryColor: isHexColor(identity.primaryColor)
      ? identity.primaryColor
      : IDENTIDADE_VISUAL_PADRAO.primaryColor,
    secondaryColor: isHexColor(identity.secondaryColor)
      ? identity.secondaryColor
      : IDENTIDADE_VISUAL_PADRAO.secondaryColor,
    highlightColor: isHexColor(identity.highlightColor)
      ? identity.highlightColor
      : IDENTIDADE_VISUAL_PADRAO.highlightColor,
  };

  return (
    <section aria-labelledby="identity-visual-title">
      <div className="mb-7">
        <p className="mb-2 text-sm font-medium text-slate-500">
          Preferências do painel
        </p>
        <h1
          id="identity-visual-title"
          className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[30px]"
        >
          Identidade visual
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-500">
          Personalize as cores principais do painel. As alterações só serão
          aplicadas ao sistema depois de salvar.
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
            Carregando identidade visual...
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
            Não foi possível carregar a identidade visual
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
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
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

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
            <section
              aria-labelledby="identity-colors-title"
              className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40"
            >
              <div className="border-b border-border-subtle px-5 py-4 sm:px-6">
                <h2
                  id="identity-colors-title"
                  className="text-sm font-semibold text-foreground"
                >
                  Cores da marca
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Informe uma cor HEX ou escolha pelo seletor.
                </p>
              </div>

              <div className="divide-y divide-border-subtle px-5 sm:px-6">
                {COLOR_FIELDS.map((field) => {
                  const error = fieldErrors[field.key];
                  const inputId = `identity-${field.key}`;
                  const errorId = `${inputId}-error`;

                  return (
                    <div
                      key={field.key}
                      className="grid gap-3 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                    >
                      <div>
                        <label
                          htmlFor={inputId}
                          className="text-sm font-medium text-foreground"
                        >
                          {field.label}
                        </label>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          {field.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <input
                          type="color"
                          aria-label={`Selecionar ${field.label.toLocaleLowerCase("pt-BR")}`}
                          value={
                            isHexColor(identity[field.key])
                              ? identity[field.key].toLowerCase()
                              : IDENTIDADE_VISUAL_PADRAO[
                                  field.key
                                ].toLowerCase()
                          }
                          disabled={isSaving}
                          onChange={(event) =>
                            updateColor(field.key, event.target.value)
                          }
                          className="size-11 cursor-pointer rounded-lg border border-border bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-60"
                        />
                        <div>
                          <input
                            id={inputId}
                            type="text"
                            value={identity[field.key]}
                            onChange={(event) =>
                              updateColor(field.key, event.target.value)
                            }
                            disabled={isSaving}
                            maxLength={7}
                            placeholder="#10243B"
                            autoCapitalize="characters"
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={Boolean(error)}
                            aria-describedby={error ? errorId : undefined}
                            pattern="#[0-9A-Fa-f]{6}"
                            className={`h-11 w-28 rounded-xl border bg-surface px-3 font-mono text-sm text-foreground outline-none transition focus:ring-4 sm:w-32 ${
                              error
                                ? "border-error focus:border-error focus:ring-error/15"
                                : "border-border focus:border-primary focus:ring-primary/15"
                            }`}
                          />
                          {error && (
                            <p
                              id={errorId}
                              className="mt-1.5 max-w-40 text-xs text-error-strong"
                            >
                              {error}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section
              aria-labelledby="identity-preview-title"
              className="rounded-2xl border border-border/80 bg-surface p-5 shadow-sm shadow-border/40 sm:p-6"
            >
              <div className="mb-4">
                <h2
                  id="identity-preview-title"
                  className="text-sm font-semibold text-foreground"
                >
                  Pré-visualização
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Exemplo de aplicação das cores no painel.
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-border shadow-sm">
                <div
                  className="flex h-11 items-center gap-2.5 px-3"
                  style={{
                    backgroundColor: previewIdentity.primaryColor,
                    color: obterCorTextoContraste(previewIdentity.primaryColor),
                  }}
                >
                  <span
                    className="flex size-6 items-center justify-center rounded-md"
                    style={{
                      backgroundColor: previewIdentity.secondaryColor,
                      color: obterCorTextoContraste(
                        previewIdentity.secondaryColor,
                      ),
                    }}
                  >
                    <Icon name="building" className="size-3.5" />
                  </span>
                  <span className="text-xs font-semibold">iCorretor</span>
                  <span
                    className="ml-auto size-2 rounded-full"
                    style={{ backgroundColor: previewIdentity.highlightColor }}
                  />
                </div>

                <div className="flex min-h-44">
                  <div
                    className="w-[30%] min-w-20 space-y-3 p-3"
                    style={{
                      backgroundColor: previewIdentity.primaryColor,
                      color: obterCorTextoContraste(previewIdentity.primaryColor),
                    }}
                  >
                    <div className="h-1.5 w-3/4 rounded bg-current opacity-50" />
                    <div
                      className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-medium"
                      style={{
                        backgroundColor: previewIdentity.highlightColor,
                        color: obterCorTextoContraste(
                          previewIdentity.highlightColor,
                        ),
                      }}
                    >
                      <span className="size-1.5 rounded-full bg-current" />
                      Configurações
                    </div>
                    <div className="h-1.5 w-2/3 rounded bg-current opacity-35" />
                  </div>

                  <div
                    className="flex-1 space-y-3 p-3.5"
                    style={{
                      backgroundColor: previewIdentity.secondaryColor,
                      color: obterCorTextoContraste(
                        previewIdentity.secondaryColor,
                      ),
                    }}
                  >
                    <div className="h-2 w-2/5 rounded bg-current opacity-20" />
                    <div className="rounded-lg border border-current/10 p-3">
                      <div className="h-1.5 w-1/2 rounded bg-current opacity-25" />
                      <button
                        type="button"
                        tabIndex={-1}
                        className="mt-3 rounded-md px-3 py-1.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: previewIdentity.primaryColor,
                          color: obterCorTextoContraste(
                            previewIdentity.primaryColor,
                          ),
                        }}
                      >
                        Salvar alterações
                      </button>
                    </div>
                    <div
                      className="h-1 rounded-full"
                      style={{
                        backgroundColor: previewIdentity.highlightColor,
                        width: "38%",
                      }}
                    />
                  </div>
                </div>
              </div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                Esta prévia é independente e não altera o tema atual antes do
                salvamento.
              </p>
            </section>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-surface p-4 shadow-sm shadow-border/40 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-2 text-sm ${
                unsavedChanges
                  ? "text-highlight-strong"
                  : "text-muted-foreground"
              }`}
            >
              {unsavedChanges ? (
                <Icon name="info" className="size-4 shrink-0" />
              ) : (
                <Icon name="check" className="size-4 shrink-0 text-success" />
              )}
              {unsavedChanges
                ? "Você tem alterações não salvas."
                : "Sua identidade visual está atualizada."}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                onClick={restoreDefaults}
                disabled={isSaving}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight disabled:cursor-not-allowed disabled:opacity-55"
              >
                Restaurar padrão
              </button>
              <button
                type="submit"
                disabled={isSaving || !unsavedChanges}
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
          </div>
        </form>
      )}
    </section>
  );
}
