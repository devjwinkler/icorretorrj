import { Prisma, type DespesaFinanceira } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { hojeSaoPaulo } from "./aluguel-calculo.js";

const decimal = (v: Prisma.Decimal | string | number = 0) => new Prisma.Decimal(v);
export const mesInicio = (mes: string) => new Date(mes + "-01T00:00:00Z");
export function deslocarMes(data: Date, n: number) {
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + n, 1));
}
export function vencimentoNoMes(d: DespesaFinanceira, inicio: Date) {
  const origem = deslocarMes(d.vencimento, 0);
  if (inicio < origem || (!d.recorrente && inicio.getTime() !== origem.getTime()) || (d.encerradaEm && inicio >= d.encerradaEm)) return null;
  const ultimo = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth()+1, 0)).getUTCDate();
  return new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), Math.min(d.vencimento.getUTCDate(), ultimo)));
}
export async function despesasDoMes(mes: string) {
  const inicio = mesInicio(mes), fim = deslocarMes(inicio, 1);
  const despesas = await prisma.despesaFinanceira.findMany({ where: { vencimento: {lt:fim} }, include: { pagamentos: { where: { competencia: inicio } } }, orderBy: {vencimento:"asc"} });
  return despesas.flatMap(d => {
    const vencimento = vencimentoNoMes(d, inicio), pagamento = d.pagamentos[0];
    if (!vencimento && !pagamento) return [];
    return [{id:d.id, descricao:pagamento?.descricao??d.descricao,categoria:pagamento?.categoria??d.categoria,valor:pagamento?.valor??d.valor, vencimento:vencimento??d.vencimento, vencimentoOriginal:d.vencimento, recorrente:d.recorrente, pagamento:pagamento??null, situacao:pagamento?"PAGA":vencimento!<hojeSaoPaulo()?"VENCIDA":"PENDENTE"}];
  });
}
export async function pagarDespesa(id:string, mes:string, data:Date) {
  const competencia=mesInicio(mes);
  return prisma.$transaction(async tx=>{
    const d=await tx.despesaFinanceira.findUniqueOrThrow({where:{id}});
    if(!vencimentoNoMes(d,competencia)) throw new Prisma.PrismaClientKnownRequestError("Despesa inexistente nessa competência.",{code:"P2025",clientVersion:Prisma.prismaVersion.client});
    return tx.pagamentoDespesa.create({data:{despesaId:id,competencia,pagaEm:data,valor:d.valor,descricao:d.descricao,categoria:d.categoria}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
const intervalo = (a:Date,b:Date) => ({gte:a,lt:b});
// Determine the actual offset for local midnight, including historical daylight saving.
const local = (d:Date) => {
  const offset = new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",timeZoneName:"shortOffset"}).formatToParts(new Date(d.getTime()+43200000)).find(p=>p.type==="timeZoneName")?.value;
  const horas=Number(offset?.replace("GMT","")??"-3");
  return new Date(d.getTime()-horas*3600000);
};
export async function dashboard(mes:string) {
  const inicio=mesInicio(mes), fim=deslocarMes(inicio,1), primeiro=deslocarMes(inicio,-5);
  const [receitas,alugueis,pagamentos,leads,visitas,fechados,despesas,aguardando,hojeVisitas]=await Promise.all([
    prisma.receitaFinanceira.findMany({where:{recebidaEm:intervalo(primeiro,fim)}}),
    prisma.mensalidadeAluguel.findMany({where:{cancelada:false,pagaEm:intervalo(primeiro,fim)},select:{pagaEm:true,valorTaxa:true,multaImobiliaria:true}}),
    prisma.pagamentoDespesa.findMany({where:{pagaEm:intervalo(primeiro,fim)}}),
    prisma.lead.findMany({where:{criadoEm:intervalo(local(primeiro),local(fim))},select:{criadoEm:true}}),
    prisma.leadVisita.findMany({where:{inicio:intervalo(local(primeiro),local(fim))},select:{inicio:true,status:true}}),
    prisma.lead.findMany({where:{etapa:"FECHADO",fechadoEm:intervalo(primeiro,fim)},select:{fechadoEm:true,finalidadeImovel:true,valorNegociado:true}}),
    despesasDoMes(mes),prisma.lead.count({where:{etapa:"NOVO_LEAD"}}),
    prisma.leadVisita.count({where:{status:"AGENDADA",inicio:intervalo(local(hojeSaoPaulo()),new Date(local(hojeSaoPaulo()).getTime()+86400000))}})
  ]);
  const diaLocal=(d:Date)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(d);
  function resumo(a:Date,b:Date) {
    const dentro=(d:Date|null)=>d!==null&&d>=a&&d<b;
    const dentroLocal=(d:Date)=>dentro(new Date(diaLocal(d)+"T00:00:00Z"));
    const r=receitas.filter(x=>dentro(x.recebidaEm));
    const vendas=r.filter(x=>x.tipo==="VENDA").reduce((s,x)=>s.plus(x.valor),decimal());
    const outras=r.filter(x=>x.tipo==="OUTRA").reduce((s,x)=>s.plus(x.valor),decimal());
    const taxas=alugueis.filter(x=>dentro(x.pagaEm)).reduce((s,x)=>s.plus(x.valorTaxa).plus(x.multaImobiliaria??0),decimal());
    const custos=pagamentos.filter(x=>dentro(x.pagaEm)).reduce((s,x)=>s.plus(x.valor),decimal());
    const v=visitas.filter(x=>dentroLocal(x.inicio));
    const f=fechados.filter(x=>dentro(x.fechadoEm));
    return {vendas,outras,taxas,receita:vendas.plus(outras).plus(taxas),despesas:custos,resultado:vendas.plus(outras).plus(taxas).minus(custos),leads:leads.filter(x=>dentroLocal(x.criadoEm)).length,visitas:v.filter(x=>x.status!=="CANCELADA").length,realizadas:v.filter(x=>x.status==="REALIZADA").length,vendasFechadas:f.filter(x=>x.finalidadeImovel==="VENDA").length,locacoes:f.filter(x=>x.finalidadeImovel==="ALUGUEL").length};
  }
  const meses=Array.from({length:6},(_,i)=>{const a=deslocarMes(primeiro,i);return {periodo:a.toISOString().slice(0,7),...resumo(a,deslocarMes(a,1))};});
  const dias=Array.from({length:(fim.getTime()-inicio.getTime())/86400000},(_,i)=>{const a=new Date(inicio.getTime()+i*86400000);return {periodo:a.toISOString().slice(0,10),...resumo(a,new Date(a.getTime()+86400000))};});
  return {atual:meses[5],meses,dias,avisos:{despesasVencidas:despesas.filter(x=>x.situacao==="VENCIDA").length,aguardando,hojeVisitas}};
}
