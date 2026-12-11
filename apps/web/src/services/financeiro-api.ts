import { crmRequest } from "./crm-api";
export const financeiroRequest = <T>(path:string, method="GET", body?:unknown) => crmRequest<T>(path,method,body,"financeiro");
export const mesAtual = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit"}).format(new Date());
export const hoje = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
export interface Resumo {
 periodo:string; vendas:string; outras:string; taxas:string; receita:string; despesas:string; resultado:string;
 leads:number; visitas:number; realizadas:number; vendasFechadas:number; locacoes:number;
}
export interface Dashboard {atual:Resumo; meses:Resumo[]; dias:Resumo[]; avisos:{despesasVencidas:number;aguardando:number;hojeVisitas:number}}
export interface Despesa {id:string;descricao:string;categoria:string;valor:string;vencimento:string;vencimentoOriginal:string;recorrente:boolean;situacao:string;pagamento:{id:string;pagaEm:string}|null}
export interface Receita {id:string;descricao:string;valor:string;recebidaEm:string;tipo:string}
export interface Pagamento {id:string;descricao:string;categoria:string;valor:string;pagaEm:string}
export interface Lancamentos {taxas:Receita[];pagamentos:Pagamento[];resumo:{receitas:string;despesas:string;pendentes:string;resultado:string};despesas:Despesa[];receitas:Receita[];comissoes:{id:string;comissao:string;tituloImovel:string|null;cliente:{nome:string}|null}[]}
