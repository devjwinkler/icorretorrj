BEGIN;

CREATE TYPE "CrmEtapa" AS ENUM ('NOVO_LEAD', 'EM_ATENDIMENTO', 'VISITA_AGENDADA', 'VISITA_REALIZADA', 'EM_NEGOCIACAO', 'FECHADO', 'PERDIDO');
CREATE TYPE "CrmOrigem" AS ENUM ('SITE', 'INDICACAO', 'PRESENCIAL', 'WHATSAPP', 'OUTROS');
CREATE TYPE "CrmVisitaStatus" AS ENUM ('AGENDADA', 'REALIZADA', 'CANCELADA', 'NAO_COMPARECEU');

CREATE TABLE "clientes" (
  "id" UUID PRIMARY KEY, "nome" VARCHAR(160) NOT NULL CHECK (length(btrim("nome")) > 0),
  "whatsapp" VARCHAR(15) NOT NULL CHECK ("whatsapp" ~ '^[1-9][0-9]{7,14}$'),
  "cpf" VARCHAR(11) CHECK ("cpf" ~ '^[0-9]{11}$'), "email" VARCHAR(255),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "atualizado_em" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "clientes_cpf_key" ON "clientes" ("cpf");
CREATE INDEX "clientes_whatsapp_idx" ON "clientes" ("whatsapp");
CREATE INDEX "clientes_nome_id_idx" ON "clientes" ("nome", "id");

ALTER TABLE "leads"
  ALTER COLUMN "chave_idempotencia" DROP NOT NULL,
  ALTER COLUMN "tipo_destino" DROP NOT NULL,
  ALTER COLUMN "nome_destino" DROP NOT NULL,
  ALTER COLUMN "whatsapp_destino" DROP NOT NULL,
  ALTER COLUMN "link_whatsapp" DROP NOT NULL,
  ADD COLUMN "bairro_imovel" VARCHAR(100),
  ADD COLUMN "cliente_id" UUID REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "responsavel_id" UUID REFERENCES "corretores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN "origem" "CrmOrigem" NOT NULL DEFAULT 'SITE',
  ADD COLUMN "etapa" "CrmEtapa" NOT NULL DEFAULT 'NOVO_LEAD',
  ADD COLUMN "orcamento" DECIMAL(14,2) CHECK ("orcamento" >= 0),
  ADD COLUMN "bairros_interesse" VARCHAR(500),
  ADD COLUMN "motivo_perda" VARCHAR(500),
  ADD COLUMN "valor_negociado" DECIMAL(14,2) CHECK ("valor_negociado" > 0),
  ADD COLUMN "comissao" DECIMAL(14,2) CHECK ("comissao" >= 0),
  ADD COLUMN "fechado_em" DATE,
  ADD COLUMN "atendimento_iniciado_em" TIMESTAMP(3);
UPDATE "leads" SET "responsavel_id" = "corretor_id",
  "etapa" = CASE "status" WHEN 'ENCAMINHADO' THEN 'NOVO_LEAD'::"CrmEtapa"
  WHEN 'EM_ATENDIMENTO' THEN 'EM_ATENDIMENTO'::"CrmEtapa"
  WHEN 'CONCLUIDO' THEN 'EM_ATENDIMENTO'::"CrmEtapa"
  WHEN 'NAO_CONVERTIDO' THEN 'PERDIDO'::"CrmEtapa" END;
UPDATE "leads" l SET "bairro_imovel" = i."bairro" FROM "imoveis" i WHERE l."imovel_id" = i."id";
ALTER TABLE "leads" ADD CONSTRAINT "leads_crm_captacao_check" CHECK (
  ("origem" = 'SITE' AND "chave_idempotencia" IS NOT NULL AND "tipo_destino" IS NOT NULL AND "nome_destino" IS NOT NULL AND "whatsapp_destino" IS NOT NULL AND "link_whatsapp" IS NOT NULL)
  OR ("origem" <> 'SITE' AND "chave_idempotencia" IS NULL AND "tipo_destino" IS NULL AND "nome_destino" IS NULL AND "whatsapp_destino" IS NULL AND "link_whatsapp" IS NULL AND "corretor_id" IS NULL AND "cliente_id" IS NOT NULL)
);
CREATE INDEX "leads_cliente_id_idx" ON "leads" ("cliente_id");
CREATE INDEX "leads_responsavel_id_etapa_idx" ON "leads" ("responsavel_id", "etapa");
CREATE INDEX "leads_etapa_criado_em_idx" ON "leads" ("etapa", "criado_em");

CREATE TABLE "lead_historicos" (
  "id" UUID PRIMARY KEY, "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "admin_id" UUID REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "tipo" VARCHAR(32) NOT NULL, "descricao" VARCHAR(2000) NOT NULL CHECK (length(btrim("descricao")) > 0),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "lead_historicos_lead_id_criado_em_idx" ON "lead_historicos" ("lead_id", "criado_em");

CREATE TABLE "lead_visitas" (
  "id" UUID PRIMARY KEY, "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "corretor_id" UUID REFERENCES "corretores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "imovel_id" UUID REFERENCES "imoveis"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "titulo_imovel" VARCHAR(180), "inicio" TIMESTAMP(3) NOT NULL, "fim" TIMESTAMP(3) NOT NULL,
  "status" "CrmVisitaStatus" NOT NULL DEFAULT 'AGENDADA', "observacoes" VARCHAR(2000),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "atualizado_em" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lead_visitas_periodo_check" CHECK ("fim" > "inicio")
);
CREATE INDEX "lead_visitas_lead_id_idx" ON "lead_visitas" ("lead_id");
CREATE INDEX "lead_visitas_imovel_id_idx" ON "lead_visitas" ("imovel_id");
CREATE INDEX "lead_visitas_corretor_id_inicio_idx" ON "lead_visitas" ("corretor_id", "inicio");
CREATE INDEX "lead_visitas_inicio_status_idx" ON "lead_visitas" ("inicio", "status");

CREATE TABLE "lead_lembretes" (
  "id" UUID PRIMARY KEY, "lead_id" UUID NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "titulo" VARCHAR(160) NOT NULL CHECK (length(btrim("titulo")) > 0), "descricao" VARCHAR(2000),
  "prazo" TIMESTAMP(3) NOT NULL, "concluido_em" TIMESTAMP(3),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "atualizado_em" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "lead_lembretes_lead_id_idx" ON "lead_lembretes" ("lead_id");
CREATE INDEX "lead_lembretes_concluido_em_prazo_idx" ON "lead_lembretes" ("concluido_em", "prazo");
COMMIT;
