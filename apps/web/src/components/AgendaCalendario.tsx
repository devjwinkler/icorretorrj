import type { EventoAgenda } from "../services/agenda-api";
import { dataCivil, dataLocal, diasDepois, horaLocalIso, horario, type ModoAgenda } from "../utils/agenda-datas";

export const nomesTipo = { VISITA:"Visita", LEMBRETE:"Lembrete", REUNIAO:"Reunião", PESSOAL:"Pessoal" } as const;
export const coresTipo = {
  VISITA:"border-blue-400 bg-blue-50 text-blue-900",
  LEMBRETE:"border-amber-400 bg-amber-50 text-amber-900",
  REUNIAO:"border-emerald-400 bg-emerald-50 text-emerald-900",
  PESSOAL:"border-purple-400 bg-purple-50 text-purple-900",
};
export const nomesStatus: Record<string,string> = { AGENDADA:"Agendada", REALIZADA:"Realizada", CANCELADA:"Cancelada", NAO_COMPARECEU:"Não compareceu", AGENDADO:"Agendado", CONCLUIDO:"Concluído", CANCELADO:"Cancelado", PENDENTE:"Pendente" };
export function eventosDoDia(eventos:EventoAgenda[], dia:string) {
  const inicio = Date.parse(horaLocalIso(dia+"T00:00"));
  const fim = Date.parse(horaLocalIso(diasDepois(dia,1)+"T00:00"));
  return eventos.filter(e=>Date.parse(e.inicio)<fim && (e.fim?Date.parse(e.fim)>inicio:Date.parse(e.inicio)>=inicio));
}
const encerrado = (e:EventoAgenda) => !["AGENDADO","AGENDADA","PENDENTE"].includes(e.status);
const horaEvento = (e:EventoAgenda) => horario(e.inicio)+(e.fim?" – "+horario(e.fim):"");
const chave = (e:EventoAgenda)=>e.tipo+":"+e.id;

function EventoCard({evento, selecionar, compacto=false,grade=false}:{evento:EventoAgenda;selecionar:()=>void;compacto?:boolean;grade?:boolean}) {
  return <button type="button" onClick={selecionar} title={evento.titulo+" · "+horaEvento(evento)+" · "+evento.responsavel+" · "+nomesStatus[evento.status]} aria-label={evento.titulo+", "+horaEvento(evento)+", "+nomesStatus[evento.status]} className={`block w-full min-w-0 rounded-md border-l-4 p-2 text-left text-xs leading-tight hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 ${coresTipo[evento.tipo]} ${encerrado(evento)?"opacity-65":""} ${grade?"h-full overflow-hidden !px-1 !py-0.5 !text-[10px] !leading-[12px]":""}`}>
    {grade&&<span className="block whitespace-nowrap">{horaEvento(evento)}</span>}
    <span className={"block font-semibold "+(compacto?"truncate":"break-words")}>{compacto&&!grade?horario(evento.inicio)+" · ":""}{evento.titulo}</span>
    {!compacto&&<><span className="block mt-1">{horaEvento(evento)} · {nomesStatus[evento.status]}</span><span className="block mt-1 truncate">{evento.responsavel}</span></>}
  </button>;
}

type Item = { evento:EventoAgenda; ini:number; fim:number; coluna:number; total:number };
function minutosDia(e:EventoAgenda,dia:string) {
  const min=(s:string)=>Number(s.slice(11,13))*60+Number(s.slice(14,16));
  const a=dataLocal(e.inicio), b=e.fim?dataLocal(e.fim):a;
  const ini=a.slice(0,10)<dia?0:min(a);
  const fim=e.fim?(b.slice(0,10)>dia?1440:min(b)):ini+30;
  return {ini,fim:Math.min(1440,Math.max(ini+30,fim))};
}
function posicoes(eventos:EventoAgenda[],dia:string):Item[] {
  const items=eventos.map(evento=>({evento,...minutosDia(evento,dia),coluna:0,total:1})).sort((a,b)=>a.ini-b.ini||a.fim-b.fim);
  let grupo:Item[]=[], limites:number[]=[], maxFim=0;
  const fechar=()=>{grupo.forEach(i=>i.total=limites.length);grupo=[];limites=[];};
  for(const item of items){
    if(grupo.length&&item.ini>=maxFim)fechar();
    let coluna=limites.findIndex(f=>f<=item.ini);
    if(coluna===-1)coluna=limites.length;
    limites[coluna]=item.fim;item.coluna=coluna;grupo.push(item);maxFim=Math.max(...limites);
  }
  fechar();return items;
}

export default function AgendaCalendario({dias,modo,eventos,hoje,mes,selecionar,abrirDia}:{dias:string[];modo:ModoAgenda;eventos:EventoAgenda[];hoje:string;mes:string;selecionar:(e:EventoAgenda)=>void;abrirDia:(dia:string)=>void}) {
  const porDia=dias.map(dia=>({dia,eventos:eventosDoDia(eventos,dia)}));
  if(modo==="dia") return <div className="space-y-3">
    <h3 className="font-semibold capitalize">{dataCivil(dias[0],{weekday:"long",day:"numeric",month:"long"})}</h3>
    {!porDia[0].eventos.length&&<p className="rounded-xl border border-border p-5 text-sm text-muted-foreground">Nenhum compromisso neste dia.</p>}
    {porDia[0].eventos.map(e=><div key={chave(e)} className="flex items-start gap-3"><span className="w-14 shrink-0 pt-2 text-sm font-medium">{dataLocal(e.inicio).slice(0,10)<dias[0]?"00:00":horario(e.inicio)}</span><div className="min-w-0 flex-1"><EventoCard evento={e} selecionar={()=>selecionar(e)}/></div></div>)}
  </div>;
  if(modo==="mes") return <div><div className="grid grid-cols-7 overflow-hidden rounded-xl border border-border">
    {["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"].map(d=><div key={d} className="bg-surface-muted p-2 text-center text-xs font-medium">{d}</div>)}
    {porDia.map(({dia,eventos:lista})=><div key={dia} className={`min-h-[60px] sm:min-h-[122px] min-w-0 space-y-1 border-r border-t border-border p-1 sm:p-1.5 ${dia.slice(0,7)!==mes?"bg-surface-muted opacity-75":""}`}>
      <button type="button" onClick={()=>abrirDia(dia)} aria-label={"Abrir "+dia} className={`flex size-7 items-center justify-center rounded-full text-xs font-semibold ${dia===hoje?"bg-primary text-on-primary":"hover:bg-surface-muted"}`}>{Number(dia.slice(8))}</button>
      <div className="hidden space-y-1 sm:block">{lista.slice(0,3).map(e=><EventoCard key={chave(e)} evento={e} compacto selecionar={()=>selecionar(e)}/> )}
      {lista.length>3&&<button type="button" className="px-1 text-xs font-medium text-primary underline" onClick={()=>abrirDia(dia)}>+{lista.length-3} compromisso(s)</button>}</div>
      {lista.length>0&&<button type="button" aria-label={lista.length+" compromissos em "+dia} className="flex w-full flex-wrap justify-center gap-0.5 sm:hidden" onClick={()=>abrirDia(dia)}>{Array.from(new Set(lista.map(e=>e.tipo))).map(t=><span key={t} className={"size-2 rounded-full border "+coresTipo[t]}/>)}<span className="w-full text-center text-[10px]">{lista.length}</span></button>}
    </div>)}
  </div></div>;
  const layout=porDia.map(d=>({...d,items:posicoes(d.eventos,d.dia)}));
  const todos=layout.flatMap(d=>d.items);
  const primeiraHora=Math.min(8,...todos.map(e=>Math.floor(e.ini/60)));
  const ultimaHora=Math.max(18,...todos.map(e=>Math.ceil(e.fim/60)));
  const escala=1.35, altura=(ultimaHora-primeiraHora)*60*escala+28;
  const larguras=layout.map(d=>Math.max(116,Math.max(1,...d.items.map(item=>item.total))*96));
  const minWidth=Math.max(900,52+larguras.reduce((a,b)=>a+b,0));
  const gridTemplateColumns="52px "+larguras.map(w=>"minmax("+w+"px,1fr)").join(" ");
  return <><div className="space-y-4 lg:hidden">{porDia.map(({dia,eventos:lista})=><section key={dia} className="space-y-2 border-b border-border pb-3"><button type="button" className="font-semibold capitalize text-sm" onClick={()=>abrirDia(dia)}>{dataCivil(dia,{weekday:"long",day:"numeric",month:"short"})}</button>{lista.length?lista.map(e=><EventoCard key={chave(e)} evento={e} selecionar={()=>selecionar(e)}/>):<p className="text-xs text-muted-foreground">Sem compromissos.</p>}</section>)}</div><div className="hidden overflow-x-auto rounded-xl border border-border lg:block"><div style={{minWidth}}>
    <div className="grid border-b border-border bg-surface-muted" style={{gridTemplateColumns}}>
      <div/>{dias.map(d=><button key={d} type="button" onClick={()=>abrirDia(d)} className={`border-l border-border p-2 text-sm font-medium ${d===hoje?"bg-primary text-on-primary":""}`}>{dataCivil(d,{weekday:"short",day:"2-digit",month:"2-digit"})}</button>)}
    </div>
    <div className="grid" style={{height:altura,gridTemplateColumns}}>
      <div className="relative text-xs text-muted-foreground">{Array.from({length:ultimaHora-primeiraHora},(_,i)=><span key={i} className="absolute right-2" style={{top:i*60*escala}}>{String(primeiraHora+i).padStart(2,"0")}:00</span>)}</div>
      {layout.map(({dia,items})=><div key={dia} className="relative border-l border-border">
        {Array.from({length:ultimaHora-primeiraHora},(_,i)=><div key={i} className="absolute w-full border-t border-border" style={{top:i*60*escala}}/>)}
        {items.map(item=><div key={chave(item.evento)} className="absolute overflow-hidden px-0.5" style={{top:(item.ini-primeiraHora*60)*escala,height:Math.max(28,(item.fim-item.ini)*escala-1),left:(item.coluna/item.total*100)+"%",width:(100/item.total)+"%"}}>
          <EventoCard evento={item.evento} compacto grade selecionar={()=>selecionar(item.evento)}/>
        </div>)}
      </div>)}
    </div>
  </div></div></>;
}
