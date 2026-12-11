import { useState, type FormEvent } from "react";
import { crmRequest, CrmApiError, type Cliente, type Lead } from "../../services/crm-api";
import { MaskedInput } from "../MaskedInput";
import { normalizeMaskedValue } from "../../utils/formatters";

export default function CrmIdentificarCliente({ lead, salvo }: { lead: Lead; salvo: (lead: Lead) => void }) {
  const [nome, setNome] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [candidatos, setCandidatos] = useState<Cliente[]>([]);
  async function salvar(clienteId?: string) {
    setBusy(true); setError(""); setCandidatos([]);
    try {
      const r = await crmRequest<{lead: Lead}>("/leads/" + lead.id + "/cliente", "POST", clienteId ? { clienteId } : { cliente: { nome, whatsapp: normalizeMaskedValue("phone", phone) } });
      salvo(r.lead);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível identificar o cliente.");
      if (e instanceof CrmApiError) setCandidatos(e.candidatos);
    } finally { setBusy(false); }
  }
  const field = "w-full rounded-lg border border-border bg-surface p-2.5";
  return <form className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void salvar(); }}>
    <h3 className="font-semibold sm:col-span-2">Identificar cliente</h3>
    <label>Nome<input required maxLength={160} className={field} value={nome} onChange={e => setNome(e.target.value)} /></label>
    <label>WhatsApp<MaskedInput required kind="phone" className={field} value={phone} onValueChange={setPhone} /></label>
    <button disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-on-primary">Salvar</button>
    {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
    {candidatos.map(c => <button key={c.id} type="button" disabled={busy} className={field} onClick={() => void salvar(c.id)}>Usar {c.nome} · {c.whatsapp}</button>)}
  </form>;
}
