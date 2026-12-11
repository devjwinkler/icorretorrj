import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "./Icon";
import { consultarNotificacoes, marcarLidas, type DestinoNotificacao, type Notificacao, type Notificacoes } from "../services/notificacoes-api";
import { formatCurrency } from "../utils/formatters";

const estilos: Record<Notificacao["tipo"], { titulo: string; icone: IconName; cor: string }> = {
  LEAD: { titulo: "Novo lead recebido", icone: "plus", cor: "bg-blue-100 text-blue-800" },
  PARCELA: { titulo: "Parcela vencida", icone: "info", cor: "bg-error-soft text-error-strong" },
  ALUGUEL: { titulo: "Aluguel vencido", icone: "building", cor: "bg-error-soft text-error-strong" },
  VISITA: { titulo: "Visita agendada", icone: "calendar", cor: "bg-blue-100 text-blue-800" },
  LEMBRETE: { titulo: "Lembrete de acompanhamento", icone: "clock", cor: "bg-warning-soft text-warning-strong" },
  LEMBRETE_LIVRE: { titulo: "Lembrete", icone: "clock", cor: "bg-warning-soft text-warning-strong" },
};
function descricao(n: Notificacao) {
  return [n.titulo, n.numero !== null ? "#" + n.numero : "", n.valor !== null ? formatCurrency(n.valor) : ""].filter(Boolean).join(" · ");
}
function data(n: Notificacao) {
  if (n.tipo === "PARCELA" || n.tipo === "ALUGUEL") return "Vencimento: " + n.data.slice(0, 10).split("-").reverse().join("/");
  return new Date(n.data).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
}

export default function CentralNotificacoes({ navegar }: { navegar: (destino: DestinoNotificacao) => void }) {
  const [aberta, setAberta] = useState(false);
  const [filtro, setFiltro] = useState<"todas" | "nao-lidas">("todas");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Notificacoes & { filtro: typeof filtro }>();
  const [erro, setErro] = useState("");
  const [ocupada, setOcupada] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const operacao = useRef(false);

  useEffect(() => {
    let ativo = true, consultando = false;
    const atualizar = async () => {
      if (consultando || operacao.current) return;
      consultando = true;
      try {
        const r = await consultarNotificacoes(pagina, filtro);
        if (ativo && !operacao.current) {
          if (pagina > 1 && (pagina - 1) * r.limite >= r.total) setPagina(1);
          setDados({ ...r, filtro }); setErro("");
        }
      } catch (e) {
        if (ativo && !operacao.current) setErro(e instanceof Error ? e.message : "Não foi possível carregar as notificações.");
      } finally { consultando = false; }
    };
    void atualizar();
    const intervalo = window.setInterval(() => { if (!document.hidden) void atualizar(); }, 30000);
    window.addEventListener("focus", atualizar);
    window.addEventListener("crm-lembretes", atualizar);
    return () => {
      ativo = false; window.clearInterval(intervalo);
      window.removeEventListener("focus", atualizar); window.removeEventListener("crm-lembretes", atualizar);
    };
  }, [pagina, filtro, revisao, aberta]);

  useEffect(() => {
    if (!aberta) return;
    painel.current?.focus();
    const externo = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberta(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberta(false); botao.current?.focus(); } };
    document.addEventListener("pointerdown", externo);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", externo); document.removeEventListener("keydown", tecla); };
  }, [aberta]);

  async function ler(n?: Notificacao) {
    if (operacao.current) return;
    operacao.current = true; setOcupada(true); setErro("");
    try {
      if (!n?.lida) await marcarLidas(n?.chave);
      setRevisao(v => v + 1);
      if (n) { setAberta(false); navegar(n); }
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível marcar como lida."); }
    finally { operacao.current = false; setOcupada(false); }
  }
  function trocarFiltro(f: typeof filtro) { setFiltro(f); setPagina(1); }
  const total = dados?.naoLidas ?? 0;
  const lista = dados?.filtro === filtro && dados.pagina === pagina ? dados : undefined;
  return <div ref={raiz} className="relative shrink-0">
    <button ref={botao} type="button" aria-label={total ? `Notificações: ${total} não lidas` : "Notificações"} aria-expanded={aberta}
      onClick={() => setAberta(v => !v)} className="relative inline-flex size-10 items-center justify-center rounded-xl text-on-primary hover:bg-on-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2">
      <Icon name="bell" className="size-5"/>
      {total > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 py-0.5 text-center text-[10px] font-bold text-white">{total > 99 ? "99+" : total}</span>}
    </button>
    {aberta && <div ref={painel} tabIndex={-1} role="region" aria-label="Central de notificações"
      className="fixed inset-x-3 top-[68px] z-50 flex max-h-[calc(100dvh-84px)] flex-col overflow-hidden rounded-xl border border-border bg-surface text-foreground shadow-xl lg:absolute lg:inset-x-auto lg:right-0 lg:top-full lg:mt-2 lg:w-[400px]">
      <div className="border-b border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Notificações</h2>
          <button type="button" disabled={ocupada || !total} onClick={() => void ler()} className="text-xs font-semibold text-primary underline disabled:opacity-50">Marcar todas como lidas</button>
          <button type="button" aria-label="Fechar notificações" onClick={() => { setAberta(false); botao.current?.focus(); }} className="rounded p-1 hover:bg-surface-muted"><Icon name="close" className="size-4"/></button>
        </div>
        <div className="mt-3 flex gap-2">
          {(["todas", "nao-lidas"] as const).map(f => <button type="button" key={f} aria-pressed={filtro === f} disabled={ocupada} onClick={() => trocarFiltro(f)} className={"rounded-lg px-3 py-1.5 text-sm font-medium " + (filtro === f ? "bg-primary text-on-primary" : "bg-surface-muted")}>{f === "todas" ? "Todas" : "Não lidas"}</button>)}
        </div>
      </div>
      {erro && <div role="alert" className="m-3 rounded-lg bg-error-soft p-3 text-sm text-error-strong">{erro} <button onClick={() => setRevisao(v => v + 1)} className="underline">Tentar novamente</button></div>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!lista && !erro && <p className="p-5 text-sm text-muted-foreground">Carregando notificações…</p>}
        {lista && !lista.registros.length && !erro && <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma notificação {filtro === "nao-lidas" ? "não lida" : "no momento"}.</p>}
        {lista?.registros.map(n => {
          const e = estilos[n.tipo];
          return <button type="button" key={n.chave} disabled={ocupada} onClick={() => void ler(n)} className={"flex w-full items-start gap-3 border-b border-border p-3 text-left hover:bg-surface-muted " + (!n.lida ? "bg-surface-muted" : "")}>
            <span className={"flex size-10 shrink-0 items-center justify-center rounded-lg " + e.cor}><Icon name={e.icone} className="size-5"/></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{e.titulo}</span><span className="block break-words text-sm text-muted-foreground">{descricao(n)}</span><span className="mt-1 block text-xs text-muted-foreground">{data(n)}</span></span>
            {!n.lida && <span className="mt-2 size-2 shrink-0 rounded-full bg-blue-600" aria-label="Não lida"/>}
          </button>;
        })}
      </div>
      {lista && lista.total > lista.limite && <div className="flex items-center justify-between gap-2 border-t border-border p-3 text-xs">
        <button type="button" disabled={ocupada || pagina === 1} onClick={() => setPagina(p => p - 1)} className="underline disabled:opacity-40">Anterior</button>
        <span>Página {pagina} de {Math.ceil(lista.total / lista.limite)}</span>
        <button type="button" disabled={ocupada || pagina * lista.limite >= lista.total} onClick={() => setPagina(p => p + 1)} className="underline disabled:opacity-40">Próxima</button>
      </div>}
    </div>}
  </div>;
}
