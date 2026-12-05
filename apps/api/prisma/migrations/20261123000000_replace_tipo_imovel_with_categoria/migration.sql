BEGIN;

-- CreateTable
CREATE TABLE "categorias_imoveis" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categorias_imoveis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categorias_imoveis_slug_key" ON "categorias_imoveis"("slug");

-- CreateIndex
CREATE INDEX "categorias_imoveis_ativa_nome_idx" ON "categorias_imoveis"("ativa", "nome");

-- Seed legacy categories with deterministic IDs to support the data conversion below.
INSERT INTO "categorias_imoveis" ("id", "nome", "slug", "atualizado_em") VALUES
    ('00000000-0000-4000-8000-000000000001', 'Casa', 'casa', CURRENT_TIMESTAMP),
    ('00000000-0000-4000-8000-000000000002', 'Apartamento', 'apartamento', CURRENT_TIMESTAMP),
    ('00000000-0000-4000-8000-000000000003', 'Terreno', 'terreno', CURRENT_TIMESTAMP),
    ('00000000-0000-4000-8000-000000000004', 'Comercial', 'comercial', CURRENT_TIMESTAMP),
    ('00000000-0000-4000-8000-000000000005', 'Rural', 'rural', CURRENT_TIMESTAMP),
    ('00000000-0000-4000-8000-000000000006', 'Outro', 'outro', CURRENT_TIMESTAMP);

-- AlterTable
ALTER TABLE "imoveis" ADD COLUMN "categoria_id" UUID;

-- Backfill each legacy enum value with its corresponding initial category.
UPDATE "imoveis" AS "imovel"
SET "categoria_id" = "categoria"."id"
FROM "categorias_imoveis" AS "categoria"
WHERE "categoria"."slug" = CASE "imovel"."tipo"::text
    WHEN 'CASA' THEN 'casa'
    WHEN 'APARTAMENTO' THEN 'apartamento'
    WHEN 'TERRENO' THEN 'terreno'
    WHEN 'COMERCIAL' THEN 'comercial'
    WHEN 'RURAL' THEN 'rural'
    WHEN 'OUTRO' THEN 'outro'
END;

-- Abort before making the column mandatory if a legacy value was not converted.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "imoveis" WHERE "categoria_id" IS NULL) THEN
        RAISE EXCEPTION 'Não foi possível converter todos os tipos de imóveis em categorias.';
    END IF;
END $$;

-- AlterTable
ALTER TABLE "imoveis" ALTER COLUMN "categoria_id" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "imoveis" ADD CONSTRAINT "imoveis_categoria_id_fkey"
    FOREIGN KEY ("categoria_id") REFERENCES "categorias_imoveis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "imoveis_categoria_id_idx" ON "imoveis"("categoria_id");

-- AlterTable
ALTER TABLE "imoveis" DROP COLUMN "tipo";

-- DropEnum
DROP TYPE "TipoImovel";

COMMIT;
