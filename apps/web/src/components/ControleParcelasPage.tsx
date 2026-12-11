import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Icon from "./Icon";
import type { DestinoNotificacao } from "../services/notificacoes-api";
import { buscarDadosImobiliariaApi } from "../services/configuracao-api";
import RelatorioParcelas, { Folha, enderecoPlano, formatarCpf, rotuloEndereco, rotulos } from "./RelatorioParcelas";
import {
  alterarPagamento, buscarPlano, criarPlano, excluirPlano, listarPlanos,
  type DadosPlano, type Parcela, type Plano, type ResumoPlano,
} from "../services/plano-parcelas-api";
import { MaskedInput } from "./MaskedInput";
import {
  centsToDecimal,
  decimalToCents,
  formatCurrency,
  isCurrencyWithinPrecision,
  normalizeCpf,
  normalizeCurrency,
} from "../utils/formatters";

const painel = "rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6";
const campo = "mt-1 block w-full rounded-lg border border-border bg-surface px-3 py-2 text-foreground";
const botao = "rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-surface-muted disabled:opacity-50";
const primario = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50";
const situacoes = {
  aberta: "bg-warning-soft text-warning-strong",
  vencida: "bg-error-soft text-error-strong",
  paga: "bg-success-soft text-success-strong",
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

  const [cadastro, setCadastro] = useState({
    comprador: "", cpf: "", rua: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "",
    primeiroVencimento: "", expressao: "nota promissória",
  });
  const empresa = useConsulta(buscarDadosImobiliariaApi);
  const [nomeEmpresa, setNomeEmpresa] = useState<string>();
  const imobiliaria = nomeEmpresa ?? empresa.resultado?.nome ?? "";
  const [extensos, setExtensos] = useState<Record<string, string>>({});

  function vincular(chave: keyof typeof cadastro) {
    return {
      name: chave, value: cadastro[chave],
      onChange: (evento: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const valor = evento.target.value;
        setCadastro((atual) => ({ ...atual, [chave]: valor }));
      },
    };
  }
  const [total, setTotal] = useState("");
  const [mensal, setMensal] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const totalCentavos = decimalToCents(total) ?? 0n;
  const mensalCentavos = decimalToCents(mensal) ?? 0n;
  const quantidade =
    totalCentavos > 0n && mensalCentavos > 0n
      ? (totalCentavos + mensalCentavos - 1n) / mensalCentavos
      : 0n;
  const ultima =
    quantidade > 0n
      ? totalCentavos - (quantidade - 1n) * mensalCentavos
      : 0n;

  const primeira =
    totalCentavos < mensalCentavos ? totalCentavos : mensalCentavos;
  const temSaldoFinal = quantidade > 1n && ultima !== primeira;
  const endereco = [cadastro.rua, cadastro.numero, cadastro.complemento, cadastro.bairro, cadastro.cidade, cadastro.uf]
    .filter(Boolean).join(", ");

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const { expressao, cpf, ...identificacao } = cadastro;
    const valorTotal = normalizeCurrency(total);
    const valorMensal = normalizeCurrency(mensal);
    if (
      !valorTotal ||
      !valorMensal ||
      valorTotal === null ||
      valorMensal === null ||
      totalCentavos <= 0n ||
      mensalCentavos <= 0n ||
      !isCurrencyWithinPrecision(total) ||
      !isCurrencyWithinPrecision(mensal)
    ) {
      setErro("Informe valores válidos, positivos e com até 12 dígitos inteiros.");
      return;
    }
    const dados: DadosPlano = {
      ...identificacao, cpf: normalizeCpf(cpf), valorTotal, valorMensal,
      impressao: {
        titulo: expressao, expressao, imobiliaria,
        valorExtenso: extensos[primeira.toString()] ?? "",
        ...(temSaldoFinal && { ultimoValorExtenso: extensos[ultima.toString()] }),
      },
    };
    setSalvando(true);
    setErro("");
    try { concluir((await criarPlano(dados)).plano); }
    catch (falha) { setErro(mensagem(falha)); setSalvando(false); }
  }

  return <form onSubmit={salvar} className={painel}>
    <h2 className="mb-4 text-lg font-semibold">Novo plano</h2>
    <fieldset disabled={salvando} className="grid gap-4 text-sm sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Comprador</legend>
      <label>Nome do comprador<input required maxLength={160} {...vincular("comprador")} className={campo} /></label>
      <label>CPF<MaskedInput required kind="cpf" maxLength={14} value={cadastro.cpf}
        onValueChange={(cpf) => setCadastro((atual) => ({ ...atual, cpf }))}
        placeholder="000.000.000-00" className={campo} /></label>
    </fieldset>
    <fieldset disabled={salvando} className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Endereço</legend>
      <label>Rua<input required maxLength={180} {...vincular("rua")} className={campo} /></label>
      <label>Número<input required maxLength={20} {...vincular("numero")} className={campo} /></label>
      <label>Complemento (opcional)<input maxLength={100} {...vincular("complemento")} className={campo} /></label>
      <label>Bairro<input required maxLength={100} {...vincular("bairro")} className={campo} /></label>
      <label>Cidade<input required maxLength={100} {...vincular("cidade")} className={campo} /></label>
      <label>UF<select required {...vincular("uf")} className={campo}>
        <option value="" disabled>Selecione</option>
        {"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ").map((uf) => <option key={uf}>{uf}</option>)}
      </select></label>
    </fieldset>
    <fieldset disabled={salvando} className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Condições do plano</legend>
      <label>Valor total (R$)<MaskedInput className={campo} required kind="currency" min="0.01" max="999999999999.99" step="0.01" value={total} onValueChange={setTotal} /></label>
      <label>Valor padrão mensal (R$)<MaskedInput className={campo} required kind="currency" min="0.01" max="999999999999.99" step="0.01" value={mensal} onValueChange={setMensal} /></label>
      <label>Vencimento da primeira parcela<input className={campo} required type="date" {...vincular("primeiroVencimento")} max="9999-12-31" /></label>
    </fieldset>
    {totalCentavos > 0n && mensalCentavos > 0n && <p aria-live="polite" className="my-3 text-sm">
      {quantidade.toString()} parcela(s) · Última parcela de {formatCurrency(centsToDecimal(ultima))}
    </p>}
    <fieldset disabled={salvando} className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Dados do PDF</legend>
      <label>Imobiliária<input required maxLength={180} name="imobiliaria" value={imobiliaria}
        onChange={(e) => setNomeEmpresa(e.target.value)} className={campo} /></label>
      <label>Expressão no documento<input required maxLength={120} {...vincular("expressao")} className={campo} /></label>
      {empresa.erro && <p role="status">Preencha o nome da imobiliária manualmente ou <button type="button"
        className="underline" onClick={empresa.repetir}>tente carregar novamente</button>.</p>}
      {primeira > 0n && [primeira, ...(temSaldoFinal ? [ultima] : [])].map((centavos, indice) =>
        <label key={centavos.toString()}>{indice ? "Última parcela por extenso" : "Valor por extenso"} ({formatCurrency(centsToDecimal(centavos))})
          <input required maxLength={300} className={campo} name={indice ? "ultimoValorExtenso" : "valorExtenso"}
            value={extensos[centavos.toString()] ?? ""} onChange={(e) => setExtensos({ ...extensos, [centavos.toString()]: e.target.value })} />
        </label>)}
    </fieldset>
    <div className="mt-5 max-w-2xl">
      <p className="mb-2 text-sm text-muted-foreground">Prévia da primeira parcela · Edite o título na folha.</p>
      <Folha campos={{
        ...cadastro, titulo: cadastro.expressao, imobiliaria, endereco, numero: 1, valor: centsToDecimal(primeira),
        valorExtenso: extensos[primeira.toString()] ?? "", vencimento: cadastro.primeiroVencimento, nomeArquivoPdf: "Parcela 01",
      }} editarTitulo={(titulo) => setCadastro({ ...cadastro, expressao: titulo })} bloqueado={salvando} />
    </div>
    {erro && <Falha texto={erro} />}
    <div className="mt-4 flex gap-2">
      <button disabled={salvando} className={primario}>{salvando ? "Salvando…" : "Salvar plano"}</button>
      <button type="button" disabled={salvando} className={botao} onClick={cancelar}>Cancelar</button>
    </div>
  </form>;
}

function Detalhe({ plano, aoExcluir, parcelaFoco }: { plano: ResumoPlano; aoExcluir: (id: string) => void; parcelaFoco?: string }) {
  const consultar = useCallback(() => buscarPlano(plano.id), [plano.id]);
  const detalhe = useConsulta(consultar);
  const [processando, setProcessando] = useState("");
  const [erro, setErro] = useState("");

  const [parcelaEmPrevia, setParcelaEmPrevia] = useState<Parcela>();
  const dados = detalhe.resultado?.plano;
  useEffect(()=>{if(dados&&parcelaFoco)document.getElementById("parcela-"+parcelaFoco)?.scrollIntoView({block:"center"});},[dados,parcelaFoco]);

  async function excluir() {
    if (!dados || !window.confirm(`Excluir o plano de ${plano.comprador} e todas as suas ${dados.parcelas.length} parcelas? Esta ação é permanente.`)) return;
    setProcessando("excluir");
    setErro("");
    try {
      await excluirPlano(plano.id);
      aoExcluir(plano.id);
    } catch (falha) { setErro(mensagem(falha)); setProcessando(""); }
  }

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
    <h2 className="text-lg font-semibold">{plano.comprador}</h2>
    {dados && <>
      <p className="mt-1 text-sm">CPF · {formatarCpf(dados.cpf)}</p>
      <p className="text-sm text-muted-foreground">{rotuloEndereco(dados)} · {enderecoPlano(dados)}</p>
      <div className="my-5 flex flex-wrap items-end gap-2">
        <button className={botao + " text-error-strong"} disabled={Boolean(processando)}
          onClick={() => void excluir()}>Excluir plano</button>
      </div>
    </>}
    {parcelaEmPrevia && <RelatorioParcelas planoId={plano.id} parcela={parcelaEmPrevia} fechar={() => setParcelaEmPrevia(undefined)} />}
    {detalhe.erro && <Falha texto={detalhe.erro} repetir={detalhe.repetir} />}
    {erro && <Falha texto={erro} />}
    {!detalhe.resultado && !detalhe.erro && <p>Carregando parcelas…</p>}
    {detalhe.resultado && <table className="block w-full text-left text-sm sm:table">
      <thead className="sr-only text-muted-foreground sm:not-sr-only sm:table-header-group"><tr>
        {["Parcela", "Vencimento", "Valor", "Situação", "Ação"].map((titulo) => <th key={titulo} scope="col" className="py-2">{titulo}</th>)}
      </tr></thead>
      <tbody className="block sm:table-row-group">{detalhe.resultado.plano.parcelas.map((p) => <tr key={p.id} id={"parcela-"+p.id} className={"grid grid-cols-2 items-center gap-2 border-t border-border py-3 sm:table-row "+(p.id===parcelaFoco?"bg-warning-soft":"")}>
        <th scope="row" className="sm:py-3"><span className="sm:hidden">Parcela </span>{p.numero}</th>
        <td>{p.vencimento.split("-").reverse().join("/")}</td>
        <td>{formatCurrency(p.valor)}</td>
        <td><span className={`rounded-full px-2 py-1 text-xs font-semibold ${situacoes[p.status]}`}>{rotulos[p.status]}</span></td>
        <td className="col-span-2"><button className={botao} disabled={Boolean(processando)} onClick={() => void atualizar(p)}>
          {processando === p.id ? "Salvando…" : p.paga ? "Reabrir" : "Marcar como paga"}
        </button> <button className={botao} disabled={Boolean(processando)} onClick={() => setParcelaEmPrevia(p)}>
          Imprimir / salvar PDF<span className="sr-only"> da parcela {p.numero}</span>
        </button></td>
      </tr>)}</tbody>
    </table>}
  </section>;
}

export default function ControleParcelasPage({destino}: {destino?: DestinoNotificacao} = {}) {
  const lista = useConsulta(listarPlanos);
  const [novo, setNovo] = useState(false);
  const [selecionado, selecionar] = useState<ResumoPlano>();
  const [abrirDestino,setAbrirDestino]=useState(!!destino);
  useEffect(()=>{if(abrirDestino&&lista.resultado){selecionar(lista.resultado.planos.find(p=>p.id===destino?.referencia));setAbrirDestino(false);}},[abrirDestino,lista.resultado,destino]);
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
        <span><strong className="block">{p.comprador}</strong>{p.tituloImovel || [p.cidade, p.uf].filter(Boolean).join(" / ")}</span><span>{formatCurrency(p.valorTotal)}</span>
      </button>)}</div>
    </section>
    {selecionado && <Detalhe key={selecionado.id} plano={selecionado} parcelaFoco={destino?.id} aoExcluir={(id) => {
      lista.setResultado((anterior) => anterior && ({ planos: anterior.planos.filter((p) => p.id !== id) }));
      selecionar((atual) => atual?.id === id ? undefined : atual);
    }} />}
  </section>;
}
