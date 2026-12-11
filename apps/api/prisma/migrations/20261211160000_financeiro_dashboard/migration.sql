CREATE TABLE "despesas_financeiras" (
 "id" UUID PRIMARY KEY, "descricao" VARCHAR(160) NOT NULL, "categoria" VARCHAR(80) NOT NULL,
 "valor" DECIMAL(14,2) NOT NULL CHECK ("valor" > 0), "vencimento" DATE NOT NULL,
 "recorrente" BOOLEAN NOT NULL DEFAULT false, "encerrada_em" DATE
);
CREATE TABLE "pagamentos_despesas" (
 "id" UUID PRIMARY KEY, "despesa_id" UUID NOT NULL REFERENCES "despesas_financeiras"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "competencia" DATE NOT NULL, "valor" DECIMAL(14,2) NOT NULL CHECK ("valor" > 0),
 "descricao" VARCHAR(160) NOT NULL, "categoria" VARCHAR(80) NOT NULL, "paga_em" DATE NOT NULL
);
CREATE UNIQUE INDEX "pagamentos_despesas_despesa_id_competencia_key" ON "pagamentos_despesas"("despesa_id","competencia");
CREATE INDEX "pagamentos_despesas_paga_em_idx" ON "pagamentos_despesas"("paga_em");
CREATE TABLE "receitas_financeiras" (
 "id" UUID PRIMARY KEY, "lead_id" UUID REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "tipo" VARCHAR(12) NOT NULL CHECK ("tipo" IN ('VENDA','OUTRA')),
 "descricao" VARCHAR(160) NOT NULL, "valor" DECIMAL(14,2) NOT NULL CHECK ("valor" > 0), "recebida_em" DATE NOT NULL
);
CREATE UNIQUE INDEX "receitas_financeiras_lead_id_key" ON "receitas_financeiras"("lead_id");
CREATE INDEX "receitas_financeiras_recebida_em_idx" ON "receitas_financeiras"("recebida_em");
