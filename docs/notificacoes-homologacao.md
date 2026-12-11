# Central de notificações — homologação
- Sino no cabeçalho, com contador de notificações não lidas, lista paginada e filtros Todas/Não lidas. Atualização a cada 30 segundos enquanto o painel estiver visível, também ao recuperar o foco.
- Aba Todas mostra os eventos atualmente relevantes, inclusive os já lidos. Leads recebidos pelo site aparecem nos últimos 30 dias ou enquanto estiverem em Novo lead; parcelas e aluguéis aparecem após o vencimento até a quitação/cancelamento, visitas nas próximas 24 horas, lembretes vinculados ou livres a partir do prazo até a conclusão/cancelamento. Vencimentos seguem o calendário de São Paulo; multa não altera a classificação de vencido.
- Uma leitura é individual por conta e evento; remarcar não duplica o registro. Reagendamento de visita ou lembrete para outro horário gera nova chave. Não há envio externo de mensagens. Alertas resolvidos deixam de ser exibidos; não é um histórico de auditoria.
- Corretores só recebem alertas dos módulos autorizados e dos próprios registros nas fontes do CRM/agenda; administradores recebem todas as fontes. Não são armazenados os dados pessoais ou financeiros no registro de leitura.

## Banco
Faça backup antes da migration, em ambiente de homologação. Depois de `npm run db:migrate:deploy`, conceda ao usuário de execução da API as permissões mínimas necessárias:
```sql
-- Banco local:
GRANT SELECT, INSERT ON TABLE public.notificacoes_leituras TO icorretor_user;
-- Produção (apenas no deploy aprovado, usando a conta da VPS):
GRANT SELECT, INSERT ON TABLE public.notificacoes_leituras TO icorretor_app;
```
Não conceder UPDATE ou DELETE. O usuário já deve possuir as permissões de leitura dos módulos existentes. Em seguida, executar `npm run build`, iniciar/reiniciar API e frontend do ambiente de teste.

## Testes manuais
1. Entrar como administrador: gerar um lead por clique no WhatsApp do site, conferir a notificação e a data. Abrir pelo sino e verificar se a ficha correta é selecionada.
2. Criar parcela e aluguel vencidos, conferir alertas e abrir os registros. Registrar pagamento; aguardar a atualização e conferir se o alerta deixa de aparecer.
3. Agendar visita nas próximas 24 horas e cadastrar lembretes com prazo atingido (com CRM e sem CRM). Conferir abertura na agenda, concluir ou cancelar e verificar desaparecimento.
4. Marcar um alerta como lido, atualizar página e conferir persistência, filtro e contador. Marcar todas; conferir contador zerado e ausência de duplicatas.
5. Entrar como outro usuário: as leituras devem ser independentes. Testar corretor com e sem permissões, com leads e agenda próprios e alheios, e verificar que nunca recebe os dados sem autorização.
6. Conferir o sino em celular e desktop, navegação por teclado e abertura/fechamento do painel.

## Testes automatizados
`npm run test --workspace=@icorretor/api -- src/services/notificacoes.service.test.ts src/routes/notificacoes.routes.test.ts` verifica composição das consultas, autorização, paginação, proteção de sessão/CSRF e leitura por usuário, com banco simulado. O teste em PostgreSQL real e a inspeção visual devem ocorrer na homologação antes do merge.
