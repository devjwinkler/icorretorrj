import { useEffect, useRef, useState, type FormEvent } from "react";

import Icon from "./Icon";
import {
  ativarCategoriaApi,
  atualizarCategoriaApi,
  criarCategoriaApi,
  desativarCategoriaApi,
  listarCategoriasApi,
  type CategoriaApi,
} from "../services/imovel-api";

type CategoryDialogState =
  | { kind: "create" }
  | { kind: "edit"; category: CategoriaApi }
  | null;

const fieldClassName =
  "h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15";

function CategoryDialog({
  category,
  onClose,
  onSave,
}: {
  category?: CategoriaApi;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(category?.nome ?? "");
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isEditing = Boolean(category);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedName = name.trim();

    if (normalizedName.length < 2) {
      setFormError("O nome da categoria deve ter pelo menos 2 caracteres.");
      return;
    }

    if (normalizedName.length > 100) {
      setFormError("O nome da categoria deve ter no máximo 100 caracteres.");
      return;
    }

    setIsSubmitting(true);
    setFormError("");

    try {
      await onSave(normalizedName);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a categoria. Tente novamente.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-primary-strong/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-5">
      <button
        type="button"
        aria-label="Fechar janela"
        disabled={isSubmitting}
        onClick={onClose}
        className="absolute inset-0 size-full cursor-default disabled:cursor-not-allowed"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-dialog-title"
        className="relative z-10 w-full rounded-t-2xl bg-surface shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-start gap-4 border-b border-border-subtle p-5 sm:p-6">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Icon name="layers" className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-highlight">
              Gerenciamento de categorias
            </p>
            <h2
              id="category-dialog-title"
              className="mt-1 text-lg font-semibold text-foreground"
            >
              {isEditing ? "Editar categoria" : "Nova categoria"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Fechar janela"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
          <div>
            <label
              htmlFor="category-name"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Nome da categoria
            </label>
            <input
              id="category-name"
              name="nome"
              type="text"
              required
              minLength={2}
              maxLength={100}
              autoComplete="off"
              autoFocus
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setFormError("");
              }}
              placeholder="Ex.: Apartamentos"
              className={fieldClassName}
              aria-invalid={Boolean(formError)}
              aria-describedby={formError ? "category-form-error" : "category-name-help"}
            />
            <p id="category-name-help" className="mt-1.5 text-xs text-muted-foreground">
              Informe entre 2 e 100 caracteres. Nomes duplicados não são permitidos.{" "}
              {isEditing
                ? "O identificador existente será preservado."
                : "O identificador será gerado automaticamente."}
            </p>
          </div>

          {formError && (
            <p
              id="category-form-error"
              role="alert"
              className="rounded-xl border border-error-border bg-error-soft px-3.5 py-3 text-sm text-error-strong"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-on-primary/40 border-t-on-primary"
                />
              )}
              {isSubmitting
                ? "Salvando..."
                : isEditing
                  ? "Salvar alterações"
                  : "Cadastrar categoria"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function DeactivateCategoryDialog({
  category,
  error,
  isSubmitting,
  onClose,
  onConfirm,
}: {
  category: CategoriaApi;
  error: string;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-primary-strong/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-5">
      <button
        type="button"
        aria-label="Cancelar desativação"
        disabled={isSubmitting}
        onClick={onClose}
        className="absolute inset-0 size-full cursor-default disabled:cursor-not-allowed"
      />
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="deactivate-category-title"
        aria-describedby="deactivate-category-description"
        className="relative z-10 w-full rounded-t-2xl bg-surface shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="border-b border-border-subtle p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-warning-strong">
            Gerenciamento de categorias
          </p>
          <h2
            id="deactivate-category-title"
            className="mt-1 text-lg font-semibold text-foreground"
          >
            Desativar categoria?
          </h2>
        </div>
        <div className="space-y-5 p-5 sm:p-6">
          <p
            id="deactivate-category-description"
            className="text-sm leading-6 text-muted-foreground"
          >
            A categoria <strong className="text-foreground">{category.nome}</strong>{" "}
            deixará de estar disponível para novos imóveis. Os imóveis já
            associados continuarão vinculados, e a categoria poderá ser reativada
            depois.
          </p>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-error-border bg-error-soft px-3.5 py-3 text-sm text-error-strong"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isSubmitting}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-warning-border bg-warning-soft px-4 py-2.5 text-sm font-semibold text-warning-strong transition hover:bg-warning-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-warning disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-warning-strong/30 border-t-warning-strong"
                />
              )}
              {isSubmitting ? "Desativando..." : "Desativar categoria"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<CategoriaApi[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
  const [dialog, setDialog] = useState<CategoryDialogState>(null);
  const [feedback, setFeedback] = useState("");
  const [confirmingDeactivation, setConfirmingDeactivation] =
    useState<CategoriaApi | null>(null);
  const [pendingCategoryId, setPendingCategoryId] = useState<string | null>(
    null,
  );
  const [categoryActionError, setCategoryActionError] = useState("");
  const categoryActionLock = useRef(false);

  useEffect(() => {
    let active = true;

    setIsLoading(true);
    setLoadError("");

    void listarCategoriasApi()
      .then((result) => {
        if (active) {
          setCategories(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar as categorias. Tente novamente.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadVersion]);

  async function saveCategory(name: string) {
    if (!dialog) {
      return;
    }

    const savedCategory =
      dialog.kind === "edit"
        ? await atualizarCategoriaApi(dialog.category.id, name)
        : await criarCategoriaApi(name);

    setDialog(null);
    setFeedback(
      dialog.kind === "edit"
        ? `Categoria "${savedCategory.nome}" atualizada com sucesso.`
        : `Categoria "${savedCategory.nome}" cadastrada com sucesso.`,
    );
    setReloadVersion((version) => version + 1);
  }

  async function changeCategoryStatus(
    category: CategoriaApi,
    activate: boolean,
  ) {
    if (categoryActionLock.current) {
      return;
    }

    categoryActionLock.current = true;
    setPendingCategoryId(category.id);
    setCategoryActionError("");
    setFeedback("");

    try {
      const updatedCategory = activate
        ? await ativarCategoriaApi(category.id)
        : await desativarCategoriaApi(category.id);

      setConfirmingDeactivation(null);
      setFeedback(
        `Categoria "${updatedCategory.nome}" ${
          activate ? "ativada" : "desativada"
        } com sucesso.`,
      );
      setIsLoading(true);
      setReloadVersion((version) => version + 1);
    } catch (error) {
      setCategoryActionError(
        error instanceof Error
          ? error.message
          : `Não foi possível ${
              activate ? "ativar" : "desativar"
            } a categoria. Tente novamente.`,
      );
    } finally {
      categoryActionLock.current = false;
      setPendingCategoryId(null);
    }
  }

  function requestCategoryDeactivation(category: CategoriaApi) {
    if (pendingCategoryId !== null) {
      return;
    }

    setFeedback("");
    setCategoryActionError("");
    setConfirmingDeactivation(category);
  }

  function renderStatusAction(category: CategoriaApi) {
    const isPending = pendingCategoryId === category.id;
    const isDisabled = isLoading || pendingCategoryId !== null;

    return (
      <button
        type="button"
        onClick={() =>
          category.ativa
            ? requestCategoryDeactivation(category)
            : void changeCategoryStatus(category, true)
        }
        disabled={isDisabled}
        aria-label={`${category.ativa ? "Desativar" : "Ativar"} categoria ${category.nome}`}
        className={`inline-flex min-h-9 items-center justify-center rounded-lg border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
          category.ativa
            ? "border-warning-border bg-warning-soft text-warning-strong hover:bg-warning-border"
            : "border-success-border bg-success-soft text-success-strong hover:bg-success-border"
        }`}
      >
        {isPending
          ? "Atualizando..."
          : category.ativa
            ? "Desativar"
            : "Ativar"}
      </button>
    );
  }

  return (
    <>
      <section aria-labelledby="categories-title">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-sm font-medium text-slate-500">
              Organização do catálogo
            </p>
            <h1
              id="categories-title"
              className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[30px]"
            >
              Categorias
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-500">
              Consulte e mantenha os nomes usados para classificar os imóveis.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFeedback("");
              setDialog({ kind: "create" });
            }}
            disabled={pendingCategoryId !== null}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-on-primary shadow-sm transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon name="plus" className="size-[18px]" />
            Nova categoria
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-highlight-border bg-highlight-soft p-3.5 text-sm text-highlight-strong"
          >
            <p>{feedback}</p>
            <button
              type="button"
              onClick={() => setFeedback("")}
              aria-label="Dispensar aviso"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-highlight-strong/70 hover:bg-highlight/10 hover:text-highlight-strong"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
        )}

        {categoryActionError && !confirmingDeactivation && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-error-border bg-error-soft p-3.5 text-sm text-error-strong"
          >
            <p>{categoryActionError}</p>
            <button
              type="button"
              onClick={() => setCategoryActionError("")}
              aria-label="Dispensar erro"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-error-strong/70 hover:bg-error-border hover:text-error-strong"
            >
              <Icon name="close" className="size-4" />
            </button>
          </div>
        )}

        <section
          aria-label="Categorias cadastradas"
          className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Categorias cadastradas
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {categories.length}{" "}
                {categories.length === 1 ? "categoria" : "categorias"}
              </p>
            </div>
            <span className="hidden rounded-lg bg-highlight-soft px-2.5 py-1.5 text-xs font-medium text-highlight-strong sm:inline-flex">
              Dados carregados da API
            </span>
          </div>

          {isLoading ? (
            <div
              role="status"
              className="px-6 py-14 text-center text-sm text-muted-foreground"
            >
              Carregando categorias...
            </div>
          ) : loadError ? (
            <div role="alert" className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-error-strong">{loadError}</p>
              <button
                type="button"
                onClick={() => setReloadVersion((version) => version + 1)}
                className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition hover:bg-primary-hover"
              >
                Tentar novamente
              </button>
            </div>
          ) : categories.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-highlight-soft text-highlight-strong">
                <Icon name="layers" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Nenhuma categoria cadastrada
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Cadastre a primeira categoria para organizar os imóveis.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFeedback("");
                  setDialog({ kind: "create" });
                }}
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover"
              >
                <Icon name="plus" className="size-4" />
                Criar categoria
              </button>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-surface-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-6 py-3.5">Nome</th>
                      <th scope="col" className="px-6 py-3.5">Identificador</th>
                      <th scope="col" className="px-6 py-3.5">Status</th>
                      <th scope="col" className="px-6 py-3.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {categories.map((category) => (
                      <tr key={category.id} className="transition hover:bg-surface-muted/70">
                        <td className="px-6 py-4">
                          <span className="font-medium text-foreground">{category.nome}</span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="rounded-md bg-surface-muted px-2 py-1 font-mono text-xs text-muted-foreground">
                            {category.slug}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                              category.ativa
                                ? "bg-success-soft text-success-strong"
                                : "bg-surface-muted text-muted-foreground"
                            }`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${
                                category.ativa ? "bg-success" : "bg-subtle-foreground"
                              }`}
                            />
                            {category.ativa ? "Ativa" : "Inativa"}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback("");
                                setDialog({ kind: "edit", category });
                              }}
                              disabled={pendingCategoryId !== null}
                              aria-label={`Editar categoria ${category.nome}`}
                              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-medium text-foreground transition hover:border-primary/30 hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <Icon name="edit" className="size-4" />
                              Editar
                            </button>
                            {renderStatusAction(category)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-border-subtle sm:hidden">
                {categories.map((category) => (
                  <li key={category.id} className="flex items-start justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {category.nome}
                      </p>
                      <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                        {category.slug}
                      </p>
                      <span
                        className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          category.ativa
                            ? "bg-success-soft text-success-strong"
                            : "bg-surface-muted text-muted-foreground"
                        }`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${
                            category.ativa ? "bg-success" : "bg-subtle-foreground"
                          }`}
                        />
                        {category.ativa ? "Ativa" : "Inativa"}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback("");
                          setDialog({ kind: "edit", category });
                        }}
                        disabled={pendingCategoryId !== null}
                        aria-label={`Editar categoria ${category.nome}`}
                        className="inline-flex size-10 items-center justify-center rounded-lg border border-border text-foreground transition hover:border-primary/30 hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Icon name="edit" className="size-4" />
                      </button>
                      {renderStatusAction(category)}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </section>

      {dialog && (
        <CategoryDialog
          category={dialog.kind === "edit" ? dialog.category : undefined}
          onClose={() => setDialog(null)}
          onSave={saveCategory}
        />
      )}
      {confirmingDeactivation && (
        <DeactivateCategoryDialog
          category={confirmingDeactivation}
          error={categoryActionError}
          isSubmitting={pendingCategoryId === confirmingDeactivation.id}
          onClose={() => {
            if (pendingCategoryId === null) {
              setConfirmingDeactivation(null);
              setCategoryActionError("");
            }
          }}
          onConfirm={() =>
            void changeCategoryStatus(confirmingDeactivation, false)
          }
        />
      )}
    </>
  );
}
