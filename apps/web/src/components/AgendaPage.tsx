import {useEffect,useMemo,useState} from "react";
import type {DestinoNotificacao} from "../services/notificacoes-api";
import {dataLocal} from "../utils/agenda-datas";
import type {AuthenticatedAdmin} from "../services/auth-api";
import {listarCorretoresApi,type CorretorApi} from "../services/corretores-api";
import {consultarAgenda,eventosAgenda,type EventoAgenda} from "../services/agenda-api";
import {dataCivil,diasDepois,diasPeriodo,hojeAgenda,mesDepois,periodoIso,type ModoAgenda} from "../utils/agenda-datas";
import AgendaCalendario,{coresTipo,eventosDoDia,nomesTipo} from "./AgendaCalendario";
import AgendaFormulario from "./AgendaFormulario";

const btn="rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-50";
const primary=btn+" bg-primary text-on-primary";
export default function AgendaPage({admin,destino}:{admin:AuthenticatedAdmin;destino?:DestinoNotificacao}) {
  const [dia,setDia]=useState(()=>destino?dataLocal(destino.data).slice(0,10):hojeAgenda()),[modo,setModo]=useState<ModoAgenda>(destino?"dia":"semana");
  const [filtro,setFiltro]=useState(""),[corretores,setCorretores]=useState<CorretorApi[]>([]);
  const [eventos,setEventos]=useState<EventoAgenda[]>([]),[eventosHoje,setEventosHoje]=useState<EventoAgenda[]>([]);
  const [loading,setLoading]=useState(true),[erro,setErro]=useState(""),[erroCorretores,setErroCorretores]=useState(""),[aviso,setAviso]=useState(""),[versao,setVersao]=useState(0);
  const [form,setForm]=useState<{evento:EventoAgenda|null;dia:string}|null>(null);
  const [abrirDestino,setAbrirDestino]=useState(!!destino);
  const hoje=hojeAgenda();
  const dias=useMemo(()=>diasPeriodo(dia,modo),[dia,modo]);
  const periodo=useMemo(()=>periodoIso(dias),[dias]);
  useEffect(()=>{
    if(admin.corretorId)return;
    let active=true;
    void listarCorretoresApi().then(r=>{if(active)setCorretores(r);}).catch(e=>{if(active)setErroCorretores(e.message);});
    return()=>{active=false;};
  },[admin.corretorId]);
  useEffect(()=>{
    let active=true;
    setLoading(true);setErro("");setEventos([]);setEventosHoje([]);
    const corretor=filtro||undefined;
    const request=consultarAgenda(periodo.inicio,periodo.fim,corretor);
    const pHoje=periodoIso([hoje]);
    const requestHoje=dias.includes(hoje)?request:consultarAgenda(pHoje.inicio,pHoje.fim,corretor);
    void Promise.all([request,requestHoje]).then(([dados,dadosHoje])=>{
      if(active){setEventos(eventosAgenda(dados));setEventosHoje(eventosDoDia(eventosAgenda(dadosHoje),hoje));}
    }).catch(e=>{if(active)setErro(e.message??"Não foi possível carregar a agenda.");}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[periodo,dias,hoje,filtro,versao]);
  useEffect(()=>{
    if(!abrirDestino||!destino||loading||erro)return;
    const evento=eventos.find(e=>e.id===destino.id && e.tipo===(destino.tipo==="LEMBRETE_LIVRE"?"LEMBRETE":destino.tipo));
    if(evento)setForm({evento,dia});
    else setAviso("O compromisso não está mais disponível neste período.");
    setAbrirDestino(false);
  },[abrirDestino,destino,loading,erro,eventos,dia]);
  const mover=(n:number)=>setDia(d=>modo==="mes"?mesDepois(d,n):diasDepois(d,n*(modo==="semana"?7:1)));
  const agendados=eventosHoje.filter(e=>["AGENDADA","AGENDADO","PENDENTE"].includes(e.status));
  const titulo=modo==="mes"?dataCivil(dia,{month:"long",year:"numeric"}):modo==="dia"?dataCivil(dia,{day:"numeric",month:"long",year:"numeric"}):dataCivil(dias[0],{day:"2-digit",month:"short"})+" – "+dataCivil(dias[6],{day:"2-digit",month:"short",year:"numeric"});
  return <section className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold">Agenda</h1><p className="text-sm text-muted-foreground">Gerencie visitas, reuniões e compromissos em um só lugar.</p></div><button type="button" className={primary} onClick={()=>{setAviso("");setForm({evento:null,dia});}}>+ Novo compromisso</button></header>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{(["VISITA","REUNIAO","LEMBRETE"] as const).map((tipo,i)=><div key={tipo} className="rounded-xl border border-border bg-surface p-4"><p className="text-sm text-muted-foreground">{["Visitas hoje","Reuniões hoje","Lembretes hoje"][i]}</p><p className={`mt-2 text-2xl font-semibold ${["text-blue-700","text-emerald-700","text-amber-700"][i]}`}>{loading||erro?"—":agendados.filter(e=>e.tipo===tipo).length}</p></div>)}</div>
    {aviso&&<p role="status" className={`rounded-lg border p-3 text-sm ${aviso.includes("Atenção")?"border-amber-300 bg-amber-50 text-amber-900":"border-green-300 bg-green-50 text-green-800"}`}>{aviso}</p>}
    {form&&<AgendaFormulario key={form.evento?form.evento.tipo+form.evento.id:"novo-"+form.dia} dia={form.dia} admin={admin} evento={form.evento} corretores={corretores} fechar={()=>setForm(null)} salvo={a=>{setAviso(a);setForm(null);setVersao(v=>v+1);}}/>}
    <div className="space-y-4 rounded-xl border border-border bg-surface p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2"><button type="button" className={btn} aria-label="Período anterior" onClick={()=>mover(-1)}>‹</button><h2 className="font-semibold capitalize">{titulo}</h2><button type="button" className={btn} aria-label="Próximo período" onClick={()=>mover(1)}>›</button><button type="button" className={btn} onClick={()=>setDia(hoje)}>Hoje</button></div>
        {!admin.corretorId&&<label className="flex items-center gap-2 text-sm">Corretor<select className="max-w-[230px] rounded-lg border border-border bg-surface px-3 py-2" value={filtro} onChange={e=>setFiltro(e.target.value)}><option value="">Todos os corretores</option>{corretores.map(c=><option key={c.id} value={c.id}>{c.nome}{!c.ativo?" (inativo)":""}</option>)}</select></label>}
      </div>
      {erroCorretores&&<p role="alert" className="text-sm text-red-700">{erroCorretores}</p>}
      <div className="flex flex-wrap items-center gap-2"><div className="flex gap-1 rounded-lg bg-surface-muted p-1">{(["dia","semana","mes"] as const).map((m,i)=><button key={m} type="button" aria-pressed={modo===m} className={modo===m?primary:btn+" border-transparent"} onClick={()=>setModo(m)}>{["Dia","Semana","Mês"][i]}</button>)}</div><input aria-label="Selecionar data" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" type="date" value={dia} onChange={e=>{if(e.target.value)setDia(e.target.value);}}/></div>
      {erro?<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{erro} <button className="underline" onClick={()=>setVersao(v=>v+1)}>Tentar novamente</button></p>:loading?<p role="status" className="p-5 text-sm text-muted-foreground">Carregando agenda…</p>:<AgendaCalendario dias={dias} modo={modo} eventos={eventos} hoje={hoje} mes={dia.slice(0,7)} selecionar={evento=>{setAviso("");setForm({evento,dia});window.scrollTo({top:0,behavior:"smooth"});}} abrirDia={d=>{setDia(d);setModo("dia");}}/>}
      <div className="flex flex-wrap gap-3 text-xs">{Object.entries(nomesTipo).map(([k,v])=><span key={k} className="flex items-center gap-1.5"><span className={`size-3 rounded border ${coresTipo[k as EventoAgenda["tipo"]]}`}/>{v}</span>)}<span className="text-muted-foreground">Fuso: São Paulo</span></div>
    </div>
  </section>;
}
