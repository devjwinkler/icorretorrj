BEGIN;
ALTER TABLE "contratos_aluguel" ADD COLUMN "feriados" DATE[] NOT NULL DEFAULT ARRAY[]::DATE[];

CREATE TABLE "mensalidades_aluguel" (
  "id" UUID PRIMARY KEY,
  "contrato_id" UUID NOT NULL REFERENCES "contratos_aluguel"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "numero" INTEGER NOT NULL CHECK ("numero" > 0),
  "vencimento" DATE NOT NULL,
  "valor_aluguel" DECIMAL(14,2) NOT NULL CHECK ("valor_aluguel" > 0),
  "tipo_taxa" VARCHAR(10) NOT NULL CHECK ("tipo_taxa" IN ('LOCACAO','ADMIN')),
  "valor_taxa" DECIMAL(14,2) NOT NULL CHECK ("valor_taxa" BETWEEN 0 AND "valor_aluguel"),
  "multa_percentual" DECIMAL(5,2) NOT NULL CHECK ("multa_percentual" BETWEEN 0 AND 100),
  "tolerancia_dias" INTEGER NOT NULL CHECK ("tolerancia_dias" BETWEEN 0 AND 365),
  "tipo_tolerancia" VARCHAR(8) NOT NULL CHECK ("tipo_tolerancia" IN ('UTEIS','CORRIDOS')),
  "multa_imobiliaria_percentual" DECIMAL(5,2) NOT NULL CHECK ("multa_imobiliaria_percentual" BETWEEN 0 AND 100),
  "paga_em" DATE,
  "multa_cobrada" DECIMAL(14,2),
  "multa_imobiliaria" DECIMAL(14,2),
  "repassada_em" DATE,
  "cancelada" BOOLEAN NOT NULL DEFAULT false,
  CHECK (("paga_em" IS NULL AND "multa_cobrada" IS NULL AND "multa_imobiliaria" IS NULL)
    OR ("paga_em" IS NOT NULL AND "multa_cobrada" IS NOT NULL AND "multa_imobiliaria" IS NOT NULL
      AND "multa_cobrada" BETWEEN 0 AND "valor_aluguel" AND "multa_imobiliaria" BETWEEN 0 AND "multa_cobrada")),
  CHECK ("repassada_em" IS NULL OR ("paga_em" IS NOT NULL AND "repassada_em" >= "paga_em")),
  CHECK (NOT "cancelada" OR "paga_em" IS NULL)
);
CREATE UNIQUE INDEX "mensalidades_aluguel_contrato_id_numero_key" ON "mensalidades_aluguel"("contrato_id", "numero");
CREATE INDEX "mensalidades_aluguel_vencimento_id_idx" ON "mensalidades_aluguel"("vencimento", "id");

-- A data original ancora todos os vencimentos, inclusive após fevereiro.
INSERT INTO "mensalidades_aluguel" (
  "id", "contrato_id", "numero", "vencimento", "valor_aluguel", "tipo_taxa", "valor_taxa",
  "multa_percentual", "tolerancia_dias", "tipo_tolerancia", "multa_imobiliaria_percentual"
)
SELECT gen_random_uuid(), c.id, n + 1, (c.primeiro_vencimento + n * INTERVAL '1 month')::date,
  c.valor_aluguel, CASE WHEN n = 0 THEN 'LOCACAO' ELSE 'ADMIN' END,
  CASE WHEN n = 0 THEN
    CASE WHEN c.tipo_taxa_locacao = 'FIXA' THEN c.taxa_locacao ELSE round(c.valor_aluguel * c.taxa_locacao / 100, 2) END
  ELSE
    CASE WHEN c.tipo_taxa_administracao = 'FIXA' THEN c.taxa_administracao ELSE round(c.valor_aluguel * c.taxa_administracao / 100, 2) END
  END,
  c.multa_percentual, c.tolerancia_dias, c.tipo_tolerancia, c.multa_imobiliaria_percentual
FROM "contratos_aluguel" c
CROSS JOIN LATERAL generate_series(0, ((extract(year FROM c.termino) - extract(year FROM c.primeiro_vencimento)) * 12
  + extract(month FROM c.termino) - extract(month FROM c.primeiro_vencimento))::integer) n
WHERE (c.primeiro_vencimento + n * INTERVAL '1 month')::date <= c.termino;
COMMIT;
