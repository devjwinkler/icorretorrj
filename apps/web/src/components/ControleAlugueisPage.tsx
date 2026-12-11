import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import * as api from "../services/aluguel-api";
import { MaskedInput } from "./MaskedInput";
import {
  formatCpf,
  formatCurrency,
  formatPhone,
  normalizeCpf,
  normalizePhone,
  normalizeCurrency,
  normalizePercentage,
  type InputMaskKind,
} from "../utils/formatters";
import "./controle-alugueis.css";

const painel = "rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6";
const campo = "mt-1 block w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-foreground";
const botao = "rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:bg-surface-muted disabled:opacity-50";
const primario = "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50";
const moeda = formatCurrency;
const data = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const hoje = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const mensagem = (e: unknown) => e instanceof Error ? e.message : "Não foi possível concluir a operação.";
const valor = (f: FormData, nome: string) => String(f.get(nome) ?? "").trim();
const endereco = (c: api.Mensalidade["contrato"] | api.Contrato) => [c.rua, c.numero, c.complemento, c.bairro, c.cidade, c.uf].filter(Boolean).join(", ");
type Acao = (fn: () => Promise<unknown>, concluir?: () => void) => Promise<void>;

function Campo({ label, name, type = "text", defaultValue, required = true, mask, ...props }: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number;
  required?: boolean;
  min?: string;
  max?: string;
  step?: string;
  maxLength?: number;
  mask?: InputMaskKind;
}) {
  return <label className="min-w-0 text-sm font-medium">{label}{mask
    ? <MaskedInput name={name} kind={mask} required={required} defaultValue={String(defaultValue ?? "")} className={campo} {...props}/>
    : <input name={name} type={type} required={required} defaultValue={defaultValue} className={campo} {...props}/>}</label>;
}
function Escolha({ label, name, defaultValue, children }: { label: string; name: string; defaultValue?: string; children: ReactNode }) {
  return <label className="min-w-0 text-sm font-medium">{label}<select name={name} required defaultValue={defaultValue} className={campo}>{children}</select></label>;
}
function botoes(salvando: boolean, cancelar: () => void, texto = "Salvar") {
  return <div className="mt-5 flex flex-wrap gap-2"><button className={primario} disabled={salvando}>{salvando ? "Salvando..." : texto}</button><button type="button" className={botao} disabled={salvando} onClick={cancelar}>Cancelar</button></div>;
}
function CamposFinanceiros({ c }: { c?: api.Condicoes }) {
  const [tipoTaxaLocacao, setTipoTaxaLocacao] = useState<api.Taxa>(c?.tipoTaxaLocacao ?? "PERCENTUAL");
  const [tipoTaxaAdministracao, setTipoTaxaAdministracao] = useState<api.Taxa>(c?.tipoTaxaAdministracao ?? "PERCENTUAL");
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <Campo label="Valor mensal do aluguel (R$)" name="valorAluguel" mask="currency" min="0.01" step="0.01" defaultValue={c?.valorAluguel}/>
    <label className="min-w-0 text-sm font-medium">Tipo de taxa de locação<select name="tipoTaxaLocacao" value={tipoTaxaLocacao} onChange={(event) => setTipoTaxaLocacao(event.target.value as api.Taxa)} required className={campo}><option value="PERCENTUAL">Percentual (%)</option><option value="FIXA">Valor fixo (R$)</option></select></label>
    <Campo label="Taxa de locação (somente 1º mês)" name="taxaLocacao" mask={tipoTaxaLocacao === "PERCENTUAL" ? "percentage" : "currency"} min="0" step="0.01" defaultValue={c?.taxaLocacao ?? "100"}/>
    <label className="min-w-0 text-sm font-medium">Tipo de taxa de administração<select name="tipoTaxaAdministracao" value={tipoTaxaAdministracao} onChange={(event) => setTipoTaxaAdministracao(event.target.value as api.Taxa)} required className={campo}><option value="PERCENTUAL">Percentual (%)</option><option value="FIXA">Valor fixo (R$)</option></select></label>
    <Campo label="Taxa de administração (demais meses)" name="taxaAdministracao" mask={tipoTaxaAdministracao === "PERCENTUAL" ? "percentage" : "currency"} min="0" step="0.01" defaultValue={c?.taxaAdministracao}/>
    <Campo label="Multa por atraso (%)" name="multaPercentual" mask="percentage" min="0" max="100" step="0.01" defaultValue={c?.multaPercentual ?? "10"}/>
    <Campo label="Dias de tolerância" name="toleranciaDias" type="number" min="0" max="365" step="1" defaultValue={c?.toleranciaDias ?? 5}/>
    <Escolha label="Contagem de tolerância" name="tipoTolerancia" defaultValue={c?.tipoTolerancia ?? "UTEIS"}><option value="UTEIS">Dias úteis</option><option value="CORRIDOS">Dias corridos</option></Escolha>
    <Campo label="Parte da multa da imobiliária (%)" name="multaImobiliariaPercentual" mask="percentage" min="0" max="100" step="0.01" defaultValue={c?.multaImobiliariaPercentual ?? "0"}/>
  </div>;
}
function lerCondicoes(f: FormData): api.Condicoes {
  const tipoTaxaLocacao = valor(f, "tipoTaxaLocacao") as api.Taxa;
  const tipoTaxaAdministracao = valor(f, "tipoTaxaAdministracao") as api.Taxa;
  const percentualLocacao = tipoTaxaLocacao === "PERCENTUAL";
  const percentualAdministracao = tipoTaxaAdministracao === "PERCENTUAL";
  return { valorAluguel: normalizeCurrency(valor(f, "valorAluguel")) ?? valor(f, "valorAluguel"),
    tipoTaxaLocacao, taxaLocacao: (percentualLocacao ? normalizePercentage : normalizeCurrency)(valor(f, "taxaLocacao")) ?? valor(f, "taxaLocacao"),
    tipoTaxaAdministracao, taxaAdministracao: (percentualAdministracao ? normalizePercentage : normalizeCurrency)(valor(f, "taxaAdministracao")) ?? valor(f, "taxaAdministracao"),
    multaPercentual: normalizePercentage(valor(f, "multaPercentual")) ?? valor(f, "multaPercentual"),
    toleranciaDias: Number(valor(f, "toleranciaDias")),
    tipoTolerancia: valor(f, "tipoTolerancia") as api.Condicoes["tipoTolerancia"],
    multaImobiliariaPercentual: normalizePercentage(valor(f, "multaImobiliariaPercentual")) ?? valor(f, "multaImobiliariaPercentual") };
}
function Calendario({ feriados = [] }: { feriados?: string[] }) {
  return <label className="mt-3 block text-sm font-medium">Feriados aplicáveis ao contrato (opcional)
    <textarea name="feriados" rows={3} className={campo} defaultValue={feriados.map(v => v.slice(0,10)).join("\n")} placeholder="AAAA-MM-DD, uma data por linha" />
    <span className="mt-1 block text-xs font-normal text-muted-foreground">Cadastre as datas nacionais, estaduais e municipais aplicáveis, incluindo feriados móveis. A contagem útil exclui sábados, domingos e as datas cadastradas; não há calendário automático.</span>
  </label>;
}
const lerFeriados = (f: FormData) => valor(f, "feriados").split(/[\s,;]+/).filter(Boolean);

function FormPessoa({ pessoa, tipo, acao, salvando, fechar }: { pessoa?: api.Pessoa; tipo: api.TipoPessoa; acao: Acao; salvando: boolean; fechar: () => void }) {
  return <form className={painel} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void acao(() => api.salvarPessoa(tipo, { nome: valor(f,"nome"), cpf: normalizeCpf(valor(f,"cpf")), whatsapp: normalizePhone(valor(f,"whatsapp")), email: valor(f,"email") || null }, pessoa?.id), fechar); }}>
    <h2 className="mb-4 font-semibold">{pessoa ? "Editar cadastro" : tipo === "proprietarios" ? "Novo proprietário" : "Novo inquilino"}</h2>
    <fieldset disabled={salvando} className="grid gap-3 sm:grid-cols-2"><Campo label="Nome completo" name="nome" maxLength={160} defaultValue={pessoa?.nome}/><Campo label="CPF" name="cpf" mask="cpf" maxLength={14} defaultValue={pessoa?.cpf}/><Campo label="WhatsApp" name="whatsapp" type="tel" mask="phone" maxLength={30} defaultValue={pessoa?.whatsapp}/><Campo label="E-mail (opcional)" name="email" type="email" required={false} maxLength={255} defaultValue={pessoa?.email ?? ""}/></fieldset>
    {botoes(salvando, fechar)}
  </form>;
}
function PessoaNoContrato({tipo,pessoas}:{tipo:"proprietario"|"inquilino";pessoas:api.Pessoa[]}) {
  const [novo,setNovo]=useState(!pessoas.length);
  const titulo=tipo==="proprietario"?"Proprietário":"Inquilino";
  return <section className="space-y-3 rounded-xl border border-border p-4">
    <h3 className="font-semibold">{titulo}</h3>
    <div className="flex flex-wrap gap-2"><button type="button" className={novo?primario:botao} onClick={()=>setNovo(true)}>Novo {titulo.toLowerCase()}</button><button type="button" className={!novo?primario:botao} onClick={()=>setNovo(false)}>Cadastro existente</button></div>
    {novo ? <div className="grid gap-3 sm:grid-cols-2"><Campo label="Nome completo" name={tipo+"Nome"} maxLength={160}/><Campo label="CPF" name={tipo+"Cpf"} mask="cpf" maxLength={14}/><Campo label="WhatsApp" name={tipo+"Whatsapp"} mask="phone" maxLength={30}/><Campo label="E-mail (opcional)" name={tipo+"Email"} type="email" required={false} maxLength={255}/></div> : <Escolha name={tipo+"Id"} label={titulo}><option value="">Selecione</option>{pessoas.map(p=><option key={p.id} value={p.id}>{p.nome} · {formatCpf(p.cpf)}</option>)}</Escolha>}
  </section>;
}
function lerPessoaContrato(f:FormData,tipo:string):api.PessoaDados {
  return {nome:valor(f,tipo+"Nome"),cpf:normalizeCpf(valor(f,tipo+"Cpf")),whatsapp:normalizePhone(valor(f,tipo+"Whatsapp")),email:valor(f,tipo+"Email")||null};
}
function FormContrato({ proprietarios, inquilinos, acao, salvando, fechar }: { proprietarios: api.Pessoa[]; inquilinos: api.Pessoa[]; acao: Acao; salvando: boolean; fechar: () => void }) {
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const d: api.ContratoCriacao = { ...lerCondicoes(f), ...(f.has("proprietarioId")?{proprietarioId:valor(f,"proprietarioId")}:{proprietario:lerPessoaContrato(f,"proprietario")}), ...(f.has("inquilinoId")?{inquilinoId:valor(f,"inquilinoId")}:{inquilino:lerPessoaContrato(f,"inquilino")}),
      rua: valor(f,"rua"), numero: valor(f,"numero"), complemento: valor(f,"complemento") || null, bairro: valor(f,"bairro"),
      cidade: valor(f,"cidade"), uf: valor(f,"uf"), inicio: valor(f,"inicio"), termino: valor(f,"termino"), primeiroVencimento: valor(f,"primeiroVencimento"), feriados: lerFeriados(f) };
    void acao(() => api.criarContrato(d), fechar);
  }
  return <form className={painel} onSubmit={enviar}>
    <h2 className="mb-4 text-lg font-semibold">Novo contrato de aluguel</h2>
    <fieldset disabled={salvando}>
      <div className="grid gap-3 lg:grid-cols-2"><PessoaNoContrato tipo="proprietario" pessoas={proprietarios}/><PessoaNoContrato tipo="inquilino" pessoas={inquilinos}/></div>
      <h3 className="mt-5 mb-3 font-semibold">Endereço do imóvel</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Rua" name="rua" maxLength={180}/><Campo label="Número" name="numero" maxLength={20}/><Campo label="Complemento (opcional)" name="complemento" required={false} maxLength={100}/>
        <Campo label="Bairro" name="bairro" maxLength={100}/><Campo label="Cidade" name="cidade" maxLength={100}/>
        <Escolha label="UF" name="uf"><option value="">Selecione</option>{"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ").map(uf => <option key={uf}>{uf}</option>)}</Escolha>
        <Campo label="Início do contrato" name="inicio" type="date"/><Campo label="Término" name="termino" type="date"/><Campo label="Primeiro vencimento" name="primeiroVencimento" type="date"/>
      </div>
      <h3 className="mt-5 mb-3 font-semibold">Condições financeiras</h3><CamposFinanceiros/><Calendario/>
    </fieldset>
    {botoes(salvando, fechar)}
  </form>;
}

const status = { EM_ABERTO: ["Pendente","bg-warning-soft text-warning-strong"], VENCIDA: ["Vencido","bg-error-soft text-error-strong"], PAGA: ["Pago","bg-success-soft text-success-strong"], CANCELADA: ["Cancelada","bg-surface-muted text-muted-foreground"] };
const statusRepasse = { PENDENTE: "Pendente", REPASSADO: "Repassado", DISPENSADO: "Sem saldo a repassar", NAO_DISPONIVEL: "Aguardando pagamento" };
type Aba = "financeiro" | "contratos" | api.TipoPessoa;
type Edicao = { tipo: "pessoa"; pessoa?: api.Pessoa } | { tipo: "contrato" } | { tipo: "reajuste" | "feriados" | "encerrar"; contrato: api.Contrato } | { tipo: "pagamento" | "repasse"; mensalidade: api.Mensalidade };

export default function ControleAlugueisPage({destino}: {destino?: import("../services/notificacoes-api").DestinoNotificacao} = {}) {
  const [aba, setAba] = useState<Aba>("financeiro");
  const [mes, setMes] = useState(destino?.data.slice(0,7) ?? hoje().slice(0,7));
  const [pagina, setPagina] = useState(1);
  const [filtro, setFiltro] = useState(destino?.referencia ?? "");
  const [situacao,setSituacao]=useState(destino?"VENCIDA":"");
  const [compacto,setCompacto]=useState(true);
  const [contratoFoco,setContratoFoco]=useState("");
  const [financeiro, setFinanceiro] = useState<api.Financeiro>();
  const [proprietarios, setProprietarios] = useState<api.Pessoa[]>([]);
  const [inquilinos, setInquilinos] = useState<api.Pessoa[]>([]);
  const [contratos, setContratos] = useState<api.Contrato[]>([]);
  const [edicao, setEdicao] = useState<Edicao>();
  const [impressao, setImpressao] = useState<api.Mensalidade>();
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  useEffect(() => {
    let ativo = true;
    setCarregando(true); setErro("");
    setFinanceiro(undefined); setImpressao(undefined);
    const consulta = aba === "financeiro"
      ? Promise.all([api.listarMensalidades(mes, pagina, filtro, situacao), api.listarContratos()]).then(([f,c]) => { if (ativo) { setFinanceiro(f); setContratos(c); } })
      : aba === "contratos" ? Promise.all([api.listarContratos(), api.listarPessoas("proprietarios"), api.listarPessoas("inquilinos")]).then(([c,p,i]) => { if (ativo) { setContratos(c); setProprietarios(p); setInquilinos(i); } })
      : api.listarPessoas(aba).then(p => { if (ativo) (aba === "proprietarios" ? setProprietarios : setInquilinos)(p); });
    consulta.catch(e => { if (ativo) setErro(mensagem(e)); }).finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [aba, mes, pagina, filtro, situacao, revisao]);
  useEffect(() => {
    if (impressao) document.querySelector(".aluguel-recibo")?.scrollIntoView({ block: "nearest" });
  }, [impressao]);
  useEffect(()=>{if(aba==="contratos"&&!carregando&&contratoFoco)document.getElementById("contrato-"+contratoFoco)?.scrollIntoView({block:"start"});},[aba,carregando,contratoFoco]);
  useEffect(()=>{if(financeiro&&!carregando&&destino)document.getElementById("mensalidade-"+destino.id)?.scrollIntoView({block:"center"});},[financeiro,carregando,destino]);
  const fechar = () => setEdicao(undefined);
  const acao: Acao = async (fn, concluir) => {
    if (salvando) return;
    setSalvando(true); setErro("");
    try { await fn(); setImpressao(undefined); concluir?.(); setRevisao(n => n+1); }
    catch (e) { setErro(mensagem(e)); }
    finally { setSalvando(false); }
  };
  const navegar = (a: Aba) => { setAba(a); fechar(); setImpressao(undefined); setPagina(1); };
  const confirmar = (texto: string, fn: () => Promise<unknown>) => { if (window.confirm(texto)) void acao(fn); };
  const resumo = financeiro?.resumo;
  return <section className="space-y-5">
    <div><h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">Controle de aluguéis</h1><p className="mt-1 text-sm text-muted-foreground">Contratos, mensalidades, administração e repasses aos proprietários.</p></div>
    <nav aria-label="Seções de aluguel" className="flex flex-wrap gap-2">{([["financeiro","Financeiro"],["contratos","Contratos"],["proprietarios","Proprietários"],["inquilinos","Inquilinos"]] as const).map(([a,t]) => <button key={a} type="button" disabled={salvando} aria-current={aba === a ? "page" : undefined} onClick={() => navegar(a)} className={aba === a ? primario : botao}>{t}</button>)}</nav>
    {erro && <div role="alert" className="rounded-xl bg-error-soft p-3 text-sm text-error-strong">{erro} <button className="underline" type="button" onClick={() => setRevisao(n=>n+1)}>Atualizar</button></div>}
    {carregando && <p role="status" className="text-sm">Carregando...</p>}
    {aba === "proprietarios" || aba === "inquilinos" ? <>
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{aba === "proprietarios" ? "Proprietários" : "Inquilinos"}</h2><button className={primario} disabled={salvando || carregando} onClick={() => setEdicao({tipo:"pessoa"})}>Novo cadastro</button></div>
      {edicao?.tipo === "pessoa" && <FormPessoa key={edicao.pessoa?.id ?? "novo"} pessoa={edicao.pessoa} tipo={aba} acao={acao} salvando={salvando} fechar={fechar}/>}
      {!carregando && <div className={painel}>{(aba==="proprietarios"?proprietarios:inquilinos).length === 0 ? <p>Nenhum cadastro.</p> : (aba==="proprietarios"?proprietarios:inquilinos).map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 last:border-0"><div><p className="font-semibold">{p.nome}</p><p className="text-sm text-muted-foreground">CPF: {formatCpf(p.cpf)} · {formatPhone(p.whatsapp)}</p></div><button className={botao} disabled={salvando} onClick={() => setEdicao({tipo:"pessoa",pessoa:p})}>Editar</button></div>)}</div>}
    </> : aba === "contratos" ? <>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Contratos cadastrados</h2><button className={primario} disabled={salvando || carregando} onClick={() => setEdicao({tipo:"contrato"})}>Novo contrato</button></div>

      {edicao?.tipo === "contrato" && <FormContrato proprietarios={proprietarios} inquilinos={inquilinos} acao={acao} salvando={salvando} fechar={fechar}/>}
      {edicao && "contrato" in edicao && <form key={edicao.tipo+edicao.contrato.id} className={painel} onSubmit={e => {
        e.preventDefault(); const f = new FormData(e.currentTarget); const c = edicao.contrato;
        if (edicao.tipo === "reajuste") void acao(() => api.reajustarContrato(c.id,{...lerCondicoes(f),vigencia:valor(f,"vigencia")}),fechar);
        else if (edicao.tipo === "feriados") void acao(() => api.atualizarFeriados(c.id,lerFeriados(f)),fechar);
        else confirmar("Encerrar o contrato e cancelar as mensalidades futuras não pagas? O histórico será preservado.", async () => { await api.encerrarContrato(c.id,valor(f,"termino")); fechar(); });
      }}>
        <h3 className="mb-3 font-semibold">{edicao.tipo==="reajuste"?"Reajustar valores futuros":edicao.tipo==="feriados"?"Calendário de feriados":"Encerrar contrato"} · {edicao.contrato.inquilino.nome}</h3>
        <fieldset disabled={salvando}>{edicao.tipo==="reajuste" ? <><Campo label="Vigência do reajuste" name="vigencia" type="date" min={hoje()} defaultValue={hoje()}/><div className="mt-3"><CamposFinanceiros c={edicao.contrato}/></div><p className="mt-2 text-xs">Mensalidades pagas e anteriores à vigência não serão alteradas.</p></> : edicao.tipo==="feriados" ? <Calendario feriados={edicao.contrato.feriados}/> : <Campo label="Data de término" name="termino" type="date" min={hoje()} max={edicao.contrato.termino.slice(0,10)} defaultValue={hoje()}/>}</fieldset>
        {botoes(salvando,fechar,edicao.tipo==="encerrar"?"Encerrar contrato":"Salvar")}
      </form>}
      {!carregando && <div className={painel}>{!contratos.length ? <p>Nenhum contrato.</p> : contratos.map(c => <article key={c.id} id={"contrato-"+c.id} className="space-y-2 border-b border-border py-4 last:border-0">
        <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{c.inquilino.nome}</h3><p className="text-sm text-muted-foreground">{endereco(c)} · Proprietário: {c.proprietario.nome}</p></div><strong>{moeda(c.valorAluguel)}/mês</strong></div>
        <p className="text-sm">{data(c.inicio)} a {data(c.termino)} · {c.termino.slice(0,10)<hoje()?"Encerrado":c.inicio.slice(0,10)>hoje()?"Futuro":"Vigente"}</p>
        <div className="flex flex-wrap gap-2"><button className={botao} disabled={salvando} onClick={()=>{setSituacao("");setFiltro(c.id);setMes(c.primeiroVencimento.slice(0,7)>hoje().slice(0,7)?c.primeiroVencimento.slice(0,7):hoje().slice(0,7));navegar("financeiro");}}>Ver mensalidades</button><button className={botao} disabled={salvando || c.termino.slice(0,10)<hoje()} onClick={()=>setEdicao({tipo:"reajuste",contrato:c})}>Reajustar</button><button className={botao} disabled={salvando} onClick={()=>setEdicao({tipo:"feriados",contrato:c})}>Feriados</button><button className={botao} disabled={salvando || c.termino.slice(0,10)<hoje()} onClick={()=>setEdicao({tipo:"encerrar",contrato:c})}>Encerrar</button></div>
      </article>)}</div>}
    </> : <>
      <div className={painel}><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium">Mês de vencimento<input type="month" value={mes} className={campo} disabled={salvando} onChange={e=>{if(e.target.value){setMes(e.target.value);setPagina(1);fechar();}}}/></label><label className="text-sm font-medium">Contrato<select className={campo} value={filtro} disabled={salvando} onChange={e=>{setFiltro(e.target.value);setPagina(1);fechar();}}><option value="">Todos os contratos</option>{contratos.map(c=><option key={c.id} value={c.id}>{c.inquilino.nome} · {c.rua}, {c.numero}</option>)}</select></label></div></div>
      {!carregando && resumo?.situacoes && <div className="grid gap-3 sm:grid-cols-3">{(["EM_ABERTO","VENCIDA","PAGA"] as const).map(k=><button key={k} type="button" aria-pressed={situacao===k} disabled={salvando} onClick={()=>{setSituacao(s=>s===k?"":k);setPagina(1);fechar();}} className={painel+" text-left "+(situacao===k?"ring-2 ring-primary":"")}><span className={"rounded-full px-2 py-1 text-xs font-semibold "+status[k][1]}>{status[k][0]}</span><p className="mt-2 text-xl font-semibold">{resumo.situacoes[k].quantidade}</p><p className="text-sm">{moeda(resumo.situacoes[k].valor)}</p><p className="text-xs text-muted-foreground">{k==="PAGA"?"Recebido com multa":"Aluguel sem multa"}</p></button>)}</div>}
      <div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Situação<select className={campo+" h-10 min-w-32"} value={situacao} disabled={salvando} onChange={e=>{setSituacao(e.target.value);setPagina(1);fechar();}}><option value="">Todas</option>{Object.entries(status).map(([k,v])=><option key={k} value={k}>{v[0]}</option>)}</select></label><button className={primario+" h-10 inline-flex items-center justify-center"} type="button" onClick={()=>setCompacto(c=>!c)}>{compacto?"Ver detalhes financeiros":"Ver lista resumida"}</button></div>
      {!carregando && resumo && <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{([["Em aberto (sem multa)",resumo.emAberto],["Recebido",resumo.recebido],["Receita da imobiliária",resumo.receita],["Repasse pendente",resumo.repassePendente],["Repasse realizado",resumo.repasseRealizado]]).map(([t,v])=><div key={t} className={painel}><p className="text-xs text-muted-foreground">{t}</p><p className="mt-2 break-words text-lg font-semibold sm:text-xl">{moeda(v)}</p></div>)}</div>}
      {edicao && "mensalidade" in edicao && <form className={painel} key={edicao.tipo+edicao.mensalidade.id} onSubmit={e=>{e.preventDefault();const f = new FormData(e.currentTarget);const m=edicao.mensalidade; if(edicao.tipo==="pagamento"){const multa=valor(f,"multa");const multaNormalizada=normalizeCurrency(multa);void acao(()=>api.pagamento(m.id,{dataPagamento:valor(f,"data"),...(multa!==""?{multaCobrada:multaNormalizada ?? multa}:{})}),fechar);}else void acao(()=>api.repasse(m.id,valor(f,"data")),fechar);}}>
        <h3 className="mb-3 font-semibold">{edicao.tipo==="pagamento"?"Registrar pagamento":"Registrar repasse"} · {edicao.mensalidade.contrato.inquilino.nome}</h3>
        <fieldset disabled={salvando} className="grid gap-3 sm:grid-cols-2"><Campo label={edicao.tipo==="pagamento"?"Data efetiva do pagamento":"Data efetiva do repasse"} name="data" type="date" max={hoje()} defaultValue={hoje()}/>{edicao.tipo==="pagamento"&&<Campo label="Multa cobrada (opcional, R$)" name="multa" mask="currency" min="0" step="0.01" required={false}/>}</fieldset>
        <p className="mt-2 text-sm text-muted-foreground">{edicao.tipo==="pagamento" ? "Deixe a multa em branco para calcular pela data efetiva. Informe 0 para isentar ou valor menor para conceder desconto." : "Valor a repassar: "+moeda(edicao.mensalidade.repasse)}</p>{botoes(salvando,fechar,"Confirmar registro")}
      </form>}
      {!carregando && financeiro && <div className={painel}><h2 className="mb-3 font-semibold">Mensalidades do mês</h2>{!financeiro.registros.length ? <p className="text-sm">Nenhuma mensalidade para este período.</p> : financeiro.registros.map(m=><article key={m.id} id={"mensalidade-"+m.id} className={"grid gap-3 border-b border-border py-4 last:border-0 lg:grid-cols-[1.2fr_1fr_auto] "+(m.id===destino?.id?"bg-warning-soft":"")}>
        <div className="min-w-0"><h3 className="font-semibold">{m.contrato.inquilino.nome} · #{m.numero}</h3><p className="text-sm text-muted-foreground break-words">{endereco(m.contrato)}</p><button type="button" className="text-xs underline" disabled={salvando} onClick={()=>{setContratoFoco(m.contrato.id);navegar("contratos");}}>Ver contrato</button><p className="mt-1 text-sm">Vencimento: {data(m.vencimento)} <span className={"ml-1 rounded-full px-2 py-1 text-xs font-semibold "+status[m.situacao][1]}>{status[m.situacao][0]}</span></p><p className="text-xs text-muted-foreground">Repasse: {statusRepasse[m.situacaoRepasse]}</p></div>
        <div className="text-sm">{compacto?<p className="font-semibold">{moeda(m.total)}</p>:<><p>Aluguel: {moeda(m.valorAluguel)}</p><p>{m.tipoTaxa==="LOCACAO"?"Locação":"Administração"}: {moeda(m.valorTaxa)}</p><p>Multa: {moeda(m.multaAtual)}</p><p className="font-semibold">Total: {moeda(m.total)}</p><p>Imobiliária: {moeda(m.imobiliaria)} · Repasse: {moeda(m.repasse)}</p>{m.pagaEm&&<p>Pago em {data(m.pagaEm)}{m.repassadaEm&&" · Repassado em "+data(m.repassadaEm)}</p>}</>}</div>
        {m.situacao!=="CANCELADA"&&<div className="flex flex-wrap content-start gap-2 lg:max-w-52">{m.pagaEm ? <><button className={botao} disabled={salvando} onClick={()=>setImpressao(m)}>Recibo</button>{m.situacaoRepasse==="PENDENTE"&&<button className={primario} disabled={salvando} onClick={()=>setEdicao({tipo:"repasse",mensalidade:m})}>Registrar repasse</button>}{m.repassadaEm?<button className={botao} disabled={salvando} onClick={()=>confirmar("Estornar o registro de repasse?",()=>api.repasse(m.id))}>Estornar repasse</button>:<button className={botao} disabled={salvando} onClick={()=>confirmar("Reabrir o pagamento desta mensalidade?",()=>api.pagamento(m.id))}>Reabrir</button>}</>:<button className={primario} disabled={salvando} onClick={()=>setEdicao({tipo:"pagamento",mensalidade:m})}>Registrar pagamento</button>}</div>}
      </article>)}<div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm"><button className={botao} disabled={pagina===1||salvando} onClick={()=>setPagina(p=>p-1)}>Anterior</button><span>Página {pagina} · {financeiro.paginacao.total} registros</span><button className={botao} disabled={pagina*financeiro.paginacao.limite>=financeiro.paginacao.total||salvando} onClick={()=>setPagina(p=>p+1)}>Próxima</button></div></div>}
    </>}
    {impressao?.pagaEm && <div className={painel}><div className="mb-3 flex gap-2 aluguel-nao-imprimir"><button className={primario} onClick={()=>window.print()}>Imprimir / salvar PDF</button><button className={botao} onClick={()=>setImpressao(undefined)}>Fechar recibo</button></div><div className="aluguel-recibo space-y-3"><h2 className="text-xl font-semibold">Recibo de pagamento de aluguel</h2><p>Inquilino: {impressao.contrato.inquilino.nome}</p><p>Proprietário: {impressao.contrato.proprietario.nome}</p><p>Imóvel: {endereco(impressao.contrato)}</p><p>Mensalidade nº {impressao.numero} · Vencimento: {data(impressao.vencimento)}</p><p>Pagamento registrado em {data(impressao.pagaEm)}.</p><p>Aluguel: {moeda(impressao.valorAluguel)} · Multa: {moeda(impressao.multaAtual)}</p><p className="font-semibold">Valor recebido: {moeda(impressao.total)}</p><p className="text-xs">Comprovante administrativo baseado no pagamento registrado no iCorretor.</p></div></div>}
  </section>;
}
