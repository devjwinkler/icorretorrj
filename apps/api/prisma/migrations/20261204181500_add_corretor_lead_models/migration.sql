BEGIN;

CREATE TYPE "LeadStatus" AS ENUM (
    'ENCAMINHADO',
    'EM_ATENDIMENTO',
    'CONCLUIDO',
    'NAO_CONVERTIDO'
);

CREATE TYPE "LeadDestinoTipo" AS ENUM (
    'CORRETOR',
    'INSTITUCIONAL'
);

CREATE TABLE "corretores" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "whatsapp" VARCHAR(15) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corretores_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "corretores_nome_check"
        CHECK (length(btrim("nome")) > 0),
    CONSTRAINT "corretores_whatsapp_check"
        CHECK ("whatsapp" ~ '^[1-9][0-9]{7,14}$')
);

CREATE INDEX "corretores_fila_idx"
    ON "corretores" ("ativo", "criado_em", "id");

CREATE TABLE "leads_chaves_idempotencia" (
    "chave" UUID NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leads_chaves_idempotencia_pkey" PRIMARY KEY ("chave")
);

CREATE TABLE "estado_rodizio" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "ultimo_corretor_criado_em" TIMESTAMP(3),
    "ultimo_corretor_id" UUID,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "estado_rodizio_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "estado_rodizio_singleton_check" CHECK ("id" = 1),
    CONSTRAINT "estado_rodizio_cursor_check"
        CHECK (
            ("ultimo_corretor_criado_em" IS NULL AND "ultimo_corretor_id" IS NULL)
            OR
            ("ultimo_corretor_criado_em" IS NOT NULL AND "ultimo_corretor_id" IS NOT NULL)
        )
);

CREATE FUNCTION "proteger_estado_rodizio_linha"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'A linha singleton de estado_rodizio não pode ser excluída.';
    END IF;

    IF TG_OP = 'UPDATE' AND NEW."id" IS DISTINCT FROM OLD."id" THEN
        RAISE EXCEPTION 'O ID da linha singleton de estado_rodizio não pode ser alterado.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "estado_rodizio_impedir_delete"
    BEFORE DELETE ON "estado_rodizio"
    FOR EACH ROW
    EXECUTE FUNCTION "proteger_estado_rodizio_linha"();

CREATE TRIGGER "estado_rodizio_impedir_alteracao_id"
    BEFORE UPDATE OF "id" ON "estado_rodizio"
    FOR EACH ROW
    EXECUTE FUNCTION "proteger_estado_rodizio_linha"();

CREATE FUNCTION "impedir_truncate_estado_rodizio"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'A tabela estado_rodizio não pode ser truncada.';
END;
$$;

CREATE TRIGGER "estado_rodizio_impedir_truncate"
    BEFORE TRUNCATE ON "estado_rodizio"
    FOR EACH STATEMENT
    EXECUTE FUNCTION "impedir_truncate_estado_rodizio"();

INSERT INTO "estado_rodizio" (
    "id",
    "ultimo_corretor_criado_em",
    "ultimo_corretor_id",
    "atualizado_em"
)
VALUES (1, NULL, NULL, CURRENT_TIMESTAMP);

CREATE TABLE "leads" (
    "id" UUID NOT NULL,
    "chave_idempotencia" UUID NOT NULL,
    "status" "LeadStatus" NOT NULL DEFAULT 'ENCAMINHADO',
    "tipo_destino" "LeadDestinoTipo" NOT NULL,
    "corretor_id" UUID,
    "imovel_id" UUID,
    "nome_destino" TEXT NOT NULL,
    "whatsapp_destino" VARCHAR(15) NOT NULL,
    "imovel_id_snapshot" UUID NOT NULL,
    "titulo_imovel" VARCHAR(180) NOT NULL,
    "slug_imovel" VARCHAR(200) NOT NULL,
    "categoria_imovel" VARCHAR(100) NOT NULL,
    "cidade_imovel" VARCHAR(100) NOT NULL,
    "estado_imovel" CHAR(2) NOT NULL,
    "preco_imovel" DECIMAL(14,2) NOT NULL,
    "finalidade_imovel" "FinalidadeImovel" NOT NULL,
    "link_whatsapp" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "leads_chave_idempotencia_key"
        UNIQUE ("chave_idempotencia"),
    CONSTRAINT "leads_nome_destino_check"
        CHECK (length(btrim("nome_destino")) > 0),
    CONSTRAINT "leads_whatsapp_destino_check"
        CHECK ("whatsapp_destino" ~ '^[1-9][0-9]{7,14}$'),
    CONSTRAINT "leads_tipo_destino_corretor_check"
        CHECK (
            ("tipo_destino" = 'CORRETOR' AND "corretor_id" IS NOT NULL)
            OR
            ("tipo_destino" = 'INSTITUCIONAL' AND "corretor_id" IS NULL)
        ),
    CONSTRAINT "leads_chave_idempotencia_fkey"
        FOREIGN KEY ("chave_idempotencia")
        REFERENCES "leads_chaves_idempotencia" ("chave")
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT "leads_corretor_id_fkey"
        FOREIGN KEY ("corretor_id")
        REFERENCES "corretores" ("id")
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT "leads_imovel_id_fkey"
        FOREIGN KEY ("imovel_id")
        REFERENCES "imoveis" ("id")
        ON DELETE SET NULL
        ON UPDATE CASCADE
);

CREATE INDEX "leads_corretor_id_criado_em_idx"
    ON "leads" ("corretor_id", "criado_em");

CREATE INDEX "leads_imovel_id_criado_em_idx"
    ON "leads" ("imovel_id", "criado_em");

CREATE INDEX "leads_status_criado_em_idx"
    ON "leads" ("status", "criado_em");

CREATE INDEX "leads_criado_em_idx"
    ON "leads" ("criado_em");

COMMIT;
