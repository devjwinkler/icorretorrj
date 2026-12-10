import { getApiBaseUrl } from "./api-url";
import { getCsrfToken, handleUnauthorizedResponse, MissingCsrfTokenError } from "./auth-api";
export async function crmRequest<T>(path:string,method="GET",body?:unknown):Promise<T>{
 const csrf=getCsrfToken();
 if(method!=="GET"&&!csrf)throw new MissingCsrfTokenError();
 const response=await fetch(getApiBaseUrl()+"/admin/crm"+path,{method,credentials:"include",headers:method==="GET"?{}:{"content-type":"application/json","x-csrf-token":csrf!},body:body===undefined?undefined:JSON.stringify(body)});
 if(!response.ok){handleUnauthorizedResponse(response,csrf);const data=await response.json().catch(()=>null);throw new Error(data?.message??"Não foi possível concluir a operação.");}
 return response.status===204?undefined as T:await response.json() as T;
}
export const etapas=["NOVO_LEAD","EM_ATENDIMENTO","VISITA_AGENDADA","VISITA_REALIZADA","EM_NEGOCIACAO","FECHADO","PERDIDO"] as const;
export type Etapa=typeof etapas[number];
export const nomesEtapa:Record<Etapa,string>={NOVO_LEAD:"Novo lead",EM_ATENDIMENTO:"Em atendimento",VISITA_AGENDADA:"Visita agendada",VISITA_REALIZADA:"Visita realizada",EM_NEGOCIACAO:"Em negociação",FECHADO:"Fechado",PERDIDO:"Perdido"};
export interface Cliente {id:string;nome:string;whatsapp:string;cpf:string|null;email:string|null}
export interface Lead {id:string;clienteId:string|null;cliente:Cliente|null;responsavelId:string|null;responsavel:{id:string;nome:string;ativo:boolean}|null;etapa:Etapa;origem:string;tituloImovel:string|null;imovelId:string|null;finalidadeImovel:string|null;orcamento:string|null;bairrosInteresse:string|null;motivoPerda:string|null;valorNegociado:string|null;comissao:string|null;fechadoEm:string|null;criadoEm:string;historicos?:{id:string;descricao:string;criadoEm:string}[]}
export interface Visita {id:string;leadId:string;lead:Lead;corretorId:string|null;imovelId:string|null;tituloImovel:string|null;inicio:string;fim:string;status:string;observacoes:string|null}
export interface Lembrete {id:string;leadId:string;lead:Lead;titulo:string;descricao:string|null;prazo:string;concluidoEm:string|null}
export interface Pagina {paginacao:{total:number;pagina:number;limite:number};leads:Lead[]}
