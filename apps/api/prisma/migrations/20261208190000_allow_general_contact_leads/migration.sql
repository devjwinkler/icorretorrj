BEGIN;

ALTER TABLE "leads"
    ALTER COLUMN "imovel_id_snapshot" DROP NOT NULL,
    ALTER COLUMN "titulo_imovel" DROP NOT NULL,
    ALTER COLUMN "slug_imovel" DROP NOT NULL,
    ALTER COLUMN "categoria_imovel" DROP NOT NULL,
    ALTER COLUMN "cidade_imovel" DROP NOT NULL,
    ALTER COLUMN "estado_imovel" DROP NOT NULL,
    ALTER COLUMN "preco_imovel" DROP NOT NULL,
    ALTER COLUMN "finalidade_imovel" DROP NOT NULL;

COMMIT;
