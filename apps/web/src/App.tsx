import DashboardGestao from "./components/DashboardGestao";
import FinanceiroPage from "./components/FinanceiroPage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import CrmPage from "./components/CrmPage";
import AgendaPage from "./components/AgendaPage";
import CategoriesPage from "./components/CategoriesPage";
import ControleAlugueisPage from "./components/ControleAlugueisPage";
import ControleParcelasPage from "./components/ControleParcelasPage";
import LoginPage from "./components/LoginPage";
import MetricCard, { type DashboardMetric } from "./components/MetricCard";
import PlaceholderPage from "./components/PlaceholderPage";
import PropertiesPage from "./components/PropertiesPage";
import RecentProperties, {
  type PropertyPurposeFilter,
} from "./components/RecentProperties";
import HistoricoAtividadesPage from "./components/HistoricoAtividadesPage";
import Sidebar, { type AdminSection } from "./components/Sidebar";
import SettingsPage from "./components/SettingsPage";
import Topbar from "./components/Topbar";
import type { DestinoNotificacao } from "./services/notificacoes-api";
import type { PropertyListing } from "./data/properties.mock";
import {
  AuthenticationError,
  temPermissao,
  podeAcessar,
  type AuthenticatedAdmin,
  getAuthenticatedAdmin,
  subscribeToSessionExpired,
  login,
  logout,
  MissingCsrfTokenError,
} from "./services/auth-api";
import { ApiConfigurationError } from "./services/api-url";
import {
  listarImoveisApi,
  type ImovelListagemApi,
} from "./services/imovel-api";
import { buscarIdentidadeVisualApi } from "./services/identidade-visual-api";
import {
  buscarLogotipoApi,
  type LogotipoMetadadosApi,
} from "./services/logotipo-api";
import {
  aplicarIdentidadeVisual,
  restaurarIdentidadeVisualPadrao,
} from "./services/identidade-visual-theme";
import { formatPercentage } from "./utils/formatters";
import PublicSite from "./components/PublicSite";
import { useBrowserRouter } from "./services/browser-router";

interface AdminPanelProps {
  admin: AuthenticatedAdmin;
  logotipo: LogotipoMetadadosApi | null;
  onLogotipoChange: (logotipo: LogotipoMetadadosApi | null) => void;
  onLogout: () => void;
  isLoggingOut: boolean;
  logoutError: string | null;
  onReauthenticate: () => void;
}

interface DashboardData {
  total: number;
  publishedTotal: number;
  salesTotal: number;
  rentalsTotal: number;
  recentPublished: PropertyListing[];
}

type DashboardState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: DashboardData };

type RecentPropertiesState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; properties: PropertyListing[]; total: number };

function mapearImovelDoDashboard(imovel: ImovelListagemApi): PropertyListing {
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
    ...(imovel.areaPrivativa === null
      ? {}
      : { area: Number(imovel.areaPrivativa) }),
    bedrooms: imovel.quartos,
    bathrooms: imovel.banheiros,
    parkingSpaces: imovel.vagas,
    published: imovel.publicado,
    createdAt: imovel.criadoEm,
    publishedAt: imovel.publicadoEm ?? imovel.criadoEm,
    gallery: imovel.fotoPrincipal
      ? [{
          id: imovel.fotoPrincipal.id,
          caption: "Foto principal",
          url: imovel.fotoPrincipal.url,
        }]
      : [],
  };
}

function formatDashboardDate(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function AdminPanel({
  admin,
  logotipo,
  onLogotipoChange,
  onLogout,
  isLoggingOut,
  logoutError,
  onReauthenticate,
}: AdminPanelProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<AdminSection>("dashboard");
  const [destinoNotificacao, setDestinoNotificacao] = useState<DestinoNotificacao>();
  const [chaveNavegacao, setChaveNavegacao] = useState(0);
  const [dashboardState, setDashboardState] = useState<DashboardState>({
    status: "loading",
  });
  const [recentState, setRecentState] = useState<RecentPropertiesState>({
    status: "loading",
  });
  const [dashboardReloadVersion, setDashboardReloadVersion] = useState(0);
  const [recentReloadVersion, setRecentReloadVersion] = useState(0);
  const [filter, setFilter] = useState<PropertyPurposeFilter>("Todos");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    let active = true;
    let loadFailed = false;
    let loading = false;

    restaurarIdentidadeVisualPadrao();

    async function loadIdentityVisual() {
      if (!active || loading) {
        return;
      }

      loading = true;

      try {
        const identity = await buscarIdentidadeVisualApi();

        if (active) {
          aplicarIdentidadeVisual(identity);
          loadFailed = false;
        }
      } catch (error) {
        if (active) {
          restaurarIdentidadeVisualPadrao();
          loadFailed = true;
          console.warn(
            "Não foi possível carregar a identidade visual; usando as cores padrão.",
            error,
          );
        }
      } finally {
        loading = false;
      }
    }

    function retryIdentityVisualLoad() {
      if (loadFailed) {
        void loadIdentityVisual();
      }
    }

    void loadIdentityVisual();
    window.addEventListener("focus", retryIdentityVisualLoad);
    window.addEventListener("online", retryIdentityVisualLoad);

    return () => {
      active = false;
      window.removeEventListener("focus", retryIdentityVisualLoad);
      window.removeEventListener("online", retryIdentityVisualLoad);
      restaurarIdentidadeVisualPadrao();
    };
  }, [admin.id]);

  function navigateToSection(section: AdminSection) {
    if(!podeAcessar(admin,section))return;
    if (section === "dashboard" && activeSection !== "dashboard") {
      setDashboardState({ status: "loading" });
      setRecentState({ status: "loading" });
    }

    setDestinoNotificacao(undefined);
    setActiveSection(section);
    setSidebarOpen(false);
  }

  function abrirNotificacao(destino: DestinoNotificacao) {
    const section: AdminSection = destino.tipo === "LEAD" ? "crm" : destino.tipo === "PARCELA" ? "parcelas" : destino.tipo === "ALUGUEL" ? "alugueis" : "agenda";
    if (!podeAcessar(admin, section)) return;
    navigateToSection(section); setDestinoNotificacao(destino); setChaveNavegacao(v => v + 1);
    window.scrollTo({ top: 0 });
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    if (activeSection !== "dashboard" || !temPermissao(admin,"imoveis")) {
      return;
    }

    let active = true;
    setDashboardState({ status: "loading" });
    setRecentState({ status: "loading" });

    const requests = [
      listarImoveisApi({ pagina: 1, limite: 1 }),
      listarImoveisApi({ pagina: 1, limite: 5, publicado: true }),
      listarImoveisApi({ pagina: 1, limite: 1, finalidade: "VENDA" }),
      listarImoveisApi({ pagina: 1, limite: 1, finalidade: "ALUGUEL" }),
    ] as const;

    void Promise.all(requests)
      .then(([allProperties, publishedProperties, sales, rentals]) => {
        if (!active) {
          return;
        }

        setDashboardState({
          status: "ready",
          data: {
            total: allProperties.paginacao.total,
            publishedTotal: publishedProperties.paginacao.total,
            salesTotal: sales.paginacao.total,
            rentalsTotal: rentals.paginacao.total,
            recentPublished: publishedProperties.imoveis.map(
              mapearImovelDoDashboard,
            ),
          },
        });
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        setDashboardState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Não foi possível carregar os indicadores do dashboard.",
        });
      });

    return () => {
      active = false;
    };
  }, [activeSection, dashboardReloadVersion, admin]);

  useEffect(() => {
    if (activeSection !== "dashboard" || !temPermissao(admin,"imoveis") || dashboardState.status !== "ready") {
      return;
    }

    const title = debouncedSearch;
    const finalidade =
      filter === "Venda" ? "VENDA" : filter === "Aluguel" ? "ALUGUEL" : undefined;

    if (!title && !finalidade) {
      setRecentState({
        status: "ready",
        properties: dashboardState.data.recentPublished,
        total: dashboardState.data.publishedTotal,
      });
      return;
    }

    let active = true;
    setRecentState({ status: "loading" });

    void listarImoveisApi({
      pagina: 1,
      limite: 5,
      publicado: true,
      ...(title ? { titulo: title } : {}),
      ...(finalidade ? { finalidade } : {}),
    })
      .then((response) => {
        if (active) {
          setRecentState({
            status: "ready",
            properties: response.imoveis.map(mapearImovelDoDashboard),
            total: response.paginacao.total,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRecentState({
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Não foi possível carregar os imóveis recentes.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [
    activeSection,
    dashboardState,
    debouncedSearch,
    filter,
    recentReloadVersion,
    admin,
  ]);

  const dashboardMetrics = useMemo<DashboardMetric[]>(() => {
    if (dashboardState.status !== "ready") {
      return [];
    }

    const { total, publishedTotal, salesTotal, rentalsTotal } =
      dashboardState.data;

    return [
      {
        label: "Imóveis cadastrados",
        value: String(total),
        note: "no portfólio",
        icon: "building",
        tone: "blue",
      },
      {
        label: "Imóveis publicados",
        value: String(publishedTotal),
        note: "visíveis no site",
        icon: "eye",
        tone: "gold",
      },
      {
        label: "Imóveis à venda",
        value: String(salesTotal),
        note: "finalidade venda",
        icon: "building",
        tone: "slate",
      },
      {
        label: "Imóveis para aluguel",
        value: String(rentalsTotal),
        note: "finalidade aluguel",
        icon: "layers",
        tone: "green",
      },
    ];
  }, [dashboardState]);

  const distribution = useMemo(() => {
    if (dashboardState.status !== "ready") {
      return [];
    }

    const { salesTotal, rentalsTotal } = dashboardState.data;
    const total = salesTotal + rentalsTotal;

    return [
      {
        label: "Venda",
        value: salesTotal,
        percentage: total === 0 ? 0 : Math.round((salesTotal / total) * 100),
        color: "bg-highlight",
      },
      {
        label: "Aluguel",
        value: rentalsTotal,
        percentage: total === 0 ? 0 : Math.round((rentalsTotal / total) * 100),
        color: "bg-primary-hover",
      },
    ];
  }, [dashboardState]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar
        admin={admin}
        isOpen={sidebarOpen}
        activeSection={activeSection}
        onNavigate={navigateToSection}
        onClose={() => setSidebarOpen(false)}
        logotipo={logotipo}
      />

      <div className="min-h-screen lg:pl-[264px]">
        <Topbar
          isMenuOpen={sidebarOpen}
          onMenuClick={() => setSidebarOpen((isOpen) => !isOpen)}
          admin={admin}
          onLogout={onLogout}
          isLoggingOut={isLoggingOut}
          onNotification={abrirNotificacao}
        />

        <main className="mx-auto w-full max-w-[1600px] px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
          {logoutError && (
            <div
              role="alert"
              className="mb-6 flex flex-col gap-3 rounded-xl border border-warning-border bg-warning-soft px-4 py-3.5 text-sm text-warning-strong sm:flex-row sm:items-center sm:justify-between"
            >
              <span>{logoutError}</span>
              <button
                type="button"
                onClick={onReauthenticate}
                className="shrink-0 self-start rounded-lg border border-warning-border bg-surface px-3 py-1.5 text-xs font-semibold text-warning-strong transition hover:bg-warning-soft sm:self-auto"
              >
                Fazer login nesta aba
              </button>
            </div>
          )}
          {activeSection === "dashboard" ? (
            <>
              <section className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <p className="mb-2 text-sm font-medium text-slate-500">
                    {formatDashboardDate(new Date())}
                  </p>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[30px]">
                    Visão geral
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-500">
                    Acompanhe os resultados e os imóveis da imobiliária em um só lugar.
                  </p>
                </div>
                {dashboardState.status === "ready" && (
                  <div className="flex items-center gap-2 rounded-xl border border-highlight-border/80 bg-highlight-soft px-3.5 py-2.5 text-sm text-highlight-strong">
                    <span className="size-2 rounded-full bg-highlight" />
                    <span className="font-medium">Dados reais da API</span>
                  </div>
                )}
              </section>

              {!admin.corretorId&&<DashboardGestao />}
              {!temPermissao(admin,"imoveis") ? <section className="rounded-xl border border-border bg-surface p-5"><h2 className="font-semibold">Bem-vindo, {admin.nome}</h2><p className="mt-2 text-sm text-muted-foreground">Selecione um recurso autorizado no menu.</p></section> : <>
              {dashboardState.status === "loading" ? (
                <section
                  aria-label="Indicadores"
                  className="mb-7 rounded-2xl border border-border/80 bg-surface px-6 py-12 text-center shadow-sm"
                >
                  <p role="status" className="text-sm text-muted-foreground">
                    Carregando dados do dashboard...
                  </p>
                </section>
              ) : dashboardState.status === "error" ? (
                <section
                  role="alert"
                  className="mb-7 flex flex-col items-start justify-between gap-4 rounded-2xl border border-error-border bg-error-soft p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-error-strong">
                      Não foi possível carregar o dashboard
                    </h2>
                    <p className="mt-1 text-sm text-error-strong/90">
                      {dashboardState.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDashboardState({ status: "loading" });
                      setDashboardReloadVersion((version) => version + 1);
                    }}
                    className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover"
                  >
                    Tentar novamente
                  </button>
                </section>
              ) : (
                <>
                  <section
                    aria-label="Indicadores"
                    className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
                  >
                    {dashboardMetrics.map((metric) => (
                      <MetricCard key={metric.label} metric={metric} />
                    ))}
                  </section>

                  <section className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(280px,0.85fr)]">
                    <RecentProperties
                      properties={
                        recentState.status === "ready"
                          ? recentState.properties
                          : []
                      }
                      total={
                        recentState.status === "ready" ? recentState.total : null
                      }
                      isLoading={recentState.status === "loading"}
                      error={
                        recentState.status === "error"
                          ? recentState.message
                          : null
                      }
                      filter={filter}
                      search={search}
                      onRetry={() =>
                        setRecentReloadVersion((version) => version + 1)
                      }
                      onFilterChange={setFilter}
                      onSearchChange={setSearch}
                    />

                    <aside className="space-y-5">
                      <section className="rounded-2xl border border-border/80 bg-surface p-5 shadow-sm shadow-slate-200/40 sm:p-6">
                        <div className="mb-6 flex items-start justify-between gap-4">
                          <div>
                            <h2 className="font-semibold text-slate-900">
                              Imóveis por finalidade
                            </h2>
                            <p className="mt-1 text-sm text-slate-500">
                              Distribuição do portfólio
                            </p>
                          </div>
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                            {dashboardState.data.total} no total
                          </span>
                        </div>

                        <div className="mb-6 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                          {distribution.map((item) => (
                            <div
                              key={item.label}
                              className={`${item.color} first:rounded-l-full last:rounded-r-full`}
                              style={{ width: `${item.percentage}%` }}
                            />
                          ))}
                        </div>

                        <div className="space-y-4">
                          {distribution.map((item) => (
                            <div
                              key={item.label}
                              className="flex items-center justify-between"
                            >
                              <div className="flex items-center gap-3">
                                <span
                                  className={`size-2.5 rounded-full ${item.color}`}
                                />
                                <span className="text-sm font-medium text-slate-700">
                                  {item.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="text-sm font-semibold text-slate-900">
                                  {item.value}
                                </span>
                                <span className="w-14 text-right text-xs text-slate-400">
                                  {formatPercentage(String(item.percentage))}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section className="relative overflow-hidden rounded-2xl bg-primary p-5 text-on-primary shadow-sm sm:p-6">
                        <div className="pointer-events-none absolute -right-8 -top-10 size-40 rounded-full border border-on-primary/10" />
                        <div className="pointer-events-none absolute -right-1 -top-3 size-28 rounded-full border border-highlight/20" />
                        <div className="relative">
                          <span className="mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-highlight/15 text-highlight">
                            <svg
                              aria-hidden="true"
                              className="size-5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth="1.7"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M12 3.75 14.5 9l5.75.75-4.25 4.1 1 5.65L12 16.75l-5 2.75 1-5.65-4.25-4.1L9.5 9 12 3.75Z"
                              />
                            </svg>
                          </span>
                          <h2 className="text-base font-semibold">
                            Cadastro e publicação em um só fluxo
                          </h2>
                          <p className="mt-2 max-w-sm text-sm leading-6 text-on-primary-muted">
                            Cada imóvel tem uma finalidade. Ao salvar o cadastro,
                            ele aparece como publicado.
                          </p>
                          <div className="mt-5 flex items-center gap-2 text-xs font-medium text-highlight">
                            <span className="size-1.5 rounded-full bg-highlight" />
                            Uma finalidade por imóvel; publicação no cadastro
                          </div>
                        </div>
                      </section>
                    </aside>
                  </section>
                </>
              )}
              </>}
            </>
          ) : activeSection === "imoveis" ? (
            <PropertiesPage
              canCreate={temPermissao(admin,"imoveis_criar")} canEdit={temPermissao(admin,"imoveis_editar")} canDelete={!admin.corretorId}
              onReauthenticate={onReauthenticate}
            />
          ) : activeSection === "agenda" ? (
            <AgendaPage key={chaveNavegacao} admin={admin} destino={destinoNotificacao}/>
          ) : activeSection === "crm" ? (
            <CrmPage key={chaveNavegacao} leadInicial={destinoNotificacao?.tipo === "LEAD" ? destinoNotificacao.id : undefined} corretorId={admin.corretorId} comAgenda={temPermissao(admin,"agenda")} comImoveis={temPermissao(admin,"imoveis")}/>
          ) : activeSection === "financeiro" ? (
            <FinanceiroPage />
          ) : activeSection === "alugueis" ? (
            <ControleAlugueisPage key={chaveNavegacao} destino={destinoNotificacao?.tipo === "ALUGUEL" ? destinoNotificacao : undefined}/>
          ) : activeSection === "parcelas" ? (
            <ControleParcelasPage key={chaveNavegacao} destino={destinoNotificacao?.tipo === "PARCELA" ? destinoNotificacao : undefined}/>
          ) : activeSection === "categorias" ? (
            <CategoriesPage />
          ) : activeSection === "historico" ? (
            !admin.corretorId && <HistoricoAtividadesPage />
          ) : activeSection === "configuracoes" ? (
            <SettingsPage
              admin={admin}
              logotipo={logotipo}
              onLogotipoChange={onLogotipoChange}
            />
          ) : (
            <PlaceholderPage
              section={activeSection}
              onBackToDashboard={() => navigateToSection("dashboard")}
            />
          )}
        </main>
      </div>
    </div>
  );
}

type AuthenticationState =
  | { status: "checking" }
  | { status: "unauthenticated" }
  | { status: "authenticated"; admin: AuthenticatedAdmin }
  | { status: "unavailable"; message: string };

function SessionStatusPage({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  const isUnavailable = Boolean(message);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <section className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-lg font-semibold text-on-primary">
          iC
        </div>
        <h1 className="mt-5 text-xl font-semibold text-foreground">
          {isUnavailable ? "Não foi possível verificar sua sessão" : "Verificando sua sessão"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {message ?? "Aguarde um instante enquanto preparamos o painel administrativo."}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus:outline-none focus:ring-4 focus:ring-primary/20"
          >
            Tentar novamente
          </button>
        )}
      </section>
    </main>
  );
}

function AdminApp() {
  const [authentication, setAuthentication] = useState<AuthenticationState>({
    status: "checking",
  });
  const [logotipo, setLogotipo] = useState<LogotipoMetadadosApi | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const isMounted = useRef(false);
  const logotipoRequest = useRef<Promise<LogotipoMetadadosApi | null> | null>(
    null,
  );
  const cachedLogotipo = useRef<LogotipoMetadadosApi | null>(null);
  const logotipoLoaded = useRef(false);
  const logotipoVersion = useRef(0);

  const handleLogotipoChange = useCallback(
    (updatedLogotipo: LogotipoMetadadosApi | null) => {
      logotipoVersion.current += 1;
      logotipoRequest.current = null;
      cachedLogotipo.current = updatedLogotipo;
      logotipoLoaded.current = true;
      setLogotipo(updatedLogotipo);
    },
    [],
  );

  async function verifySession(isCurrent: () => boolean = () => isMounted.current) {
    if (!isCurrent()) {
      return;
    }

    setAuthentication({ status: "checking" });

    try {
      const admin = await getAuthenticatedAdmin();
      if (!isCurrent()) {
        return;
      }

      setAuthentication(admin ? { status: "authenticated", admin } : { status: "unauthenticated" });
    } catch (error) {
      if (!isCurrent()) {
        return;
      }

      setAuthentication({
        status: "unavailable",
        message:
          error instanceof AuthenticationError || error instanceof ApiConfigurationError
            ? error.message
            : "Não foi possível verificar sua sessão. Tente novamente.",
      });
    }
  }

  useEffect(() => {
    let active = true;

    function loadLogo(forceRefresh = false): Promise<void> {
      if (!forceRefresh && logotipoLoaded.current) {
        setLogotipo(cachedLogotipo.current);
        return Promise.resolve();
      }

      let request = logotipoRequest.current;
      const requestVersion = logotipoVersion.current;
      if (!request) {
        request = buscarLogotipoApi();
        logotipoRequest.current = request;
      }

      return request
        .then((result) => {
          if (active && logotipoVersion.current === requestVersion) {
            handleLogotipoChange(result);
          }
        })
        .catch((error: unknown) => {
          if (!active) {
            return;
          }

          if (error instanceof ApiConfigurationError) {
            console.error(error.message);
            return;
          }

          console.warn(
            "Não foi possível carregar o logotipo; usando a marca padrão.",
          );
        })
        .finally(() => {
          if (logotipoRequest.current === request) {
            logotipoRequest.current = null;
          }
        });
    }

    void loadLogo();
    let wasHidden = document.visibilityState === "hidden";
    let hasBeenVisible = !wasHidden;
    function handleVisibilityChange() {
      const isHidden = document.visibilityState === "hidden";
      if (wasHidden && !isHidden && hasBeenVisible) {
        void loadLogo(true);
      }
      if (!isHidden) {
        hasBeenVisible = true;
      }
      wasHidden = isHidden;
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [handleLogotipoChange]);

  useEffect(() => {
    let active = true;
    isMounted.current = true;
    const isCurrent = () => active && isMounted.current;
    const unsubscribe = subscribeToSessionExpired(() => {
      if (!isCurrent()) {
        return;
      }

      setAuthentication((current) =>
        current.status === "unauthenticated" ? current : { status: "unauthenticated" },
      );
      setLogoutError(null);
    });

    void verifySession(isCurrent);

    return () => {
      active = false;
      isMounted.current = false;
      unsubscribe();
    };
  }, []);

  async function handleLogin(email: string, senha: string) {
    const admin = await login(email, senha);
    if (!isMounted.current) {
      return;
    }

    setAuthentication({ status: "authenticated", admin });
  }

  async function handleLogout() {
    if (!isMounted.current) {
      return;
    }

    setIsLoggingOut(true);
    setLogoutError(null);

    try {
      await logout();
      if (!isMounted.current) {
        return;
      }

      setAuthentication((current) =>
        current.status === "unauthenticated" ? current : { status: "unauthenticated" },
      );
    } catch (error) {
      if (!isMounted.current) {
        return;
      }

      setLogoutError(
        error instanceof MissingCsrfTokenError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Não foi possível sair. Tente novamente.",
      );
    } finally {
      if (isMounted.current) {
        setIsLoggingOut(false);
      }
    }
  }

  if (authentication.status === "checking") {
    return <SessionStatusPage />;
  }

  if (authentication.status === "unavailable") {
    return <SessionStatusPage message={authentication.message} onRetry={() => void verifySession()} />;
  }

  if (authentication.status === "unauthenticated") {
    return <LoginPage onSubmit={handleLogin} logotipo={logotipo} />;
  }

  return (
    <AdminPanel
      admin={authentication.admin}
      logotipo={logotipo}
      onLogotipoChange={handleLogotipoChange}
      onLogout={() => void handleLogout()}
      isLoggingOut={isLoggingOut}
      logoutError={logoutError}
      onReauthenticate={() => {
        setLogoutError(null);
        setAuthentication({ status: "unauthenticated" });
      }}
    />
  );
}

export default function App() {
  const { location, navigate } = useBrowserRouter();

  if (location.pathname === "/admin") {
    return <AdminApp />;
  }

  return <PublicSite location={location} navigate={navigate} />;
}
