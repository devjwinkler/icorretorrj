import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  propertyCategories,
  type PropertyFormValues,
  type PropertyListing,
  type PropertyPurpose,
} from "../data/properties.mock";
import { MissingCsrfTokenError } from "../services/auth-api";
import {
  decimalToCents,
  formatCep,
  formatCurrency,
  normalizeCurrency,
} from "../utils/formatters";
import type { CategoriaApi } from "../services/imovel-api";
import Icon from "./Icon";
import { MaskedInput } from "./MaskedInput";
import PropertyPhoto from "./PropertyPhoto";

export type PropertyDialogState =
  | { kind: "new" }
  | { kind: "edit"; property: PropertyListing }
  | { kind: "details"; property: PropertyListing }
  | { kind: "delete"; property: PropertyListing }
  | null;

interface PropertyDialogProps {
  canEdit?:boolean; canDelete?:boolean;
  dialog: PropertyDialogState;
  onClose: () => void;
  onEdit: (property: PropertyListing) => void;
  onRequestDelete: (property: PropertyListing) => void;
  categories: readonly CategoriaApi[];
  categoriesLoading: boolean;
  categoriesError: string;
  onReauthenticate: () => void;
  onCreate: (
    values: PropertyFormValues,
    categoriaId: string,
    fotos: readonly File[],
    fotoPrincipal: number,
  ) => Promise<void>;
  onUpdate: (
    id: string,
    values: PropertyFormValues,
    categoriaId?: string,
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const primaryButtonClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight";

const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-primary/25 bg-secondary px-4 py-2.5 text-sm font-semibold text-on-secondary transition hover:border-primary/40 hover:bg-secondary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const inputClass =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15";

function purposeLabel(purpose: PropertyPurpose) {
  return purpose === "VENDA" ? "À venda" : "Para aluguel";
}

function DialogFrame({
  title,
  eyebrow,
  onClose,
  children,
}: {
  title: string;
  eyebrow: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-primary-strong/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-5">
      <button
        type="button"
        aria-label="Fechar janela"
        onClick={onClose}
        className="absolute inset-0 size-full cursor-default"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="property-dialog-title"
        className="relative z-10 max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface shadow-2xl sm:max-w-3xl sm:rounded-2xl"
      >
        <div className="flex items-start gap-4 border-b border-border-subtle p-5 sm:p-6">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Icon name="building" className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-highlight">
              {eyebrow}
            </p>
            <h2
              id="property-dialog-title"
              className="mt-1 text-lg font-semibold text-foreground"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-surface-muted hover:text-foreground"
          >
            <Icon name="close" className="size-5" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function PropertyEditor({
  property,
  categories,
  categoriesLoading,
  categoriesError,
  onReauthenticate,
  onClose,
  onCreate,
  onSubmit,
}: {
  property?: PropertyListing;
  categories: readonly CategoriaApi[];
  categoriesLoading: boolean;
  categoriesError: string;
  onReauthenticate?: () => void;
  onClose: () => void;
  onCreate?: (
    values: PropertyFormValues,
    categoriaId: string,
    fotos: readonly File[],
    fotoPrincipal: number,
  ) => Promise<void>;
  onSubmit: (
    values: PropertyFormValues,
    categoriaId?: string,
  ) => Promise<void>;
}) {
  const isNew = property === undefined;
  const originalCategoryId = property?.categoryId ?? "";
  const activeCategories = categories.filter(({ ativa }) => ativa);
  const [title, setTitle] = useState(property?.title ?? "");
  const [description, setDescription] = useState(property?.description ?? "");
  const [category, setCategory] = useState(
    property?.category ?? propertyCategories[0],
  );
  const [categoryId, setCategoryId] = useState(property?.categoryId ?? "");
  const [purpose, setPurpose] = useState<PropertyPurpose>(
    property?.purpose ?? "VENDA",
  );
  const [price, setPrice] = useState(property?.price ?? "");
  const [entry, setEntry] = useState(
    property?.entry ?? "",
  );
  const [street, setStreet] = useState(property?.street ?? "");
  const [number, setNumber] = useState(property?.number ?? "");
  const [complement, setComplement] = useState(property?.complement ?? "");
  const [neighborhood, setNeighborhood] = useState(property?.neighborhood ?? "");
  const [city, setCity] = useState(property?.city ?? "");
  const [state, setState] = useState(property?.state ?? "");
  const [postalCode, setPostalCode] = useState(property?.postalCode ?? "");
  const [area, setArea] = useState(
    property?.area === undefined ? "" : String(property.area),
  );
  const [bedrooms, setBedrooms] = useState(
    property?.bedrooms === undefined ? "" : String(property.bedrooms),
  );
  const [bathrooms, setBathrooms] = useState(
    property?.bathrooms === undefined ? "" : String(property.bathrooms),
  );
  const [parkingSpaces, setParkingSpaces] = useState(
    property?.parkingSpaces === undefined ? "" : String(property.parkingSpaces),
  );
  const [formError, setFormError] = useState("");
  const [isMissingCsrfToken, setIsMissingCsrfToken] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<Array<{ file: File; url: string }>>([]);
  const [mainPhotoIndex, setMainPhotoIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function showFormError(message: string) {
    setIsMissingCsrfToken(false);
    setFormError(message);
  }

  function clearFormError() {
    setIsMissingCsrfToken(false);
    setFormError("");
  }

  useEffect(() => {
    if (categories.length === 0) {
      return;
    }

    if (isNew) {
      const firstActiveCategory = categories.find(({ ativa }) => ativa);
      if (firstActiveCategory) {
        setCategoryId((current) =>
          categories.some(({ id, ativa }) => ativa && id === current)
            ? current
            : firstActiveCategory.id,
        );
        setCategory((current) =>
          categories.some(({ nome, ativa }) => ativa && nome === current)
            ? current
            : firstActiveCategory.nome,
        );
      }
      return;
    }

    if (!categoryId) {
      const matchingCategory = categories.find(({ nome }) => nome === property?.category);
      if (matchingCategory) {
        setCategoryId(matchingCategory.id);
      }
    }
  }, [categories, categoryId, isNew, property?.category]);

  useEffect(() => {
    const previews = photos.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setPhotoPreviews(previews);

    return () => previews.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [photos]);
  const characteristicFields: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    step: string;
  }[] = [
    { label: "Área (m²)", value: area, onChange: setArea, step: "0.01" },
    { label: "Quartos", value: bedrooms, onChange: setBedrooms, step: "1" },
    { label: "Banheiros", value: bathrooms, onChange: setBathrooms, step: "1" },
    { label: "Vagas", value: parkingSpaces, onChange: setParkingSpaces, step: "1" },
  ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsedPrice = normalizeCurrency(price);
    const priceCents = decimalToCents(price);
    const parsedEntry = entry.trim() === "" ? undefined : normalizeCurrency(entry);
    const entryCents = entry.trim() === "" ? undefined : decimalToCents(entry);
    const parsedArea = area.trim() === "" ? undefined : Number(area);
    const parsedBedrooms =
      bedrooms.trim() === "" ? undefined : Number(bedrooms);
    const parsedBathrooms =
      bathrooms.trim() === "" ? undefined : Number(bathrooms);
    const parsedParkingSpaces =
      parkingSpaces.trim() === "" ? undefined : Number(parkingSpaces);

    if (
      parsedPrice === null ||
      priceCents === null ||
      priceCents <= 0n ||
      parsedPrice.split(".")[0].length > 12
    ) {
      showFormError("Informe um preço maior que zero.");
      return;
    }
    if (
      parsedEntry !== undefined &&
      (parsedEntry === null ||
        entryCents === null ||
        entryCents === undefined ||
        entryCents < 0n ||
        entryCents > priceCents ||
        parsedEntry.split(".")[0].length > 12)
    ) {
      showFormError("Informe uma entrada válida, não superior ao preço.");
      return;
    }
    if (
      [parsedArea, parsedBedrooms, parsedBathrooms, parsedParkingSpaces].some(
        (value) => value !== undefined && (!Number.isFinite(value) || value < 0),
      )
    ) {
      showFormError("Área e quantidades devem ser valores não negativos.");
      return;
    }

    if (isNew && !categoryId) {
      showFormError(categoriesError || "Selecione uma categoria para o imóvel.");
      return;
    }

    if (isNew && (photos.length < 1 || photos.length > 10)) {
      showFormError("Selecione de 1 a 10 fotos para o imóvel.");
      return;
    }

    const values: PropertyFormValues = {
      title: title.trim(),
      description: description.trim(),
      category,
      purpose,
      price: parsedPrice,
      ...(purpose === "VENDA" && parsedEntry !== undefined && parsedEntry !== null
        ? { entry: parsedEntry }
        : {}),
      street: street.trim(),
      number: number.trim(),
      ...(complement.trim() ? { complement: complement.trim() } : {}),
      neighborhood: neighborhood.trim(),
      city: city.trim(),
      state: state.trim().toUpperCase(),
      ...(postalCode.trim() ? { postalCode: postalCode.trim() } : {}),
      ...(parsedArea === undefined ? {} : { area: parsedArea }),
      ...(parsedBedrooms === undefined ? {} : { bedrooms: parsedBedrooms }),
      ...(parsedBathrooms === undefined ? {} : { bathrooms: parsedBathrooms }),
      ...(parsedParkingSpaces === undefined ? {} : { parkingSpaces: parsedParkingSpaces }),
    };

    if (!isNew) {
      if (!categoryId) {
        showFormError(categoriesError || "Selecione uma categoria para o imóvel.");
        return;
      }

      setIsSubmitting(true);
      clearFormError();
      try {
        await onSubmit(
          values,
          categoryId !== originalCategoryId ? categoryId : undefined,
        );
      } catch (error) {
        if (error instanceof MissingCsrfTokenError) {
          setFormError(error.message);
          setIsMissingCsrfToken(true);
        } else {
          showFormError(
            error instanceof Error
              ? error.message
              : "Não foi possível atualizar o imóvel.",
          );
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!onCreate) {
      return;
    }

    setIsSubmitting(true);
    clearFormError();
    try {
      await onCreate(values, categoryId, photos, mainPhotoIndex);
    } catch (error) {
      if (error instanceof MissingCsrfTokenError) {
        setFormError(error.message);
        setIsMissingCsrfToken(true);
      } else {
        showFormError(
          error instanceof Error ? error.message : "Não foi possível cadastrar o imóvel.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function selecionarFotos(event: ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(event.target.files ?? []);

    if (arquivos.length > 10) {
      showFormError("Selecione no máximo 10 fotos.");
      event.target.value = "";
      return;
    }

    if (arquivos.some((arquivo) => !["image/jpeg", "image/png", "image/webp"].includes(arquivo.type))) {
      showFormError("Envie somente imagens JPEG, PNG ou WebP.");
      event.target.value = "";
      return;
    }

    if (arquivos.some((arquivo) => arquivo.size > 5 * 1024 * 1024)) {
      showFormError("Cada foto deve ter no máximo 5 MB.");
      event.target.value = "";
      return;
    }

    setPhotos(arquivos);
    setMainPhotoIndex(0);
    clearFormError();
  }

  return (
    <DialogFrame
      title={isNew ? "Novo imóvel" : "Editar imóvel"}
      eyebrow={isNew ? "Novo cadastro" : "Edição do imóvel"}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-sm font-medium text-foreground">Título</span>
            <input
              required
              maxLength={180}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className={inputClass}
              placeholder="Ex.: Apartamento com varanda em Copacabana"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-foreground">
              Tipo de imóvel
            </span>
            {isNew ? (
              <select
                required
                disabled={categoriesLoading || activeCategories.length === 0}
                value={categoryId}
                onChange={(event) => {
                  const selected = categories.find(({ id }) => id === event.target.value);
                  setCategoryId(event.target.value);
                  setCategory(selected?.nome ?? "");
                }}
                className={inputClass}
              >
                {activeCategories.length === 0 ? (
                  <option value="">{categoriesLoading ? "Carregando..." : "Sem categorias ativas"}</option>
                ) : (
                  activeCategories.map((item) => (
                      <option key={item.id} value={item.id}>{item.nome}</option>
                    ))
                )}
              </select>
            ) : (
              <select
                required
                disabled={categoriesLoading || categories.length === 0}
                value={categoryId}
                onChange={(event) => {
                  const selected = categories.find(({ id }) => id === event.target.value);
                  setCategoryId(event.target.value);
                  setCategory(selected?.nome ?? "");
                }}
                className={inputClass}
              >
                {property &&
                  (!categories.find(({ id }) => id === property.categoryId) ||
                    !categories.find(({ id }) => id === property.categoryId)?.ativa) && (
                    <option value={property.categoryId ?? ""} disabled>
                      {property.category} (inativa)
                    </option>
                  )}
                {categories.map((item) => (
                  item.ativa ? (
                    <option key={item.id} value={item.id}>{item.nome}</option>
                  ) : null
                ))}
              </select>
            )}
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-foreground">Finalidade</span>
            <select
              value={purpose}
              onChange={(event) => {
                const nextPurpose = event.target.value as PropertyPurpose;
                setPurpose(nextPurpose);
                if (nextPurpose === "ALUGUEL") {
                  setEntry("");
                }
              }}
              className={inputClass}
            >
              <option value="VENDA">Venda</option>
              <option value="ALUGUEL">Aluguel</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-foreground">
              {purpose === "VENDA" ? "Preço de venda (R$)" : "Aluguel mensal (R$)"}
            </span>
            <MaskedInput
              required
              kind="currency"
              min="0.01"
              step="0.01"
              value={price}
              onValueChange={setPrice}
              className={inputClass}
            />
          </label>

          {purpose === "VENDA" && (
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">
                Entrada (opcional)
              </span>
              <MaskedInput
                kind="currency"
                min="0"
                step="0.01"
                value={entry}
                onValueChange={setEntry}
                className={inputClass}
                placeholder="Deixe vazio se não houver"
              />
            </label>
          )}

          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-sm font-medium text-foreground">Descrição</span>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={`${inputClass} resize-y py-3`}
              placeholder="Descreva o imóvel."
            />
          </label>
        </div>

        <section aria-labelledby="physical-details-heading">
          <h3
            id="physical-details-heading"
            className="mb-3 text-sm font-semibold text-foreground"
          >
            Dados do imóvel
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-sm font-medium text-foreground">Logradouro</span>
              <input
                value={street}
                onChange={(event) => setStreet(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">Número</span>
              <input
                value={number}
                onChange={(event) => setNumber(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">Complemento</span>
              <input
                value={complement}
                onChange={(event) => setComplement(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">Bairro</span>
              <input
                value={neighborhood}
                onChange={(event) => setNeighborhood(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">CEP (opcional)</span>
              <MaskedInput
                kind="cep"
                value={postalCode}
                onValueChange={setPostalCode}
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">Cidade</span>
              <input
                required
                value={city}
                onChange={(event) => setCity(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">Estado (UF)</span>
              <input
                required
                minLength={2}
                maxLength={2}
                value={state}
                onChange={(event) => setState(event.target.value.toUpperCase())}
                className={inputClass}
                placeholder="SP"
              />
            </label>
          </div>
        </section>

        <section aria-label="Características físicas" className="grid gap-4 sm:grid-cols-4">
          {characteristicFields.map(({ label, value, onChange, step }) => (
            <label key={label} className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">{label}</span>
              <input
                type="number"
                min="0"
                step={step}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className={inputClass}
              />
            </label>
          ))}
        </section>

        {isNew && (
        <section aria-label="Fotos do imóvel" className="space-y-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-sm font-medium text-foreground">Fotos</h3>
            <span className="text-xs text-muted-foreground">
              De 1 a 10 imagens; escolha uma principal
            </span>
          </div>
          <input
            required
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={selecionarFotos}
            className="block w-full text-sm text-muted-foreground file:mr-4 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-2 file:font-semibold file:text-primary hover:file:bg-highlight-soft"
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photoPreviews.map(({ file, url }, index) => (
              <label key={`${file.name}-${file.lastModified}-${index}`} className="relative cursor-pointer overflow-hidden rounded-xl border border-border">
                <img src={url} alt={`Prévia de ${file.name}`} className="aspect-[4/3] w-full object-cover" />
                <span className="absolute left-2 top-2 rounded bg-surface/90 px-2 py-1 text-xs font-medium text-foreground">
                  <input
                    type="radio"
                    name="fotoPrincipal"
                    checked={mainPhotoIndex === index}
                    onChange={() => setMainPhotoIndex(index)}
                    className="mr-1.5"
                  />
                  Principal
                </span>
              </label>
            ))}
          </div>
        </section>
        )}

        {formError && (
          <div role="alert" className="space-y-2 text-sm font-medium text-error-strong">
            <p>{formError}</p>
            {isMissingCsrfToken && onReauthenticate && (
              <button
                type="button"
                onClick={onReauthenticate}
                className={secondaryButtonClass}
              >
                Fazer login nesta aba
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancelar
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButtonClass}>
            <Icon name="check" className="size-4" />
            {isSubmitting ? "Enviando..." : isNew ? "Salvar e publicar" : "Aplicar edição"}
          </button>
        </div>
      </form>
    </DialogFrame>
  );
}

export default function PropertyDialog({
  dialog,
  onClose,
  onEdit,
  onRequestDelete,
  categories,
  categoriesLoading,
  categoriesError,
  onReauthenticate,
  onCreate,
  onUpdate,
  onDelete, canEdit=true, canDelete=true,
}: PropertyDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [isDeleteMissingCsrf, setIsDeleteMissingCsrf] = useState(false);

  useEffect(() => {
    if (!dialog) {
      return;
    }

    setDeleteError("");
    setIsDeleting(false);
    setIsDeleteMissingCsrf(false);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialog, onClose]);

  if (!dialog) {
    return null;
  }

  if (dialog.kind === "new") {
    return (
      <PropertyEditor
        key="new-property"
        categories={categories}
        categoriesLoading={categoriesLoading}
        categoriesError={categoriesError}
        onReauthenticate={onReauthenticate}
        onClose={onClose}
        onCreate={onCreate}
        onSubmit={async () => {}}
      />
    );
  }

  if (dialog.kind === "edit") {
    return (
      <PropertyEditor
        key={`edit-${dialog.property.id}`}
        property={dialog.property}
        categories={categories}
        categoriesLoading={categoriesLoading}
        categoriesError={categoriesError}
        onReauthenticate={onReauthenticate}
        onClose={onClose}
        onSubmit={(values, categoryId) =>
          onUpdate(dialog.property.id, values, categoryId)
        }
      />
    );
  }

  if (dialog.kind === "delete") {
    const property = dialog.property;

    async function confirmarExclusao() {
      setIsDeleting(true);
      setDeleteError("");
      setIsDeleteMissingCsrf(false);
      try {
        await onDelete(property.id);
      } catch (error) {
        if (error instanceof MissingCsrfTokenError) {
          setDeleteError(error.message);
          setIsDeleteMissingCsrf(true);
        } else {
          const message =
            error instanceof Error
              ? error.message
              : "Não foi possível excluir o imóvel.";
          setDeleteError(message);
          if (/sessão|session|login/i.test(message)) {
            setIsDeleteMissingCsrf(true);
          }
        }
      } finally {
        setIsDeleting(false);
      }
    }

    return (
      <DialogFrame
        title="Excluir imóvel?"
        eyebrow="Exclusão permanente"
        onClose={onClose}
      >
        <div className="space-y-5 p-5 sm:p-6">
          <p className="text-sm leading-6 text-muted-foreground">
            <span className="font-semibold text-foreground">
              {dialog.property.title}
            </span>{" "}
            será removido permanentemente do cadastro.
          </p>
          <p className="rounded-xl border border-warning-border bg-warning-soft p-3.5 text-sm text-warning-strong">
            As fotos poderão permanecer temporariamente na fila de limpeza.
          </p>
          {isDeleteMissingCsrf && (
            <div role="alert" className="space-y-2 text-sm font-medium text-error-strong">
              <p>{deleteError}</p>
              {deleteError && (
                <button
                  type="button"
                  onClick={onReauthenticate}
                  className={secondaryButtonClass}
                >
                  Fazer login nesta aba
                </button>
              )}
            </div>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className={secondaryButtonClass}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void confirmarExclusao()}
              disabled={isDeleting}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-error-border bg-error-soft px-4 py-2.5 text-sm font-semibold text-error-strong transition hover:bg-error-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error"
            >
              <Icon name="trash" className="size-4" />
              {isDeleting ? "Excluindo..." : "Confirmar exclusão"}
            </button>
          </div>
        </div>
      </DialogFrame>
    );
  }

  const { property } = dialog;
  const isRental = property.purpose === "ALUGUEL";
  const fotoPrincipal = property.gallery[0];
  const street = property.street.trim();
  const number = property.number.trim();
  const complement = property.complement?.trim();
  const neighborhood = property.neighborhood.trim();
  const city = property.city.trim();
  const state = property.state.trim();
  const streetAddress =
    street && number
      ? `${street}, ${number}`
      : street || number;
  const address = [streetAddress, complement].filter(Boolean).join(" · ");
  const locality = [neighborhood, city].filter(Boolean).join(", ");
  const region =
    locality && state
      ? `${locality} — ${state}`
      : locality || state;

  return (
    <DialogFrame
      title={property.title}
      eyebrow={purposeLabel(property.purpose)}
      onClose={onClose}
    >
      <div className="space-y-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              property.published
                ? "bg-success-soft text-success-strong"
                : "bg-surface-muted text-muted-foreground"
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${
                property.published ? "bg-success" : "bg-subtle-foreground"
              }`}
            />
            {property.published ? "Publicado" : "Não publicado"}
          </span>
          <span className="text-xs text-muted-foreground">
            Ref. {property.id.toUpperCase()}
          </span>
          {property.published && <a href={`/imoveis/${encodeURIComponent(property.slug)}`} target="_blank" rel="noopener noreferrer" className={primaryButtonClass}><Icon name="eye" className="size-4"/>Ver anúncio</a>}
        </div>

        {fotoPrincipal ? (
          <div className="max-w-md">
            <PropertyPhoto
              photo={fotoPrincipal}
              className="aspect-[4/3]"
            />
          </div>
        ) : (
          <p className="rounded-xl border border-border bg-surface-muted p-4 text-sm text-muted-foreground">
            Foto principal não disponível.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(220px,0.7fr)]">
          <section>
            <h3 className="text-sm font-semibold text-foreground">
              Dados do imóvel
            </h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {property.description}
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-muted-foreground">Tipo</dt>
                <dd className="mt-1 text-sm font-medium text-foreground">
                  {property.category}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Área</dt>
                <dd className="mt-1 text-sm font-medium text-foreground">
                  {property.area === undefined ? "Não informada" : `${property.area} m²`}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">Endereço</dt>
                <dd className="mt-1 text-sm font-medium text-foreground">
                  {address || "Não informado"}
                  {region && (
                    <span className="block font-normal text-muted-foreground">
                      {region}
                    </span>
                  )}
                </dd>
              </div>
              {property.postalCode && (
                <div>
                  <dt className="text-xs text-muted-foreground">CEP</dt>
                  <dd className="mt-1 text-sm font-medium text-foreground">
                    {formatCep(property.postalCode)}
                  </dd>
                </div>
              )}
              {property.bedrooms !== undefined && (
                <div>
                  <dt className="text-xs text-muted-foreground">Quartos</dt>
                  <dd className="mt-1 text-sm font-medium text-foreground">
                    {property.bedrooms}
                  </dd>
                </div>
              )}
              {property.bathrooms !== undefined && (
                <div>
                  <dt className="text-xs text-muted-foreground">Banheiros</dt>
                  <dd className="mt-1 text-sm font-medium text-foreground">
                    {property.bathrooms}
                  </dd>
                </div>
              )}
              {property.parkingSpaces !== undefined && (
                <div>
                  <dt className="text-xs text-muted-foreground">Vagas</dt>
                  <dd className="mt-1 text-sm font-medium text-foreground">
                    {property.parkingSpaces}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="h-fit rounded-xl border border-border bg-surface-muted p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {isRental ? "Aluguel mensal" : "Preço de venda"}
            </p>
            <p className="mt-1 text-xl font-semibold text-primary">
              {formatCurrency(property.price)}
              {isRental ? "/mês" : ""}
            </p>
            {!isRental && property.entry !== undefined && (
              <p className="mt-2 text-sm text-muted-foreground">
                Entrada: {formatCurrency(property.entry)}
              </p>
            )}
            <div className="mt-4 border-t border-border pt-3">
              <p className="text-xs font-medium text-muted-foreground">Finalidade</p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                {purposeLabel(property.purpose)}
              </p>
            </div>
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              A finalidade, o preço e as fotos pertencem a este cadastro único.
            </p>
          </section>
        </div>

        <div className="rounded-xl border border-highlight-border bg-highlight-soft p-3.5 text-sm text-highlight-strong">
          Dados carregados do servidor. Edição e exclusão são persistidas no servidor.
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:justify-between">
          {canDelete&&<button
            type="button"
            onClick={() => onRequestDelete(property)}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-error-border bg-error-soft px-4 py-2.5 text-sm font-semibold text-error-strong transition hover:bg-error-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error"
          >
            <Icon name="trash" className="size-4" />
            Excluir imóvel
          </button>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" onClick={onClose} className={secondaryButtonClass}>
              Fechar
            </button>
            {canEdit&&<button
              type="button"
              onClick={() => onEdit(property)}
              className={primaryButtonClass}
            >
              <Icon name="edit" className="size-4" />
              Editar imóvel
            </button>}
          </div>
        </div>
      </div>
    </DialogFrame>
  );
}
