import { useEffect, useState, type FormEvent } from "react";
import { crmRequest } from "../services/crm-api";
import type { AuthenticatedAdmin } from "../services/auth-api";
type Administrador = AuthenticatedAdmin & { ativo:boolean; criadoEm:string; ultimoLoginEm:string|null };
const field="block w-full rounded-lg border border-border bg-surface p-2.5";
const button="rounded-lg border border-border px-4 py-2 text-sm font-medium disabled:opacity-50";
export default function AdministradoresSettingsPage({admin}:{admin:AuthenticatedAdmin}) {
  const [lista,setLista]=useState<Administrador[]>([]),[erro,setErro]=useState(""),[aviso,setAviso]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[novo,setNovo]=useState(false);
  const [nome,setNome]=useState(""),[email,setEmail]=useState(""),[senha,setSenha]=useState("");
  const carregar=()=>crmRequest<{administradores:Administrador[]}>("","GET",undefined,"administradores");
  useEffect(()=>{let ativo=true;void carregar().then(r=>{if(ativo)setLista(r.administradores)}).catch(e=>{if(ativo)setErro(e.message)}).finally(()=>{if(ativo)setLoading(false)});return()=>{ativo=false}},[]);
  async function executar(fn:()=>Promise<unknown>,mensagem:string){
    setBusy(true);setErro("");setAviso("");
    try{await fn();setLista((await carregar()).administradores);setAviso(mensagem);}
    catch(e){setErro(e instanceof Error?e.message:"Não foi possível concluir a operação.");}
    finally{setBusy(false);}
  }
  function salvar(e:FormEvent){e.preventDefault();void executar(async()=>{
    await crmRequest("","POST",{nome,email,senha},"administradores");
    setNome("");setEmail("");setSenha("");setNovo(false);
  },"Administrador cadastrado.");}
  function alterar(a:Administrador){
    if(!a.ativo||confirm("Desativar esta conta e encerrar suas sessões?"))void executar(()=>crmRequest("/"+a.id,"PATCH",{ativo:!a.ativo},"administradores"),a.ativo?"Conta desativada.":"Conta ativada.");
  }
  return <section className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Administradores</h2><p className="text-sm text-muted-foreground">Contas individuais com acesso completo ao painel.</p></div><button className={button+" bg-primary text-on-primary"} disabled={busy} onClick={()=>setNovo(true)}>+ Novo administrador</button></header>
    {erro&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{erro}</p>}
    {aviso&&<p role="status" className="rounded-lg bg-green-50 p-3 text-green-700">{aviso}</p>}
    {novo&&<form onSubmit={salvar} className="space-y-4 rounded-xl border border-border bg-surface p-5"><h3 className="font-semibold">Novo administrador</h3><div className="grid gap-3 sm:grid-cols-2">
      <label>Nome<input required maxLength={120} className={field} value={nome} onChange={e=>setNome(e.target.value)}/></label>
      <label>E-mail<input required type="email" maxLength={255} className={field} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Senha inicial<input required type="password" autoComplete="new-password" minLength={12} maxLength={72} className={field} value={senha} onChange={e=>setSenha(e.target.value)}/><span className="text-xs text-muted-foreground">Mínimo de 12 caracteres.</span></label></div>
      <div className="flex flex-wrap gap-2"><button disabled={busy} className={button+" bg-primary text-on-primary"}>Salvar</button><button type="button" disabled={busy} className={button} onClick={()=>{setNovo(false);setSenha("");setNome("");setEmail("")}}>Cancelar</button></div></form>}
    <section className="divide-y divide-border rounded-xl border border-border bg-surface p-4"><h3 className="pb-3 font-semibold">Contas cadastradas</h3>{loading?<p>Carregando...</p>:lista.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-medium">{a.nome} {a.id===admin.id&&<span className="text-xs text-muted-foreground">(Você)</span>}</p><p className="break-all text-sm text-muted-foreground">{a.email}</p><p className={a.ativo?"text-xs text-green-700":"text-xs text-red-700"}>{a.ativo?"Ativo":"Inativo"}</p></div>{a.id!==admin.id&&<button disabled={busy} className={button} onClick={()=>alterar(a)}>{a.ativo?"Desativar":"Ativar"}</button>}</div>)}</section>
  </section>;
}
