import { Prisma, type PrismaClient } from "@prisma/client";
import { contextoAuditoria, type ContextoAuditoria } from "./auditoria-contexto.js";

const modelos = new Set([
  "admin", "sessao", "imovel", "foto", "categoriaImovel", "configuracao", "corretor",
  "lead", "cliente", "leadHistorico", "leadVisita", "leadLembrete", "agendaCompromisso",
  "planoParcelas", "parcela", "proprietarioAluguel", "inquilinoAluguel", "contratoAluguel",
  "mensalidadeAluguel", "despesaFinanceira", "pagamentoDespesa", "receitaFinanceira",
]);
const escritas = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany",
  "updateManyAndReturn", "upsert", "delete", "deleteMany"]);

function configurar(tx: Pick<PrismaClient, "$queryRaw">, contexto: ContextoAuditoria) {
  return tx.$queryRaw(Prisma.sql`SELECT
    set_config('icorretor.audit_actor', ${contexto.adminId}, true),
    set_config('icorretor.audit_logout', ${contexto.logout ? "1" : ""}, true)`);
}

/**
 * Atribui o ator autenticado à transação SQL (nunca à conexão inteira).
 * Transações interativas usam o cliente transacional original. Uma escrita
 * isolada recebe sua própria transação; lotes Prisma preservam a atomicidade
 * e a ordem, sem iniciar as escritas antes do lote.
 */
export function comAuditoria(client: PrismaClient): PrismaClient {
  const originais = new WeakMap<object, { consulta: Prisma.PrismaPromise<unknown>; contexto: ContextoAuditoria }>();

  function escrita(consulta: Prisma.PrismaPromise<unknown>, contexto: ContextoAuditoria) {
    let execucao: Promise<unknown> | undefined;
    const executar = () => execucao ??= client.$transaction([configurar(client, contexto), consulta]).then(([, resultado]) => resultado);
    // A consulta Prisma original é lazy. Preservamos essa propriedade até
    // await/then ou até ser consumida pelo $transaction deste mesmo cliente.
    const promessa = {
      [Symbol.toStringTag]: "PrismaPromise",
      then: (ok?: (v: unknown) => unknown, erro?: (e: unknown) => unknown) => executar().then(ok, erro),
      catch: (erro: (e: unknown) => unknown) => executar().catch(erro),
      finally: (fn: () => void) => executar().finally(fn),
    };
    originais.set(promessa, { consulta, contexto });
    return promessa;
  }

  return new Proxy(client, {
    get(target, prop) {
      if (prop === "$transaction") {
        return (operacao: ((tx: Prisma.TransactionClient) => Promise<unknown>) | Prisma.PrismaPromise<unknown>[], opcoes?: object) => {
          const contexto = contextoAuditoria.getStore();
          if (typeof operacao === "function") {
            return target.$transaction(async tx => {
              if (contexto) await configurar(tx, contexto);
              return operacao(tx);
            }, opcoes);
          }
          const lote = operacao.map(p => originais.get(p));
          if (lote.some(Boolean)) {
            if (!contexto || lote.some(p => p && p.contexto !== contexto)) {
              throw new Error("Escrita de auditoria fora do contexto original.");
            }
            const consultas = operacao.map((p, i) => lote[i]?.consulta ?? p);
            return target.$transaction([configurar(target, contexto), ...consultas], opcoes).then(r => r.slice(1));
          }
          return target.$transaction(operacao, opcoes);
        };
      }
      const valor = Reflect.get(target, prop, target);
      if (typeof prop === "string" && modelos.has(prop)) {
        return new Proxy(valor, {
          get(delegate, operacao) {
            const metodo = Reflect.get(delegate, operacao, delegate);
            if (typeof operacao === "string" && escritas.has(operacao) && typeof metodo === "function") {
              return (...args: unknown[]) => {
                const consulta = metodo.apply(delegate, args);
                const contexto = contextoAuditoria.getStore();
                return contexto ? escrita(consulta, contexto) : consulta;
              };
            }
            return typeof metodo === "function" ? metodo.bind(delegate) : metodo;
          },
        });
      }
      return typeof valor === "function" ? valor.bind(target) : valor;
    },
  });
}
