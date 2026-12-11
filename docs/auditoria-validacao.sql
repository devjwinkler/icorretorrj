-- Execute como postgres no banco local migrado, com -v papel=icorretor_user.
-- A transação externa sempre termina em ROLLBACK; nenhum dado de teste é salvo.
\set ON_ERROR_STOP on
BEGIN;
SELECT gen_random_uuid() AS ator, gen_random_uuid() AS cliente, gen_random_uuid() AS sessao, gen_random_uuid() AS categoria \gset
SELECT set_config('icorretor.audit_actor', :'ator', true),
       set_config('icorretor.audit_logout', '', true),
       set_config('icorretor.teste_cliente', :'cliente', true),
       set_config('icorretor.teste_categoria', :'categoria', true);

INSERT INTO public.admins (id,nome,email,senha_hash,ativo,atualizado_em)
VALUES (:'ator','Auditoria temporária', :'ator' || '@example.invalid', 'hash-ficticio',true,CURRENT_TIMESTAMP);
INSERT INTO public.sessoes (id,admin_id,token_hash,csrf_token_hash,expira_em)
VALUES (:'sessao',:'ator',replace(:'sessao','-','') || replace(:'sessao','-',''),
       replace(:'ator','-','') || replace(:'ator','-',''),CURRENT_TIMESTAMP + interval '1 hour');

SET LOCAL ROLE :"papel";
INSERT INTO public.clientes (id,nome,whatsapp,cpf,email,atualizado_em)
VALUES (:'cliente','Cliente temporário','5521999991234',NULL,'privado@example.invalid',CURRENT_TIMESTAMP);
UPDATE public.clientes SET whatsapp='5521999994321', nome='Cliente alterado' WHERE id=:'cliente';
UPDATE public.clientes SET nome=nome WHERE id=:'cliente';
SAVEPOINT teste_reversao;
INSERT INTO public.categorias_imoveis (id,nome,slug,atualizado_em)
VALUES (:'categoria','Categoria temporária',:'categoria',CURRENT_TIMESTAMP);
ROLLBACK TO SAVEPOINT teste_reversao;
SELECT set_config('icorretor.audit_logout','1',true);
UPDATE public.sessoes SET revogada_em=CURRENT_TIMESTAMP WHERE id=:'sessao';
SELECT set_config('icorretor.audit_logout','',true);

DO $$
DECLARE
  ator uuid := current_setting('icorretor.audit_actor')::uuid;
  cliente uuid := current_setting('icorretor.teste_cliente')::uuid;
  categoria uuid := current_setting('icorretor.teste_categoria')::uuid;
BEGIN
  IF (SELECT count(*) FROM public.atividades_auditoria WHERE registro_id=cliente AND ator_id=ator AND ator_nome='Auditoria temporária') <> 2 THEN
    RAISE EXCEPTION 'Cadastro/alteração, ator ou supressão de no-op incorretos';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.atividades_auditoria WHERE registro_id=cliente AND acao='ALTERACAO'
      AND alteracoes @> '[{"campo":"whatsapp","antes":"Valor protegido","depois":"Valor protegido","oculto":true}]') THEN
    RAISE EXCEPTION 'Ocultação do WhatsApp incorreta';
  END IF;
  IF EXISTS (SELECT 1 FROM public.atividades_auditoria WHERE registro_id IN (cliente,ator)
      AND (alteracoes::text LIKE '%privado@example.invalid%' OR alteracoes::text LIKE '%552199999%' OR alteracoes::text LIKE '%hash-ficticio%')) THEN
    RAISE EXCEPTION 'Dados protegidos foram copiados';
  END IF;
  IF EXISTS (SELECT 1 FROM public.atividades_auditoria WHERE registro_id=categoria) THEN
    RAISE EXCEPTION 'Alteração revertida deixou registro';
  END IF;
  IF (SELECT count(*) FROM public.atividades_auditoria WHERE registro_id=ator AND acao IN ('LOGIN','LOGOUT')) <> 2 THEN
    RAISE EXCEPTION 'Eventos de autenticação incorretos';
  END IF;
  IF has_table_privilege(current_user,'public.atividades_auditoria','INSERT')
    OR has_table_privilege(current_user,'public.atividades_auditoria','UPDATE')
    OR has_table_privilege(current_user,'public.atividades_auditoria','DELETE')
    OR has_table_privilege(current_user,'public.atividades_auditoria','TRUNCATE') THEN
    RAISE EXCEPTION 'Papel de execução possui acesso de escrita indevido';
  END IF;
  RAISE NOTICE 'Auditoria: validações passaram.';
END;
$$;
ROLLBACK;
