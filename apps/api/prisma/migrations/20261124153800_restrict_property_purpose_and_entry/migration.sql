BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "imoveis"
        WHERE "finalidade" = 'VENDA_E_ALUGUEL'::"FinalidadeImovel"
           OR (
               "finalidade" = 'ALUGUEL'::"FinalidadeImovel"
               AND "entrada" IS NOT NULL
           )
    ) THEN
        RAISE EXCEPTION USING
            MESSAGE = 'Migration interrompida: existem imóveis incompatíveis com as novas regras.',
            HINT = 'Ajuste as finalidades e remova a entrada dos imóveis de aluguel; nenhum imóvel ou foto foi excluído.';
    END IF;
END;
$$;

-- PostgreSQL does not support dropping an enum value directly.
ALTER TYPE "FinalidadeImovel" RENAME TO "FinalidadeImovel_old";
CREATE TYPE "FinalidadeImovel" AS ENUM ('VENDA', 'ALUGUEL');

ALTER TABLE "imoveis"
    ALTER COLUMN "finalidade" TYPE "FinalidadeImovel"
    USING "finalidade"::text::"FinalidadeImovel";

DROP TYPE "FinalidadeImovel_old";

ALTER TABLE "imoveis"
    ADD CONSTRAINT "imoveis_entrada_somente_venda"
    CHECK (
        "finalidade" <> 'ALUGUEL'::"FinalidadeImovel"
        OR "entrada" IS NULL
    );

COMMIT;
