import { crmRequest } from "./crm-api";

export type TipoNotificacao = "LEAD" | "PARCELA" | "ALUGUEL" | "VISITA" | "LEMBRETE" | "LEMBRETE_LIVRE";
export type Notificacao = {
  chave: string; tipo: TipoNotificacao; id: string; referencia: string; titulo: string;
  data: string; valor: string | null; numero: number | null; lida: boolean;
};
export type Notificacoes = { registros: Notificacao[]; total: number; naoLidas: number; pagina: number; limite: number };
export type DestinoNotificacao = Pick<Notificacao, "tipo" | "id" | "referencia" | "data">;

export const consultarNotificacoes = (pagina: number, filtro: "todas" | "nao-lidas") =>
  crmRequest<Notificacoes>("?" + new URLSearchParams({ pagina: String(pagina), filtro }), "GET", undefined, "notificacoes");
export const marcarLidas = (chave?: string) =>
  crmRequest<{ inseridas: number }>("/leituras", "POST", chave ? { chave } : {}, "notificacoes");
