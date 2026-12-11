import { useEffect, useState, type FormEvent } from "react";
import { crmRequest, type Lead } from "../../services/crm-api";
import {
  listarOpcoesFiltrosImoveisPublicos,
  type PublicImovelListagem,
  type PublicImoveisListagemResponse,
} from "../../services/public-imovel-api";
import { formatCurrency, normalizeMaskedValue } from "../../utils/formatters";
import { MaskedInput } from "../MaskedInput";

type Perfil = {
  finalidade: "VENDA" | "ALUGUEL";
  categoriaId?: string;
  bairros: string[];
  precoMinimo?: string;
  precoMaximo?: string;
  entradaMaxima?: string;
  quartos?: number;
  banheiros?: number;
  vagas?: number;
  areaMinima?: string;
};
type Draft = {
  finalidade: string; categoriaId: string; bairros: string; precoMinimo: string;
  precoMaximo: string; entradaMaxima: string; quartos: string;
  banheiros: string; vagas: string; areaMinima: string;
};
const vazio: Draft = {
  finalidade: "", categoriaId: "", bairros: "", precoMinimo: "", precoMaximo: "",
  entradaMaxima: "", quartos: "", banheiros: "", vagas: "", areaMinima: "",
};
const field = "mt-1 block min-h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const btn = "inline-flex min-h-10 items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-medium disabled:opacity-50";
const primary = btn + " bg-primary text-on-primary";
const msg = (e: unknown) => e instanceof Error ? e.message : "Não foi possível concluir a operação.";

function toDraft(p: Partial<Perfil> | { finalidade: null }): Draft {
  const v = p as Partial<Perfil>;
  return {
    finalidade: v.finalidade ?? "", categoriaId: v.categoriaId ?? "",
    bairros: v.bairros?.join(", ") ?? "", precoMinimo: v.precoMinimo ?? "",
    precoMaximo: v.precoMaximo ?? "", entradaMaxima: v.entradaMaxima ?? "",
    quartos: String(v.quartos ?? ""), banheiros: String(v.banheiros ?? ""),
    vagas: String(v.vagas ?? ""), areaMinima: v.areaMinima ?? "",
  };
}

function toPerfil(d: Draft): Perfil {
  if (d.finalidade !== "VENDA" && d.finalidade !== "ALUGUEL") throw new Error("Selecione a finalidade.");
  const moeda = (v: string) => {
    if (!v) return undefined;
    const n = normalizeMaskedValue("currency", v);
    if (n === null) throw new Error("Informe um valor monetário válido.");
    return n;
  };
  const minimo = moeda(d.precoMinimo), maximo = moeda(d.precoMaximo);
  if (minimo !== undefined && maximo !== undefined && Number(minimo) > Number(maximo)) {
    throw new Error("O valor máximo deve ser igual ou maior que o mínimo.");
  }
  const bairros = [...new Set(d.bairros.split(/[,;\n]/).map(s => s.trim()).filter(Boolean))];
  if (bairros.length > 30 || bairros.some(b => b.length > 100)) throw new Error("Informe até 30 bairros, com até 100 caracteres cada.");
  return {
    finalidade: d.finalidade, categoriaId: d.categoriaId || undefined, bairros,
    precoMinimo: minimo, precoMaximo: maximo,
    entradaMaxima: d.finalidade === "VENDA" ? moeda(d.entradaMaxima) : undefined,
    quartos: d.quartos === "" ? undefined : Number(d.quartos),
    banheiros: d.banheiros === "" ? undefined : Number(d.banheiros),
    vagas: d.vagas === "" ? undefined : Number(d.vagas),
    areaMinima: d.areaMinima || undefined,
  };
}

function Resultado({ imovel, lead }: { imovel: PublicImovelListagem; lead: Lead }) {
  const href = "/imoveis/" + encodeURIComponent(imovel.slug);
  const mensagem = "Olá! Encontrei este imóvel que pode atender ao seu perfil: " + imovel.titulo +
    " — " + formatCurrency(imovel.precoTotal) + "\n" + new URL(href, window.location.origin).href;
  return <article className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface">
    {imovel.fotoPrincipal ? <img className="aspect-[4/3] w-full object-cover" loading="lazy" src={imovel.fotoPrincipal.url} alt={imovel.fotoPrincipal.textoAlternativo || imovel.titulo}/> :
      <div className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-sm text-muted-foreground">Sem foto</div>}
    <div className="space-y-2 p-4">
      <p className="text-xs text-muted-foreground">Minha imobiliária · {imovel.categoria.nome} · {imovel.finalidade === "VENDA" ? "Venda" : "Aluguel"}</p>
      <h4 className="break-words font-semibold">{imovel.titulo}</h4>
      <p className="text-sm text-muted-foreground">{[imovel.logradouro, imovel.bairro, imovel.cidade, imovel.estado].filter(Boolean).join(" · ")}</p>
      <p className="font-semibold">{formatCurrency(imovel.precoTotal)}{imovel.finalidade === "ALUGUEL" ? "/mês" : ""}</p>
      {imovel.finalidade === "VENDA" && <p className="text-sm">Entrada: {imovel.entrada !== null ? formatCurrency(imovel.entrada) : "Não informada"}</p>}
      <p className="text-xs text-muted-foreground">{imovel.quartos} quartos · {imovel.banheiros} banheiros · {imovel.vagas} vagas{imovel.areaPrivativa !== null ? " · " + imovel.areaPrivativa + " m²" : ""}</p>
      <div className="flex flex-wrap gap-2 pt-2">
        <a className={btn} href={href} target="_blank" rel="noopener noreferrer">Ver anúncio</a>
        {lead.cliente && <a className={primary} href={"https://wa.me/" + lead.cliente.whatsapp + "?text=" + encodeURIComponent(mensagem)} target="_blank" rel="noopener noreferrer">Enviar no WhatsApp</a>}
      </div>
    </div>
  </article>;
}

export default function CrmBuscaImoveis({ lead }: { lead: Lead }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft>(vazio);
  const [categorias, setCategorias] = useState<{id: string; nome: string}[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [resultado, setResultado] = useState<PublicImoveisListagemResponse | null>(null);
  const [consultado, setConsultado] = useState<Perfil | null>(null);
  const path = "/leads/" + lead.id;
  useEffect(() => {
    if (!open) return;
    let active = true;
    setReady(false); setError(""); setSuccess(""); setResultado(null); setConsultado(null);
    void Promise.all([
      crmRequest<{ perfil: Partial<Perfil> }>(path + "/perfil-busca"),
      listarOpcoesFiltrosImoveisPublicos(),
    ]).then(([{ perfil }, options]) => {
      if (active) { setDraft(toDraft(perfil)); setCategorias(options.categorias); setReady(true); }
    }).catch(e => { if (active) setError(msg(e)); });
    return () => { active = false; };
  }, [open, path]);

  function update(key: keyof Draft, value: string) {
    setDraft(d => ({ ...d, [key]: value, ...(key === "finalidade" && value !== "VENDA" ? { entradaMaxima: "" } : {}) }));
    setResultado(null); setConsultado(null); setSuccess(""); setError("");
  }
  async function pesquisar(perfil: Perfil, pagina = 1) {
    setResultado(null); setConsultado(null);
    const r = await crmRequest<PublicImoveisListagemResponse>(path + "/imoveis-compativeis", "POST", { perfil, pagina });
    // Não apresentar resultados incompatíveis com a finalidade solicitada,
    // inclusive se uma instalação ainda estiver executando uma API antiga.
    if (r.imoveis.some(i => i.finalidade !== perfil.finalidade)) {
      setResultado(null); setConsultado(null);
      throw new Error("A pesquisa retornou uma finalidade diferente da selecionada. Atualize a página e tente novamente.");
    }
    setResultado(r); setConsultado(perfil);
  }
  async function executar(fn: () => Promise<void>) {
    setBusy(true); setError(""); setSuccess("");
    try { await fn(); } catch (e) { setError(msg(e)); } finally { setBusy(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const native = e.nativeEvent as SubmitEvent;
    const salvar = (native.submitter as HTMLButtonElement | null)?.value === "salvar";
    void executar(async () => {
      const perfil = toPerfil(draft);
      if (salvar) {
        await crmRequest(path + "/perfil-busca", "PATCH", perfil);
        setSuccess("Perfil de busca salvo na oportunidade.");
      } else { await pesquisar(perfil); }
    });
  }

  return <section className="space-y-4 border-t border-border pt-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-semibold">Busca por perfil do cliente</h3><p className="text-sm text-muted-foreground">Encontre imóveis publicados que atendam às preferências da oportunidade.</p></div>
      <button type="button" className={open ? btn : primary} aria-expanded={open} disabled={busy} onClick={() => setOpen(v => !v)}>{open ? "Fechar busca" : "Encontrar imóveis compatíveis"}</button>
    </div>
    {open && <>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{success}</p>}
      {!ready ? (!error && <p role="status" className="text-sm text-muted-foreground">Carregando perfil de busca…</p>) :
        <form className="space-y-4 rounded-xl border border-border p-4" onSubmit={submit}>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <label>Finalidade<select required className={field} value={draft.finalidade} onChange={e => update("finalidade", e.target.value)}><option value="">Selecione</option><option value="VENDA">Venda</option><option value="ALUGUEL">Aluguel</option></select></label>
            <label>Tipo de imóvel<select className={field} value={draft.categoriaId} onChange={e => update("categoriaId", e.target.value)}><option value="">Todos</option>{draft.categoriaId && !categorias.some(c => c.id === draft.categoriaId) && <option value={draft.categoriaId}>Categoria salva (indisponível)</option>}{categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
            <label>Bairros de interesse<input className={field} maxLength={500} placeholder="Ex.: Realengo, Bangu" value={draft.bairros} onChange={e => update("bairros", e.target.value)}/><span className="text-xs text-muted-foreground">Separe os bairros por vírgula.</span></label>
            {(["precoMinimo", "precoMaximo", ...(draft.finalidade === "VENDA" ? ["entradaMaxima"] : [])] as const).map(key => {
              const k = key as "precoMinimo" | "precoMaximo" | "entradaMaxima";
              return <label key={k}>{({precoMinimo:"Valor mínimo",precoMaximo:"Valor máximo",entradaMaxima:"Entrada máxima (opcional)"})[k]}<MaskedInput className={field} kind="currency" value={draft[k]} onValueChange={v => update(k, v)}/></label>;
            })}
            {(["quartos", "banheiros", "vagas"] as const).map(k => <label key={k}>{({quartos:"Mínimo de quartos",banheiros:"Mínimo de banheiros",vagas:"Mínimo de vagas"})[k]}<input type="number" min={0} max={1000} step={1} className={field} placeholder="Qualquer" value={draft[k]} onChange={e => update(k, e.target.value)}/></label>)}
            <label>Área mínima (m²)<input type="number" min={0} max={99999999.99} step="0.01" className={field} value={draft.areaMinima} placeholder="Qualquer" onChange={e => update("areaMinima", e.target.value)}/></label>
          </fieldset>
          <div className="flex flex-wrap gap-2"><button type="submit" className={primary} disabled={busy}>Buscar imóveis</button><button type="submit" value="salvar" className={btn} disabled={busy}>Salvar perfil</button><button type="button" className={btn} disabled={busy} onClick={() => { setDraft(vazio); setResultado(null); setConsultado(null); setSuccess(""); setError(""); }}>Limpar filtros</button></div>
        </form>}
      {resultado && <div className="space-y-3" aria-live="polite">
        <h3 className="font-semibold">{consultado?.finalidade === "VENDA" ? "Venda" : "Aluguel"} · {resultado.paginacao.total} {resultado.paginacao.total === 1 ? "imóvel compatível" : "imóveis compatíveis"}</h3>
        {!lead.cliente && <p className="text-sm text-muted-foreground">Identifique o cliente para compartilhar os anúncios pelo WhatsApp.</p>}
        {!resultado.imoveis.length && <p className="rounded-lg border border-border p-4 text-sm">Nenhum imóvel atende a todos os filtros. Ajuste os critérios e tente novamente.</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{resultado.imoveis.map(i => <Resultado key={i.slug} imovel={i} lead={lead}/>)}</div>
        {resultado.paginacao.totalPaginas > 1 && consultado && <div className="flex flex-wrap items-center gap-3 text-sm"><button className={btn} disabled={busy || resultado.paginacao.pagina <= 1} onClick={() => void executar(() => pesquisar(consultado, resultado.paginacao.pagina - 1))}>Anterior</button><span>Página {resultado.paginacao.pagina} de {resultado.paginacao.totalPaginas}</span><button className={btn} disabled={busy || resultado.paginacao.pagina >= resultado.paginacao.totalPaginas} onClick={() => void executar(() => pesquisar(consultado, resultado.paginacao.pagina + 1))}>Próxima</button></div>}
      </div>}
    </>}
  </section>;
}
