BEGIN;

-- CreateTable
CREATE TABLE "planos_parcelas" (
    "id" UUID NOT NULL,
    "comprador" VARCHAR(160) NOT NULL,
    "imovel_id" UUID,
    "titulo_imovel" VARCHAR(180) NOT NULL,
    "endereco_imovel" TEXT NOT NULL,
    "valor_total" DECIMAL(14,2) NOT NULL,
    "valor_mensal" DECIMAL(14,2) NOT NULL,
    "primeiro_vencimento" DATE NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK ("valor_total" > 0 AND "valor_mensal" > 0),
    CONSTRAINT "planos_parcelas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcelas" (
    "id" UUID NOT NULL,
    "plano_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "vencimento" DATE NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "paga" BOOLEAN NOT NULL DEFAULT false,

    CHECK ("numero" > 0 AND "valor" > 0),
    CONSTRAINT "parcelas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "planos_parcelas_imovel_id_idx" ON "planos_parcelas"("imovel_id");

-- CreateIndex
CREATE UNIQUE INDEX "parcelas_plano_id_numero_key" ON "parcelas"("plano_id", "numero");

-- AddForeignKey
ALTER TABLE "planos_parcelas" ADD CONSTRAINT "planos_parcelas_imovel_id_fkey" FOREIGN KEY ("imovel_id") REFERENCES "imoveis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcelas" ADD CONSTRAINT "parcelas_plano_id_fkey" FOREIGN KEY ("plano_id") REFERENCES "planos_parcelas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
