import {useEffect,useState} from "react";
import { podeAcessar, temPermissao, type AuthenticatedAdmin } from "../services/auth-api";
import {crmRequest} from "../services/crm-api";
import Icon, { type IconName } from "./Icon";
import BrandLogo from "./BrandLogo";
import type { LogotipoMetadadosApi } from "../services/logotipo-api";

export type AdminSection =
  | "financeiro"
  | "crm"
  | "agenda"
  | "dashboard"
  | "imoveis"
  | "categorias"
  | "parcelas"
  | "alugueis"
  | "historico"
  | "configuracoes";

interface SidebarProps {
  admin: AuthenticatedAdmin;
  isOpen: boolean;
  activeSection: AdminSection;
  onNavigate: (section: AdminSection) => void;
  onClose: () => void;
  logotipo: LogotipoMetadadosApi | null;
}

interface NavigationItem {
  label: string;
  icon: IconName;
  section: AdminSection;
}

const mainNavigation = [
  { label: "Visão geral", icon: "grid", section: "dashboard" },
  { label: "Financeiro", icon: "grid", section: "financeiro" },
  { label: "CRM imobiliário", icon: "layers", section: "crm" },
  { label: "Agenda", icon: "calendar", section: "agenda" },
  { label: "Imóveis", icon: "building", section: "imoveis" },
  { label: "Categorias", icon: "layers", section: "categorias" },
  { label: "Controle de parcelas", icon: "calendar", section: "parcelas" },
  { label: "Controle de aluguéis", icon: "building", section: "alugueis" },
] satisfies NavigationItem[];

const preferenceNavigation = [
  { label: "Histórico de atividades", icon: "clock", section: "historico" },
  { label: "Configurações", icon: "settings", section: "configuracoes" },
] satisfies NavigationItem[];

function NavigationButton({
  item,
  pendentes=0,
  activeSection,
  onNavigate,
  onClose,
}: {
  item: NavigationItem;
  pendentes?: number;
  activeSection: AdminSection;
  onNavigate: SidebarProps["onNavigate"];
  onClose: SidebarProps["onClose"];
}) {
  const isActive = item.section === activeSection;

  return (
    <button
      type="button"
      onClick={() => {
        onNavigate(item.section);
        onClose();
      }}
      aria-current={isActive ? "page" : undefined}
      className={`group relative flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition ${
        isActive
          ? "bg-on-primary/10 text-on-primary"
          : "text-on-primary-muted hover:bg-on-primary/[0.06] hover:text-on-primary"
      }`}
    >
      {isActive && (
        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-highlight" />
      )}
      <Icon
        name={item.icon}
        className={`size-[19px] ${
          isActive ? "text-highlight" : "text-subtle-foreground group-hover:text-on-primary-muted"
        }`}
      />
      {item.label}
      {(item.section==="crm"||item.section==="agenda")&&pendentes>0&&<span className="ml-auto rounded-full bg-highlight px-2 text-xs text-primary-strong" aria-label={pendentes+" lembretes pendentes"}>{pendentes}</span>}
    </button>
  );
}

function SidebarContent({
  activeSection,
  onNavigate,
  onClose,
  logotipo,
  admin,
}: Pick<SidebarProps, "activeSection" | "onNavigate" | "onClose" | "logotipo" | "admin">) {
  const [pendentes,setPendentes]=useState(0),[pendentesAgenda,setPendentesAgenda]=useState(0);
  useEffect(()=>{if(!temPermissao(admin,"agenda"))return;let ativo=true;const atualizar=()=>{void crmRequest<{total:number;totalAgenda?:number}>("/lembretes/pendentes").then(r=>{if(ativo){setPendentes(r.total);setPendentesAgenda(r.totalAgenda??r.total);}}).catch(()=>{});};atualizar();window.addEventListener("crm-lembretes",atualizar);return()=>{ativo=false;window.removeEventListener("crm-lembretes",atualizar);};},[activeSection,admin]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[84px] items-center gap-3 border-b border-on-primary/10 px-6">
        <BrandLogo
          logotipo={logotipo}
          className="size-10"
          imageClassName="rounded-xl bg-secondary p-1 shadow-lg shadow-primary-strong/15"
          fallbackClassName="bg-secondary text-on-secondary shadow-lg shadow-primary-strong/15"
        />
        <div className="min-w-0">
          <p className="text-[17px] font-semibold tracking-tight text-on-primary">
            iCorretor
          </p>
          <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-on-primary-muted">
            Gestão imobiliária
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar menu"
          className="ml-auto inline-flex size-9 items-center justify-center rounded-lg text-on-primary-muted transition hover:bg-on-primary/10 hover:text-on-primary lg:hidden"
        >
          <Icon name="close" />
        </button>
      </div>

      <nav
        aria-label="Navegação principal"
        className="min-h-0 flex-1 overflow-y-auto px-3 py-6"
      >
        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-subtle-foreground">
          Menu principal
        </p>
        <div className="space-y-1">
          {mainNavigation.filter(item=>podeAcessar(admin,item.section)).map((item) => (
            <NavigationButton
              key={item.section}
              item={item}
              pendentes={item.section==="agenda"?pendentesAgenda:pendentes}
              activeSection={activeSection}
              onNavigate={onNavigate}
              onClose={onClose}
            />
          ))}
        </div>

        {!admin.corretorId&&<p className="mb-3 mt-9 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-subtle-foreground">
          Preferências
        </p>}
        <div className="space-y-1">
          {preferenceNavigation.filter(item=>podeAcessar(admin,item.section)).map((item) => (
            <NavigationButton
              key={item.section}
              item={item}
              pendentes={0}
              activeSection={activeSection}
              onNavigate={onNavigate}
              onClose={onClose}
            />
          ))}
        </div>
      </nav>

      <div className="mx-3 mb-4 rounded-xl border border-on-primary/10 bg-on-primary/[0.04] p-3.5">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary/15 text-xs font-semibold text-highlight">
            {admin.nome.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join("").toLocaleUpperCase("pt-BR")}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-on-primary">{admin.nome}</p>
            <p className="mt-0.5 truncate text-xs text-on-primary-muted">{admin.corretorId?"Corretor":"Administrador"}</p>
          </div>
          <span className="ml-auto size-2 rounded-full bg-success" />
        </div>
      </div>
      <p className="px-6 pb-5 text-[10px] text-subtle-foreground">
        iCorretor · Painel administrativo
      </p>
    </div>
  );
}

export default function Sidebar({
  isOpen,
  activeSection,
  onNavigate,
  onClose,
  logotipo,
  admin,
}: SidebarProps) {
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] bg-primary-strong text-on-primary lg:block">
        <SidebarContent
          activeSection={activeSection}
          onNavigate={onNavigate}
          onClose={onClose}
          logotipo={logotipo}
          admin={admin}
        />
      </aside>

      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={onClose}
            className="absolute inset-0 size-full cursor-default bg-primary-strong/50 backdrop-blur-[2px]"
          />
          <aside
            id="mobile-sidebar"
            className="absolute inset-y-0 left-0 w-[min(84vw,300px)] bg-primary-strong text-on-primary shadow-2xl"
          >
            <SidebarContent
              activeSection={activeSection}
              onNavigate={onNavigate}
              onClose={onClose}
              logotipo={logotipo}
              admin={admin}
            />
          </aside>
        </div>
      )}
    </>
  );
}
