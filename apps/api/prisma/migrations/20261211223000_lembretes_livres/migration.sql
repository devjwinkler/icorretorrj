BEGIN;
ALTER TABLE "agenda_compromissos" DROP CONSTRAINT "agenda_compromissos_tipo_check";
ALTER TABLE "agenda_compromissos" ADD CONSTRAINT "agenda_compromissos_tipo_check"
CHECK ("tipo" IN ('REUNIAO', 'PESSOAL', 'LEMBRETE'));
COMMIT;
