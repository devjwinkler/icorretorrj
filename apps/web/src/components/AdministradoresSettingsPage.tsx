import { useEffect, useState, type FormEvent } from "react";
import { crmRequest } from "../services/crm-api";
import { listarCorretoresApi, type CorretorApi } from "../services/corretores-api";
import type { AuthenticatedAdmin } from "../services/auth-api";

const opcoes = [
  ["imoveis","Visualizar imóveis"],
  ["imoveis_criar","Cadastrar imóveis"],
  ["imoveis_editar","Editar imóveis"],
  ["crm","CRM — próprios clientes"],
  ["agenda","Agenda — próprias visitas e lembretes"],
  ["financeiro","Financeiro — acesso completo"],
  ["parcelas","Controle de parcelas — acesso completo"],
  ["alugueis","Controle de aluguéis — acesso completo"],
] as const;
const padrao=["imoveis","crm","agenda"];
interface Usuario { id:string; nome:string; email:string; ativo:boolean; criadoEm:string; ultimoLoginEm:string|null; corretorId:string|null; corretor:{id:string;nome:string}|null; permissoes:string[] }
const field="block w-full rounded-lg border border-border bg-surface p-2.5";
const button="rounded-lg border border-border px-4 py-2 text-sm font-medium disabled:opacity-50";
const primary=button+" bg-primary text-on-primary";

function Permissoes({valor,onChange}:{valor:string[];onChange:(v:string[])=>void}){
  function mudar(p:string,checked:boolean){
    const next=new Set(valor);
    if(checked) {
      next.add(p);
      if(["imoveis_criar","imoveis_editar","crm","agenda"].includes(p))next.add("imoveis");
      if(p==="agenda")next.add("crm");
    } else {
      next.delete(p);
      if(p==="imoveis")["imoveis_criar","imoveis_editar","crm","agenda"].forEach(x=>next.delete(x));
      if(p==="crm")next.delete("agenda");
    }
    onChange([...next]);
  }
  return <fieldset className="space-y-3 rounded-lg border border-border p-4"><legend className="px-2 font-semibold">Permissões de acesso</legend>
    <div className="grid gap-3 sm:grid-cols-2">{opcoes.map(([p,l])=><label key={p} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={valor.includes(p)} onChange={e=>mudar(p,e.target.checked)}/>{l}</label>)}</div>
    <p className="text-xs text-muted-foreground">Agenda exige CRM. CRM e cadastro/edição exigem visualização de imóveis. Dados financeiros de toda a imobiliária só ficam disponíveis se autorizados. Exclusão de imóveis e gestão de usuários são exclusivas dos administradores.</p>
  </fieldset>;
}
export default function AdministradoresSettingsPage({admin}:{admin:AuthenticatedAdmin}) {
  const [lista,setLista]=useState<Usuario[]>([]),[corretores,setCorretores]=useState<CorretorApi[]>([]);
  const [erro,setErro]=useState(""),[aviso,setAviso]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[novo,setNovo]=useState(false);
  const [nome,setNome]=useState(""),[email,setEmail]=useState(""),[senha,setSenha]=useState(""),[tipo,setTipo]=useState("admin"),[corretorId,setCorretorId]=useState(""),[permissoes,setPermissoes]=useState<string[]>(padrao);
  const [edicao,setEdicao]=useState<Usuario|null>(null);
  const carregar=()=>crmRequest<{administradores:Usuario[]}>("","GET",undefined,"administradores");
  useEffect(()=>{let ativo=true;void Promise.all([carregar(),listarCorretoresApi()]).then(([r,c])=>{if(ativo){setLista(r.administradores);setCorretores(c)}}).catch(e=>{if(ativo)setErro(e.message)}).finally(()=>{if(ativo)setLoading(false)});return()=>{ativo=false}},[]);
  async function executar(fn:()=>Promise<unknown>,mensagem:string){
    setBusy(true);setErro("");setAviso("");
    try{await fn();setLista((await carregar()).administradores);setAviso(mensagem);}
    catch(e){setErro(e instanceof Error?e.message:"Não foi possível concluir a operação.");}
    finally{setBusy(false);}
  }
  function reset(){setNome("");setEmail("");setSenha("");setCorretorId("");setTipo("admin");setPermissoes(padrao);setNovo(false);setEdicao(null);}
  function salvar(e:FormEvent){e.preventDefault();void executar(async()=>{
    if(edicao)await crmRequest("/"+edicao.id+"/permissoes","PATCH",{permissoes},"administradores");
    else await crmRequest("","POST",{nome,email,senha,...(tipo==="corretor"?{corretorId,permissoes}:{})},"administradores");
    reset();
  },edicao?"Permissões atualizadas. O corretor deverá entrar novamente.":"Usuário cadastrado.");}
  function alterar(a:Usuario){
    if(!a.ativo||confirm("Desativar esta conta e encerrar suas sessões?"))void executar(()=>crmRequest("/"+a.id,"PATCH",{ativo:!a.ativo},"administradores"),a.ativo?"Conta desativada.":"Conta ativada.");
  }
  const disponiveis=corretores.filter(c=>!lista.some(a=>a.corretorId===c.id));
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Usuários e permissões</h2><p className="text-sm text-muted-foreground">Contas individuais para administradores e corretores.</p></div><button className={primary} disabled={busy||loading} onClick={()=>{reset();setNovo(true)}}>+ Novo usuário</button></header>
    {erro&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{erro}</p>}
    {aviso&&<p role="status" className="rounded-lg bg-green-50 p-3 text-green-700">{aviso}</p>}
    {(novo||edicao)&&<form onSubmit={salvar} className="space-y-4 rounded-xl border border-border bg-surface p-5"><h3 className="font-semibold">{edicao?"Permissões de "+edicao.nome:"Novo usuário"}</h3>
      {!edicao&&<div className="grid gap-3 sm:grid-cols-2">
      <label>Tipo de usuário<select className={field} value={tipo} onChange={e=>{setTipo(e.target.value);setCorretorId("");setPermissoes(padrao)}}><option value="admin">Administrador</option><option value="corretor">Corretor</option></select></label>
      {tipo==="corretor"&&<label>Corretor cadastrado<select required className={field} value={corretorId} onChange={e=>{setCorretorId(e.target.value);setNome(disponiveis.find(c=>c.id===e.target.value)?.nome??"")}}><option value="">Selecione</option>{disponiveis.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select>{!disponiveis.length&&<span className="text-xs text-muted-foreground">Cadastre um corretor na aba Corretores primeiro.</span>}</label>}
      <label>Nome<input required maxLength={120} className={field} value={nome} onChange={e=>setNome(e.target.value)}/></label>
      <label>E-mail<input required type="email" maxLength={255} className={field} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Senha inicial<input required type="password" autoComplete="new-password" minLength={12} maxLength={72} className={field} value={senha} onChange={e=>setSenha(e.target.value)}/><span className="text-xs text-muted-foreground">Mínimo de 12 caracteres.</span></label></div>}
      {(edicao||tipo==="corretor")?<Permissoes valor={permissoes} onChange={setPermissoes}/>:<p className="text-sm text-muted-foreground">Administradores têm acesso completo ao sistema.</p>}
      <div className="flex flex-wrap gap-2"><button disabled={busy} className={primary}>Salvar</button><button type="button" disabled={busy} className={button} onClick={reset}>Cancelar</button></div></form>}
    <section className="divide-y divide-border rounded-xl border border-border bg-surface p-4"><h3 className="pb-3 font-semibold">Contas cadastradas</h3>{loading?<p>Carregando...</p>:lista.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-medium">{a.nome} {a.id===admin.id&&<span className="text-xs text-muted-foreground">(Você)</span>}</p><p className="break-all text-sm text-muted-foreground">{a.email} · {a.corretorId?"Corretor":"Administrador"}</p><p className={a.ativo?"text-xs text-green-700":"text-xs text-red-700"}>{a.ativo?"Ativo":"Inativo"}</p>{a.corretorId&&<p className="mt-1 text-xs text-muted-foreground">{opcoes.filter(([p])=>a.permissoes.includes(p)).map(([,l])=>l).join(" · ")||"Somente visão geral"}</p>}</div>{a.id!==admin.id&&<div className="flex flex-wrap gap-2">{a.corretorId&&<button disabled={busy} className={button} onClick={()=>{reset();setEdicao(a);setPermissoes(a.permissoes)}}>Editar permissões</button>}<button disabled={busy} className={button} onClick={()=>alterar(a)}>{a.ativo?"Desativar":"Ativar"}</button></div>}</div>)}</section>
  </section>;
}
