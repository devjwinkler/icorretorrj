-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TipoImovel" AS ENUM ('CASA', 'APARTAMENTO', 'TERRENO', 'COMERCIAL', 'RURAL', 'OUTRO');

-- CreateEnum
CREATE TYPE "FinalidadeImovel" AS ENUM ('VENDA', 'ALUGUEL', 'VENDA_E_ALUGUEL');

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "senha_hash" VARCHAR(255) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ultimo_login_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imoveis" (
    "id" UUID NOT NULL,
    "titulo" VARCHAR(180) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "descricao" TEXT NOT NULL,
    "tipo" "TipoImovel" NOT NULL,
    "finalidade" "FinalidadeImovel" NOT NULL,
    "preco_total" DECIMAL(14,2) NOT NULL,
    "entrada" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cep" VARCHAR(9),
    "logradouro" VARCHAR(180),
    "numero" VARCHAR(20),
    "complemento" VARCHAR(100),
    "bairro" VARCHAR(100),
    "cidade" VARCHAR(100) NOT NULL,
    "estado" CHAR(2) NOT NULL,
    "quartos" INTEGER NOT NULL DEFAULT 0,
    "banheiros" INTEGER NOT NULL DEFAULT 0,
    "vagas" INTEGER NOT NULL DEFAULT 0,
    "area_privativa" DECIMAL(10,2),
    "publicado" BOOLEAN NOT NULL DEFAULT false,
    "publicado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "criado_por_id" UUID NOT NULL,

    CONSTRAINT "imoveis_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "imoveis_preco_total_positivo" CHECK ("preco_total" > 0),
    CONSTRAINT "imoveis_entrada_nao_negativa" CHECK ("entrada" >= 0),
    CONSTRAINT "imoveis_entrada_nao_maior_que_preco" CHECK ("entrada" <= "preco_total")
);

-- CreateTable
CREATE TABLE "fotos" (
    "id" UUID NOT NULL,
    "imovel_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "cloudinary_public_id" VARCHAR(255) NOT NULL,
    "texto_alternativo" VARCHAR(180),
    "ordem" INTEGER NOT NULL,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "largura" INTEGER,
    "altura" INTEGER,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fotos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fotos_ordem_nao_negativa" CHECK ("ordem" >= 0)
);

-- CreateTable
CREATE TABLE "configuracoes" (
    "id" UUID NOT NULL,
    "chave" VARCHAR(100) NOT NULL,
    "valor" JSONB NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "atualizado_por_id" UUID,

    CONSTRAINT "configuracoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admins_email_key" ON "admins"("email");

-- CreateIndex
CREATE UNIQUE INDEX "imoveis_slug_key" ON "imoveis"("slug");

-- CreateIndex
CREATE INDEX "imoveis_publicado_publicado_em_idx" ON "imoveis"("publicado", "publicado_em");

-- CreateIndex
CREATE INDEX "imoveis_cidade_estado_idx" ON "imoveis"("cidade", "estado");

-- CreateIndex
CREATE INDEX "imoveis_criado_por_id_idx" ON "imoveis"("criado_por_id");

-- CreateIndex
CREATE UNIQUE INDEX "fotos_cloudinary_public_id_key" ON "fotos"("cloudinary_public_id");

-- CreateIndex
CREATE UNIQUE INDEX "fotos_imovel_id_ordem_key" ON "fotos"("imovel_id", "ordem");

-- CreateIndex
CREATE INDEX "fotos_imovel_id_principal_idx" ON "fotos"("imovel_id", "principal");

-- CreateIndex
CREATE UNIQUE INDEX "fotos_uma_principal_por_imovel" ON "fotos"("imovel_id") WHERE "principal" = true;

-- CreateIndex
CREATE UNIQUE INDEX "configuracoes_chave_key" ON "configuracoes"("chave");

-- AddForeignKey
ALTER TABLE "imoveis" ADD CONSTRAINT "imoveis_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_imovel_id_fkey" FOREIGN KEY ("imovel_id") REFERENCES "imoveis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configuracoes" ADD CONSTRAINT "configuracoes_atualizado_por_id_fkey" FOREIGN KEY ("atualizado_por_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
