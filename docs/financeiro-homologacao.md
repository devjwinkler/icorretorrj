# Financeiro e dashboard

A migration 20261211160000_financeiro_dashboard cria três tabelas. Após backup e
`npm run db:migrate:deploy`, conceder ao papel de execução (na VPS, icorretor_app;
no ambiente local, icorretor_user) as permissões abaixo, sem ampliar privilégios
de banco ou schema. Execute como proprietário das tabelas ou postgres:

```sql
GRANT SELECT, INSERT, UPDATE ON public.despesas_financeiras TO icorretor_app;
GRANT SELECT, INSERT, DELETE ON public.pagamentos_despesas TO icorretor_app;
GRANT SELECT, INSERT, DELETE ON public.receitas_financeiras TO icorretor_app;
```

Substitua o papel pelo usuário de execução local, quando necessário. A exclusão
de um lead mantém a receita vinculada como registro financeiro independente.

## Conferência manual
- Acesse Financeiro; lance despesa avulsa e recorrente, marque paga em mês diferente do vencimento e confira a competência e o caixa.
- Despesas recorrentes vencem no mesmo dia, limitado ao último dia do mês.
  Encerrar uma recorrência preserva pagamentos anteriores; para alterar uma
  recorrência que já teve pagamentos, encerre e registre uma nova.
- Feche uma venda no CRM, registre o recebimento de sua comissão em Financeiro.
  Verifique que o dashboard não contabiliza o valor bruto da venda e não duplica a comissão.
- Receba aluguel, confira taxa e multa da imobiliária no caixa e repasse apenas na seção de aluguéis.
- Alterne o gráfico diário e de seis meses; confira os totais com os lançamentos.
- Identifique um lead público pelo nome e WhatsApp, teste duplicidade e confirme
  que a data do clique, imóvel e responsável continuam iguais.
