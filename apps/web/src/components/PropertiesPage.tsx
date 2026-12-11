import { useEffect, useState } from "react";

import {
  type PropertyFormValues,
  type PropertyListing,
  type PropertyPhoto,
  type PropertyPurpose,
} from "../data/properties.mock";
import {
  atualizarImovelApi,
  buscarImovelApi,
  excluirImovelApi,
  enviarNovoImovel,
  listarCategoriasApi,
  listarOpcoesFiltrosImoveisApi,
  listarImoveisApi,
  type CategoriaApi,
  type ImoveisPaginacaoApi,
  type ImovelCriadoApi,
  type ImovelListagemApi,
  type OpcoesFiltrosImoveisApi,
} from "../services/imovel-api";
import {
  formatCurrency,
  normalizeCep,
  normalizeCurrency,
} from "../utils/formatters";
import Icon from "./Icon";
import PropertyPhotoView from "./PropertyPhoto";
import PropertyDialog, { type PropertyDialogState } from "./PropertyDialog";

type PurposeFilter = "all" | PropertyPurpose;
const PAGE_SIZE = 20;
const EMPTY_FILTER_OPTIONS: OpcoesFiltrosImoveisApi = {
  bairros: [],
  cidades: [],
  estados: [],
  quartos: [],
  categorias: [],
};

interface PropertiesPageProps {
  canCreate?:boolean; canEdit?:boolean; canDelete?:boolean;
  onReauthenticate: () => void;
}

const fieldClassName =
  "h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15";

function formatCreatedAt(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
}

function formatLocation(property: PropertyListing) {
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

  return [address, region].filter(Boolean).join(" · ");
}

function formatarDecimal(value: number): string {
  return value.toFixed(2);
}

function mapearImovelListagem(imovel: ImovelListagemApi): PropertyListing {
  const fotos: PropertyPhoto[] = imovel.fotoPrincipal
    ? [{
        id: imovel.fotoPrincipal.id,
        caption: "Foto principal",
        url: imovel.fotoPrincipal.url,
      }]
    : [];

  return {
    id: imovel.id,
    slug: imovel.slug,
    title: imovel.titulo,
    description: imovel.descricao,
    category: imovel.categoria.nome,
    categoryId: imovel.categoria.id,
    purpose: imovel.finalidade,
    price: imovel.precoTotal,
    ...(imovel.entrada === null ? {} : { entry: imovel.entrada }),
    street: imovel.logradouro ?? "",
    number: imovel.numero ?? "",
    ...(imovel.complemento ? { complement: imovel.complemento } : {}),
    neighborhood: imovel.bairro ?? "",
    city: imovel.cidade,
    state: imovel.estado,
    ...(imovel.cep ? { postalCode: imovel.cep } : {}),
    ...(imovel.areaPrivativa === null ? {} : { area: Number(imovel.areaPrivativa) }),
    bedrooms: imovel.quartos,
    bathrooms: imovel.banheiros,
    parkingSpaces: imovel.vagas,
    published: imovel.publicado,
    createdAt: imovel.criadoEm,
    publishedAt: imovel.publicadoEm ?? imovel.criadoEm,
    gallery: fotos,
  };
}

function mapearImovelDetalhe(imovel: ImovelCriadoApi): PropertyListing {
  return {
    id: imovel.id,
    slug: imovel.slug,
    title: imovel.titulo,
    description: imovel.descricao,
    category: imovel.categoria.nome,
    categoryId: imovel.categoria.id,
    purpose: imovel.finalidade,
    price: imovel.precoTotal,
    ...(imovel.entrada === null ? {} : { entry: imovel.entrada }),
    street: imovel.logradouro ?? "",
    number: imovel.numero ?? "",
    ...(imovel.complemento ? { complement: imovel.complemento } : {}),
    neighborhood: imovel.bairro ?? "",
    city: imovel.cidade,
    state: imovel.estado,
    ...(imovel.cep ? { postalCode: imovel.cep } : {}),
    ...(imovel.areaPrivativa === null ? {} : { area: Number(imovel.areaPrivativa) }),
    bedrooms: imovel.quartos,
    bathrooms: imovel.banheiros,
    parkingSpaces: imovel.vagas,
    published: imovel.publicado,
    createdAt: imovel.criadoEm,
    publishedAt: imovel.publicadoEm ?? imovel.criadoEm,
    gallery: imovel.fotos.map((foto) => ({
      id: foto.id,
      caption: foto.principal ? "Foto principal" : `Foto ${foto.ordem + 1}`,
      url: foto.url,
    })),
  };
}

function PropertyIdentity({ property }: { property: PropertyListing }) {
  const fotoPrincipal = property.gallery[0];

  return (
    <div className="flex min-w-0 items-start gap-3">
      {fotoPrincipal ? (
        <div className="size-16 shrink-0 overflow-hidden rounded-xl">
          <PropertyPhotoView photo={fotoPrincipal} className="h-full aspect-square" />
        </div>
      ) : (
        <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary">
          <Icon name="building" className="size-[18px]" />
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">
          {property.title}
        </p>
        <p className="mt-1 truncate text-xs text-slate-500">
          {formatLocation(property)}
        </p>
        <p className="mt-1 truncate text-[11px] text-slate-400">
          Ref. {property.id.toUpperCase()}
        </p>
      </div>
    </div>
  );
}

function PurposePrice({ property }: { property: PropertyListing }) {
  const isRental = property.purpose === "ALUGUEL";

  return (
    <div className="space-y-1.5">
      <span
        className={`inline-flex rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${
          isRental
            ? "bg-primary-soft text-primary"
            : "bg-highlight-soft text-highlight-strong"
        }`}
      >
        {isRental ? "Para aluguel" : "À venda"}
      </span>
      <p className="text-sm font-semibold text-slate-900">
        {formatCurrency(property.price)}
        {isRental ? "/mês" : ""}
      </p>
      {!isRental && property.entry !== undefined && (
        <p className="text-xs text-slate-500">
          Entrada: {formatCurrency(property.entry)}
        </p>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  icon,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  icon: "map-pin" | "filter" | "building";
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="relative min-w-0">
      <span className="sr-only">{label}</span>
      <Icon
        name={icon}
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
      />
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className={`${fieldClassName} appearance-none pl-9 pr-9 disabled:cursor-not-allowed disabled:opacity-60`}
        aria-label={label}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon
        name="chevron-down"
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
      />
    </label>
  );
}

function PublishedBadge({ published }: { published: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        published
          ? "bg-success-soft text-success-strong"
          : "bg-surface-muted text-muted-foreground"
      }`}
    >
      <span className={`size-1.5 rounded-full ${published ? "bg-success" : "bg-subtle-foreground"}`} />
      {published ? "Publicado" : "Não publicado"}
    </span>
  );
}

export default function PropertiesPage({
  onReauthenticate, canCreate=true, canEdit=true, canDelete=true,
}: PropertiesPageProps) {
  const [properties, setProperties] = useState<PropertyListing[]>([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<ImoveisPaginacaoApi>({
    pagina: 1,
    limite: PAGE_SIZE,
    total: 0,
    totalPaginas: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [reloadList, setReloadList] = useState(0);
  const [categoryId, setCategoryId] = useState("all");
  const [purpose, setPurpose] = useState<PurposeFilter>("all");
  const [city, setCity] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [neighborhood, setNeighborhood] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [dialog, setDialog] = useState<PropertyDialogState>(null);
  const [feedback, setFeedback] = useState("");
  const [categories, setCategories] = useState<CategoriaApi[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [reloadCategories, setReloadCategories] = useState(0);
  const [filterOptions, setFilterOptions] = useState(EMPTY_FILTER_OPTIONS);
  const [filterOptionsError, setFilterOptionsError] = useState("");
  const [reloadFilterOptions, setReloadFilterOptions] = useState(0);
  const [isOpeningEdit, setIsOpeningEdit] = useState(false);

  useEffect(() => {
    let active = true;
    setCategoriesLoading(true);
    setCategoriesError("");

    void listarCategoriasApi()
      .then((loadedCategories) => {
        if (active) {
          setCategories(loadedCategories);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCategoriesError(
            error instanceof Error ? error.message : "Não foi possível carregar as categorias.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setCategoriesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadCategories]);

  useEffect(() => {
    let active = true;
    setFilterOptionsError("");
    void listarOpcoesFiltrosImoveisApi()
      .then((options) => {
        if (active) setFilterOptions(options);
      })
      .catch((error: unknown) => {
        if (active) {
          setFilterOptionsError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar as opções de filtro.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [reloadFilterOptions]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setListError("");
    setProperties([]);
    setPagination({
      pagina: page,
      limite: PAGE_SIZE,
      total: 0,
      totalPaginas: 0,
    });

    void listarImoveisApi({
      pagina: page,
      limite: PAGE_SIZE,
      ...(categoryId === "all" ? {} : { categoriaId: categoryId }),
      ...(purpose === "all" ? {} : { finalidade: purpose }),
      ...(city === "all" ? {} : { cidade: city }),
      ...(stateFilter === "all" ? {} : { estado: stateFilter }),
      ...(neighborhood === "all" ? {} : { bairro: neighborhood }),
      ...(bedrooms === "all" ? {} : { quartos: Number(bedrooms) }),
    })
      .then((result) => {
        if (active) {
          setProperties(result.imoveis.map(mapearImovelListagem));
          setPagination(result.paginacao);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setPagination({
            pagina: page,
            limite: PAGE_SIZE,
            total: 0,
            totalPaginas: 0,
          });
          setListError(
            error instanceof Error ? error.message : "Não foi possível carregar os imóveis.",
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
  }, [
    categoryId,
    city,
    neighborhood,
    page,
    purpose,
    bedrooms,
    reloadList,
    stateFilter,
  ]);

  function clearFilters() {
    setCategoryId("all");
    setPurpose("all");
    setCity("all");
    setStateFilter("all");
    setNeighborhood("all");
    setBedrooms("all");
    setPage(1);
  }

  const hasActiveFilters =
    categoryId !== "all" ||
    purpose !== "all" ||
    city !== "all" ||
    stateFilter !== "all" ||
    neighborhood !== "all" ||
    bedrooms !== "all";

  async function createProperty(
    values: PropertyFormValues,
    categoriaId: string,
    fotos: readonly File[],
    fotoPrincipal: number,
  ) {
    await enviarNovoImovel({
      dados: {
        titulo: values.title,
        descricao: values.description,
        categoriaId,
        finalidade: values.purpose,
        precoTotal: normalizeCurrency(values.price) ?? values.price,
        ...(values.purpose === "VENDA" && values.entry !== undefined
          ? { entrada: normalizeCurrency(values.entry) ?? values.entry }
          : {}),
        cep: values.postalCode ? normalizeCep(values.postalCode) : null,
        logradouro: values.street || null,
        numero: values.number || null,
        complemento: values.complement || null,
        bairro: values.neighborhood || null,
        cidade: values.city,
        estado: values.state,
        quartos: values.bedrooms ?? 0,
        banheiros: values.bathrooms ?? 0,
        vagas: values.parkingSpaces ?? 0,
        areaPrivativa: values.area === undefined ? null : formatarDecimal(values.area),
      },
      fotos,
      fotoPrincipal,
    });
    setPage(1);
    setReloadList((current) => current + 1);
    setDialog(null);
    setFeedback("Imóvel cadastrado e publicado com sucesso.");
  }

  async function openEdit(property: PropertyListing) {
    setIsOpeningEdit(true);
    setFeedback("Carregando dados do imóvel...");
    try {
      const imovel = await buscarImovelApi(property.id);
      setDialog({ kind: "edit", property: mapearImovelDetalhe(imovel) });
      setFeedback("");
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar os dados do imóvel.",
      );
    } finally {
      setIsOpeningEdit(false);
    }
  }

  async function updateProperty(
    id: string,
    values: PropertyFormValues,
    categoriaId?: string,
  ) {
    await atualizarImovelApi(id, {
      dados: {
        titulo: values.title,
        descricao: values.description,
        ...(categoriaId ? { categoriaId } : {}),
        finalidade: values.purpose,
        precoTotal: normalizeCurrency(values.price) ?? values.price,
        ...(values.purpose === "VENDA" && values.entry !== undefined
          ? { entrada: normalizeCurrency(values.entry) ?? values.entry }
          : { entrada: null }),
        cep: values.postalCode ? normalizeCep(values.postalCode) : null,
        logradouro: values.street || null,
        numero: values.number || null,
        complemento: values.complement || null,
        bairro: values.neighborhood || null,
        cidade: values.city,
        estado: values.state,
        quartos: values.bedrooms ?? 0,
        banheiros: values.bathrooms ?? 0,
        vagas: values.parkingSpaces ?? 0,
        areaPrivativa: values.area === undefined ? null : formatarDecimal(values.area),
      },
    });
    setPage(1);
    setReloadList((current) => current + 1);
    setDialog(null);
    setFeedback("Imóvel atualizado com sucesso.");
  }

  async function deleteProperty(id: string) {
    const result = await excluirImovelApi(id);
    setPage(1);
    setReloadList((current) => current + 1);
    setDialog(null);
    setFeedback(
      result.status === 202
        ? result.message ??
          "Imóvel excluído. A limpeza das fotos permanece pendente."
        : "Imóvel excluído com sucesso.",
    );
  }

  return (
    <>
      <section aria-labelledby="properties-title">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-sm font-medium text-slate-500">
              Cadastro e publicação
            </p>
            <h1
              id="properties-title"
              className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[30px]"
            >
              Imóveis
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-500">
              Consulte os imóveis cadastrados; novos imóveis são publicados ao salvar.
            </p>
          </div>
          {canCreate&&<button
            type="button"
            onClick={() => setDialog({ kind: "new" })}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-on-primary shadow-sm transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
          >
            <Icon name="plus" className="size-[18px]" />
            Novo imóvel
          </button>}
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

        <div className="mb-5 rounded-2xl border border-border/80 bg-surface p-4 shadow-sm shadow-border/30 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <FilterSelect
              label="Filtrar por cidade"
              value={city}
              disabled={filterOptions.cidades.length === 0}
              onChange={(value) => {
                setCity(value);
                setPage(1);
              }}
              icon="map-pin"
              options={[
                { value: "all", label: "Todas as cidades" },
                ...filterOptions.cidades.map((value) => ({ value, label: value })),
              ]}
            />
            <FilterSelect
              label="Filtrar por estado"
              value={stateFilter}
              disabled={filterOptions.estados.length === 0}
              onChange={(value) => {
                setStateFilter(value);
                setPage(1);
              }}
              icon="map-pin"
              options={[
                { value: "all", label: "Todos os estados" },
                ...filterOptions.estados.map((value) => ({ value, label: value })),
              ]}
            />
            <FilterSelect
              label="Filtrar por bairro"
              value={neighborhood}
              disabled={filterOptions.bairros.length === 0}
              onChange={(value) => {
                setNeighborhood(value);
                setPage(1);
              }}
              icon="map-pin"
              options={[
                { value: "all", label: "Todos os bairros" },
                ...filterOptions.bairros.map((value) => ({ value, label: value })),
              ]}
            />
            <FilterSelect
              label="Filtrar por quartos"
              value={bedrooms}
              disabled={filterOptions.quartos.length === 0}
              onChange={(value) => {
                setBedrooms(value);
                setPage(1);
              }}
              icon="building"
              options={[
                { value: "all", label: "Qualquer quantidade" },
                ...filterOptions.quartos.map((value) => ({
                  value: String(value),
                  label: value === 0 ? "Sem quartos" : `${value} ${value === 1 ? "quarto" : "quartos"}`,
                })),
              ]}
            />
            <div>
              <FilterSelect
                label="Filtrar por tipo de imóvel"
                value={categoryId}
                disabled={categoriesLoading}
                onChange={(value) => {
                  setCategoryId(value);
                  setPage(1);
                }}
                icon="filter"
                options={[
                  { value: "all", label: "Todos os tipos" },
                  ...categories.map(({ id, nome, ativa }) => ({
                    value: id,
                    label: ativa ? nome : `${nome} (inativa)`,
                  })),
                ]}
              />
            </div>
            <div>
              <FilterSelect
                label="Filtrar por finalidade"
                value={purpose}
                onChange={(value) => {
                  setPurpose(value as PurposeFilter);
                  setPage(1);
                }}
                icon="filter"
                options={[
                  { value: "all", label: "Todas as finalidades" },
                  { value: "VENDA", label: "Venda" },
                  { value: "ALUGUEL", label: "Aluguel" },
                ]}
              />
            </div>
          </div>
          {hasActiveFilters ? (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={clearFilters}
                className="h-10 rounded-xl px-3 text-sm font-medium text-muted-foreground transition hover:bg-surface-muted hover:text-foreground"
              >
                Limpar filtros
              </button>
            </div>
          ) : null}
          {categoriesError && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-strong"
            >
              <span>{categoriesError}</span>
              <button
                type="button"
                onClick={() => setReloadCategories((current) => current + 1)}
                className="font-semibold underline"
              >
                Tentar novamente
              </button>
            </div>
          )}
          {filterOptionsError && (
            <div
              role="alert"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-strong"
            >
              <span>{filterOptionsError}</span>
              <button
                type="button"
                onClick={() => setReloadFilterOptions((current) => current + 1)}
                className="font-semibold underline"
              >
                Tentar novamente
              </button>
            </div>
          )}
          <div className="mt-3 flex items-center justify-between gap-3 px-1 text-xs text-subtle-foreground lg:hidden">
            <span>
              {pagination.total === 0
                ? "Nenhum imóvel"
                : `${(page - 1) * pagination.limite + 1}–${Math.min(
                    page * pagination.limite,
                    pagination.total,
                  )} de ${pagination.total} imóveis`}
            </span>
          </div>
        </div>

        <section
          aria-label="Lista de imóveis"
          className="@container/property-list min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Imóveis cadastrados
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {pagination.total}{" "}
                {pagination.total === 1 ? "resultado" : "resultados"}
              </p>
            </div>
            <span className="hidden rounded-lg bg-highlight-soft px-2.5 py-1.5 text-xs font-medium text-highlight-strong sm:inline-flex">
              Dados carregados da API
            </span>
          </div>

          {isLoading ? (
            <div role="status" className="px-6 py-14 text-center text-sm text-muted-foreground">
              Carregando imóveis...
            </div>
          ) : listError ? (
            <div role="alert" className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-error-strong">{listError}</p>
              <button
                type="button"
                onClick={() => setReloadList((current) => current + 1)}
                className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition hover:bg-primary-hover"
              >
                Tentar novamente
              </button>
            </div>
          ) : properties.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Icon name="search" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Nenhum imóvel encontrado
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Ajuste a busca ou os filtros e tente novamente.
              </p>
            </div>
          ) : (
            <>
          <div className="hidden @min-[960px]/property-list:block">
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th scope="col" className="w-[28%] px-6 py-3.5">Imóvel</th>
                  <th scope="col" className="w-[19%] px-4 py-3.5">Finalidade e preço</th>
                  <th scope="col" className="w-[13%] px-4 py-3.5">Tipo / quartos</th>
                  <th scope="col" className="w-[12%] px-4 py-3.5">Cadastro</th>
                  <th scope="col" className="w-[11%] px-4 py-3.5">Situação</th>
                  <th scope="col" className="w-[17%] px-4 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {properties.map((property) => (
                  <tr key={property.id} className="transition hover:bg-slate-50/60">
                    <td className="max-w-[360px] px-6 py-4">
                      <PropertyIdentity property={property} />
                    </td>
                    <td className="px-4 py-4">
                      <PurposePrice property={property} />
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="max-w-full break-words rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700">
                          {property.category}
                        </span>
                        {property.bedrooms !== undefined && (
                          <span className="text-xs text-slate-500">
                            {property.bedrooms}{" "}
                            {property.bedrooms === 1 ? "quarto" : "quartos"}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="break-words px-4 py-4 text-sm text-slate-600">
                      {formatCreatedAt(property.createdAt)}
                    </td>
                    <td className="px-4 py-4">
                      <PublishedBadge published={property.published} />
                    </td>
                    <td className="px-4 py-4 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDialog({ kind: "details", property })}
                          className="inline-flex h-10 items-center gap-2 rounded-lg border border-primary/25 bg-secondary px-3.5 text-xs font-semibold text-on-secondary shadow-sm transition hover:border-primary/40 hover:bg-secondary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          <Icon name="eye" className="size-4" />
                          Detalhes
                        </button>
                        {canEdit&&<button
                          type="button"
                          onClick={() => void openEdit(property)}
                          disabled={isOpeningEdit}
                          aria-label={`Editar ${property.title}`}
                          className="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition hover:bg-surface-muted hover:text-foreground"
                        >
                          <Icon name="edit" className="size-4" />
                        </button>}
                        {canDelete&&<button
                          type="button"
                          onClick={() => setDialog({ kind: "delete", property })}
                          aria-label={`Excluir ${property.title}`}
                          className="inline-flex size-10 items-center justify-center rounded-lg border border-error-border bg-error-soft text-error-strong transition hover:bg-error-border"
                        >
                          <Icon name="trash" className="size-4" />
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-100 @min-[960px]/property-list:hidden">
            {properties.map((property) => (
              <article key={property.id} className="p-4 sm:p-5">
                <PropertyIdentity property={property} />
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <PurposePrice property={property} />
                  <span className="max-w-full break-words rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700">
                    {property.category}
                  </span>
                  {property.bedrooms !== undefined && (
                    <span className="max-w-full break-words rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700">
                      {property.bedrooms}{" "}
                      {property.bedrooms === 1 ? "quarto" : "quartos"}
                    </span>
                  )}
                  <PublishedBadge published={property.published} />
                </div>
                <div className="mt-4 rounded-xl bg-slate-50/80 p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Data de cadastro
                  </p>
                  <p className="mt-1.5 text-sm text-slate-700">
                    {formatCreatedAt(property.createdAt)}
                  </p>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setDialog({ kind: "details", property })}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-primary/25 bg-secondary px-2 text-xs font-semibold text-on-secondary"
                  >
                    <Icon name="eye" className="size-4" />
                    Detalhes
                  </button>
                  {canEdit&&<button
                    type="button"
                    onClick={() => void openEdit(property)}
                    disabled={isOpeningEdit}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-2 text-xs font-semibold text-foreground"
                  >
                    <Icon name="edit" className="size-4" />
                    Editar
                  </button>}
                  {canDelete&&<button
                    type="button"
                    onClick={() => setDialog({ kind: "delete", property })}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-error-border bg-error-soft px-2 text-xs font-semibold text-error-strong"
                  >
                    <Icon name="trash" className="size-4" />
                    Excluir
                  </button>}
                </div>
              </article>
            ))}
          </div>

          <div className="border-t border-slate-100 px-5 py-3 text-center text-xs text-slate-400 sm:px-6">
            Lista carregada da API. Edição e exclusão são persistidas no servidor.
          </div>
            </>
          )}
        </section>

        {!isLoading && !listError && pagination.totalPaginas > 1 && (
          <nav
            aria-label="Paginação de imóveis"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3"
          >
            <p className="text-sm text-muted-foreground">
              Página {pagination.pagina} de {pagination.totalPaginas}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="min-h-10 rounded-lg border border-border px-3 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPaginas}
                onClick={() => setPage((current) => Math.min(pagination.totalPaginas, current + 1))}
                className="min-h-10 rounded-lg border border-border px-3 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                Próxima
              </button>
            </div>
          </nav>
        )}
      </section>

      <PropertyDialog
        canEdit={canEdit} canDelete={canDelete}
        dialog={dialog}
        onClose={() => setDialog(null)}
        onEdit={(property) => void openEdit(property)}
        onRequestDelete={(property) => setDialog({ kind: "delete", property })}
        categories={categories}
        categoriesLoading={categoriesLoading}
        categoriesError={categoriesError}
        onReauthenticate={onReauthenticate}
        onCreate={createProperty}
        onUpdate={updateProperty}
        onDelete={deleteProperty}
      />
    </>
  );
}
