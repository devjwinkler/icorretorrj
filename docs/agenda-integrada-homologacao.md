# Agenda integrada — homologação

O menu Agenda utiliza a permissão existente de CRM e agenda. Visitas e lembretes seguem nas tabelas originais e continuam editáveis no CRM. A nova tabela armazena reuniões e compromissos pessoais, com responsável, início/fim, local e observações.

## Banco

Após backup, aplicar a migration `20261211220000_agenda_integrada` com `npm run db:migrate:deploy`. A conta da API precisa somente de SELECT, INSERT e UPDATE na nova tabela. Em produção:

```sql
GRANT SELECT, INSERT, UPDATE ON TABLE public.agenda_compromissos TO icorretor_app;
```

No desenvolvimento, usar o papel `icorretor_user`. Não é necessário conceder DELETE nem criar novos tipos ou permissões de contas. A aplicação não modifica registros existentes durante a migration.

## Homologação

- Testar dia, semana e mês, navegação anterior/próximo/hoje e datas na virada do mês.
- Criar reunião e compromisso pessoal; reabrir, reagendar, concluir e cancelar.
- Agendar visita no CRM e conferir na Agenda. Reagendar na Agenda e conferir no CRM (mesmo ID, vínculo e histórico).
- Criar lembrete do CRM e conferir na Agenda; concluir e reabrir, observando a contagem no menu CRM.
- Criar compromisso sobreposto a visita agendada do mesmo corretor e vice-versa: salvar com aviso. Horários contíguos não conflitam. Lembretes são pontos no tempo, não bloqueiam horários.
- Como administrador, filtrar agenda por corretor e cadastrar para ele. Compromissos administrativos sem corretor pertencem à conta administrativa; administrador vê a equipe toda.
- Como corretor autorizado, verificar somente os próprios compromissos, visitas do próprio lead e lembretes dos seus leads. Sem permissão de agenda, menu e endpoints ficam inacessíveis.
- Conferir calendário mensal e lista semanal em celular, grade de horas semanal em desktop.
- Testar datas: `node --test apps/web/src/utils/agenda-datas.test.mjs`.
