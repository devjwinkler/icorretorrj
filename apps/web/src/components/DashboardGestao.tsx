import {useEffect,useState} from "react";
import {financeiroRequest,mesAtual,type Dashboard,type Resumo} from "../services/financeiro-api";
import {formatCurrency} from "../utils/formatters";
const panel="rounded-xl border border-border bg-surface p-5";
const money=(v:string|number)=>String(v).startsWith("-")?"−"+formatCurrency(String(v).slice(1)):formatCurrency(String(v));
function Cards({items}:{items:[string,string|number][]}) {
 return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{items.map(([label,value])=><div key={label} className={panel}><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-xl font-semibold tabular-nums">{value}</p></div>)}</div>;
}
function Grafico({dados,series,monetario=false}:{dados:Resumo[];series:{key:keyof Resumo;label:string;color:string}[];monetario?:boolean}) {
 const max=Math.max(1,...dados.flatMap(d=>series.map(s=>Number(d[s.key]))));
 return <><div className="flex flex-wrap gap-4 text-xs">{series.map(s=><span key={s.key} className="flex items-center gap-2"><span className={"size-3 rounded "+s.color}/>{s.label}</span>)}</div><div className="overflow-x-auto"><div className="flex h-52 items-end gap-2 border-b border-border pt-3" style={{minWidth:dados.length* (dados.length>6?40:60)}}>{dados.map(d=><div key={d.periodo} className="flex h-full min-w-0 flex-1 flex-col justify-end"><div className="flex h-full items-end justify-center gap-1">{series.map(s=><div key={s.key} className={"w-1/3 max-w-12 rounded-t "+s.color} style={{height:Math.max(0,Number(d[s.key])/max*100)+"%"}} title={s.label+": "+(monetario?money(String(d[s.key])):d[s.key])} aria-label={s.label+": "+d[s.key]}/>)}</div><span className="py-2 text-center text-xs text-muted-foreground">{d.periodo.length===10?d.periodo.slice(8):d.periodo.slice(5)+"/"+d.periodo.slice(2,4)}</span></div>)}</div></div><details className="text-sm"><summary className="cursor-pointer">Consultar valores do gráfico</summary><div className="overflow-auto"><table className="w-full text-left"><thead><tr><th>Período</th>{series.map(s=><th key={s.key}>{s.label}</th>)}</tr></thead><tbody>{dados.map(d=><tr key={d.periodo}><td>{d.periodo}</td>{series.map(s=><td key={s.key}>{monetario?money(String(d[s.key])):d[s.key]}</td>)}</tr>)}</tbody></table></div></details></>;
}
function GraficoMensal({resumo}:{resumo:Resumo}) {
 const receita=Number(resumo.receita), despesa=Number(resumo.despesas), total=receita+despesa;
 const percentual=total>0?receita/total*100:0;
 return <div className="flex flex-wrap items-center justify-center gap-8 py-4">
  <div className="relative size-56 shrink-0" role="img" aria-label={total>0?"Receitas "+percentual.toFixed(1)+"%, despesas "+(100-percentual).toFixed(1)+"%":"Sem movimentação no mês"}>
   <svg viewBox="0 0 120 120" className="size-full" aria-hidden="true">
    <circle cx="60" cy="60" r="48" fill="none" stroke={total>0?"#f87171":"#e2e8f0"} strokeWidth="20"/>
    {total>0&&<circle cx="60" cy="60" r="48" fill="none" stroke="currentColor" className="text-primary" strokeWidth="20" pathLength="100" strokeDasharray={percentual+" "+(100-percentual)} transform="rotate(-90 60 60)"/>}
   </svg>
   <div className="absolute inset-0 flex flex-col items-center justify-center p-10 text-center"><span className="text-xs text-muted-foreground">Resultado líquido</span><strong className="break-all text-sm">{money(resumo.resultado)}</strong></div>
  </div>
  <div className="min-w-44 space-y-4 text-sm">
   <div><span className="inline-block size-3 rounded bg-primary mr-2"/>Receitas {total>0&&"· "+percentual.toFixed(1)+"%"}<p className="font-semibold">{money(resumo.receita)}</p></div>
   <div><span className="inline-block size-3 rounded bg-red-400 mr-2"/>Despesas {total>0&&"· "+(100-percentual).toFixed(1)+"%"}<p className="font-semibold">{money(resumo.despesas)}</p></div>
   {total===0&&<p className="text-muted-foreground">Nenhuma movimentação no mês.</p>}
  </div>
 </div>;
}
function GraficoComercial({dados}:{dados:Resumo[]}) {
 const series = [{key:"leads" as const,label:"Leads",color:"#12364c"},{key:"visitas" as const,label:"Visitas",color:"#0284c7"},{key:"vendasFechadas" as const,label:"Vendas",color:"#16a34a"}];
 const max=Math.max(1,...dados.flatMap(d=>series.map(s=>d[s.key])));
 const x=(i:number)=>40+i*104, y=(v:number)=>190-v/max*150;
 return <><div className="flex flex-wrap gap-4 text-xs">{series.map(s=><span key={s.key} className="flex items-center gap-2"><span className="size-3 rounded" style={{background:s.color}}/>{s.label}</span>)}</div><svg viewBox="0 0 600 225" className="w-full" role="img" aria-label="Evolução de leads, visitas e vendas em seis meses"><path d="M40 40 V190 H560" stroke="#cbd5e1" fill="none"/>{series.map(s=><g key={s.key}><polyline points={dados.map((d,i)=>x(i)+","+y(d[s.key])).join(" ")} stroke={s.color} strokeWidth="3" fill="none"/>{dados.map((d,i)=><circle key={d.periodo} cx={x(i)} cy={y(d[s.key])} r="4" fill={s.color}><title>{s.label}: {d[s.key]}</title></circle>)}</g>)}{dados.map((d,i)=><text key={d.periodo} x={x(i)} y="212" textAnchor="middle" fontSize="12" fill="#64748b">{d.periodo.slice(5)+"/"+d.periodo.slice(2,4)}</text>)}</svg><details className="text-sm"><summary>Consultar valores</summary>{dados.map(d=><p key={d.periodo}>{d.periodo}: {d.leads} leads · {d.visitas} visitas · {d.vendasFechadas} vendas</p>)}</details></>;
}
export default function DashboardGestao(){
 const [mes,setMes]=useState(mesAtual),[periodo,setPeriodo]=useState("six"),[data,setData]=useState<Dashboard|null>(null),[erro,setErro]=useState("");
 useEffect(()=>{let ativo=true;setData(null);setErro("");financeiroRequest<Dashboard>("/dashboard?mes="+mes).then(r=>{if(ativo)setData(r);}).catch(e=>{if(ativo)setErro(e.message)});return()=>{ativo=false}},[mes]);
 const d=data?.atual;
 const anterior=data?.meses[4];
 const variacao=anterior&&Number(anterior.receita)>0&&d?((Number(d.receita)/Number(anterior.receita)-1)*100).toFixed(1):null;
 return <section className="mb-7 space-y-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Resumo financeiro</h2><label className="text-sm">Mês e ano <input type="month" min="2000-01" max="2099-12" value={mes} onChange={e=>{if(e.target.value)setMes(e.target.value)}} className="rounded-lg border border-border bg-surface p-2"/></label></div>{erro?<p role="alert" className="text-red-700">{erro}</p>:!d||!data?<p>Carregando indicadores...</p>:<>
 <Cards items={ [["Receita de vendas",money(d.vendas)],["Taxas de aluguel",money(d.taxas)],["Despesas do mês",money(d.despesas)],["Resultado líquido",money(d.resultado)]] }/>
 <section className={panel+" space-y-4"}><div className="flex flex-wrap justify-between gap-3"><h3 className="font-semibold">Desempenho financeiro</h3><div className="flex gap-2">{[["month","Este mês"],["six","Últimos 6 meses"]].map(([v,l])=><button key={v} aria-pressed={periodo===v} onClick={()=>setPeriodo(v)} className={"rounded-lg border border-border px-3 py-2 text-sm "+(periodo===v?"bg-primary text-on-primary":"")}>{l}</button>)}</div></div>{periodo==="six"?<Grafico dados={data.meses} monetario series={[{key:"receita",label:"Receitas",color:"bg-primary"},{key:"despesas",label:"Despesas",color:"bg-red-400"}]}/>:<GraficoMensal resumo={d}/>}<div className="flex justify-between border-t border-border pt-3"><span>Receita total do mês (inclui outras receitas: {money(d.outras)})</span><strong className="text-green-700">{money(d.receita)}</strong></div>{variacao!==null&&<p className="text-sm text-muted-foreground">Variação sobre o mês anterior: {variacao}%</p>}</section>
 <h2 className="text-lg font-semibold">Desempenho comercial</h2><Cards items={[["Leads gerados",d.leads],["Visitas agendadas / realizadas",d.visitas+" / "+d.realizadas],["Vendas concluídas",d.vendasFechadas],["Locações concluídas",d.locacoes]]}/>
 <section className={panel+" space-y-4"}><h3 className="font-semibold">Evolução comercial</h3><GraficoComercial dados={data.meses}/></section>
 <section className={panel+" space-y-3"}><h3 className="font-semibold">Avisos e pendências</h3>{[["Despesas vencidas",data.avisos.despesasVencidas],["Visitas agendadas para hoje",data.avisos.hojeVisitas],["Leads aguardando atendimento",data.avisos.aguardando]].map(([l,v])=><div key={l} className="flex justify-between border-t border-border pt-2 text-sm"><span>{l}</span><strong>{v}</strong></div>)}</section>
 </>}<h2 className="text-lg font-semibold">Resumo de imóveis</h2></section>;
}
