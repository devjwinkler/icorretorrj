ALTER TABLE "admins" ADD COLUMN "corretor_id" UUID, ADD COLUMN "permissoes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "admins_corretor_id_key" ON "admins"("corretor_id");
ALTER TABLE "admins" ADD CONSTRAINT "admins_corretor_id_fkey" FOREIGN KEY ("corretor_id") REFERENCES "corretores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admins" ADD CONSTRAINT "admins_permissoes_check" CHECK (
  "permissoes" <@ ARRAY['imoveis','imoveis_criar','imoveis_editar','crm','agenda','financeiro','parcelas','alugueis']::TEXT[]
  AND ("corretor_id" IS NOT NULL OR cardinality("permissoes") = 0)
  AND (NOT ('agenda' = ANY("permissoes")) OR 'crm' = ANY("permissoes"))
  AND (NOT ("permissoes" && ARRAY['imoveis_criar','imoveis_editar','crm']::TEXT[]) OR 'imoveis' = ANY("permissoes"))
);
