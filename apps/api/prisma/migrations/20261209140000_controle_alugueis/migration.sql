BEGIN;

CREATE TABLE "proprietarios_aluguel" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(160) NOT NULL,
    "cpf" VARCHAR(11) NOT NULL,
    "whatsapp" VARCHAR(15) NOT NULL,
    "email" VARCHAR(255),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "proprietarios_aluguel_pkey" PRIMARY KEY ("id"),
    CHECK ("cpf" ~ '^[0-9]{11}$'),
    CHECK ("whatsapp" ~ '^[0-9]{10,15}$')
);
CREATE UNIQUE INDEX "proprietarios_aluguel_cpf_key" ON "proprietarios_aluguel"("cpf");
CREATE INDEX "proprietarios_aluguel_nome_id_idx" ON "proprietarios_aluguel"("nome", "id");

CREATE TABLE "inquilinos_aluguel" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(160) NOT NULL,
    "cpf" VARCHAR(11) NOT NULL,
    "whatsapp" VARCHAR(15) NOT NULL,
    "email" VARCHAR(255),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "inquilinos_aluguel_pkey" PRIMARY KEY ("id"),
    CHECK ("cpf" ~ '^[0-9]{11}$'),
    CHECK ("whatsapp" ~ '^[0-9]{10,15}$')
);
CREATE UNIQUE INDEX "inquilinos_aluguel_cpf_key" ON "inquilinos_aluguel"("cpf");
CREATE INDEX "inquilinos_aluguel_nome_id_idx" ON "inquilinos_aluguel"("nome", "id");

CREATE TABLE "contratos_aluguel" (
    "id" UUID NOT NULL,
    "proprietario_id" UUID NOT NULL,
    "inquilino_id" UUID NOT NULL,
    "rua" VARCHAR(180) NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "complemento" VARCHAR(100),
    "bairro" VARCHAR(100) NOT NULL,
    "cidade" VARCHAR(100) NOT NULL,
    "uf" CHAR(2) NOT NULL,
    "inicio" DATE NOT NULL,
    "termino" DATE NOT NULL,
    "primeiro_vencimento" DATE NOT NULL,
    "valor_aluguel" DECIMAL(14,2) NOT NULL,
    "tipo_taxa_locacao" VARCHAR(10) NOT NULL,
    "taxa_locacao" DECIMAL(14,2) NOT NULL,
    "tipo_taxa_administracao" VARCHAR(10) NOT NULL,
    "taxa_administracao" DECIMAL(14,2) NOT NULL,
    "multa_percentual" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "tolerancia_dias" INTEGER NOT NULL DEFAULT 5,
    "tipo_tolerancia" VARCHAR(8) NOT NULL DEFAULT 'UTEIS',
    "multa_imobiliaria_percentual" DECIMAL(5,2) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "contratos_aluguel_pkey" PRIMARY KEY ("id"),
    CHECK ("termino" >= "inicio" AND "primeiro_vencimento" BETWEEN "inicio" AND "termino"),
    CHECK ("valor_aluguel" > 0),
    CHECK (("tipo_taxa_locacao" = 'PERCENTUAL' AND "taxa_locacao" BETWEEN 0 AND 100) OR ("tipo_taxa_locacao" = 'FIXA' AND "taxa_locacao" BETWEEN 0 AND "valor_aluguel")),
    CHECK (("tipo_taxa_administracao" = 'PERCENTUAL' AND "taxa_administracao" BETWEEN 0 AND 100) OR ("tipo_taxa_administracao" = 'FIXA' AND "taxa_administracao" BETWEEN 0 AND "valor_aluguel")),
    CHECK ("multa_percentual" BETWEEN 0 AND 100),
    CHECK ("multa_imobiliaria_percentual" BETWEEN 0 AND 100),
    CHECK ("tolerancia_dias" BETWEEN 0 AND 365 AND "tipo_tolerancia" IN ('UTEIS', 'CORRIDOS')),
    CONSTRAINT "contratos_aluguel_proprietario_id_fkey" FOREIGN KEY ("proprietario_id") REFERENCES "proprietarios_aluguel"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contratos_aluguel_inquilino_id_fkey" FOREIGN KEY ("inquilino_id") REFERENCES "inquilinos_aluguel"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "contratos_aluguel_proprietario_id_idx" ON "contratos_aluguel"("proprietario_id");
CREATE INDEX "contratos_aluguel_inquilino_id_idx" ON "contratos_aluguel"("inquilino_id");
CREATE INDEX "contratos_aluguel_termino_id_idx" ON "contratos_aluguel"("termino", "id");

COMMIT;
