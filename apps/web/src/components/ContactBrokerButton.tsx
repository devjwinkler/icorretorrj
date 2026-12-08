import { useRef, useState } from "react";
import { solicitarContatoGeral, solicitarContatoImovel } from "../services/corretores-api";

type ContactProps = { slug?: string; className?: string };

export default function ContactBrokerButton(props: ContactProps) {
  return <ContactButton key={props.slug ?? ""} {...props} />;
}

function ContactButton({ slug, className = "" }: ContactProps) {
  const chave = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function contact() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      chave.current ??= crypto.randomUUID();
      const { url } = slug
        ? await solicitarContatoImovel(slug, chave.current)
        : await solicitarContatoGeral(chave.current);
      window.location.assign(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível iniciar o contato.");
      setLoading(false);
    }
  }

  return <div className={className}>
    <button type="button" onClick={() => void contact()} disabled={loading} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#167c50] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#126640] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10243b]">
      {loading ? "Preparando WhatsApp…" : "Falar com corretor pelo WhatsApp"}
    </button>
    {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
  </div>;
}
