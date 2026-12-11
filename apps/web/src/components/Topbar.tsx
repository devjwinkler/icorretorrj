import { useEffect, useState } from "react";
import Icon from "./Icon";
import CentralNotificacoes from "./CentralNotificacoes";
import type { DestinoNotificacao } from "../services/notificacoes-api";
import type { AuthenticatedAdmin } from "../services/auth-api";

interface TopbarProps {
  isMenuOpen: boolean;
  onMenuClick: () => void;
  admin: AuthenticatedAdmin;
  onLogout: () => void;
  isLoggingOut: boolean;
  onNotification: (destino: DestinoNotificacao) => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("pt-BR");
}

export default function Topbar({
  isMenuOpen,
  onMenuClick,
  admin,
  onLogout,
  isLoggingOut,
  onNotification,
}: TopbarProps) {
  const [agora,setAgora]=useState(()=>new Date());
  useEffect(()=>{const id=window.setInterval(()=>setAgora(new Date()),30000);return()=>window.clearInterval(id);},[]);
  const data=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",year:"numeric",timeZone:"America/Sao_Paulo"}).format(agora);
  return (
    <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-on-primary/15 bg-primary px-4 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label={isMenuOpen ? "Fechar menu" : "Abrir menu"}
          aria-expanded={isMenuOpen}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-on-primary/20 text-on-primary transition hover:bg-on-primary/10 lg:hidden"
        >
          <Icon name={isMenuOpen ? "close" : "menu"} />
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-on-primary">
            {admin.corretorId?"Painel do corretor":"Painel administrativo"}
          </p>
          <p className="mt-0.5 hidden text-xs text-on-primary sm:block">
            Gestão do portfólio imobiliário
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-5">
        <div className="hidden items-center gap-2 text-sm text-on-primary md:flex">
          <Icon name="calendar" className="size-[17px] text-on-primary" />
          <span>{data}</span>
        </div>
        <CentralNotificacoes key={admin.id} navegar={onNotification}/>
        <span className="hidden h-8 w-px bg-on-primary/20 sm:block" />
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-full border border-highlight/40 bg-on-primary/10 text-xs font-semibold text-on-primary">
            {getInitials(admin.nome)}
          </div>
          <div className="hidden sm:block">
            <p className="max-w-40 truncate text-sm font-medium text-on-primary">{admin.nome}</p>
            <p className="mt-0.5 max-w-40 truncate text-[11px] text-on-primary">{admin.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          disabled={isLoggingOut}
          className="rounded-lg px-2.5 py-2 text-xs font-semibold text-on-primary transition hover:bg-on-primary/10 hover:text-on-primary focus:outline-none focus:ring-4 focus:ring-on-primary/20 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
        >
          {isLoggingOut ? "Saindo..." : "Sair"}
        </button>
      </div>
    </header>
  );
}
