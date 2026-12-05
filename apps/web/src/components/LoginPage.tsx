import { useState, type FormEvent } from "react";

import BrandLogo from "./BrandLogo";
import type { LogotipoMetadadosApi } from "../services/logotipo-api";

interface LoginPageProps {
  onSubmit: (email: string, senha: string) => Promise<void>;
  logotipo: LogotipoMetadadosApi | null;
}

export default function LoginPage({ onSubmit, logotipo }: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      await onSubmit(email, senha);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Não foi possível entrar. Tente novamente.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-primary px-4 py-8 sm:px-6">
      <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full border border-on-primary/10" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 size-[28rem] rounded-full border border-highlight/15" />

      <section className="relative grid w-full max-w-[960px] overflow-hidden rounded-3xl bg-surface shadow-2xl shadow-primary-strong/30 lg:grid-cols-[1fr_1.05fr]">
        <div className="hidden flex-col justify-between bg-primary-strong p-10 text-on-primary lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <BrandLogo
                logotipo={logotipo}
                className="size-11"
                imageClassName="rounded-xl bg-surface p-1 shadow-lg shadow-black/15"
                fallbackClassName="bg-surface text-primary shadow-lg shadow-black/15"
                iconClassName="size-6"
              />
              <div>
                <p className="text-xl font-semibold tracking-tight">iCorretor</p>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-on-primary-muted">
                  Gestão imobiliária
                </p>
              </div>
            </div>

            <div className="mt-24 max-w-sm">
              <span className="inline-flex items-center gap-2 rounded-full border border-highlight/25 bg-highlight/10 px-3 py-1.5 text-xs font-medium text-highlight">
                <span className="size-1.5 rounded-full bg-highlight" />
                Acesso administrativo
              </span>
              <h1 className="mt-5 text-3xl font-semibold leading-tight tracking-tight">
                Seu portfólio, organizado em um só lugar.
              </h1>
              <p className="mt-4 text-sm leading-6 text-on-primary-muted">
                Gerencie imóveis e acompanhe sua operação com praticidade e segurança.
              </p>
            </div>
          </div>
          <p className="text-xs text-on-primary-muted">iCorretor · Painel administrativo</p>
        </div>

        <div className="p-6 sm:p-10 lg:p-12">
          <div className="mb-9 lg:hidden">
            <div className="flex items-center gap-3">
              <BrandLogo
                logotipo={logotipo}
                className="size-11"
                imageClassName="rounded-xl bg-primary p-1"
                fallbackClassName="bg-primary text-on-primary"
                iconClassName="size-6"
              />
              <div>
                <p className="text-xl font-semibold tracking-tight text-primary">iCorretor</p>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  Gestão imobiliária
                </p>
              </div>
            </div>
          </div>

          <div className="max-w-sm">
            <span className="inline-flex rounded-full bg-highlight-soft px-3 py-1.5 text-xs font-semibold text-highlight-strong">
              Painel administrativo
            </span>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Acesse sua conta
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Informe suas credenciais para acessar o painel do iCorretor.
            </p>

            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="email" className="mb-2 block text-sm font-medium text-foreground">
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  disabled={isSubmitting}
                  className="h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none transition placeholder:text-subtle-foreground focus:border-highlight focus:ring-4 focus:ring-highlight/15 disabled:cursor-not-allowed disabled:bg-surface-muted"
                  placeholder="voce@empresa.com"
                />
              </div>

              <div>
                <label htmlFor="senha" className="mb-2 block text-sm font-medium text-foreground">
                  Senha
                </label>
                <input
                  id="senha"
                  type="password"
                  autoComplete="current-password"
                  value={senha}
                  onChange={(event) => setSenha(event.target.value)}
                  required
                  disabled={isSubmitting}
                  className="h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm text-foreground outline-none transition placeholder:text-subtle-foreground focus:border-highlight focus:ring-4 focus:ring-highlight/15 disabled:cursor-not-allowed disabled:bg-surface-muted"
                  placeholder="Digite sua senha"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-error-border bg-error-soft px-3.5 py-3 text-sm text-error-strong"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover focus:outline-none focus:ring-4 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isSubmitting ? "Entrando..." : "Entrar no painel"}
              </button>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}
