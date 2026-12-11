# Validação e permissões do CRM

Não aplicar em produção antes da homologação. Fazer backup e verificar restauração em banco separado. A migration deve ser executada pelo migrator, nunca pelo runtime.

Após aplicar a migration em ambiente de teste, conectar ao banco correto como proprietário das tabelas. No psql, definir explicitamente a role de execução (local: icorretor_user; produção: confirmar a role configurada, sem imprimir a URL de conexão).

```sql
\set runtime_role icorretor_user
BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clientes TO :"runtime_role";
GRANT SELECT, INSERT ON TABLE public.lead_historicos TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE ON TABLE public.lead_visitas TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lead_lembretes TO :"runtime_role";
REVOKE USAGE ON TYPE public."CrmEtapa", public."CrmOrigem", public."CrmVisitaStatus" FROM PUBLIC;
GRANT USAGE ON TYPE public."CrmEtapa", public."CrmOrigem", public."CrmVisitaStatus" TO :"runtime_role";
COMMIT;
\dp public.clientes
\dp public.lead_historicos
\dp public.lead_visitas
\dp public.lead_lembretes
```

Verificar também as permissões preexistentes em leads e corretores. Não conceder CREATE, acesso à tabela de migrations ou privilégios de administração. Exclusões em cascata são responsabilidade das FKs.

## Homologação

- Validar schema Prisma, gerar client, compilar API e web.
- Executar testes de schemas e suíte completa em banco de teste.
- Testar migration com leads legados, inclusive contato geral e status CONCLUIDO.
- Conferir autenticação, CSRF, captação pública, idempotência e rodízio.
- Conferir duplicidades, cadastro manual, fechamento, visitas, lembretes e indicadores.
- Conferir exclusão de lead e registros dependentes, preservando o cliente; excluir clientes sem leads e rejeitar exclusão de clientes vinculados.
- Confirmar que runtime não possui privilégios administrativos.
