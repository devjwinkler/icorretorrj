import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { buscarImpressao, salvarImpressao, type CamposImpressao, type ImpressaoParcela, type Parcela, type Plano } from "../services/plano-parcelas-api";
import { MaskedInput } from "./MaskedInput";
import {
  formatCpf,
  formatCurrency,
  normalizeCpf,
  normalizeCurrency,
} from "../utils/formatters";
import "./relatorio-parcelas.css";

export const rotulos = { aberta: "Em aberto", vencida: "Vencida", paga: "Paga" };

export function formatarCpf(cpf: string | null) {
  return cpf ? formatCpf(cpf) : "Não informado";
}

export function enderecoPlano(plano: Plano) {
  if (!plano.rua) return plano.enderecoImovel || "Não informado";
  return [plano.rua, plano.numero, plano.complemento, plano.bairro,
    [plano.cidade, plano.uf].filter(Boolean).join(" / ")].filter(Boolean).join(", ");
}

export function rotuloEndereco(plano: Plano) {
  return !plano.rua && plano.enderecoImovel ? "Endereço do imóvel no cadastro original" : "Endereço";
}

const mesLongo = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

export function Folha({ campos, editarTitulo, bloqueado, formId }: {
  campos: CamposImpressao; editarTitulo?: (titulo: string) => void; bloqueado?: boolean; formId?: string;
}) {
  const dia = new Date(campos.vencimento + "T12:00:00Z");
  const valida = Number.isFinite(dia.getTime());
  const numeroDia = valida ? dia.getUTCDate() : "—";
  const mes = valida ? mesLongo.format(dia) : "—";
  const ano = valida ? dia.getUTCFullYear() : "—";
  const data = `${numeroDia} de ${mes} de ${ano}`;
  const imobiliaria = campos.imobiliaria || "NOME DA IMOBILIARIA";
  return <div className="papel-parcela"><article className="folha-parcela">
    <h1>{editarTitulo ? <input form={formId} aria-label="Título dentro do PDF" required maxLength={120}
      value={campos.expressao} disabled={bloqueado} onChange={(e) => editarTitulo(e.target.value)} /> : campos.expressao}</h1>
    <p>Aos dias {numeroDia} do mês de <em>{mes}</em> de <em>{ano}</em>, paguei por esta <em>{campos.titulo}</em> a quantia de <em>{formatCurrency(campos.valor)}</em> ({campos.valorExtenso || "VALOR POR EXTENSO"}) à <em>{imobiliaria}</em>.</p>
    <p>Nome do Emitente: <em>{campos.comprador}</em>, inscrita no CPF nº <em>{formatarCpf(campos.cpf)}</em></p>
    <p className="linha-nome">{campos.comprador}</p>
    <p>Esta {campos.expressao} destina-se a parcela <em>{campos.numero || "—"}º</em> do imóvel situado à <em>{campos.endereco || "Endereço não informado"}</em>.</p>
    <p className="data-parcela">{numeroDia} DE {mes.toLocaleUpperCase("pt-BR")} de {ano}</p>
    <p className="local-parcela">{[campos.cidade, data].filter(Boolean).join(", ")}</p>
    <footer className="linha-nome">{imobiliaria}</footer>
  </article></div>;
}

export default function RelatorioParcelas({ planoId, parcela, fechar }: {
  planoId: string; parcela: Parcela; fechar: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [dados, setDados] = useState<ImpressaoParcela>();
  const [editado, setEditado] = useState(false);
  const [imprimir, setImprimir] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    const modal = dialogo.current!;
    modal.showModal();
    let ativo = true;
    buscarImpressao(planoId, parcela.id)
      .then((resultado) => {
        if (!ativo) return;
        const expressao = resultado.campos.expressao || resultado.campos.titulo;
        setDados({ ...resultado, campos: { ...resultado.campos, expressao } });
      })
      .catch((falha: Error) => { if (ativo) setErro(falha.message); });
    return () => { ativo = false; modal.close(); };
  }, [planoId, parcela.id]);

  useLayoutEffect(() => {
    if (!imprimir || !dados) return;
    const anterior = document.title;
    document.title = `Parcela ${String(dados.campos.numero).padStart(2, "0")}`;
    const terminar = () => setImprimir(false);
    window.addEventListener("afterprint", terminar);
    const quadro = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("afterprint", terminar);
      document.title = anterior;
    };
  }, [imprimir, dados]);

  function alterar<K extends keyof CamposImpressao>(campo: K, valor: CamposImpressao[K]) {
    setDados((anterior) => anterior && ({ ...anterior, campos: { ...anterior.campos, [campo]: valor, ...(campo === "expressao" && { titulo: String(valor) }) } }));
    setEditado(true);
    setAviso("");
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!dados || salvando) return;
    const acao = (evento.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (!editado && acao?.value === "imprimir") {
      setImprimir(true);
      return;
    }
    const valor = normalizeCurrency(dados.campos.valor);
    if (!valor || valor === null) {
      setErro("Informe um valor válido para a parcela.");
      return;
    }
    setSalvando(true);
    setErro("");
    try {
      const salvo = await salvarImpressao(planoId, parcela.id, {
        ...dados.campos,
        cpf: normalizeCpf(dados.campos.cpf),
        valor,
      });
      setDados(salvo);
      setEditado(false);
      setAviso("Ajustes salvos para esta parcela.");
      if (acao?.value === "imprimir") setImprimir(true);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar os ajustes.");
    } finally { setSalvando(false); }
  }

  return <>
    <dialog ref={dialogo} className="previa-parcela" aria-labelledby="titulo-previa"
      onCancel={(evento) => { evento.preventDefault(); if (!salvando) fechar(); }}>
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id="titulo-previa" className="text-xl font-semibold">Prévia da parcela {parcela.numero}</h2>
        <button type="button" disabled={salvando} onClick={fechar} className="rounded-lg border border-border px-3 py-2">Fechar</button>
      </header>
      {erro && <p role="alert" className="mb-3 text-error-strong">{erro}</p>}
      {!dados && !erro && <p>Carregando parcela…</p>}
      {dados && <div className="grade-previa">
        <form id="ajustes-parcela" onSubmit={salvar}>
          <fieldset disabled={salvando} className="grid gap-3">
            {([
              ["expressao", "Expressão no documento", 120], ["valorExtenso", "Valor por extenso", 300],
              ["imobiliaria", "Imobiliária", 180], ["comprador", "Comprador", 160],
              ["cpf", "CPF", 14], ["endereco", "Endereço", 650], ["cidade", "Cidade", 100],
            ] as const).map(([chave, rotulo, limite]) => <label key={chave}>{rotulo}
              {chave === "cpf" ? (
                <MaskedInput kind="cpf" value={dados.campos.cpf} maxLength={limite}
                  onValueChange={(value) => alterar("cpf", normalizeCpf(value))} />
              ) : (
                <input value={dados.campos[chave]} maxLength={limite}
                  required={chave === "comprador"}
                  onChange={(e) => alterar(chave, e.target.value)} />
              )}
            </label>)}
            <label>Número da parcela<input type="number" min="1" max="999999" required
              value={dados.campos.numero || ""} onChange={(e) => alterar("numero", Number(e.target.value))} /></label>
            <label>Valor da parcela (R$)<MaskedInput kind="currency" required min="0.01" max="999999999999.99" step="0.01"
              value={dados.campos.valor} onValueChange={(value) => alterar("valor", value)} /></label>
            <label>Vencimento<input type="date" required max="9999-12-31" value={dados.campos.vencimento}
              onChange={(e) => alterar("vencimento", e.target.value)} /></label>
            <div className="flex flex-wrap gap-2">
              <button className="rounded-lg border border-border px-3 py-2" value="salvar" disabled={!editado}>Salvar ajustes</button>
              <button className="rounded-lg bg-primary px-3 py-2 text-on-primary" value="imprimir">Imprimir / salvar PDF</button>
            </div>
          </fieldset>
          {aviso && <p role="status">{aviso}</p>}
        </form>
        <Folha formId="ajustes-parcela" campos={dados.campos} editarTitulo={(titulo) => alterar("expressao", titulo)} bloqueado={salvando} />
      </div>}
    </dialog>
    {imprimir && dados && createPortal(<div className="impressao-parcela"><Folha {...dados} /></div>, document.body)}
  </>;
}
