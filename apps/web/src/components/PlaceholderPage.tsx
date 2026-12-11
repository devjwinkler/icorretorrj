import type { AdminSection } from "./Sidebar";
import Icon, { type IconName } from "./Icon";

type PlaceholderSection = Exclude<AdminSection, "historico" | "financeiro" | "agenda" | "crm" | "dashboard" | "categorias" | "parcelas" | "alugueis">;

interface SectionContent {
  title: string;
  description: string;
  icon: IconName;
  details: string[];
}

const sectionContent: Record<PlaceholderSection, SectionContent> = {
  imoveis: {
    title: "Imóveis",
    description:
      "Cadastre imóveis com finalidade única e publicação integrada.",
    icon: "building",
    details: [
      "Cadastro, publicação e consulta de imóveis",
      "Endereço com CEP opcional",
      "Uma finalidade por imóvel: venda ou aluguel",
    ],
  },
  configuracoes: {
    title: "Configurações",
    description:
      "As preferências e informações administrativas do painel ficarão reunidas aqui.",
    icon: "settings",
    details: [
      "Preferências da conta administrativa",
      "Configurações gerais do painel",
      "Recursos disponíveis em etapas futuras",
    ],
  },
};

interface PlaceholderPageProps {
  section: PlaceholderSection;
  onBackToDashboard: () => void;
}

export default function PlaceholderPage({
  section,
  onBackToDashboard,
}: PlaceholderPageProps) {
  const content = sectionContent[section];

  return (
    <section aria-labelledby="section-title" className="mx-auto max-w-5xl">
      <div className="mb-7">
        <p className="mb-2 text-sm font-medium text-slate-500">
          Painel administrativo
        </p>
        <h1
          id="section-title"
          className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[30px]"
        >
          {content.title}
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-500">
          {content.description}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-sm shadow-border/40">
        <div className="relative overflow-hidden bg-primary px-6 py-8 text-on-primary sm:px-9 sm:py-10">
          <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full border border-on-primary/10" />
          <div className="pointer-events-none absolute -right-2 -top-12 size-48 rounded-full border border-highlight/20" />
          <div className="relative flex max-w-2xl flex-col items-start gap-5 sm:flex-row sm:items-center">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-highlight/25 bg-secondary/15 text-highlight">
              <Icon name={content.icon} className="size-7" strokeWidth={1.6} />
            </div>
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-highlight/25 bg-secondary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-highlight">
                <span className="size-1.5 rounded-full bg-highlight" />
                Em desenvolvimento
              </span>
              <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
                Esta seção está sendo preparada
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-on-primary-muted">
                A navegação já está disponível. Os recursos desta área serão
                implementados em uma próxima etapa, sem integração nesta versão.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-8 p-6 sm:grid-cols-[minmax(0,1.2fr)_minmax(220px,0.8fr)] sm:p-9">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Planejado para esta área
            </h3>
            <ul className="mt-4 space-y-3">
              {content.details.map((detail) => (
                <li
                  key={detail}
                  className="flex items-start gap-3 text-sm leading-5 text-slate-600"
                >
                  <span className="mt-1 flex size-4 shrink-0 items-center justify-center rounded-full bg-highlight-soft text-highlight">
                    <svg
                      aria-hidden="true"
                      className="size-3"
                      fill="none"
                      viewBox="0 0 16 16"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="m3.5 8.2 2.8 2.7 6.2-6"
                      />
                    </svg>
                  </span>
                  {detail}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col items-start justify-center rounded-xl border border-border bg-surface-muted p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              iCorretor
            </p>
            <p className="mt-2 text-sm font-medium leading-6 text-slate-700">
              Uma experiência organizada para acompanhar cada etapa da gestão
              imobiliária.
            </p>
            <button
              type="button"
              onClick={onBackToDashboard}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-on-primary transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
            >
              <Icon name="grid" className="size-4" />
              Voltar à visão geral
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
