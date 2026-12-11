import { useEffect, useState, type FormEvent } from "react";
import Icon, { type IconName } from "./Icon";
import { acoes, modulos, listarHistorico, type Atividade, type Filtros, type Historico } from "../services/auditoria-api";
import { diasDepois, hojeAgenda } from "../utils/agenda-datas";
import { formatCurrency } from "../utils/formatters";

const painel = "rounded-2xl border border-border bg-surface p-4 shadow-sm";
const campo = "mt-1 w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const btn = "inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-40";
const primario = btn + " bg-primary text-on-primary";
const numero = new Intl.NumberFormat("pt-BR");
const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const papel = (p: string | null) => p === "CORRETOR" ? "Corretor" : p === "ADMINISTRADOR" ? "Administrador" : "Sistema";
const acoesVisual: Record<Atividade["acao"], { icon: IconName; cor: string; texto: string }> = {
  CADASTRO: { icon: "plus", cor: "bg-emerald-100 text-emerald-800", texto: "Cadastrou" },
  ALTERACAO: { icon: "edit", cor: "bg-blue-100 text-blue-800", texto: "Alterou" },
  EXCLUSAO: { icon: "trash", cor: "bg-red-100 text-red-800", texto: "Excluiu" },
  LOGIN: { icon: "check", cor: "bg-emerald-100 text-emerald-800", texto: "Entrou no sistema" },
  LOGOUT: { icon: "clock", cor: "bg-slate-100 text-slate-700", texto: "Saiu do sistema" },
  PAGAMENTO: { icon: "check", cor: "bg-emerald-100 text-emerald-800", texto: "Registrou pagamento" },
  ESTORNO: { icon: "info", cor: "bg-amber-100 text-amber-800", texto: "Estornou" },
  REPASSE: { icon: "check", cor: "bg-emerald-100 text-emerald-800", texto: "Registrou repasse" },
  CANCELAMENTO: { icon: "close", cor: "bg-red-100 text-red-800", texto: "Cancelou" },
  ATIVACAO: { icon: "check", cor: "bg-emerald-100 text-emerald-800", texto: "Ativou" },
  DESATIVACAO: { icon: "close", cor: "bg-amber-100 text-amber-800", texto: "Desativou" },
};
const rotulos: Record<string,string> = {
  preco_total: "Preço", valor_total: "Valor total", valor_mensal: "Valor mensal",
  area_privativa: "Área privativa", categoria_id: "Categoria (ID)", corretor_id: "Corretor (ID)",
  responsavel_id: "Responsável (ID)", imovel_id: "Imóvel (ID)", cliente_id: "Cliente (ID)",
  lead_id: "Negociação (ID)", plano_id: "Plano (ID)", contrato_id: "Contrato (ID)",
  proprietario_id: "Proprietário (ID)", inquilino_id: "Inquilino (ID)", despesa_id: "Despesa (ID)",
  cpf: "CPF", email: "E-mail", whatsapp: "WhatsApp", uf: "UF", cep: "CEP",
  valor: "Valores da configuração", primaryColor: "Cor principal",
  secondaryColor: "Cor secundária", highlightColor: "Cor de destaque",
  ajustes_impressao: "Ajustes do documento", perfil_busca: "Perfil de busca",
  paga: "Pagamento registrado", paga_em: "Data do pagamento", repassada_em: "Data do repasse",
};
const dinheiro = new Set(["preco_total","entrada","orcamento","valor_negociado","comissao","valor_total","valor_mensal","valor","valor_aluguel","multa_cobrada","multa_imobiliaria","valor_taxa"]);
function rotulo(c: string) { return rotulos[c] ?? c.replace(/_/g," ").replace(/^./, m => m.toUpperCase()); }
function apresentar(c: string, v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (dinheiro.has(c) && (typeof v === "number" || typeof v === "string") && /^\d+(\.\d+)?$/.test(String(v))) return formatCurrency(String(v));
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split("-").reverse().join("/");
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(v)) return dataHora(v+"Z");
    return v;
  }
  if (Array.isArray(v)) return v.length ? v.map(x => apresentar(c,x)).join(", ") : "Nenhum";
  return String(v);
}
function filtrosIniciais(): Filtros {
  const fim = hojeAgenda();
  return { inicio: diasDepois(fim,-6), fim, ator: "", modulo: "", acao: "" };
}

function Detalhes({atividade}: {atividade: Atividade}) {
  return <div className="border-t border-border bg-surface-muted p-4 sm:pl-[72px]">
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div><dt className="text-xs text-muted-foreground">Responsável</dt><dd>{atividade.atorNome} · {papel(atividade.atorTipo)}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Data e hora</dt><dd>{dataHora(atividade.criadoEm)}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Registro afetado</dt><dd className="break-words">{atividade.registroTipo}: {atividade.registroNome}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Identificador do registro</dt><dd className="break-all text-xs">{atividade.registroId}</dd></div>
    </dl>
    <h3 className="mt-4 text-sm font-semibold">Alterações registradas</h3>
    {!atividade.alteracoes.length ? <p className="mt-2 text-sm text-muted-foreground">Esta atividade não possui campos comparáveis.</p> :
      <div className="mt-2 divide-y divide-border rounded-lg border border-border bg-surface">
        <div className="hidden grid-cols-[1fr_1fr_1fr] gap-3 p-3 text-xs font-semibold text-muted-foreground sm:grid"><span>Campo</span><span>Antes</span><span>Depois</span></div>
        {atividade.alteracoes.map(a => <div key={a.campo} className="grid gap-2 p-3 text-sm sm:grid-cols-[1fr_1fr_1fr] sm:gap-3">
          <span className="font-medium break-words">{a.campo==="valor" && atividade.modulo!=="CONFIGURACOES" ? "Valor" : rotulo(a.campo)}{a.oculto && <span className="block text-xs font-normal text-muted-foreground">Alteração protegida</span>}</span>
          <span className="min-w-0 break-words text-muted-foreground"><span className="sm:hidden text-xs">Antes: </span>{apresentar(a.campo,a.antes)}</span>
          <span className="min-w-0 break-words font-medium"><span className="sm:hidden text-xs">Depois: </span>{apresentar(a.campo,a.depois)}</span>
        </div>)}
      </div>}
  </div>;
}

export default function HistoricoAtividadesPage() {
  const [filtros,setFiltros] = useState(filtrosIniciais);
  const [consulta,setConsulta] = useState(filtrosIniciais);
  const [pagina,setPagina] = useState(1);
  const [dados,setDados] = useState<Historico>();
  const [atores,setAtores] = useState<Historico["atores"]>([]);
  const [carregando,setCarregando] = useState(true);
  const [erro,setErro] = useState("");
  const [aberta,setAberta] = useState<string>();
  const [revisao,setRevisao] = useState(0);
  useEffect(() => {
    let ativo = true;
    setCarregando(true); setErro(""); setAberta(undefined);
    void listarHistorico(consulta,pagina).then(r=>{
      if (!ativo) return;
      if (pagina>1 && (pagina-1)*r.paginacao.limite>=r.paginacao.total) {setPagina(1);return;}
      setDados(r);setAtores(r.atores);
    }).catch(e=>{if(ativo){setDados(undefined);setErro(e instanceof Error?e.message:"Não foi possível carregar o histórico.");}})
      .finally(()=>{if(ativo)setCarregando(false);});
    return ()=>{ativo=false;};
  },[consulta,pagina,revisao]);
  function alterar<K extends keyof Filtros>(chave:K,valor:Filtros[K]) {setFiltros(f=>({...f,[chave]:valor}));}
  function aplicar(e:FormEvent) {e.preventDefault();setConsulta({...filtros});setPagina(1);}
  function limpar() {const f=filtrosIniciais();setFiltros(f);setConsulta(f);setPagina(1);}
  const cards: { titulo:string; valor:number|undefined; icon:IconName }[] = [
    {titulo:"Atividades hoje",valor:dados?.resumo.atividadesHoje,icon:"clock"},
    {titulo:"Usuários com atividade hoje",valor:dados?.resumo.usuariosHoje,icon:"layers"},
    {titulo:"Cadastros hoje",valor:dados?.resumo.cadastrosHoje,icon:"plus"},
    {titulo:"Alterações hoje",valor:dados?.resumo.alteracoesHoje,icon:"edit"},
  ];
  return <section className="space-y-5" aria-labelledby="historico-titulo">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 id="historico-titulo" className="text-2xl font-semibold tracking-tight sm:text-[30px]">Histórico de atividades</h1>
        <p className="mt-1 text-sm text-muted-foreground">Acompanhe quem realizou alterações no sistema. Registro exclusivo de administradores.</p></div>
      <button type="button" className={btn} disabled={carregando} onClick={()=>setRevisao(v=>v+1)}><Icon name="clock" className="size-4"/>Atualizar</button>
    </div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {cards.map(c=><div key={c.titulo} className={painel}><div className="flex items-start justify-between gap-2"><p className="text-xs text-muted-foreground sm:text-sm">{c.titulo}</p><Icon name={c.icon} className="size-5 shrink-0 text-highlight"/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{c.valor===undefined?"—":numero.format(c.valor)}</p></div>)}
    </div>
    <form className={painel+" space-y-3"} onSubmit={aplicar}>
      <h2 className="flex items-center gap-2 font-semibold"><Icon name="filter" className="size-4"/>Filtros</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-sm font-medium">Usuário<select className={campo} value={filtros.ator} onChange={e=>alterar("ator",e.target.value)}><option value="">Todos</option><option value="sistema">Sistema / site</option>{atores.map(a=><option key={a.id} value={a.id}>{a.nome} · {papel(a.tipo)}</option>)}</select></label>
        <label className="text-sm font-medium">Módulo<select className={campo} value={filtros.modulo} onChange={e=>alterar("modulo",e.target.value)}><option value="">Todos</option>{Object.entries(modulos).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm font-medium">Ação<select className={campo} value={filtros.acao} onChange={e=>alterar("acao",e.target.value)}><option value="">Todas</option>{Object.entries(acoes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm font-medium">De<input className={campo} type="date" required max={filtros.fim} value={filtros.inicio} onChange={e=>alterar("inicio",e.target.value)}/></label>
        <label className="text-sm font-medium">Até<input className={campo} type="date" required min={filtros.inicio} value={filtros.fim} onChange={e=>alterar("fim",e.target.value)}/></label>
      </div>
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className={btn} onClick={limpar}>Limpar filtros</button><button type="submit" className={primario}>Aplicar filtros</button></div>
    </form>
    <div className="rounded-2xl border border-border bg-surface shadow-sm overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4"><h2 className="font-semibold">Atividades recentes</h2><span className="text-xs text-muted-foreground">{carregando?"Carregando…":dados?numero.format(dados.paginacao.total)+" registros":""}</span></header>
      {erro && <p role="alert" className="m-4 rounded-lg bg-error-soft p-3 text-sm text-error-strong">{erro} <button type="button" className="underline" onClick={()=>setRevisao(v=>v+1)}>Tentar novamente</button></p>}
      {carregando && <p role="status" className="p-6 text-center text-sm text-muted-foreground">Carregando atividades…</p>}
      {!carregando && dados && <>
        {!dados.registros.length && <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma atividade encontrada neste período.</p>}
        {dados.registros.map(a=>{
          const visual = acoesVisual[a.acao];
          return <article key={a.id} className="border-b border-border">
            <button type="button" className="flex w-full items-start gap-3 p-4 text-left hover:bg-surface-muted" aria-expanded={aberta===a.id} aria-controls={"atividade-"+a.id} onClick={()=>setAberta(v=>v===a.id?undefined:a.id)}>
              <span className={"flex size-10 shrink-0 items-center justify-center rounded-xl "+visual.cor}><Icon name={visual.icon} className="size-5"/></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{visual.texto}{a.acao==="LOGIN"||a.acao==="LOGOUT"?"":" · "+a.registroTipo}</span>
                <span className="block break-words text-sm">{a.atorNome} · {papel(a.atorTipo)}</span><span className="block break-words text-xs text-muted-foreground">{modulos[a.modulo]} · {a.registroNome}</span>
                <span className="mt-1 block text-xs text-muted-foreground sm:hidden">{dataHora(a.criadoEm)}</span></span>
              <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">{dataHora(a.criadoEm)}</span>
              <Icon name="chevron-down" className={"mt-1 size-4 shrink-0 "+(aberta===a.id?"rotate-180":"")}/>
            </button>
            <div id={"atividade-"+a.id} hidden={aberta!==a.id}>{aberta===a.id&&<Detalhes atividade={a}/>}</div>
          </article>;
        })}
        <footer className="flex items-center justify-between gap-2 p-4 text-xs text-muted-foreground">
          <button type="button" className={btn} disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</button>
          <span>Página {pagina} de {Math.max(1,Math.ceil(dados.paginacao.total/dados.paginacao.limite))}</span>
          <button type="button" className={btn} disabled={pagina*dados.paginacao.limite>=dados.paginacao.total} onClick={()=>setPagina(p=>p+1)}>Próxima</button>
        </footer>
      </>}
    </div>
    <p className="text-xs text-muted-foreground">Registros posteriores à implantação da auditoria. Dados privados são protegidos e não podem ser editados nesta tela.</p>
  </section>;
}
