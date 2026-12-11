import AdministradoresSettingsPage from "./AdministradoresSettingsPage";
import type { AuthenticatedAdmin } from "../services/auth-api";
import { useState } from "react";

import CompanySettingsPage from "./CompanySettingsPage";
import IdentityVisualSettingsPage from "./IdentityVisualSettingsPage";
import LogoSettingsPage from "./LogoSettingsPage";
import BrokersSettingsPage from "./BrokersSettingsPage";
import type { LogotipoMetadadosApi } from "../services/logotipo-api";

type SettingsSection = "company" | "visual" | "logo" | "brokers" | "admins";

interface SettingsPageProps {
  admin: AuthenticatedAdmin;
  logotipo: LogotipoMetadadosApi | null;
  onLogotipoChange: (logotipo: LogotipoMetadadosApi | null) => void;
}

export default function SettingsPage({
  logotipo,
  admin,
  onLogotipoChange,
}: SettingsPageProps) {
  const [activeSection, setActiveSection] =
    useState<SettingsSection>("company");
  const [visualSectionVisited, setVisualSectionVisited] = useState(false);
  const [logoSectionVisited, setLogoSectionVisited] = useState(false);
  const [brokersSectionVisited, setBrokersSectionVisited] = useState(false);

  function showVisualSettings() {
    setVisualSectionVisited(true);
    setActiveSection("visual");
  }

  function showLogoSettings() {
    setLogoSectionVisited(true);
    setActiveSection("logo");
  }

  function showBrokersSettings() {
    setBrokersSectionVisited(true);
    setActiveSection("brokers");
  }

  return (
    <div className="mx-auto max-w-5xl">
      <nav
        aria-label="Seções de configurações"
        className="mb-6 flex gap-2 overflow-x-auto border-b border-border"
      >
        <button
          type="button"
          aria-current={activeSection === "company" ? "page" : undefined}
          onClick={() => setActiveSection("company")}
          className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition ${
            activeSection === "company"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Dados da imobiliária
        </button>
        <button
          type="button"
          aria-current={activeSection === "visual" ? "page" : undefined}
          onClick={showVisualSettings}
          className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition ${
            activeSection === "visual"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Identidade visual
        </button>
        <button
          type="button"
          aria-current={activeSection === "logo" ? "page" : undefined}
          onClick={showLogoSettings}
          className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition ${
            activeSection === "logo"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Logotipo
        </button>
        <button
          type="button"
          aria-current={activeSection === "brokers" ? "page" : undefined}
          onClick={showBrokersSettings}
          className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition ${activeSection === "brokers" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          Corretores
        </button>
        <button type="button" aria-current={activeSection==="admins"?"page":undefined} onClick={()=>setActiveSection("admins")} className={`shrink-0 border-b-2 px-3 py-3 text-sm font-medium ${activeSection==="admins"?"border-primary text-primary":"border-transparent text-muted-foreground"}`}>Usuários e permissões</button>
      </nav>
      {activeSection==="admins"&&<AdministradoresSettingsPage admin={admin}/>}

      <div hidden={activeSection !== "company"}>
        <CompanySettingsPage />
      </div>
      <div hidden={activeSection !== "visual"}>
        {visualSectionVisited && <IdentityVisualSettingsPage />}
      </div>
      <div hidden={activeSection !== "logo"}>
        {logoSectionVisited && (
          <LogoSettingsPage
            logotipo={logotipo}
            onLogotipoChange={onLogotipoChange}
          />
        )}
      </div>
      <div hidden={activeSection !== "brokers"}>
        {brokersSectionVisited && <BrokersSettingsPage />}
      </div>
    </div>
  );
}
