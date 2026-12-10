import { useEffect, useState, type FormEvent } from "react";
import { listarCorretoresApi, salvarCorretorApi, type CorretorApi } from "../services/corretores-api";
import { MaskedInput } from "./MaskedInput";
import { formatPhone, normalizePhone } from "../utils/formatters";

const inputClass = "h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-4 focus:ring-primary/15";

export default function BrokersSettingsPage() {
  const [corretores, setCorretores] = useState<CorretorApi[]>([]);
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [editing, setEditing] = useState<CorretorApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    try { setCorretores(await listarCorretoresApi()); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível carregar os corretores."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setSuccess(""); setSaving(true);
    try {
      await salvarCorretorApi({ nome: nome.trim(), whatsapp: normalizePhone(whatsapp) }, editing?.id, editing?.ativo ?? true);
      setNome(""); setWhatsapp(""); setEditing(null); setSuccess("Corretor salvo."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar o corretor."); }
    finally { setSaving(false); }
  }

  function edit(corretor: CorretorApi) { setEditing(corretor); setNome(corretor.nome); setWhatsapp(corretor.whatsapp); setSuccess(""); }

  async function toggle(corretor: CorretorApi) {
    setError(""); setSuccess("");
    try { await salvarCorretorApi({ nome: corretor.nome, whatsapp: corretor.whatsapp }, corretor.id, !corretor.ativo); setSuccess(`${corretor.nome} ${corretor.ativo ? "desativado" : "ativado"}.`); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o corretor."); }
  }

  return <section className="space-y-6">
    <div><h1 className="text-xl font-semibold text-foreground">Corretores e rodízio de WhatsApp</h1><p className="mt-1 text-sm text-muted-foreground">Cadastre os corretores ativos. Os novos contatos serão distribuídos em sequência entre eles.</p></div>
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-5 rounded-2xl border border-border bg-surface p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Nome do corretor
          <input
            className={`${inputClass} mt-1.5`}
            value={nome}
            onChange={(event) => setNome(event.target.value)}
            required
            maxLength={120}
            placeholder="Ex.: Maria Silva"
          />
        </label>
        <label className="block text-sm font-medium">
          WhatsApp
          <MaskedInput
            className={`${inputClass} mt-1.5`}
            kind="phone"
            value={whatsapp}
            onValueChange={setWhatsapp}
            required
            maxLength={24}
            placeholder="Ex.: +55 (21) 99999-9999"
            aria-describedby="corretor-whatsapp-hint"
          />
          <span
            id="corretor-whatsapp-hint"
            className="mt-1 block text-xs text-muted-foreground"
          >
            Inclua código do país e DDD.
          </span>
        </label>
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setNome("");
              setWhatsapp("");
            }}
            className="min-h-11 rounded-xl border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Cancelar
          </button>
        )}
        <button
          disabled={saving}
          className="min-h-11 rounded-xl bg-[#10243b] px-5 text-sm font-semibold text-white transition hover:bg-[#183653] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c69a45] disabled:cursor-wait disabled:opacity-60"
        >
          {saving
            ? "Salvando…"
            : editing
              ? "Salvar alterações"
              : "Adicionar corretor"}
        </button>
      </div>
    </form>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}{success && <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{success}</p>}
    <div className="overflow-hidden rounded-2xl border border-border bg-surface"><div className="border-b border-border px-5 py-4"><h2 className="font-semibold">Equipe de atendimento</h2></div>{loading ? <p className="p-5 text-sm text-muted-foreground">Carregando…</p> : corretores.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Nenhum corretor cadastrado. Enquanto isso, os contatos usam o WhatsApp institucional.</p> : <ul className="divide-y divide-border">{corretores.map((corretor) => <li key={corretor.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{corretor.nome} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${corretor.ativo ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>{corretor.ativo ? "Ativo no rodízio" : "Inativo"}</span></p><p className="mt-1 text-sm text-muted-foreground">{formatPhone(corretor.whatsapp)} · {corretor.leads ?? 0} contatos</p></div><div className="flex gap-2"><button type="button" onClick={() => edit(corretor)} className="rounded-lg border border-border px-3 py-2 text-sm">Editar</button><button type="button" onClick={() => void toggle(corretor)} className="rounded-lg border border-border px-3 py-2 text-sm">{corretor.ativo ? "Desativar" : "Ativar"}</button></div></li>)}</ul>}</div>
    <p className="text-xs leading-5 text-muted-foreground">Quando não houver corretor ativo, os botões direcionam para o WhatsApp institucional cadastrado em “Dados da imobiliária”.</p>
  </section>;
}
