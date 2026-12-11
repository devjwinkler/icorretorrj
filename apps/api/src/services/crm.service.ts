import { Prisma, type Cliente } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import type { z } from "zod";
import type { clienteSchema, clientePatchSchema, leadCreateSchema, leadPatchSchema, etapaPatchSchema, listaSchema } from "../schemas/crm.schema.js";

export class CrmError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type ClienteCandidato = Pick<Cliente, "id" | "nome" | "whatsapp" | "cpf" | "email">;
export class ClienteDuplicadoError extends CrmError {
  constructor(public candidatos: ClienteCandidato[]) {
    super(409, "Possível cliente duplicado. Confira os cadastros e selecione o cliente existente.");
  }
}
const notFound = () => new CrmError(404,"Registro não encontrado.");
const include = {cliente:true,responsavel:{select:{id:true,nome:true,ativo:true}}} as const;
type Tx = Prisma.TransactionClient;
async function nota(tx:Tx, leadId:string, adminId:string, tipo:string, descricao:string) {
  return tx.leadHistorico.create({data:{leadId,adminId,tipo,descricao}});
}
export async function listarClientes(busca:string, pagina:number, limite:number, corretorId?:string) {
  const where:Prisma.ClienteWhereInput = { ...(corretorId?{leads:{some:{responsavelId:corretorId}}}:{}), ...(busca ? {OR:[{nome:{contains:busca,mode:"insensitive"}},{whatsapp:{contains:busca}},{cpf:{contains:busca}}]} : {}) };
  const [clientes,total]=await prisma.$transaction([prisma.cliente.findMany({where,orderBy:[{nome:"asc"},{id:"asc"}],skip:(pagina-1)*limite,take:limite}),prisma.cliente.count({where})]);
  return {clientes,paginacao:{total,pagina,limite}};
}
async function criarClienteNaTransacao(tx: Tx, dados: z.infer<typeof clienteSchema>, corretorId?:string) {
  const candidatos = await tx.cliente.findMany({
    where: { OR: [{ whatsapp: dados.whatsapp }, ...(dados.cpf ? [{ cpf: dados.cpf }] : [])] },
    select: { id: true, nome: true, whatsapp: true, cpf: true, email: true },
    orderBy: [{ nome: "asc" }, { id: "asc" }],
    take: 100,
  });
  if (candidatos.length) {
    if (corretorId) {
      const permitidos=await tx.cliente.findMany({where:{id:{in:candidatos.map(c=>c.id)},leads:{some:{responsavelId:corretorId}}},select:{id:true}});
      const visiveis=candidatos.filter(c=>permitidos.some(p=>p.id===c.id));
      if(!visiveis.length)throw new CrmError(409,"Cliente já cadastrado. Solicite ao administrador a vinculação.");
      throw new ClienteDuplicadoError(visiveis);
    }
    throw new ClienteDuplicadoError(candidatos);
  }
  return tx.cliente.create({ data: dados });
}
export async function criarCliente(dados: z.infer<typeof clienteSchema>) {
  return prisma.$transaction(tx => criarClienteNaTransacao(tx, dados), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}
export async function editarCliente(id:string,dados:z.infer<typeof clientePatchSchema>,corretorId?:string) {
  return prisma.$transaction(async tx=>{
    const atual=await tx.cliente.findUnique({where:{id}});
    if(!atual) throw notFound();
    if(corretorId && !await tx.cliente.findFirst({where:{id,leads:{some:{responsavelId:corretorId},none:{OR:[{responsavelId:null},{responsavelId:{not:corretorId}}]}}},select:{id:true}}))throw notFound();
    const cpf=dados.cpf===undefined?atual.cpf:dados.cpf;
    const whatsapp=dados.whatsapp??atual.whatsapp;
    if(await tx.cliente.findFirst({where:{id:{not:id},OR:[{whatsapp},...(cpf?[{cpf}]:[])]}}))
      throw new CrmError(409,"Dados coincidem com outro cliente. Confira os cadastros.");
    return tx.cliente.update({where:{id},data:dados});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function listarLeads(f:z.infer<typeof listaSchema>,corretorId?:string) {
  const where:Prisma.LeadWhereInput={etapa:f.etapa,responsavelId:corretorId??f.responsavelId,...(f.busca?{OR:[{cliente:{nome:{contains:f.busca,mode:"insensitive"}}},{cliente:{whatsapp:{contains:f.busca}}},{tituloImovel:{contains:f.busca,mode:"insensitive"}}]}:{})};
  const [leads,total]=await prisma.$transaction([prisma.lead.findMany({where,include,orderBy:[{criadoEm:"desc"},{id:"desc"}],skip:(f.pagina-1)*f.limite,take:f.limite}),prisma.lead.count({where})]);
  return {leads,paginacao:{total,pagina:f.pagina,limite:f.limite}};
}
export async function detalheLead(id:string,corretorId?:string,comAgenda=true) {
  const lead=await prisma.lead.findUnique({where:{id,...(corretorId?{responsavelId:corretorId}:{})},include:{...include,historicos:{orderBy:{criadoEm:"desc"},take:100},visitas:comAgenda?{where:corretorId?{corretorId}:undefined,orderBy:{inicio:"desc"},take:100}:false,lembretes:comAgenda?{orderBy:{prazo:"asc"},take:100}:false}});
  if(!lead) throw notFound(); return lead;
}
async function snapshot(tx:Tx,id:string|null|undefined) {
  if(id===undefined) return {};
  if(id===null) return {imovelId:null,imovelIdSnapshot:null,tituloImovel:null,slugImovel:null,categoriaImovel:null,cidadeImovel:null,bairroImovel:null,estadoImovel:null,precoImovel:null,finalidadeImovel:null};
  const i=await tx.imovel.findUnique({where:{id},include:{categoria:true}});
  if(!i) throw notFound();
  return {imovelId:id,imovelIdSnapshot:id,tituloImovel:i.titulo,slugImovel:i.slug,categoriaImovel:i.categoria.nome,cidadeImovel:i.cidade,bairroImovel:i.bairro,estadoImovel:i.estado,precoImovel:i.precoTotal,finalidadeImovel:i.finalidade};
}
async function validarVinculos(tx:Tx,d:{clienteId?:string|null,responsavelId?:string|null},corretorId?:string) {
  if(d.clienteId && !await tx.cliente.findUnique({where:{id:d.clienteId,...(corretorId?{leads:{some:{responsavelId:corretorId}}}:{})}})) throw notFound();
  if(d.responsavelId && d.responsavelId!==corretorId && !await tx.corretor.findFirst({where:{id:d.responsavelId,ativo:true}})) throw new CrmError(400,"Selecione um corretor ativo.");
}
export async function criarLead(d: z.infer<typeof leadCreateSchema>, adminId: string, corretorId?:string) {
  return prisma.$transaction(async tx => {
    const { imovelId, observacao, ...dados } = d;
    const cliente = "cliente" in dados ? dados.cliente : undefined;
    const clienteExistenteId = "clienteId" in dados ? dados.clienteId : undefined;
    const { finalidadeImovel, orcamento, bairrosInteresse, origem } = dados;
    const responsavelId=corretorId??dados.responsavelId;
    await validarVinculos(tx, { clienteId: clienteExistenteId, responsavelId },corretorId);
    const imovel = await snapshot(tx, imovelId ?? undefined);
    const clienteId = cliente ? (await criarClienteNaTransacao(tx, cliente,corretorId)).id : clienteExistenteId;
    const campos = { responsavelId, finalidadeImovel, orcamento, bairrosInteresse, origem };
    // Sem imóvel vinculado, preserve a finalidade escolhida pelo administrador.
    const lead = await tx.lead.create({
      data: { ...campos, clienteId, ...imovel },
      include,
    });
    await nota(tx, lead.id, adminId, "CRIACAO", "Oportunidade cadastrada manualmente.");
    if (observacao) await nota(tx, lead.id, adminId, "OBSERVACAO", observacao);
    return lead;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
export async function editarLead(id:string,d:z.infer<typeof leadPatchSchema>,adminId:string,corretorId?:string) {
  return prisma.$transaction(async tx=>{
    const atual=await tx.lead.findUnique({where:{id}});
    if(!atual || (corretorId && atual.responsavelId!==corretorId)) throw notFound();
    if(corretorId)d={...d,responsavelId:corretorId};
    if(d.clienteId===null && !atual.chaveIdempotencia) throw new CrmError(400,"Lead manual exige cliente.");
    if(d.imovelId!==undefined && atual.chaveIdempotencia) throw new CrmError(400,"O imóvel original da captação deve ser preservado.");
    await validarVinculos(tx,d,corretorId);
    const {imovelId,...campos}=d;
    const lead=await tx.lead.update({where:{id},data:{...campos,...await snapshot(tx,imovelId)},include});
    await nota(tx,id,adminId,"ATUALIZACAO",d.responsavelId!==undefined?"Dados atualizados, incluindo responsável.":"Dados da oportunidade atualizados.");
    return lead;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function alterarEtapa(id:string,d:z.infer<typeof etapaPatchSchema>,adminId:string,corretorId?:string) {
  return prisma.$transaction(async tx=>{
    const atual=await tx.lead.findUnique({where:{id}});
    if(!atual || (corretorId && atual.responsavelId!==corretorId)) throw notFound();
    const status=d.etapa==="FECHADO"?"CONCLUIDO":d.etapa==="PERDIDO"?"NAO_CONVERTIDO":d.etapa==="NOVO_LEAD"?"ENCAMINHADO":"EM_ATENDIMENTO";
    const lead=await tx.lead.update({where:{id},data:{etapa:d.etapa,status,
      atendimentoIniciadoEm:atual.atendimentoIniciadoEm??(d.etapa!=="NOVO_LEAD"&&d.etapa!=="PERDIDO"?new Date():null),
      motivoPerda:d.etapa==="PERDIDO"?d.motivoPerda??null:null,
      valorNegociado:d.etapa==="FECHADO"?d.valorNegociado:null,
      comissao:d.etapa==="FECHADO"?d.comissao:null,
      fechadoEm:d.etapa==="FECHADO"&&d.fechadoEm?new Date(d.fechadoEm+"T00:00:00Z"):null},include});
    await nota(tx,id,adminId,"ETAPA",atual.etapa+" → "+d.etapa);
    return lead;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function adicionarNota(id:string,descricao:string,adminId:string,corretorId?:string) {
  return prisma.$transaction(async tx=>{
    if(!await tx.lead.findUnique({where:{id,...(corretorId?{responsavelId:corretorId}:{})}})) throw notFound();
    await nota(tx,id,adminId,"OBSERVACAO",descricao);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function excluirLead(id:string) {
  const r=await prisma.lead.deleteMany({where:{id}});
  if(!r.count) throw notFound();
}

// A chave estrangeira RESTRICT protege também contra vínculos criados em paralelo.
export async function excluirCliente(id: string) {
  try {
    const resultado = await prisma.cliente.deleteMany({ where: { id } });
    if (!resultado.count) throw notFound();
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2003") {
      throw new CrmError(409, "Este cliente possui oportunidades vinculadas. Exclua essas oportunidades antes de excluir o cadastro.");
    }
    throw erro;
  }
}

export async function identificarLead(id: string, dados: { cliente: z.infer<typeof clienteSchema> } | { clienteId: string }, adminId: string,corretorId?:string,comAgenda=true) {
  await prisma.$transaction(async tx => {
    const lead = await tx.lead.findUnique({ where: { id } });
    if (!lead || (corretorId && lead.responsavelId!==corretorId)) throw notFound();
    if (lead.clienteId) throw new CrmError(409, "Este lead já possui cliente.");
    const clienteId = "cliente" in dados ? (await criarClienteNaTransacao(tx, dados.cliente,corretorId)).id : dados.clienteId;
    await validarVinculos(tx, { clienteId }, "cliente" in dados?undefined:corretorId);
    const resultado = await tx.lead.updateMany({ where: { id, clienteId: null }, data: { clienteId } });
    if (!resultado.count) throw new CrmError(409, "Este lead já possui cliente.");
    await nota(tx, id, adminId, "ATUALIZACAO", "Cliente identificado.");
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return detalheLead(id,corretorId,comAgenda);
}
