import Icon from "./Icon";
import PropertyPhoto from "./PropertyPhoto";
import PublicLink from "./PublicLink";
import type { Navigate } from "../services/browser-router";
import type { PublicImovelListagem } from "../services/public-imovel-api";
import { formatCurrency } from "../utils/formatters";
import ContactBrokerButton from "./ContactBrokerButton";

function formatLocation(property: PublicImovelListagem): string {
  const locality = [property.bairro, property.cidade].filter(Boolean).join(", ");
  return [locality, property.estado].filter(Boolean).join(" — ");
}

export default function PublicPropertyCard({
  property,
  navigate,
}: {
  property: PublicImovelListagem;
  navigate: Navigate;
}) {
  const isRental = property.finalidade === "ALUGUEL";
  const photo = property.fotoPrincipal;
  const href = `/imoveis/${encodeURIComponent(property.slug)}`;

  return (
    <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/10">
      <PublicLink
        to={href}
        navigate={navigate}
        className="block focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#c69a45]"
        aria-label={`Ver detalhes: ${property.titulo}`}
      >
        <div className="relative overflow-hidden bg-slate-100">
          {photo ? (
            <PropertyPhoto
              photo={{
                id: property.slug,
                caption: photo.textoAlternativo ?? `Foto de ${property.titulo}`,
                url: photo.url,
              }}
              className="aspect-[4/3] rounded-none transition duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400">
              <span className="flex size-14 items-center justify-center rounded-2xl border border-white/80 bg-white/70 text-[#10243b]">
                <Icon name="building" className="size-7" />
              </span>
            </div>
          )}
          <span className="absolute left-4 top-4 rounded-full bg-[#10243b]/90 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white">
            {isRental ? "Aluguel" : "Venda"}
          </span>
        </div>
        <div className="p-5">
          <div className="flex items-start gap-1.5 text-xs font-medium text-slate-500">
            <Icon name="map-pin" className="mt-0.5 size-3.5 shrink-0 text-[#c69a45]" />
            <p className="min-w-0">
              <span className="block">{formatLocation(property)}</span>
              {property.logradouro?.trim() && <span className="block text-slate-500">{property.logradouro}</span>}
            </p>
          </div>
          <h3 className="mt-2 line-clamp-2 min-h-12 text-base font-semibold leading-6 text-[#10243b]">
            {property.titulo}
          </h3>
          <div className="mt-4 flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                {isRental ? "Valor mensal" : "Preço"}
              </p>
              <p className="mt-1 text-lg font-bold tracking-tight text-[#10243b]">
                {formatCurrency(property.precoTotal)}
                {isRental && (
                  <span className="ml-1 text-xs font-medium text-slate-500">
                    /mês
                  </span>
                )}
              </p>
            </div>
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-[#10243b] transition group-hover:border-[#c69a45] group-hover:bg-[#c69a45]">
              <Icon name="chevron-down" className="size-4 -rotate-90" />
            </span>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
            <span>{property.categoria.nome}</span>
            <span>{property.quartos} quartos</span>
            <span>{property.banheiros} banheiros</span>
            <span>{property.vagas} vagas</span>
          </div>
        </div>
      </PublicLink>
      <div className="px-5 pb-5">
        <ContactBrokerButton slug={property.slug} />
      </div>
    </article>
  );
}
