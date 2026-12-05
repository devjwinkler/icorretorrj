import { useState } from "react";

import type { PropertyListing } from "../data/properties.mock";
import Icon from "./Icon";
import PropertyPhoto from "./PropertyPhoto";

export type PropertyPurposeFilter = "Todos" | "Venda" | "Aluguel";

interface RecentPropertiesProps {
  properties: PropertyListing[];
  total: number | null;
  isLoading: boolean;
  error: string | null;
  filter: PropertyPurposeFilter;
  search: string;
  onRetry: () => void;
  onFilterChange: (filter: PropertyPurposeFilter) => void;
  onSearchChange: (search: string) => void;
}

const filters: PropertyPurposeFilter[] = ["Todos", "Venda", "Aluguel"];

function formatPrice(property: PropertyListing) {
  const formatted = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(property.price);

  return property.purpose === "ALUGUEL" ? `${formatted}/mês` : formatted;
}

function formatLocation(property: PropertyListing) {
  return [property.neighborhood.trim(), property.city.trim()]
    .filter(Boolean)
    .join(", ");
}

export default function RecentProperties({
  properties,
  total,
  isLoading,
  error,
  filter,
  search,
  onRetry,
  onFilterChange,
  onSearchChange,
}: RecentPropertiesProps) {
  const [queryFocused, setQueryFocused] = useState(false);

  return (
    <section
      id="dashboard"
      className="min-w-0 rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40"
    >
      <div className="border-b border-border-subtle p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-900">
                Imóveis recentes
              </h2>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                {total ?? "—"}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Imóveis publicados, ordenados pelo cadastro mais recente.
            </p>
          </div>
          <div
            className={`flex h-10 w-full items-center gap-2 rounded-xl border px-3 transition sm:w-[210px] ${
              queryFocused
                ? "border-primary bg-surface ring-4 ring-primary/15"
                : "border-border bg-surface-muted"
            }`}
          >
            <Icon name="search" className="size-[17px] shrink-0 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              onFocus={() => setQueryFocused(true)}
              onBlur={() => setQueryFocused(false)}
              placeholder="Buscar por título"
              aria-label="Buscar imóveis por título"
              className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
            />
          </div>
        </div>

        <div
          className="mt-5 flex gap-1 overflow-x-auto"
          role="group"
          aria-label="Filtrar imóveis por finalidade"
        >
          {filters.map((item) => {
            const active = filter === item;

            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(item)}
                className={`shrink-0 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {isLoading ? (
          <div
            role="status"
            className="px-6 py-12 text-center text-sm text-slate-500"
          >
            Carregando imóveis recentes...
          </div>
        ) : error ? (
          <div role="alert" className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-error-strong">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition hover:bg-primary-hover"
            >
              Tentar novamente
            </button>
          </div>
        ) : properties.length > 0 ? (
          properties.map((property) => {
            const fotoPrincipal = property.gallery[0];

            return (
              <article
                key={property.id}
                className="group flex flex-col gap-4 p-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:p-5"
              >
                {fotoPrincipal && (
                  <PropertyPhoto
                    photo={fotoPrincipal}
                    className="h-40 shrink-0 sm:h-[112px] sm:w-[150px]"
                  />
                )}

              <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 sm:min-h-[108px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                      property.purpose === "VENDA"
                        ? "bg-highlight-soft text-highlight-strong"
                        : "bg-primary-soft text-primary"
                    }`}
                  >
                    {property.purpose === "VENDA" ? "À venda" : "Para aluguel"}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-strong">
                    <span className="size-1.5 rounded-full bg-success" />
                    Publicado
                  </span>
                </div>

                <div>
                  <h3 className="truncate text-sm font-semibold text-slate-900 sm:text-[15px]">
                    {property.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-500">
                    {property.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="map-pin" className="size-3.5 text-slate-400" />
                    {formatLocation(property)}
                  </span>
                  {property.area !== undefined && (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="building" className="size-3.5 text-slate-400" />
                      {property.area} m²
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="clock" className="size-3.5 text-slate-400" />
                    {new Intl.DateTimeFormat("pt-BR", {
                      day: "2-digit",
                      month: "short",
                    }).format(new Date(property.publishedAt))}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 sm:min-w-[138px] sm:flex-col sm:items-end sm:justify-center sm:border-0 sm:pt-0">
                <div className="text-left sm:text-right">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    {property.purpose === "ALUGUEL" ? "Valor mensal" : "Preço de venda"}
                  </p>
                  <p className="mt-1 text-base font-semibold tracking-tight text-slate-900">
                    {formatPrice(property)}
                  </p>
                  {property.purpose === "VENDA" && property.entry !== undefined && (
                    <p className="mt-1 text-xs text-slate-500">
                      Entrada:{" "}
                      {new Intl.NumberFormat("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                        maximumFractionDigits: 0,
                      }).format(property.entry)}
                    </p>
                  )}
                </div>
              </div>
              </article>
            );
          })
        ) : (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Icon name="search" />
            </span>
            <p className="mt-3 text-sm font-medium text-slate-700">
              {filter === "Todos" && !search.trim()
                ? "Nenhum imóvel publicado ainda"
                : "Nenhum imóvel encontrado"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {filter === "Todos" && !search.trim()
                ? "Quando houver imóveis publicados, eles aparecerão aqui."
                : "Tente outro título ou finalidade."}
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 px-5 py-3.5 sm:px-6">
        <p className="text-center text-xs text-slate-400">
          Exibindo até cinco imóveis publicados correspondentes aos filtros.
        </p>
      </div>
    </section>
  );
}
