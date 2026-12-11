import {useEffect,useState,type FormEvent} from "react";
import {crmRequest,type Lead,type Visita} from "../../services/crm-api";
import {listarImoveisApi,type ImovelListagemApi} from "../../services/imovel-api";
import type {CorretorApi} from "../../services/corretores-api";
const field="mt-1 block min-h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const local=(s:string)=>{const d=new Date(s);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
export default function CrmAgendarVisita({lead,corretores,salvo}:{lead:Lead;corretores:CorretorApi[];salvo:()=>Promise<void>}){
 const visitas=lead.visitas?.filter(v=>v.status==="AGENDADA")??[];
 const [edit,setEdit]=useState<Omit<Visita,"lead">|null>(null);
 const [inicio,setInicio]=useState(""),[fim,setFim]=useState(""),[corretor,setCorretor]=useState(lead.responsavelId??""),[obs,setObs]=useState("");
 const [imovelId,setImovelId]=useState(lead.imovelId??""),[imoveis,setImoveis]=useState<ImovelListagemApi[]>([]),[busca,setBusca]=useState(""),[pagina,setPagina]=useState(1),[total,setTotal]=useState(0),[erroImoveis,setErroImoveis]=useState("");
 useEffect(()=>{let ativo=true;const timer=setTimeout(()=>{void listarImoveisApi({pagina,limite:20,titulo:busca||undefined}).then(r=>{if(ativo){setImoveis(r.imoveis);setTotal(r.paginacao.total);setErroImoveis("");}}).catch(e=>{if(ativo)setErroImoveis(e.message);});},250);return()=>{ativo=false;clearTimeout(timer);};},[busca,pagina]);
 const [busy,setBusy]=useState(false),[erro,setErro]=useState(""),[aviso,setAviso]=useState("");
 function escolher(id:string){const v=visitas.find(x=>x.id===id)??null;setEdit(v);setInicio(v?local(v.inicio):"");setFim(v?local(v.fim):"");setCorretor(v?.corretorId??lead.responsavelId??"");setObs(v?.observacoes??"");setImovelId(v?v.imovelId??"":lead.imovelId??"");}
 async function salvar(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setErro("");setAviso("");try{
   if(!inicio||!fim||new Date(fim)<=new Date(inicio))throw new Error("Informe início e fim válidos.");
   const r=await crmRequest<{conflito:boolean}>("/visitas"+(edit?"/"+edit.id:""),edit?"PATCH":"POST",{leadId:lead.id,corretorId:corretor||null,imovelId:imovelId||null,inicio:new Date(inicio).toISOString(),fim:new Date(fim).toISOString(),observacoes:obs||null,status:"AGENDADA",atualizarEtapa:true});
   setAviso(r.conflito?"Visita salva. Atenção: há conflito de horário com o corretor.":"Visita salva na agenda.");
   escolher("");await salvo();
 }catch(e){setErro(e instanceof Error?e.message:"Não foi possível agendar.");}finally{setBusy(false);}}
 return <form onSubmit={salvar} className="space-y-4 rounded-xl border border-border bg-surface-muted p-4">
  <h3 className="font-semibold">Agendar ou reagendar visita</h3>
  <p className="text-sm">{lead.cliente?.nome??"Cliente não identificado"} · {lead.tituloImovel??"Sem imóvel vinculado"}</p>
  {visitas.length>0&&<label className="block text-sm">Visita<select disabled={busy} className={field} value={edit?.id??""} onChange={e=>escolher(e.target.value)}><option value="">Nova visita</option>{visitas.map(v=><option key={v.id} value={v.id}>{new Date(v.inicio).toLocaleString("pt-BR")}</option>)}</select></label>}
  <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
   <label className="text-sm">Início da visita<input required type="datetime-local" className={field} value={inicio} onChange={e=>{setInicio(e.target.value);if(e.target.value&&!fim){const d=new Date(e.target.value);d.setHours(d.getHours()+1);setFim(local(d.toISOString()));}}}/></label>
   <label className="text-sm">Fim da visita<input required type="datetime-local" className={field} value={fim} onChange={e=>setFim(e.target.value)}/></label>
   <div className="space-y-2 sm:col-span-2"><label className="text-sm">Buscar imóvel<input className={field} value={busca} maxLength={180} onChange={e=>{setBusca(e.target.value);setPagina(1);}}/></label><label className="text-sm">Imóvel<select className={field} value={imovelId} onChange={e=>setImovelId(e.target.value)}><option value="">Sem imóvel específico</option>{imovelId&&!imoveis.some(i=>i.id===imovelId)&&<option value={imovelId}>{edit?.imovelId===imovelId?edit.tituloImovel:lead.imovelId===imovelId?lead.tituloImovel:"Imóvel selecionado"}</option>}{imoveis.map(i=><option key={i.id} value={i.id}>{i.titulo}</option>)}</select></label><div className="flex items-center gap-3 text-xs"><button type="button" disabled={pagina===1} onClick={()=>setPagina(p=>p-1)}>Anterior</button><span>Página {pagina}</span><button type="button" disabled={pagina*20>=total} onClick={()=>setPagina(p=>p+1)}>Próxima</button></div>{erroImoveis&&<p role="alert" className="text-sm text-red-700">{erroImoveis}</p>}</div>
   <label className="text-sm sm:col-span-2">Corretor<select className={field} value={corretor} onChange={e=>setCorretor(e.target.value)}><option value="">Sem corretor</option>{corretores.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
   <label className="text-sm sm:col-span-2">Observações<textarea className={field} value={obs} maxLength={2000} onChange={e=>setObs(e.target.value)}/></label>
  </fieldset>
  {erro&&<p role="alert" className="text-sm text-red-700">{erro}</p>}{aviso&&<p role="status" className="text-sm">{aviso}</p>}
  <button disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-50">{busy?"Salvando…":"Salvar"}</button>
 </form>;
}
