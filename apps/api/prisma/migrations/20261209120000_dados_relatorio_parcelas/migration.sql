BEGIN;

ALTER TABLE "planos_parcelas"
    ALTER COLUMN "titulo_imovel" DROP NOT NULL,
    ALTER COLUMN "endereco_imovel" DROP NOT NULL,
    ADD COLUMN "cpf" VARCHAR(11),
    ADD COLUMN "rua" VARCHAR(180),
    ADD COLUMN "numero" VARCHAR(20),
    ADD COLUMN "complemento" VARCHAR(100),
    ADD COLUMN "bairro" VARCHAR(100),
    ADD COLUMN "cidade" VARCHAR(100),
    ADD COLUMN "uf" CHAR(2),
    ADD COLUMN "nome_arquivo_pdf" VARCHAR(120) NOT NULL DEFAULT 'Relatório administrativo de parcelas';

COMMIT;
