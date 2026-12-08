import { useCallback, useEffect, useState, type FormEvent } from "react";
import Icon from "./Icon";
import {
  alterarPagamento, buscarPlano, criarPlano, listarImoveis, listarPlanos,
  type DadosPlano, type Parcela, type Plano,
} from "../services/plano-parcelas-api";

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const painel = "rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6";
const campo = "mt-1 block w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground";
const botao = "rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-surface-muted disabled:opacity-50";
const primario = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50";
const situacoes = {
  aberta: ["Em aberto", "bg-warning-soft text-warning-strong"],
  vencida: ["Vencida", "bg-error-soft text-error-strong"],
  paga: ["Paga", "bg-success-soft text-success-strong"],
};

function mensagem(erro: unknown) {
  return erro instanceof Error ? erro.message : "Não foi possível concluir a operação.";
}

function useConsulta<T>(consulta: () => Promise<T>) {
  const [resultado, setResultado] = useState<T>();
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let ativo = true;
    setErro("");
    consulta().then((dados) => { if (ativo) setResultado(dados); })
      .catch((falha) => { if (ativo) setErro(mensagem(falha)); });
    return () => { ativo = false; };
  }, [consulta, tentativa]);
  return { resultado, setResultado, erro, repetir: () => setTentativa((n) => n + 1) };
}

function Falha({ texto, repetir }: { texto: string; repetir?: () => void }) {
  return <div role="alert" className="rounded-xl bg-error-soft p-3 text-sm text-error-strong">
    {texto} {repetir && <button type="button" className="underline" onClick={repetir}>Tentar novamente</button>}
  </div>;
}

function Formulario({ concluir, cancelar }: { concluir: (plano: Plano) => void; cancelar: () => void }) {
  const imoveis = useConsulta(listarImoveis);
  const [total, setTotal] = useState("");
  const [mensal, setMensal] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const totalCentavos = Math.round(Number(total) * 100);
  const mensalCentavos = Math.round(Number(mensal) * 100);
  const quantidade = Math.ceil(totalCentavos / mensalCentavos);
  const ultima = totalCentavos - (quantidade - 1) * mensalCentavos;

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = new FormData(evento.currentTarget);
    const dados: DadosPlano = {
      comprador: String(form.get("comprador")), imovelId: String(form.get("imovelId")),
      valorTotal: Number(total).toFixed(2), valorMensal: Number(mensal).toFixed(2),
      primeiroVencimento: String(form.get("primeiroVencimento")),
    };
    setSalvando(true);
    setErro("");
    try { concluir((await criarPlano(dados)).plano); }
    catch (falha) { setErro(mensagem(falha)); setSalvando(false); }
  }

  return <form onSubmit={salvar} className={painel}>
    <h2 className="mb-4 text-lg font-semibold">Novo plano</h2>
    <fieldset disabled={salvando} className="grid gap-4 text-sm sm:grid-cols-2">
      <label>Nome do comprador<input required maxLength={160} name="comprador" className={campo} /></label>
      <label>Imóvel<select required name="imovelId" className={campo} defaultValue="">
        <option value="" disabled>{!imoveis.resultado ? "Carregando imóveis…" : imoveis.resultado.imoveis.length ? "Selecione o imóvel" : "Nenhum imóvel cadastrado"}</option>
        {imoveis.resultado?.imoveis.map((i) => <option key={i.id} value={i.id}>
          {[i.titulo, i.logradouro, i.numero, i.cidade, i.estado].filter(Boolean).join(" · ")}
        </option>)}
      </select></label>
      <label>Valor total (R$)<input className={campo} required type="number" min="0.01" max="999999999999.99" step="0.01" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
      <label>Valor padrão mensal (R$)<input className={campo} required type="number" min="0.01" max="999999999999.99" step="0.01" value={mensal} onChange={(e) => setMensal(e.target.value)} /></label>
      <label>Vencimento da primeira parcela<input className={campo} required type="date" name="primeiroVencimento" max="9999-12-31" /></label>
    </fieldset>
    {totalCentavos > 0 && mensalCentavos > 0 && <p aria-live="polite" className="my-3 text-sm">
      {quantidade} parcela(s) · Última parcela de {moeda.format(ultima / 100)}
    </p>}
    {imoveis.erro && <Falha texto={imoveis.erro} repetir={imoveis.repetir} />}
    {erro && <Falha texto={erro} />}
    <div className="mt-4 flex gap-2">
      <button disabled={salvando || !imoveis.resultado?.imoveis.length} className={primario}>{salvando ? "Salvando…" : "Salvar plano"}</button>
      <button type="button" disabled={salvando} className={botao} onClick={cancelar}>Cancelar</button>
    </div>
  </form>;
}

function Detalhe({ plano }: { plano: Plano }) {
  const consultar = useCallback(() => buscarPlano(plano.id), [plano.id]);
  const detalhe = useConsulta(consultar);
  const [processando, setProcessando] = useState("");
  const [erro, setErro] = useState("");

  async function atualizar(atual: Parcela) {
    setErro("");
    setProcessando(atual.id);
    try {
      const { parcela } = await alterarPagamento(plano.id, atual.id, !atual.paga);
      detalhe.setResultado((anterior) => anterior && ({
        plano: { ...anterior.plano, parcelas: anterior.plano.parcelas.map((p) => p.id === parcela.id ? parcela : p) },
      }));
    } catch (falha) { setErro(mensagem(falha)); }
    finally { setProcessando(""); }
  }

  return <section className={painel} aria-label="Parcelas do plano">
    <h2 className="text-lg font-semibold">{plano.comprador} · {plano.tituloImovel}</h2>
    <p className="mb-4 text-sm text-muted-foreground">{plano.enderecoImovel}</p>
    {detalhe.erro && <Falha texto={detalhe.erro} repetir={detalhe.repetir} />}
    {erro && <Falha texto={erro} />}
    {!detalhe.resultado && !detalhe.erro && <p>Carregando parcelas…</p>}
    {detalhe.resultado && <table className="block w-full text-left text-sm sm:table">
      <thead className="sr-only text-muted-foreground sm:not-sr-only sm:table-header-group"><tr>
        {["Parcela", "Vencimento", "Valor", "Situação", "Ação"].map((titulo) => <th key={titulo} scope="col" className="py-2">{titulo}</th>)}
      </tr></thead>
      <tbody className="block sm:table-row-group">{detalhe.resultado.plano.parcelas.map((p) => <tr key={p.id} className="grid grid-cols-2 items-center gap-2 border-t border-border py-3 sm:table-row">
        <th scope="row" className="sm:py-3"><span className="sm:hidden">Parcela </span>{p.numero}</th>
        <td>{p.vencimento.split("-").reverse().join("/")}</td>
        <td>{moeda.format(Number(p.valor))}</td>
        <td><span className={`rounded-full px-2 py-1 text-xs font-semibold ${situacoes[p.status][1]}`}>{situacoes[p.status][0]}</span></td>
        <td className="col-span-2"><button className={botao} disabled={Boolean(processando)} onClick={() => void atualizar(p)}>
          {processando === p.id ? "Salvando…" : p.paga ? "Reabrir" : "Marcar como paga"}
        </button></td>
      </tr>)}</tbody>
    </table>}
  </section>;
}

export default function ControleParcelasPage() {
  const lista = useConsulta(listarPlanos);
  const [novo, setNovo] = useState(false);
  const [selecionado, selecionar] = useState<Plano>();
  function concluir(plano: Plano) {
    lista.setResultado((anterior) => ({ planos: [plano, ...(anterior?.planos ?? [])] }));
    selecionar(plano);
    setNovo(false);
  }

  return <section className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">Controle de parcelas</h1>
      {!novo && <button disabled={!lista.resultado} className={primario} onClick={() => setNovo(true)}><Icon name="plus" />Novo plano</button>}
    </header>
    {novo && <Formulario concluir={concluir} cancelar={() => setNovo(false)} />}
    <section className={painel}>
      <h2 className="mb-3 text-lg font-semibold">Planos cadastrados</h2>
      {lista.erro && <Falha texto={lista.erro} repetir={lista.repetir} />}
      {!lista.resultado && !lista.erro && <p>Carregando planos…</p>}
      {lista.resultado?.planos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum plano cadastrado.</p>}
      <div className="divide-y divide-border">{lista.resultado?.planos.map((p) => <button key={p.id} aria-pressed={selecionado?.id === p.id}
        onClick={() => selecionar(p)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-left text-sm hover:bg-surface-muted aria-pressed:bg-surface-muted">
        <span><strong className="block">{p.comprador}</strong>{p.tituloImovel}</span><span>{moeda.format(Number(p.valorTotal))}</span>
      </button>)}</div>
    </section>
    {selecionado && <Detalhe key={selecionado.id} plano={selecionado} />}
  </section>;
}
