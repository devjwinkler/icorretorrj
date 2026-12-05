import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import BrandLogo from "./BrandLogo";
import {
  buscarLogotipoAdminApi,
  removerLogotipoAdminApi,
  salvarLogotipoAdminApi,
  type LogotipoMetadadosApi,
} from "../services/logotipo-api";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

type LoadState = "loading" | "ready" | "error";

interface LogoSettingsPageProps {
  logotipo: LogotipoMetadadosApi | null;
  onLogotipoChange: (logotipo: LogotipoMetadadosApi | null) => void;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function formatFileSize(size: number): string {
  return `${(size / (1024 * 1024)).toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  })} MB`;
}

export default function LogoSettingsPage({
  logotipo,
  onLogotipoChange,
}: LogoSettingsPageProps) {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const adminLogotipoRequest = useRef<
    Promise<LogotipoMetadadosApi | null> | null
  >(null);
  const operationLock = useRef(false);
  const isBusy = isSaving || isRemoving;

  useEffect(() => {
    let active = true;

    setLoadState("loading");
    setLoadError("");

    let request = adminLogotipoRequest.current;
    if (!request) {
      request = buscarLogotipoAdminApi();
      adminLogotipoRequest.current = request;
    }

    void request
      .then((result) => {
        if (active) {
          onLogotipoChange(result);
          setLoadState("ready");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            getErrorMessage(
              error,
              "Não foi possível carregar o logotipo. Tente novamente.",
            ),
          );
          setLoadState("error");
        }
      })
      .finally(() => {
        if (adminLogotipoRequest.current === request) {
          adminLogotipoRequest.current = null;
        }
      });

    return () => {
      active = false;
    };
  }, [loadVersion, onLogotipoChange]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0] ?? null;
    setSelectedFile(null);
    setFileError("");
    setActionError("");
    setSuccessMessage("");
    setConfirmRemoval(false);

    if (!file) {
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setFileError("O arquivo deve ter no máximo 5 MB.");
      event.currentTarget.value = "";
      return;
    }

    if (!SUPPORTED_MIME_TYPES.has(file.type.toLowerCase())) {
      setFileError("Selecione uma imagem PNG, JPEG ou WebP.");
      event.currentTarget.value = "";
      return;
    }

    setSelectedFile(file);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      !selectedFile ||
      loadState !== "ready" ||
      operationLock.current
    ) {
      return;
    }

    operationLock.current = true;
    setIsSaving(true);
    setActionError("");
    setSuccessMessage("");

    try {
      const savedLogotipo = await salvarLogotipoAdminApi(selectedFile);
      onLogotipoChange(savedLogotipo);
      setSelectedFile(null);
      setConfirmRemoval(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setSuccessMessage("Logotipo salvo com sucesso.");
    } catch (error) {
      setActionError(
        getErrorMessage(
          error,
          "Não foi possível salvar o logotipo. Tente novamente.",
        ),
      );
    } finally {
      operationLock.current = false;
      setIsSaving(false);
    }
  }

  async function handleRemove() {
    if (!logotipo || loadState !== "ready" || operationLock.current) {
      return;
    }

    operationLock.current = true;
    setIsRemoving(true);
    setActionError("");
    setSuccessMessage("");

    try {
      await removerLogotipoAdminApi();
      onLogotipoChange(null);
      setSelectedFile(null);
      setConfirmRemoval(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setSuccessMessage("Logotipo removido com sucesso.");
    } catch (error) {
      setActionError(
        getErrorMessage(
          error,
          "Não foi possível remover o logotipo. Tente novamente.",
        ),
      );
    } finally {
      operationLock.current = false;
      setIsRemoving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Logotipo da imobiliária
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Gerencie a marca exibida no painel administrativo e na tela de login.
        </p>
      </div>

      {loadState === "loading" && (
        <p
          role="status"
          className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground"
        >
          Carregando o logotipo atual...
        </p>
      )}

      {loadState === "error" && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-error-border bg-error-soft px-4 py-3 text-sm text-error-strong sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setLoadVersion((version) => version + 1)}
            className="shrink-0 self-start rounded-lg border border-error-border bg-surface px-3 py-1.5 text-xs font-semibold transition hover:bg-error-soft sm:self-auto"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="rounded-xl border border-success-border bg-success-soft px-4 py-3 text-sm text-success-strong"
        >
          {successMessage}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-error-border bg-error-soft px-4 py-3 text-sm text-error-strong"
        >
          {actionError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
          <h3 className="text-sm font-semibold text-foreground">
            Logotipo atual
          </h3>
          <div className="mt-4 flex min-h-40 items-center justify-center rounded-xl border border-dashed border-border bg-surface-muted p-5">
            <BrandLogo
              logotipo={logotipo}
              className="size-24"
              imageClassName="rounded-xl bg-surface p-2"
              fallbackClassName="bg-primary-soft text-primary"
              iconClassName="size-10"
            />
          </div>
          {logotipo ? (
            <p className="mt-3 text-center text-xs text-muted-foreground">
              {logotipo.format.toUpperCase()} · {logotipo.width} ×{" "}
              {logotipo.height} px
            </p>
          ) : (
            <p className="mt-3 text-center text-sm text-muted-foreground">
              Nenhum logotipo cadastrado. A marca padrão será exibida.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
          <h3 className="text-sm font-semibold text-foreground">
            {logotipo ? "Substituir logotipo" : "Cadastrar logotipo"}
          </h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Envie uma imagem PNG, JPEG ou WebP de até 5 MB. O arquivo será
            validado e convertido pelo servidor.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="company-logo-file"
                className="mb-2 block text-sm font-medium text-foreground"
              >
                Arquivo do logotipo
              </label>
              <input
                ref={fileInputRef}
                id="company-logo-file"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleFileChange}
                disabled={isBusy || loadState !== "ready"}
                aria-invalid={fileError ? "true" : undefined}
                aria-describedby={
                  fileError
                    ? "company-logo-file-hint company-logo-file-error"
                    : "company-logo-file-hint"
                }
                className="block w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary hover:file:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-60"
              />
              <p
                id="company-logo-file-hint"
                className="mt-2 text-xs leading-5 text-muted-foreground"
              >
                Formatos aceitos: PNG, JPEG e WebP. Tamanho máximo: 5 MB.
              </p>
              {fileError && (
                <p
                  id="company-logo-file-error"
                  role="alert"
                  className="mt-2 text-xs text-error-strong"
                >
                  {fileError}
                </p>
              )}
              {selectedFile && (
                <p className="mt-2 truncate text-xs text-muted-foreground">
                  Selecionado: {selectedFile.name} (
                  {formatFileSize(selectedFile.size)})
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                !selectedFile ||
                isBusy ||
                loadState !== "ready"
              }
              className="flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus:outline-none focus:ring-4 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving
                ? "Salvando..."
                : logotipo
                  ? "Substituir logotipo"
                  : "Cadastrar logotipo"}
            </button>
          </form>

          {logotipo && (
            <div className="mt-5 border-t border-border pt-5">
              {confirmRemoval ? (
                <div
                  role="group"
                  aria-label="Confirmar remoção do logotipo"
                  className="space-y-3"
                >
                  <p className="text-sm text-foreground">
                    Remover o logotipo e voltar à marca padrão?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRemoval(false)}
                      disabled={isBusy}
                      className="h-10 rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemove()}
                      disabled={isBusy || loadState !== "ready"}
                      className="h-10 rounded-xl bg-error-strong px-4 text-sm font-semibold text-white transition hover:bg-error disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isRemoving ? "Removendo..." : "Confirmar remoção"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActionError("");
                    setSuccessMessage("");
                    setConfirmRemoval(true);
                  }}
                  disabled={isBusy || loadState !== "ready"}
                  className="h-10 rounded-xl border border-error-border px-4 text-sm font-semibold text-error-strong transition hover:bg-error-soft disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Remover logotipo
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
