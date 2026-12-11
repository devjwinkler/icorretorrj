import { useEffect,useState,type FormEvent } from "react";
import { crmRequest,type Lead,type Pagina } from "../services/crm-api";
import type { AuthenticatedAdmin } from "../services/auth-api";
import type { CorretorApi } from "../services/corretores-api";
import type { EventoAgenda } from "../services/agenda-api";
import { dataLocal,horaLocalIso } from "../utils/agenda-datas";
import { nomesTipo,nomesStatus } from "./AgendaCalendario";

const field="mt-1 block min-h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const btn="rounded-lg border border-border px-4 py-2 text-sm font-medium disabled:opacity-50";
type Tipo=EventoAgenda["tipo"];
type Draft={vincular:boolean;tipo:Tipo;titulo:string;leadId:string;corretorId:string;inicio:string;fim:string;local:string;obs:string;status:string};
function inicial(dia:string,admin:AuthenticatedAdmin,evento:EventoAgenda|null):Draft {
  const base:Draft={vincular:false,tipo:"REUNIAO",titulo:"",leadId:"",corretorId:admin.corretorId??"",inicio:dia+"T09:00",fim:dia+"T10:00",local:"",obs:"",status:"AGENDADO"};
  if(!evento)return base;
  const d={...base,tipo:evento.tipo,titulo:evento.titulo,inicio:dataLocal(evento.inicio),fim:evento.fim?dataLocal(evento.fim):base.fim,status:evento.status};
  if(evento.tipo==="VISITA") return {...d,vincular:true,leadId:evento.registro.leadId,corretorId:evento.registro.corretorId??"",obs:evento.registro.observacoes??""};
  if(evento.tipo==="LEMBRETE"&&"leadId" in evento.registro) return {...d,vincular:true,leadId:evento.registro.leadId,corretorId:evento.registro.lead.responsavelId??"",obs:evento.registro.descricao??""};
  if("adminId" in evento.registro) return {...d,corretorId:evento.registro.corretorId??"",local:evento.registro.local??"",obs:evento.registro.observacoes??""};
  return d;
}
export default function AgendaFormulario({dia,admin,evento,corretores,fechar,salvo}:{dia:string;admin:AuthenticatedAdmin;evento:EventoAgenda|null;corretores:CorretorApi[];fechar:()=>void;salvo:(aviso:string)=>void}) {
  const [d,setD]=useState<Draft>(()=>inicial(dia,admin,evento));
  const [busca,setBusca]=useState(""),[pagina,setPagina]=useState(1),[total,setTotal]=useState(0);
  const [leads,setLeads]=useState<Lead[]>([]),[leadEscolhido,setLeadEscolhido]=useState<Lead|null>(null);
  const [busy,setBusy]=useState(false),[erro,setErro]=useState(""),[erroLeads,setErroLeads]=useState("");
  const crm=d.tipo==="VISITA"||(d.tipo==="LEMBRETE"&&d.vincular);
  useEffect(()=>{
    if(!crm||evento)return;
    let ativo=true;
    const timer=setTimeout(()=>{void crmRequest<Pagina>("/leads?"+new URLSearchParams({pagina:String(pagina),limite:"20",busca})).then(r=>{
      if(ativo){setLeads(r.leads);setTotal(r.paginacao.total);setErroLeads("");}
    }).catch(e=>{if(ativo)setErroLeads(e.message);});},250);
    return()=>{ativo=false;clearTimeout(timer);};
  },[crm,evento,busca,pagina]);
  const update=(key:keyof Draft,value:string)=>setD(old=>({...old,[key]:value}));
  function mudarTipo(tipo:Tipo) {
    setD(old=>({...old,tipo,vincular:tipo==="VISITA",status:tipo==="VISITA"?"AGENDADA":tipo==="LEMBRETE"?"PENDENTE":"AGENDADO",leadId:"",titulo:""}));
    setLeadEscolhido(null);
  }
  async function salvar(e:FormEvent) {
    e.preventDefault();setBusy(true);setErro("");
    try {
      const inicio=horaLocalIso(d.inicio);
      const corretorId=admin.corretorId??(d.corretorId||null);
      let conflito=false;
      if(d.tipo==="LEMBRETE"&&d.vincular){
        if(!d.leadId)throw new Error("Selecione uma oportunidade.");
        await crmRequest("/lembretes"+(evento?"/"+evento.id:""),evento?"PATCH":"POST",{
          ...(evento?{concluido:d.status==="CONCLUIDO"}:{leadId:d.leadId}),titulo:d.titulo,descricao:d.obs||null,prazo:inicio,
        });
      } else {
        const fim=d.tipo==="LEMBRETE"?new Date(Date.parse(inicio)+60000).toISOString():horaLocalIso(d.fim);
        if(Date.parse(fim)<=Date.parse(inicio))throw new Error("Informe um horário final posterior ao inicial.");
        if(d.tipo==="VISITA"){
          if(!d.leadId)throw new Error("Selecione uma oportunidade.");
          // Na edição, omitir imovelId mantém o vínculo e o snapshot originais.
          const r=await crmRequest<{conflito:boolean}>("/visitas"+(evento?"/"+evento.id:""),evento?"PATCH":"POST",{
            leadId:d.leadId,corretorId,...(!evento?{imovelId:leadEscolhido?.imovelId??null}:{}),inicio,fim,observacoes:d.obs||null,status:d.status,
          });conflito=r.conflito;
        } else {
          const r=await crmRequest<{conflito:boolean}>("/agenda-integrada/compromissos"+(evento?"/"+evento.id:""),evento?"PATCH":"POST",{
            titulo:d.titulo,tipo:d.tipo,corretorId,inicio,fim,local:d.tipo==="LEMBRETE"?null:d.local||null,observacoes:d.obs||null,status:d.status==="PENDENTE"?"AGENDADO":d.status,
          });conflito=r.conflito;
        }
      }
      window.dispatchEvent(new Event("crm-lembretes"));
      salvo(conflito?"Salvo com sucesso. Atenção: existe sobreposição de horários para o responsável.":"Salvo com sucesso.");
    }catch(e){setErro(e instanceof Error?e.message:"Não foi possível salvar.");}finally{setBusy(false);}
  }
  const status=d.tipo==="VISITA"?["AGENDADA","REALIZADA","CANCELADA","NAO_COMPARECEU"]:d.tipo==="LEMBRETE"?(d.vincular?["PENDENTE","CONCLUIDO"]:["PENDENTE","CONCLUIDO","CANCELADO"]):["AGENDADO","CONCLUIDO","CANCELADO"];
  const nomeLead=evento&&"leadId" in evento.registro?(evento.registro.lead.cliente?.nome??"Cliente não identificado")+" · "+(evento.registro.lead.tituloImovel??"Contato geral"):"";
  return <form onSubmit={salvar} className="space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{evento?"Editar "+nomesTipo[evento.tipo].toLowerCase():"Novo compromisso"}</h2><button type="button" className={btn} disabled={busy} onClick={fechar}>Fechar</button></div>
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <label>Tipo<select className={field} value={d.tipo} disabled={!!evento} onChange={e=>mudarTipo(e.target.value as Tipo)}>{Object.entries(nomesTipo).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      {d.tipo!=="VISITA"&&<label>Título<input required className={field} maxLength={160} value={d.titulo} onChange={e=>update("titulo",e.target.value)}/></label>}
      {d.tipo==="LEMBRETE"&&!evento&&<label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={d.vincular} onChange={e=>{setD(old=>({...old,vincular:e.target.checked,leadId:"",corretorId:admin.corretorId??""}));setLeadEscolhido(null);}}/> Vincular a uma negociação do CRM (opcional)</label>}
      {crm&&<div className="space-y-2 sm:col-span-2">
        {evento?<p className="rounded-lg bg-surface-muted p-3 text-sm">{nomeLead}{evento.tipo==="VISITA"&&evento.registro.tituloImovel?" · Imóvel: "+evento.registro.tituloImovel:""}</p>:<>
          <label>Buscar oportunidade<input className={field} value={busca} maxLength={160} onChange={e=>{setBusca(e.target.value);setPagina(1);}} placeholder="Nome ou imóvel"/></label>
          <label>Oportunidade<select required className={field} value={d.leadId} onChange={e=>{
            const lead=leads.find(l=>l.id===e.target.value)??null;
            setLeadEscolhido(lead);setD(old=>({...old,leadId:e.target.value,corretorId:admin.corretorId??lead?.responsavelId??""}));
          }}><option value="">Selecione</option>{leadEscolhido&&!leads.some(l=>l.id===leadEscolhido.id)&&<option value={leadEscolhido.id}>{leadEscolhido.cliente?.nome??"Cliente não identificado"}</option>}{leads.map(l=><option key={l.id} value={l.id}>{l.cliente?.nome??"Cliente não identificado"} · {l.tituloImovel??"Contato geral"}</option>)}</select></label>
          <div className="flex items-center gap-3 text-xs"><button type="button" className={btn} disabled={pagina===1} onClick={()=>setPagina(p=>p-1)}>Anterior</button><span>Página {pagina}</span><button type="button" className={btn} disabled={pagina*20>=total} onClick={()=>setPagina(p=>p+1)}>Próxima</button></div>
          {erroLeads&&<p role="alert" className="text-sm text-red-700">{erroLeads}</p>}
        </>}
      </div>}
      {(d.tipo!=="LEMBRETE"||!d.vincular)&&<label>Responsável{admin.corretorId?<input className={field} readOnly value={admin.nome}/>:<select className={field} value={d.corretorId} onChange={e=>update("corretorId",e.target.value)}>
        <option value="">{d.tipo==="VISITA"?"Sem corretor":"Agenda administrativa"}</option>
        {corretores.filter(c=>c.ativo||c.id===d.corretorId).map(c=><option key={c.id} value={c.id}>{c.nome}{!c.ativo?" (inativo)":""}</option>)}
      </select>}</label>}
      <label>{d.tipo==="LEMBRETE"?"Prazo":"Início"}<input required type="datetime-local" className={field} value={d.inicio} onChange={e=>{
        const inicio=e.target.value;
        setD(old=>{
          let fim=old.fim;
          if(inicio&&old.fim<=inicio){try{fim=dataLocal(new Date(Date.parse(horaLocalIso(inicio))+3600000));}catch{/* A validação no envio informa horários inválidos. */}}
          return {...old,inicio,fim};
        });
      }}/></label>
      {d.tipo!=="LEMBRETE"&&<label>Fim<input required type="datetime-local" className={field} value={d.fim} onChange={e=>update("fim",e.target.value)}/></label>}
      {(d.tipo==="REUNIAO"||d.tipo==="PESSOAL")&&<label>Local (opcional)<input className={field} value={d.local} maxLength={250} onChange={e=>update("local",e.target.value)}/></label>}
      {evento&&<label>Situação<select className={field} value={d.status} onChange={e=>update("status",e.target.value)}>{status.map(s=><option key={s} value={s}>{nomesStatus[s]}</option>)}</select></label>}
      <label className="sm:col-span-2">Observações (opcional)<textarea className={field} rows={3} maxLength={2000} value={d.obs} onChange={e=>update("obs",e.target.value)}/></label>
    </fieldset>
    <p className="text-xs text-muted-foreground">Horário de Brasília (São Paulo). Conflitos de horário não impedem o salvamento.</p>
    {erro&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    <div className="flex flex-wrap justify-end gap-2"><button type="button" className={btn} disabled={busy} onClick={fechar}>Cancelar edição</button><button className={btn+" bg-primary text-on-primary"} disabled={busy}>{busy?"Salvando…":"Salvar compromisso"}</button></div>
  </form>;
}
