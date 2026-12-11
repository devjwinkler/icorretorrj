export const FUSO_AGENDA = "America/Sao_Paulo";
const formato = new Intl.DateTimeFormat("sv-SE", {
  timeZone: FUSO_AGENDA, year:"numeric", month:"2-digit", day:"2-digit",
  hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23",
});
export function dataLocal(value: string | Date) {
  const p = Object.fromEntries(formato.formatToParts(new Date(value)).map(({type,value})=>[type,value]));
  return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute;
}
export function horaLocalIso(value: string) {
  // Converte a hora civil de São Paulo independentemente do fuso do navegador.
  const wanted = Date.parse(value+"Z");
  if (!Number.isFinite(wanted)) throw new Error("Informe data e horário válidos.");
  let timestamp = wanted;
  for (let i=0;i<3;i++) {
    const atual = Date.parse(dataLocal(new Date(timestamp))+"Z");
    timestamp += wanted-atual;
  }
  if (dataLocal(new Date(timestamp)) !== value) throw new Error("Horário inválido no fuso de São Paulo.");
  return new Date(timestamp).toISOString();
}
export const hojeAgenda = () => dataLocal(new Date()).slice(0,10);
export function diasDepois(dia: string, n: number) {
  const d = new Date(dia+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function inicioSemana(dia: string) {
  return diasDepois(dia, -((new Date(dia+"T00:00:00Z").getUTCDay()+6)%7));
}
export function mesDepois(dia: string, n: number) {
  const d = new Date(dia.slice(0,7)+"-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth()+n);
  return d.toISOString().slice(0,10);
}
export type ModoAgenda = "dia" | "semana" | "mes";
export function diasPeriodo(dia: string, modo: ModoAgenda) {
  if (modo==="dia") return [dia];
  if (modo==="semana") return Array.from({length:7},(_,i)=>diasDepois(inicioSemana(dia),i));
  const primeiro = dia.slice(0,7)+"-01", inicio = inicioSemana(primeiro);
  const fim = mesDepois(primeiro,1);
  const n = Math.ceil((Date.parse(fim)-Date.parse(inicio))/(7*86400000))*7;
  return Array.from({length:n},(_,i)=>diasDepois(inicio,i));
}
export function periodoIso(dias:string[]) {
  return { inicio: horaLocalIso(dias[0]+"T00:00"), fim: horaLocalIso(diasDepois(dias[dias.length-1],1)+"T00:00") };
}
export const dataCivil = (dia:string, options:Intl.DateTimeFormatOptions) => new Date(dia+"T12:00:00Z").toLocaleDateString("pt-BR",{...options,timeZone:"UTC"});
export const horario = (s:string) => dataLocal(s).slice(11,16);
