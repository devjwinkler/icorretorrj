BEGIN;
CREATE TABLE "agenda_compromissos" (
  "id" UUID PRIMARY KEY,
  "admin_id" UUID NOT NULL REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "corretor_id" UUID REFERENCES "corretores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "titulo" VARCHAR(160) NOT NULL CHECK (length(btrim("titulo")) > 0),
  "tipo" VARCHAR(20) NOT NULL CHECK ("tipo" IN ('REUNIAO', 'PESSOAL')),
  "inicio" TIMESTAMP(3) NOT NULL,
  "fim" TIMESTAMP(3) NOT NULL,
  "local" VARCHAR(250),
  "observacoes" VARCHAR(2000),
  "status" VARCHAR(20) NOT NULL DEFAULT 'AGENDADO' CHECK ("status" IN ('AGENDADO','CONCLUIDO','CANCELADO')),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "agenda_compromissos_periodo_check" CHECK ("fim" > "inicio")
);
CREATE INDEX "agenda_compromissos_inicio_idx" ON "agenda_compromissos"("inicio");
CREATE INDEX "agenda_compromissos_corretor_id_inicio_idx" ON "agenda_compromissos"("corretor_id","inicio");
CREATE INDEX "agenda_compromissos_admin_id_inicio_idx" ON "agenda_compromissos"("admin_id","inicio");
COMMIT;
