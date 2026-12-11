import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type {
  ComponentProps,
  FormEvent,
} from "react";

import BrandLogo from "./BrandLogo";
import Icon from "./Icon";
import PublicLink from "./PublicLink";
import PublicPropertyCard from "./PublicPropertyCard";
import type { BrowserLocation, Navigate } from "../services/browser-router";
import {
  buscarImovelPublico,
  listarImoveisPublicos,
  listarOpcoesFiltrosImoveisPublicos,
  type PublicImovelDetalhe,
  type PublicImovelFinalidade,
  type PublicImovelListagem,
  type OpcoesFiltrosImoveisPublicos,
} from "../services/public-imovel-api";
import {
  buscarLogotipoApi,
  type LogotipoMetadadosApi,
} from "../services/logotipo-api";
import { ApiConfigurationError } from "../services/api-url";
import { buscarEnderecoImobiliariaPublicoApi, type EnderecoImobiliariaPublicoApi } from "../services/configuracao-api";
import { formatCep, formatCurrency } from "../utils/formatters";
import ContactBrokerButton from "./ContactBrokerButton";

const CATALOG_PAGE_SIZE = 12;
const EMPTY_PUBLIC_FILTER_OPTIONS: OpcoesFiltrosImoveisPublicos = {
  bairros: [],
  cidades: [],
  estados: [],
  quartos: [],
  categorias: [],
};

type PublicRoute =
  | { page: "home" }
  | { page: "catalog" }
  | { page: "detail"; slug: string }
  | { page: "not-found" };

function resolveRoute(pathname: string): PublicRoute {
  if (pathname === "/") return { page: "home" };
  if (pathname === "/imoveis") return { page: "catalog" };

  const detailMatch = pathname.match(/^\/imoveis\/([^/]+)$/);
  if (detailMatch) {
    try {
      return { page: "detail", slug: decodeURIComponent(detailMatch[1]) };
    } catch {
      return { page: "not-found" };
    }
  }

  return { page: "not-found" };
}

function InternalLink({
  to,
  navigate,
  children,
  className,
  ...props
}: ComponentProps<typeof PublicLink>) {
  return (
    <PublicLink
      to={to}
      navigate={navigate}
      className={className}
      {...props}
    >
      {children}
    </PublicLink>
  );
}

function usePublicLogo(): LogotipoMetadadosApi | null {
  const [logo, setLogo] = useState<LogotipoMetadadosApi | null>(null);

  useEffect(() => {
    let active = true;
    void buscarLogotipoApi()
      .then((result) => {
        if (active) setLogo(result);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        if (error instanceof ApiConfigurationError) {
          console.error(error.message);
          return;
        }

        console.warn("Não foi possível carregar o logotipo público.");
      });

    return () => {
      active = false;
    };
  }, []);

  return logo;
}

function PublicHeader({
  navigate,
  logo,
}: {
  navigate: Navigate;
  logo: LogotipoMetadadosApi | null;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-10">
        <InternalLink
          to="/"
          navigate={navigate}
          onClick={closeMenu}
          className="flex items-center gap-3"
          aria-label="iCorretor — página inicial"
        >
          <BrandLogo
            logotipo={logo}
            className="size-10 rounded-xl"
            imageClassName="rounded-xl"
            fallbackClassName="bg-[#10243b] text-white"
            iconClassName="size-[21px]"
            alt="Marca iCorretor"
          />
          <span className="text-[17px] font-bold tracking-tight text-[#10243b]">
            iCorretor
          </span>
        </InternalLink>

        <nav className="hidden items-center gap-8 md:flex" aria-label="Principal">
          <InternalLink
            to="/"
            navigate={navigate}
            className="text-sm font-medium text-slate-600 transition hover:text-[#10243b]"
          >
            Início
          </InternalLink>
          <InternalLink
            to="/imoveis"
            navigate={navigate}
            className="text-sm font-medium text-slate-600 transition hover:text-[#10243b]"
          >
            Imóveis
          </InternalLink>
          <InternalLink
            to="/#contato"
            navigate={navigate}
            className="text-sm font-medium text-slate-600 transition hover:text-[#10243b]"
          >
            Contato
          </InternalLink>
        </nav>

        <div className="hidden items-center gap-5 md:flex">
          <InternalLink
            to="/admin"
            navigate={navigate}
            className="text-sm font-semibold text-[#10243b] transition hover:text-[#8f6c2c]"
          >
            Acesso administrativo
          </InternalLink>
          <InternalLink
            to="/imoveis"
            navigate={navigate}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#10243b] px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#193957] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c69a45]"
          >
            Explorar imóveis
            <Icon name="chevron-down" className="size-4 -rotate-90" />
          </InternalLink>
        </div>

        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-xl border border-slate-200 text-[#10243b] md:hidden"
          aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
          aria-expanded={menuOpen}
          aria-controls="public-mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Icon name={menuOpen ? "close" : "menu"} className="size-5" />
        </button>
      </div>

      {menuOpen && (
        <nav
          id="public-mobile-menu"
          aria-label="Navegação móvel"
          className="border-t border-slate-100 bg-white px-5 py-4 shadow-lg md:hidden"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {[
              { label: "Início", to: "/" },
              { label: "Imóveis", to: "/imoveis" },
              { label: "Contato", to: "/#contato" },
              { label: "Acesso administrativo", to: "/admin" },
            ].map((item) => (
              <InternalLink
                key={item.to}
                to={item.to}
                navigate={navigate}
                onClick={closeMenu}
                className="rounded-lg px-3 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {item.label}
              </InternalLink>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}

function PublicFooter({
  navigate,
  logo,
}: {
  navigate: Navigate;
  logo: LogotipoMetadadosApi | null;
}) {
  return (
    <footer className="bg-[#10243b] text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr] lg:px-10 lg:py-14">
        <div>
          <InternalLink
            to="/"
            navigate={navigate}
            className="inline-flex items-center gap-3"
          >
            <BrandLogo
              logotipo={logo}
              className="size-10 rounded-xl"
              imageClassName="rounded-xl bg-white"
              fallbackClassName="bg-white/10 text-[#e2bd78]"
              iconClassName="size-[21px]"
              alt="Marca iCorretor"
            />
            <span className="text-lg font-bold tracking-tight">iCorretor</span>
          </InternalLink>
          <p className="mt-4 max-w-sm text-sm leading-6 text-slate-300">
            Explore imóveis publicados e consulte os detalhes de cada opção em
            um só lugar.
          </p>
        </div>

        <div>
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#e2bd78]">
            Navegação
          </h2>
          <div className="mt-4 flex flex-col items-start gap-3 text-sm text-slate-300">
            <InternalLink to="/" navigate={navigate} className="hover:text-white">
              Página inicial
            </InternalLink>
            <InternalLink
              to="/imoveis"
              navigate={navigate}
              className="hover:text-white"
            >
              Catálogo de imóveis
            </InternalLink>
            <InternalLink
              to="/admin"
              navigate={navigate}
              className="hover:text-white"
            >
              Acesso administrativo
            </InternalLink>
          </div>
        </div>

        <div>
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#e2bd78]">
            Contato
          </h2>
          <p className="mt-4 text-sm leading-6 text-slate-300">
            Quer saber mais sobre um imóvel? Use o botão de WhatsApp na página
            do imóvel para falar com a equipe.
          </p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-5 py-4 text-xs text-slate-400 sm:px-8 lg:px-10">
          © {new Date().getFullYear()} iCorretor. Todos os direitos reservados.
        </p>
      </div>
    </footer>
  );
}

function LoadingCards() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
        >
          <div className="aspect-[4/3] animate-pulse bg-slate-200" />
          <div className="space-y-3 p-5">
            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
            <div className="h-5 w-4/5 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PublicHome({
  navigate,
}: {
  navigate: Navigate;
}) {
  const [featured, setFeatured] = useState<PublicImovelListagem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [endereco, setEndereco] = useState<EnderecoImobiliariaPublicoApi | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void listarImoveisPublicos({ pagina: 1, limite: 3 })
      .then((response) => {
        if (active) setFeatured(response.imoveis);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível carregar os imóveis.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => {
    let active = true;
    void buscarEnderecoImobiliariaPublicoApi()
      .then((result) => {
        if (active) setEndereco(result);
      })
      .catch(() => {
        if (active) setEndereco(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const consultaMapa = endereco
    ? [
        endereco.cep,
        [endereco.rua, endereco.numero, endereco.complemento].filter(Boolean).join(", "),
        endereco.bairro,
        endereco.cidade,
        endereco.estado,
        "Brasil",
      ].filter(Boolean).join(", ")
    : "";
  const enderecoFormatado = endereco
    ? [
        [endereco.rua, endereco.numero].filter(Boolean).join(", "),
        endereco.complemento,
        endereco.bairro,
        [endereco.cidade, endereco.estado].filter(Boolean).join(" - "),
        formatCep(endereco.cep),
      ].filter(Boolean).join(" · ")
    : "";

  return (
    <>
      <section className="relative isolate overflow-hidden bg-[#10243b]">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_76%_28%,rgba(198,154,69,0.2),transparent_35%),linear-gradient(115deg,#10243b_0%,#183653_58%,#10243b_100%)]" />
        <div className="absolute -right-36 top-12 -z-10 size-[30rem] rounded-full border border-white/10 sm:right-[-5rem]" />
        <div className="absolute -right-16 top-32 -z-10 size-[19rem] rounded-full border border-white/10" />
        <div className="mx-auto grid min-h-[510px] max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.1fr_0.9fr] md:py-20 lg:min-h-[590px] lg:px-10">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#e2bd78]/30 bg-white/5 px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#e2bd78]">
              <span className="size-1.5 rounded-full bg-[#c69a45]" />
              Encontre seu próximo imóvel
            </p>
            <h1 className="mt-7 max-w-xl text-4xl font-semibold leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[3.6rem]">
              Um novo endereço começa com{" "}
              <span className="text-[#e2bd78]">a escolha certa.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-slate-300 sm:text-lg">
              Explore imóveis publicados para venda ou aluguel e encontre uma
              opção que combine com o que você procura.
            </p>

            <InternalLink
              to="/imoveis"
              navigate={navigate}
              className="mt-9 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#c69a45] px-6 text-sm font-bold text-[#10243b] shadow-lg transition hover:bg-[#d8b66f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Explorar imóveis
              <Icon name="chevron-down" className="size-4 -rotate-90" />
            </InternalLink>

            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-slate-300">
              <span className="inline-flex items-center gap-2">
                <Icon name="check" className="size-4 text-[#e2bd78]" />
                Imóveis publicados
              </span>
              <span className="inline-flex items-center gap-2">
                <Icon name="check" className="size-4 text-[#e2bd78]" />
                Venda e aluguel
              </span>
              <span className="inline-flex items-center gap-2">
                <Icon name="check" className="size-4 text-[#e2bd78]" />
                Detalhes e fotos
              </span>
            </div>
          </div>

          <div className="relative hidden min-h-[340px] md:block">
            <div className="absolute inset-5 rounded-[2rem] border border-white/10 bg-white/[0.035] backdrop-blur-[2px]" />
            <div className="absolute right-8 top-10 flex size-36 items-center justify-center rounded-full border border-[#e2bd78]/35 bg-[#c69a45]/10">
              <Icon name="building" className="size-14 text-[#e2bd78]" />
            </div>
            <div className="absolute bottom-12 left-7 max-w-[270px] rounded-2xl border border-white/10 bg-white/[0.08] p-5 backdrop-blur-md">
              <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#e2bd78]">
                Sua busca
              </p>
              <p className="mt-2 text-xl font-semibold text-white">
                Começa por aqui
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Filtre por cidade, bairro, quartos, finalidade ou tipo de imóvel.
              </p>
            </div>
            <div className="absolute bottom-8 right-7 size-16 rounded-full border border-[#e2bd78]/25" />
            <div className="absolute left-12 top-16 size-3 rounded-full bg-[#c69a45]" />
          </div>
        </div>
      </section>

      <section className="bg-[#f8f8f6] px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a47b34]">
                Seleção atual
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#10243b] sm:text-4xl">
                Imóveis em destaque
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
                Conheça alguns dos imóveis publicados recentemente.
              </p>
            </div>
            <InternalLink
              to="/imoveis"
              navigate={navigate}
              className="inline-flex items-center gap-2 self-start text-sm font-bold text-[#10243b] transition hover:text-[#8f6c2c] sm:self-auto"
            >
              Ver todos os imóveis
              <Icon name="chevron-down" className="size-4 -rotate-90" />
            </InternalLink>
          </div>

          <div className="mt-9">
            {loading ? (
              <LoadingCards />
            ) : error ? (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-white p-7 text-center"
              >
                <Icon name="info" className="mx-auto size-7 text-red-600" />
                <p className="mt-3 text-sm text-slate-700">{error}</p>
                <button
                  type="button"
                  onClick={() => setReload((count) => count + 1)}
                  className="mt-4 rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Tentar novamente
                </button>
              </div>
            ) : featured.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
                <Icon name="building" className="mx-auto size-8 text-[#c69a45]" />
                <p className="mt-3 font-semibold text-[#10243b]">
                  Ainda não há imóveis publicados.
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Volte em breve para conferir as novidades.
                </p>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {featured.map((property) => (
                  <PublicPropertyCard
                    key={property.slug}
                    property={property}
                    navigate={navigate}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="bg-white px-5 py-16 sm:px-8 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a47b34]">
              Uma experiência direta
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#10243b] sm:text-4xl">
              Encontre as informações que importam.
            </h2>
            <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">
              Consulte os dados disponíveis de cada imóvel e conheça as
              características antes de escolher o próximo passo.
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              {
                icon: "search" as const,
                title: "Busca simples",
                text: "Filtre imóveis por localização, quartos, finalidade e tipo.",
              },
              {
                icon: "eye" as const,
                title: "Informação clara",
                text: "Veja preço, características e descrição do imóvel.",
              },
              {
                icon: "building" as const,
                title: "Fotos do imóvel",
                text: "Consulte a imagem principal e a galeria disponível.",
              },
            ].map((item) => (
              <article
                key={item.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-[#c69a45]/60 hover:shadow-lg hover:shadow-slate-900/5"
              >
                <span className="flex size-11 items-center justify-center rounded-xl bg-[#f7f2e8] text-[#a47b34]">
                  <Icon name={item.icon} className="size-5" />
                </span>
                <h3 className="mt-5 font-semibold text-[#10243b]">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {item.text}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="contato"
        className="scroll-mt-24 bg-[#f8f8f6] px-5 py-16 sm:px-8 lg:px-10 lg:py-20"
      >
        <div className="mx-auto max-w-7xl rounded-3xl bg-[#10243b] p-7 sm:p-10 lg:p-12">
          <div className="flex flex-col justify-between gap-7 md:flex-row md:items-center">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#e2bd78]">
                Próximo passo
              </p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Encontre um imóvel para chamar de seu.
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                Explore o catálogo ou fale diretamente com um corretor pelo WhatsApp.
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-3 md:w-72">
              <InternalLink
                to="/imoveis"
                navigate={navigate}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#c69a45] px-6 text-sm font-bold text-[#10243b] transition hover:bg-[#d8b66f]"
              >
                Explorar catálogo
                <Icon name="chevron-down" className="size-4 -rotate-90" />
              </InternalLink>
              <ContactBrokerButton />
            </div>
          </div>

          {endereco?.cep.trim() && (
            <div className="mt-9 grid gap-6 border-t border-white/10 pt-8 md:grid-cols-[0.7fr_1.3fr] md:items-center">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#e2bd78]">
                  Visite a imobiliária
                </p>
                <h3 className="mt-2 text-lg font-semibold text-white">
                  Estamos aqui para ajudar.
                </h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  {enderecoFormatado}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consultaMapa)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex text-sm font-semibold text-[#e2bd78] underline underline-offset-4 hover:text-white"
                >
                  Abrir no Google Maps
                </a>
              </div>
              <iframe
                title="Mapa da imobiliária"
                src={`https://www.google.com/maps?q=${encodeURIComponent(consultaMapa)}&output=embed`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-64 w-full rounded-2xl border-0 bg-white/10 sm:h-72"
              />
            </div>
          )}
        </div>
      </section>
    </>
  );
}

interface CatalogFilters {
  finalidade: "" | PublicImovelFinalidade;
  cidade: string;
  estado: string;
  bairro: string;
  quartos: string;
  categoriaId: string;
  pagina: number;
}

function parseCatalogFilters(search: string): CatalogFilters {
  const params = new URLSearchParams(search);
  const rawPage = Number(params.get("pagina") ?? "1");
  const rawPurpose = params.get("finalidade");
  const rawBedrooms = params.get("quartos") ?? "";

  return {
    finalidade:
      rawPurpose === "VENDA" || rawPurpose === "ALUGUEL" ? rawPurpose : "",
    cidade: params.get("cidade") ?? "",
    estado: params.get("estado") ?? "",
    bairro: params.get("bairro") ?? "",
    quartos: /^\d{1,3}$/.test(rawBedrooms) ? rawBedrooms : "",
    categoriaId: params.get("categoriaId") ?? "",
    pagina: Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1,
  };
}

function buildCatalogUrl(filters: Omit<CatalogFilters, "pagina">): string {
  const query = new URLSearchParams();
  if (filters.finalidade) query.set("finalidade", filters.finalidade);
  if (filters.cidade) query.set("cidade", filters.cidade);
  if (filters.estado) query.set("estado", filters.estado);
  if (filters.bairro) query.set("bairro", filters.bairro);
  if (filters.quartos) query.set("quartos", filters.quartos);
  if (filters.categoriaId) query.set("categoriaId", filters.categoriaId);
  const queryString = query.toString();
  return `/imoveis${queryString ? `?${queryString}` : ""}`;
}

function CatalogLoading() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
        >
          <div className="aspect-[4/3] animate-pulse bg-slate-200" />
          <div className="space-y-3 p-5">
            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
            <div className="h-5 w-4/5 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PublicCatalog({
  search,
  navigate,
}: {
  search: string;
  navigate: Navigate;
}) {
  const urlFilters = useMemo(() => parseCatalogFilters(search), [search]);
  const [finalidade, setFinalidade] = useState(urlFilters.finalidade);
  const [cidade, setCidade] = useState(urlFilters.cidade);
  const [estado, setEstado] = useState(urlFilters.estado);
  const [bairro, setBairro] = useState(urlFilters.bairro);
  const [quartos, setQuartos] = useState(urlFilters.quartos);
  const [categoriaId, setCategoriaId] = useState(urlFilters.categoriaId);
  const [filterOptions, setFilterOptions] = useState(EMPTY_PUBLIC_FILTER_OPTIONS);
  const [filterOptionsError, setFilterOptionsError] = useState("");
  const [response, setResponse] = useState<{
    imoveis: PublicImovelListagem[];
    pagina: number;
    total: number;
    totalPaginas: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setFinalidade(urlFilters.finalidade);
    setCidade(urlFilters.cidade);
    setEstado(urlFilters.estado);
    setBairro(urlFilters.bairro);
    setQuartos(urlFilters.quartos);
    setCategoriaId(urlFilters.categoriaId);
  }, [urlFilters]);

  useEffect(() => {
    let active = true;
    void listarOpcoesFiltrosImoveisPublicos()
      .then((options) => {
        if (active) setFilterOptions(options);
      })
      .catch((cause: unknown) => {
        if (active) {
          setFilterOptionsError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível carregar as opções de filtro.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void listarImoveisPublicos({
      pagina: urlFilters.pagina,
      limite: CATALOG_PAGE_SIZE,
      ...(urlFilters.finalidade ? { finalidade: urlFilters.finalidade } : {}),
      ...(urlFilters.cidade ? { cidade: urlFilters.cidade } : {}),
      ...(urlFilters.estado ? { estado: urlFilters.estado } : {}),
      ...(urlFilters.bairro ? { bairro: urlFilters.bairro } : {}),
      ...(urlFilters.quartos ? { quartos: Number(urlFilters.quartos) } : {}),
      ...(urlFilters.categoriaId ? { categoriaId: urlFilters.categoriaId } : {}),
    })
      .then((result) => {
        if (active) {
          setResponse({
            imoveis: result.imoveis,
            pagina: result.paginacao.pagina,
            total: result.paginacao.total,
            totalPaginas: result.paginacao.totalPaginas,
          });
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível carregar o catálogo.",
          );
          setResponse(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reload, urlFilters]);

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(buildCatalogUrl({ finalidade, cidade, estado, bairro, quartos, categoriaId }));
  }

  function navigatePage(page: number) {
    const next = new URLSearchParams();
    if (urlFilters.finalidade) next.set("finalidade", urlFilters.finalidade);
    if (urlFilters.cidade) next.set("cidade", urlFilters.cidade);
    if (urlFilters.estado) next.set("estado", urlFilters.estado);
    if (urlFilters.bairro) next.set("bairro", urlFilters.bairro);
    if (urlFilters.quartos) next.set("quartos", urlFilters.quartos);
    if (urlFilters.categoriaId) next.set("categoriaId", urlFilters.categoriaId);
    if (page > 1) next.set("pagina", String(page));
    navigate(`/imoveis${next.size ? `?${next}` : ""}`);
  }

  return (
    <>
      <section className="bg-[#10243b] px-5 py-12 text-white sm:px-8 sm:py-16 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#e2bd78]">
            Encontre seu próximo endereço
          </p>
          <div className="mt-3 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Imóveis publicados
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
                Explore as opções publicadas e refine sua busca por localização,
                finalidade, quartos ou tipo de imóvel.
              </p>
            </div>
            <p className="text-sm text-slate-300">
              {!loading && !error && response
                ? `${response.total} ${response.total === 1 ? "imóvel encontrado" : "imóveis encontrados"}`
                : "Catálogo público"}
            </p>
          </div>
        </div>
      </section>

      <main className="min-h-[55vh] bg-[#f8f8f6] px-5 py-9 sm:px-8 lg:px-10 lg:py-12">
        <div className="mx-auto max-w-7xl">
          <form
            onSubmit={submitFilters}
            className="mb-4 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6"
          >
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Finalidade
              <select
                value={finalidade}
                onChange={(event) =>
                  setFinalidade(event.target.value as "" | PublicImovelFinalidade)
                }
                className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-[#10243b] outline-none transition focus:border-[#c69a45] focus:ring-2 focus:ring-[#c69a45]/15"
              >
                <option value="">Todas</option>
                <option value="VENDA">Venda</option>
                <option value="ALUGUEL">Aluguel</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Cidade
              <select
                value={cidade}
                onChange={(event) => setCidade(event.target.value)}
                disabled={filterOptions.cidades.length === 0}
                className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-[#10243b] outline-none transition focus:border-[#c69a45] focus:ring-2 focus:ring-[#c69a45]/15 disabled:opacity-60"
              >
                <option value="">Todas as cidades</option>
                {filterOptions.cidades.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Estado
              <select
                value={estado}
                onChange={(event) => setEstado(event.target.value)}
                disabled={filterOptions.estados.length === 0}
                className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal uppercase text-[#10243b] outline-none transition focus:border-[#c69a45] focus:ring-2 focus:ring-[#c69a45]/15 disabled:opacity-60"
              >
                <option value="">Todos os estados</option>
                {filterOptions.estados.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Bairro
              <select
                value={bairro}
                onChange={(event) => setBairro(event.target.value)}
                disabled={filterOptions.bairros.length === 0}
                className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-[#10243b] outline-none transition focus:border-[#c69a45] focus:ring-2 focus:ring-[#c69a45]/15 disabled:opacity-60"
              >
                <option value="">Todos os bairros</option>
                {filterOptions.bairros.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Quartos
              <select
                value={quartos}
                onChange={(event) => setQuartos(event.target.value)}
                disabled={filterOptions.quartos.length === 0}
                className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-[#10243b] outline-none transition focus:border-[#c69a45] focus:ring-2 focus:ring-[#c69a45]/15 disabled:opacity-60"
              >
                <option value="">Qualquer quantidade</option>
                {filterOptions.quartos.map((value) => (
                  <option key={value} value={value}>
                    {value === 0 ? "Sem quartos" : `${value} ${value === 1 ? "quarto" : "quartos"}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-600">
              Tipo de imóvel
              <select
                value={categoriaId}
                onChange={(event) => setCategoriaId(event.target.value)}
                disabled={filterOptions.categorias.length === 0}
                className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-[#10243b] outline-none transition focus:border-[#c69a45] focus:ring-2 focus:ring-[#c69a45]/15 disabled:opacity-60"
              >
                <option value="">Todos os tipos</option>
                {filterOptions.categorias.map(({ id, nome }) => <option key={id} value={id}>{nome}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-3 2xl:col-span-2">
              <button
                type="submit"
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#10243b] px-4 text-sm font-semibold text-white transition hover:bg-[#193957] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c69a45]"
              >
                <Icon name="filter" className="size-4" />
                Filtrar
              </button>
              <button
                type="button"
                onClick={() => navigate("/imoveis")}
                className="h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Limpar
              </button>
            </div>
          </form>

          {filterOptionsError && (
            <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-red-700">
              {filterOptionsError}
            </p>
          )}

          {loading ? (
            <CatalogLoading />
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-white p-8 text-center"
            >
              <Icon name="info" className="mx-auto size-8 text-red-600" />
              <h2 className="mt-3 font-semibold text-[#10243b]">
                Não foi possível carregar os imóveis
              </h2>
              <p className="mt-2 text-sm text-slate-600">{error}</p>
              <button
                type="button"
                onClick={() => setReload((count) => count + 1)}
                className="mt-5 rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white"
              >
                Tentar novamente
              </button>
            </div>
          ) : response?.imoveis.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
              <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#f7f2e8] text-[#a47b34]">
                <Icon name="search" className="size-6" />
              </span>
              <h2 className="mt-4 text-lg font-semibold text-[#10243b]">
                Nenhum imóvel encontrado
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Altere os filtros ou tente uma nova busca.
              </p>
              <button
                type="button"
                onClick={() => navigate("/imoveis")}
                className="mt-5 text-sm font-bold text-[#10243b] underline decoration-[#c69a45] underline-offset-4"
              >
                Limpar filtros
              </button>
            </div>
          ) : response ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {response.imoveis.map((property) => (
                  <PublicPropertyCard
                    key={property.slug}
                    property={property}
                    navigate={navigate}
                  />
                ))}
              </div>
              {response.totalPaginas > 1 && (
                <nav
                  aria-label="Paginação do catálogo"
                  className="mt-10 flex flex-wrap items-center justify-center gap-2"
                >
                  <button
                    type="button"
                    disabled={response.pagina <= 1}
                    onClick={() => navigatePage(response.pagina - 1)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#10243b] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <span className="px-3 text-sm text-slate-600">
                    Página {response.pagina} de {response.totalPaginas}
                  </span>
                  <button
                    type="button"
                    disabled={response.pagina >= response.totalPaginas}
                    onClick={() => navigatePage(response.pagina + 1)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#10243b] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Próxima
                  </button>
                </nav>
              )}
            </>
          ) : null}
        </div>
      </main>
    </>
  );
}

function formatArea(value: string): string {
  return `${new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 2,
  }).format(Number(value))} m²`;
}

function PublicPropertyDetail({
  slug,
  navigate,
}: {
  slug: string;
  navigate: Navigate;
}) {
  const [property, setProperty] = useState<PublicImovelDetalhe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState(0);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setProperty(null);

    void buscarImovelPublico(slug)
      .then((result) => {
        if (active) {
          const photos = [...result.fotos].sort((a, b) => a.ordem - b.ordem);
          const mainPhotoIndex = photos.findIndex((photo) => photo.principal);
          setProperty({ ...result, fotos: photos });
          setSelectedPhoto(mainPhotoIndex >= 0 ? mainPhotoIndex : 0);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível carregar os detalhes do imóvel.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reload, slug]);

  if (loading) {
    return (
      <main className="min-h-[60vh] bg-[#f8f8f6] px-5 py-12 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-7xl animate-pulse">
          <div className="h-4 w-32 rounded bg-slate-200" />
          <div className="mt-6 grid gap-8 lg:grid-cols-[1.6fr_0.8fr]">
            <div className="aspect-[4/3] rounded-2xl bg-slate-200" />
            <div className="space-y-4">
              <div className="h-6 w-1/2 rounded bg-slate-200" />
              <div className="h-10 w-4/5 rounded bg-slate-200" />
              <div className="h-24 rounded bg-slate-200" />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (error || !property) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-[#f8f8f6] px-5 py-16">
        <section role="alert" className="max-w-lg text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white text-[#a47b34] shadow-sm">
            <Icon name="info" className="size-7" />
          </span>
          <h1 className="mt-5 text-2xl font-semibold text-[#10243b]">
            Imóvel não disponível
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {error ?? "Não foi possível encontrar este imóvel publicado."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setReload((count) => count + 1)}
              className="rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white"
            >
              Tentar novamente
            </button>
            <InternalLink
              to="/imoveis"
              navigate={navigate}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#10243b]"
            >
              Voltar ao catálogo
            </InternalLink>
          </div>
        </section>
      </main>
    );
  }

  const photos = property.fotos;
  const activePhoto = photos[selectedPhoto] ?? photos[0];
  const isRental = property.finalidade === "ALUGUEL";
  const location = [
    property.bairro,
    property.cidade,
    property.estado,
  ].filter(Boolean).join(", ");

  return (
    <main className="min-h-[60vh] bg-[#f8f8f6] px-5 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <InternalLink
            to="/imoveis"
            navigate={navigate}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#10243b] hover:text-[#8f6c2c]"
          >
            <Icon name="chevron-down" className="size-4 rotate-90" />
            Voltar ao catálogo
          </InternalLink>
          <span className="rounded-full bg-[#10243b] px-3.5 py-1.5 text-xs font-semibold text-white">
            {isRental ? "Aluguel" : "Venda"}
          </span>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-[1.55fr_0.8fr]">
          <section aria-label="Galeria do imóvel">
            <div className="relative overflow-hidden rounded-2xl bg-slate-200" onKeyDown={event=>{if(photos.length>1&&(event.key==="ArrowLeft"||event.key==="ArrowRight")){event.preventDefault();setSelectedPhoto(index=>(index+(event.key==="ArrowLeft"?-1:1)+photos.length)%photos.length)}}}>
              {activePhoto ? (
                <img
                  src={activePhoto.url}
                  alt={
                    activePhoto.textoAlternativo ??
                    `Foto ${selectedPhoto + 1} de ${property.titulo}`
                  }
                  className="aspect-[4/3] max-h-[620px] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center bg-gradient-to-br from-slate-200 to-slate-300 text-[#10243b]">
                  <Icon name="building" className="size-14" />
                </div>
              )}
              {photos.length > 1 && <>
                <button type="button" aria-label="Foto anterior" onClick={()=>setSelectedPhoto(index=>(index-1+photos.length)%photos.length)} className="absolute left-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#10243b]/90 text-white shadow-md hover:bg-[#10243b] focus-visible:outline-2 focus-visible:outline-white"><Icon name="chevron-down" className="size-6 rotate-90"/></button>
                <button type="button" aria-label="Próxima foto" onClick={()=>setSelectedPhoto(index=>(index+1)%photos.length)} className="absolute right-3 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#10243b]/90 text-white shadow-md hover:bg-[#10243b] focus-visible:outline-2 focus-visible:outline-white"><Icon name="chevron-down" className="size-6 -rotate-90"/></button>
                <span aria-live="polite" className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[#10243b]/90 px-3 py-1 text-sm text-white">{selectedPhoto+1} / {photos.length}</span>
              </>}
            </div>
            {photos.length > 1 && (
              <div className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-5 lg:grid-cols-6">
                {photos.map((photo, index) => (
                  <button
                    key={`${photo.url}-${photo.ordem}`}
                    type="button"
                    onClick={() => setSelectedPhoto(index)}
                    aria-label={`Exibir foto ${index + 1}`}
                    aria-pressed={selectedPhoto === index}
                    className={`overflow-hidden rounded-xl border-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c69a45] ${
                      selectedPhoto === index
                        ? "border-[#c69a45]"
                        : "border-transparent opacity-75 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.textoAlternativo ?? ""}
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </section>

          <aside className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a47b34]">
              {property.categoria.nome}
            </p>
            <h1 className="mt-3 text-2xl font-semibold leading-tight tracking-tight text-[#10243b] sm:text-3xl">
              {property.titulo}
            </h1>
            <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-slate-600">
              <Icon
                name="map-pin"
                className="mt-0.5 size-4 shrink-0 text-[#c69a45]"
              />
              {location}
            </p>
            <div className="mt-6 border-y border-slate-100 py-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">
                {isRental ? "Valor mensal" : "Preço"}
              </p>
              <p className="mt-1.5 text-3xl font-bold tracking-tight text-[#10243b]">
                {formatCurrency(property.precoTotal)}
                {isRental && (
                  <span className="ml-1.5 text-sm font-medium text-slate-500">
                    /mês
                  </span>
                )}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-4 py-5">
              {[
                { label: "Quartos", value: property.quartos },
                { label: "Banheiros", value: property.banheiros },
                { label: "Vagas", value: property.vagas },
                {
                  label: "Área privativa",
                  value: property.areaPrivativa
                    ? formatArea(property.areaPrivativa)
                    : null,
                },
              ]
                .filter((item) => item.value !== null)
                .map((item) => (
                  <div key={item.label}>
                    <dt className="text-xs text-slate-500">{item.label}</dt>
                    <dd className="mt-1 text-sm font-semibold text-[#10243b]">
                      {item.value}
                    </dd>
                  </div>
                ))}
            </dl>
            {property.entrada && (
              <div className="border-t border-slate-100 py-4">
                <p className="text-xs text-slate-500">Entrada</p>
                <p className="mt-1 text-sm font-semibold text-[#10243b]">
                  {formatCurrency(property.entrada)}
                </p>
              </div>
            )}
            <div className="rounded-xl bg-[#f8f8f6] p-4">
              <p className="text-sm font-semibold text-[#10243b]">
                Precisa de mais informações?
              </p>
              <p className="mt-1 mb-3 text-xs leading-5 text-slate-600">Fale com nossa equipe sobre este imóvel.</p>
              <ContactBrokerButton slug={property.slug} />
            </div>
          </aside>
        </div>

        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a47b34]">
            Sobre o imóvel
          </p>
          <h2 className="mt-2 text-xl font-semibold text-[#10243b]">
            Descrição
          </h2>
          <p className="mt-4 whitespace-pre-line text-sm leading-7 text-slate-600">
            {property.descricao}
          </p>
        </section>
      </div>
    </main>
  );
}

function NotFoundPage({ navigate }: { navigate: Navigate }) {
  return (
    <main className="flex min-h-[60vh] items-center justify-center bg-[#f8f8f6] px-5 py-16">
      <section className="max-w-md text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white text-[#a47b34] shadow-sm">
          <Icon name="search" className="size-7" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold text-[#10243b]">
          Página não encontrada
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          O endereço acessado não corresponde a uma página pública disponível.
        </p>
        <InternalLink
          to="/"
          navigate={navigate}
          className="mt-6 inline-flex rounded-lg bg-[#10243b] px-4 py-2.5 text-sm font-semibold text-white"
        >
          Ir para o início
        </InternalLink>
      </section>
    </main>
  );
}

export default function PublicSite({
  location,
  navigate,
}: {
  location: BrowserLocation;
  navigate: Navigate;
}) {
  const logo = usePublicLogo();
  const route = resolveRoute(location.pathname);

  useLayoutEffect(() => {
    if (location.hash) {
      document
        .getElementById(location.hash.slice(1))
        ?.scrollIntoView({ behavior: "smooth" });
      return;
    }

    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.hash, location.pathname]);

  let page;
  if (route.page === "home") {
    page = <PublicHome navigate={navigate} />;
  } else if (route.page === "catalog") {
    page = <PublicCatalog search={location.search} navigate={navigate} />;
  } else if (route.page === "detail") {
    page = <PublicPropertyDetail slug={route.slug} navigate={navigate} />;
  } else {
    page = <NotFoundPage navigate={navigate} />;
  }

  return (
    <div
      className="min-h-screen bg-white font-sans text-[#10243b] antialiased"
    >
      <PublicHeader navigate={navigate} logo={logo} />
      {page}
      <PublicFooter navigate={navigate} logo={logo} />
    </div>
  );
}
