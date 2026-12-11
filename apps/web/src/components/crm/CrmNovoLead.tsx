import { useEffect, useRef, useState, type FormEvent } from "react";
import { CrmApiError, crmRequest, type Cliente, type Lead } from "../../services/crm-api";
import type { CorretorApi } from "../../services/corretores-api";
import { listarImoveisApi, type ImovelListagemApi } from "../../services/imovel-api";
import { formatCpf, formatPhone, normalizeMaskedValue } from "../../utils/formatters";
import { MaskedInput } from "../MaskedInput";

const field = "min-h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const button = "rounded-lg border border-border px-3 py-2 text-sm font-medium disabled:opacity-50";
const primary = button + " bg-primary text-on-primary";
const label = "block space-y-1 text-sm font-medium";
const limite = 20;
const mensagem = (e: unknown) => e instanceof Error ? e.message : "Não foi possível concluir a operação.";

type Lista<T> = { itens: T[]; total: number };
type Busca = { texto: string; pagina: number };

async function buscarClientes({ texto, pagina }: Busca): Promise<Lista<Cliente>> {
  const busca = /^[+\d\s().-]+$/.test(texto) ? texto.replace(/\D/g, "") : texto.trim();
  const params = new URLSearchParams({ busca, pagina: String(pagina), limite: String(limite) });
  const r = await crmRequest<{ clientes: Cliente[]; paginacao: { total: number } }>("/clientes?" + params);
  return { itens: r.clientes, total: r.paginacao.total };
}

async function buscarImoveis({ texto, pagina }: Busca): Promise<Lista<ImovelListagemApi>> {
  const r = await listarImoveisApi({ pagina, limite, titulo: texto.trim() || undefined });
  return { itens: r.imoveis, total: r.paginacao.total };
}

function useBusca<T>(buscar: (filtro: Busca) => Promise<Lista<T>>, ativo = true) {
  const [filtro, setFiltro] = useState<Busca>({ texto: "", pagina: 1 });
  const [lista, setLista] = useState<Lista<T>>({ itens: [], total: 0 });
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  useEffect(() => {
    if (!ativo) return;
    let vigente = true;
    setCarregando(true);
    setErro("");
    const timer = window.setTimeout(() => {
      void buscar(filtro).then(r => {
        if (vigente) setLista(r);
      }).catch(e => {
        if (vigente) { setLista({ itens: [], total: 0 }); setErro(mensagem(e)); }
      }).finally(() => { if (vigente) setCarregando(false); });
    }, 250);
    return () => { vigente = false; window.clearTimeout(timer); };
  }, [buscar, filtro, ativo]);
  return { filtro, setFiltro, lista, erro, carregando };
}

function Paginacao({ pagina, total, carregando, mudar }: {
  pagina: number; total: number; carregando: boolean; mudar: (pagina: number) => void;
}) {
  return <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
    <button type="button" className={button} disabled={carregando || pagina === 1} onClick={() => mudar(pagina - 1)}>Anterior</button>
    <span>{carregando ? "Carregando…" : `Página ${pagina} · ${total} registros`}</span>
    <button type="button" className={button} disabled={carregando || pagina * limite >= total} onClick={() => mudar(pagina + 1)}>Próxima</button>
  </div>;
}

export default function CrmNovoLead({ corretores, cancelar, salvo, corretorId }: {
  corretorId?:string; corretores: CorretorApi[]; cancelar: () => void; salvo: (lead: Lead) => void;
}) {
  const [modo, setModo] = useState<"novo" | "existente">("novo");
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [responsavel, setResponsavel] = useState(corretorId??"");
  const [origem, setOrigem] = useState("WHATSAPP");
  const [finalidade, setFinalidade] = useState("");
  const [imovel, setImovel] = useState<ImovelListagemApi | null>(null);
  const [orcamento, setOrcamento] = useState("");
  const [bairros, setBairros] = useState("");
  const [observacao, setObservacao] = useState("");
  const [duplicados, setDuplicados] = useState<Cliente[]>([]);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const enviando = useRef(false);
  const clientes = useBusca(buscarClientes, modo === "existente");
  const imoveis = useBusca(buscarImoveis);
  const opcoesClientes = cliente && !clientes.lista.itens.some(c => c.id === cliente.id)
    ? [cliente, ...clientes.lista.itens] : clientes.lista.itens;
  const opcoesImoveis = imovel && !imoveis.lista.itens.some(i => i.id === imovel.id)
    ? [imovel, ...imoveis.lista.itens] : imoveis.lista.itens;

  function reutilizar(c: Cliente) {
    setCliente(c);
    setModo("existente");
    setDuplicados([]);
    setErro("");
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (enviando.current) return;
    setErro("");
    setDuplicados([]);
    const telefone = normalizeMaskedValue("phone", whatsapp);
    const documento = normalizeMaskedValue("cpf", cpf);
    const valor = normalizeMaskedValue("currency", orcamento);
    if (modo === "novo" && (!nome.trim() || !telefone || (cpf && (!documento || documento.length !== 11)))) {
      setErro("Confira o nome, WhatsApp e CPF do cliente.");
      return;
    }
    if (modo === "existente" && !cliente) {
      setErro("Selecione um cliente existente.");
      return;
    }
    if (orcamento && valor === null) { setErro("Informe um orçamento válido."); return; }
    enviando.current = true;
    setBusy(true);
    try {
      const { lead } = await crmRequest<{ lead: Lead }>("/leads", "POST", {
        ...(modo === "novo" ? { cliente: { nome: nome.trim(), whatsapp: telefone, cpf: documento || null, email: email.trim() || null } } : { clienteId: cliente!.id }),
        responsavelId: responsavel || null,
        origem,
        finalidadeImovel: imovel?.finalidade || finalidade || null,
        imovelId: imovel?.id || null,
        orcamento: valor || null,
        bairrosInteresse: bairros.trim() || null,
        ...(observacao.trim() ? { observacao: observacao.trim() } : {}),
      });
      salvo(lead);
    } catch (e) {
      setErro(mensagem(e));
      if (e instanceof CrmApiError) setDuplicados(e.candidatos);
    } finally {
      enviando.current = false;
      setBusy(false);
    }
  }

  return <section className="rounded-xl border border-border bg-surface p-4 sm:p-6">
    <h2 className="text-lg font-semibold">Nova oportunidade</h2>
    <p className="mb-5 text-sm text-muted-foreground">Preencha os dados do cliente e do atendimento para salvar tudo de uma vez.</p>
    <form onSubmit={salvar}>
      <fieldset disabled={busy} className="min-w-0 space-y-6">
        <section className="space-y-3">
          <h3 className="font-semibold">Dados do cliente</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de cadastro">
            <button type="button" aria-pressed={modo === "novo"} className={modo === "novo" ? primary : button} onClick={() => { setModo("novo"); setErro(""); setDuplicados([]); }}>Novo cliente</button>
            <button type="button" aria-pressed={modo === "existente"} className={modo === "existente" ? primary : button} onClick={() => { setModo("existente"); setErro(""); setDuplicados([]); }}>Cliente existente</button>
          </div>
          {modo === "novo" ? <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Nome completo *<input className={field} required maxLength={160} value={nome} onChange={e => setNome(e.target.value)} /></label>
            <label className={label}>WhatsApp *<MaskedInput className={field} required kind="phone" placeholder="+55 (21) 99999-9999" value={whatsapp} onValueChange={setWhatsapp} /></label>
            <label className={label}>CPF (opcional)<MaskedInput className={field} kind="cpf" value={cpf} onValueChange={setCpf} /></label>
            <label className={label}>E-mail (opcional)<input className={field} type="email" maxLength={255} value={email} onChange={e => setEmail(e.target.value)} /></label>
          </div> : <div className="space-y-2">
            <label className={label}>Buscar cliente por nome, telefone ou CPF<input className={field} maxLength={160} value={clientes.filtro.texto} onChange={e => clientes.setFiltro({ texto: e.target.value, pagina: 1 })} /></label>
            <label className={label}>Cliente *<select className={field} required value={cliente?.id ?? ""} onChange={e => setCliente(opcoesClientes.find(c => c.id === e.target.value) ?? null)}>
              <option value="">Selecione um cliente</option>
              {opcoesClientes.map(c => <option key={c.id} value={c.id}>{c.nome} · {formatPhone("+" + c.whatsapp)}</option>)}
            </select></label>
            <Paginacao pagina={clientes.filtro.pagina} total={clientes.lista.total} carregando={clientes.carregando} mudar={pagina => clientes.setFiltro(f => ({ ...f, pagina }))} />
            {clientes.erro && <p role="alert" className="text-sm text-red-700">{clientes.erro}</p>}
          </div>}
          {duplicados.length > 0 && <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <p className="font-medium text-sm">Já existe cadastro com este WhatsApp ou CPF. Confirme qual deseja reutilizar:</p>
            {duplicados.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-2">
              <div className="text-sm"><strong>{c.nome}</strong><p>{formatPhone("+" + c.whatsapp)}{c.cpf ? " · " + formatCpf(c.cpf) : ""}</p></div>
              <button type="button" className={button} onClick={() => reutilizar(c)}>Usar este cliente</button>
            </div>)}
            <p className="text-xs">Nenhum registro foi criado. Depois de selecionar o cliente, clique em Salvar.</p>
          </div>}
        </section>
        <section className="space-y-3 border-t border-border pt-5">
          <h3 className="font-semibold">Dados da oportunidade</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Responsável<select disabled={!!corretorId} className={field} value={corretorId??responsavel} onChange={e => setResponsavel(e.target.value)}><option value="">Sem responsável</option>{corretores.filter(c => c.ativo || c.id===corretorId).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
            <label className={label}>Origem<select className={field} value={origem} onChange={e => setOrigem(e.target.value)}><option value="WHATSAPP">WhatsApp</option><option value="INDICACAO">Indicação</option><option value="PRESENCIAL">Presencial</option><option value="OUTROS">Outros</option></select></label>
            <label className={label}>Finalidade<select className={field} disabled={!!imovel} value={imovel?.finalidade ?? finalidade} onChange={e => setFinalidade(e.target.value)}><option value="">Não definida</option><option value="VENDA">Venda</option><option value="ALUGUEL">Aluguel</option></select></label>
            <label className={label}>Orçamento<MaskedInput className={field} kind="currency" placeholder="R$ 0,00" value={orcamento} onValueChange={setOrcamento} /></label>
            <label className={label + " sm:col-span-2"}>Bairros de interesse<input className={field} maxLength={500} placeholder="Ex.: Centro, Vila Isabel, Tijuca" value={bairros} onChange={e => setBairros(e.target.value)} /></label>
            <div className="space-y-2 sm:col-span-2">
              <label className={label}>Buscar imóvel por título (opcional)<input className={field} maxLength={180} value={imoveis.filtro.texto} onChange={e => imoveis.setFiltro({ texto: e.target.value, pagina: 1 })} /></label>
              <label className={label}>Imóvel de interesse<select className={field} value={imovel?.id ?? ""} onChange={e => setImovel(opcoesImoveis.find(i => i.id === e.target.value) ?? null)}>
                <option value="">Sem imóvel específico</option>
                {opcoesImoveis.map(i => <option key={i.id} value={i.id}>{i.titulo} · {i.bairro || i.cidade} · {i.finalidade === "VENDA" ? "Venda" : "Aluguel"}</option>)}
              </select></label>
              <Paginacao pagina={imoveis.filtro.pagina} total={imoveis.lista.total} carregando={imoveis.carregando} mudar={pagina => imoveis.setFiltro(f => ({ ...f, pagina }))} />
              {imoveis.erro && <p role="alert" className="text-sm text-red-700">{imoveis.erro}</p>}
            </div>
            <label className={label + " sm:col-span-2"}>Observações (opcional)<textarea className={field} rows={3} maxLength={2000} value={observacao} onChange={e => setObservacao(e.target.value)} /></label>
          </div>
        </section>
        {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <button type="button" className={button} onClick={cancelar}>Cancelar</button>
          <button type="submit" className={primary}>{busy ? "Salvando…" : "Salvar"}</button>
        </div>
      </fieldset>
    </form>
  </section>;
}
