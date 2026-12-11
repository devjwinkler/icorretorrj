BEGIN;

CREATE TABLE public.atividades_auditoria (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ator_id UUID,
  ator_nome VARCHAR(120) NOT NULL,
  ator_tipo VARCHAR(20) NOT NULL CHECK (ator_tipo IN ('ADMINISTRADOR','CORRETOR','SISTEMA')),
  modulo VARCHAR(32) NOT NULL,
  acao VARCHAR(20) NOT NULL CHECK (acao IN ('CADASTRO','ALTERACAO','EXCLUSAO','LOGIN','LOGOUT','PAGAMENTO','ESTORNO','REPASSE','CANCELAMENTO','ATIVACAO','DESATIVACAO')),
  registro_id UUID NOT NULL,
  registro_tipo VARCHAR(60) NOT NULL,
  registro_nome VARCHAR(220) NOT NULL,
  alteracoes JSONB NOT NULL CHECK (jsonb_typeof(alteracoes) = 'array'),
  criado_em TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX atividades_auditoria_criado_em_id_idx ON public.atividades_auditoria (criado_em, id);
CREATE INDEX atividades_auditoria_ator_id_criado_em_idx ON public.atividades_auditoria (ator_id, criado_em);
CREATE INDEX atividades_auditoria_modulo_criado_em_idx ON public.atividades_auditoria (modulo, criado_em);
CREATE INDEX atividades_auditoria_acao_criado_em_idx ON public.atividades_auditoria (acao, criado_em);
REVOKE ALL ON public.atividades_auditoria FROM PUBLIC;

-- SECURITY DEFINER permite gravar somente por gatilho, sem INSERT/UPDATE/DELETE
-- para o papel de execução. O search_path fixo evita resolução de nomes insegura.
-- Os campos são opt-in; dados livres/privados são comparados, mas nunca copiados.
CREATE FUNCTION public.icorretor_registrar_atividade() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  antes jsonb := '{}'::jsonb;
  depois jsonb := '{}'::jsonb;
  atual jsonb;
  mudancas jsonb := '[]'::jsonb;
  campo text;
  valor_antes jsonb;
  valor_depois jsonb;
  oculto boolean;
  acao_atual text;
  registro uuid;
  nome_registro text;
  ator uuid;
  nome_ator text;
  tipo_ator text;
  campos_visiveis text[];
  campos_ocultos text[];
BEGIN
  IF TG_OP <> 'INSERT' THEN antes := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN depois := to_jsonb(NEW); END IF;
  atual := CASE WHEN TG_OP = 'DELETE' THEN antes ELSE depois END;
  ator := NULLIF(current_setting('icorretor.audit_actor', true), '')::uuid;
  registro := (atual->>'id')::uuid;
  nome_registro := COALESCE(NULLIF(atual->>TG_ARGV[2], ''), TG_ARGV[1] || ' #' || left(registro::text, 8));
  acao_atual := CASE TG_OP WHEN 'INSERT' THEN 'CADASTRO' WHEN 'UPDATE' THEN 'ALTERACAO' ELSE 'EXCLUSAO' END;
  campos_visiveis := string_to_array(TG_ARGV[3], ',');
  campos_ocultos := string_to_array(TG_ARGV[4], ',');

  -- Não registrar sessões técnicas, tokens, hashes ou atividade de renovação.
  IF TG_TABLE_NAME = 'sessoes' THEN
    IF TG_OP = 'INSERT' THEN
      acao_atual := 'LOGIN';
    ELSIF TG_OP = 'UPDATE' AND current_setting('icorretor.audit_logout', true) = '1'
      AND antes->>'revogada_em' IS NULL AND depois->>'revogada_em' IS NOT NULL
      AND ator = (atual->>'admin_id')::uuid THEN
      acao_atual := 'LOGOUT';
    ELSE
      RETURN NULL;
    END IF;
    ator := (atual->>'admin_id')::uuid;
    registro := ator;
    nome_registro := 'Conta de acesso';
  END IF;

  -- O plano e o contrato já registram a emissão do cronograma completo.
  -- Não gerar centenas de eventos redundantes de criação/exclusão das parcelas.
  IF TG_TABLE_NAME IN ('parcelas','mensalidades_aluguel') THEN
    IF TG_OP <> 'UPDATE' THEN RETURN NULL; END IF;
    nome_registro := TG_ARGV[1] || ' nº ' || (atual->>'numero') ||
      ' · ' || left(COALESCE(atual->>'plano_id', atual->>'contrato_id'), 8);
    IF antes->'paga' IS DISTINCT FROM depois->'paga' THEN
      acao_atual := CASE WHEN depois->>'paga' = 'true' THEN 'PAGAMENTO' ELSE 'ESTORNO' END;
    ELSIF antes->'paga_em' IS DISTINCT FROM depois->'paga_em' THEN
      acao_atual := CASE WHEN depois->>'paga_em' IS NOT NULL THEN 'PAGAMENTO' ELSE 'ESTORNO' END;
    ELSIF antes->'repassada_em' IS DISTINCT FROM depois->'repassada_em' THEN
      acao_atual := CASE WHEN depois->>'repassada_em' IS NOT NULL THEN 'REPASSE' ELSE 'ESTORNO' END;
    ELSIF antes->'cancelada' IS DISTINCT FROM depois->'cancelada' AND depois->>'cancelada' = 'true' THEN
      acao_atual := 'CANCELAMENTO';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'pagamentos_despesas' THEN
    acao_atual := CASE WHEN TG_OP = 'INSERT' THEN 'PAGAMENTO' WHEN TG_OP = 'DELETE' THEN 'ESTORNO' ELSE 'ALTERACAO' END;
  END IF;
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('admins','corretores','categorias_imoveis') THEN
    IF antes->'ativo' IS DISTINCT FROM depois->'ativo' OR antes->'ativa' IS DISTINCT FROM depois->'ativa' THEN
      acao_atual := CASE WHEN COALESCE(depois->>'ativo', depois->>'ativa') = 'true' THEN 'ATIVACAO' ELSE 'DESATIVACAO' END;
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('lead_visitas','agenda_compromissos')
    AND antes->'status' IS DISTINCT FROM depois->'status' AND depois->>'status' IN ('CANCELADO','CANCELADA') THEN
    acao_atual := 'CANCELAMENTO';
  END IF;
  IF TG_TABLE_NAME = 'configuracoes' THEN
    IF atual->>'chave' NOT IN ('dados_imobiliaria','identidade_visual','logotipo_imobiliaria') THEN RETURN NULL; END IF;
    nome_registro := CASE atual->>'chave' WHEN 'dados_imobiliaria' THEN 'Dados da imobiliária' WHEN 'identidade_visual' THEN 'Identidade visual' ELSE 'Logotipo' END;
    IF atual->>'chave' = 'identidade_visual' THEN
      -- Somente cores validadas por padrão explícito, nunca o JSON inteiro.
      antes := jsonb_build_object('primaryColor', CASE WHEN antes->'valor'->>'primaryColor' ~ '^#[0-9A-Fa-f]{6}$' THEN antes->'valor'->>'primaryColor' END,
        'secondaryColor', CASE WHEN antes->'valor'->>'secondaryColor' ~ '^#[0-9A-Fa-f]{6}$' THEN antes->'valor'->>'secondaryColor' END,
        'highlightColor', CASE WHEN antes->'valor'->>'highlightColor' ~ '^#[0-9A-Fa-f]{6}$' THEN antes->'valor'->>'highlightColor' END);
      depois := jsonb_build_object('primaryColor', CASE WHEN depois->'valor'->>'primaryColor' ~ '^#[0-9A-Fa-f]{6}$' THEN depois->'valor'->>'primaryColor' END,
        'secondaryColor', CASE WHEN depois->'valor'->>'secondaryColor' ~ '^#[0-9A-Fa-f]{6}$' THEN depois->'valor'->>'secondaryColor' END,
        'highlightColor', CASE WHEN depois->'valor'->>'highlightColor' ~ '^#[0-9A-Fa-f]{6}$' THEN depois->'valor'->>'highlightColor' END);
      campos_visiveis := ARRAY['primaryColor','secondaryColor','highlightColor'];
      campos_ocultos := ARRAY[]::text[];
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'lead_historicos' THEN
    -- Outros eventos já são auditados nas respectivas tabelas.
    IF TG_OP <> 'INSERT' OR atual->>'tipo' <> 'OBSERVACAO' THEN RETURN NULL; END IF;
    nome_registro := 'Observação da negociação #' || left(atual->>'lead_id', 8);
  END IF;
  IF TG_TABLE_NAME = 'fotos' THEN
    nome_registro := 'Foto do imóvel #' || left(atual->>'imovel_id', 8);
  END IF;

  FOREACH campo IN ARRAY (campos_visiveis || campos_ocultos) LOOP
    valor_antes := COALESCE(antes->campo, 'null'::jsonb);
    valor_depois := COALESCE(depois->campo, 'null'::jsonb);
    IF valor_antes IS NOT DISTINCT FROM valor_depois THEN CONTINUE; END IF;
    oculto := campo = ANY(campos_ocultos);
    IF oculto THEN
      valor_antes := CASE WHEN valor_antes = 'null'::jsonb THEN 'null'::jsonb ELSE to_jsonb('Valor protegido'::text) END;
      valor_depois := CASE WHEN valor_depois = 'null'::jsonb THEN 'null'::jsonb ELSE to_jsonb('Valor protegido'::text) END;
    END IF;
    mudancas := mudancas || jsonb_build_array(jsonb_build_object('campo', campo, 'antes', valor_antes, 'depois', valor_depois, 'oculto', oculto));
  END LOOP;

  -- Timestamps de manutenção e updates sem alteração real não geram eventos.
  IF TG_OP = 'UPDATE' AND acao_atual = 'ALTERACAO' AND mudancas = '[]'::jsonb THEN RETURN NULL; END IF;

  IF ator IS NOT NULL THEN
    SELECT a.nome, CASE WHEN a.corretor_id IS NULL THEN 'ADMINISTRADOR' ELSE 'CORRETOR' END
      INTO nome_ator, tipo_ator FROM public.admins a WHERE a.id = ator;
    -- Preserva a identidade inclusive se o próprio registro foi excluído.
    IF nome_ator IS NULL AND TG_TABLE_NAME = 'admins' AND registro = ator THEN
      nome_ator := atual->>'nome';
      tipo_ator := CASE WHEN atual->>'corretor_id' IS NULL THEN 'ADMINISTRADOR' ELSE 'CORRETOR' END;
    END IF;
  END IF;
  IF nome_ator IS NULL THEN
    nome_ator := CASE WHEN TG_TABLE_NAME = 'leads' AND TG_OP = 'INSERT' AND atual->>'origem' = 'SITE' THEN 'Site público' ELSE 'Sistema' END;
    tipo_ator := 'SISTEMA';
  END IF;

  INSERT INTO public.atividades_auditoria (ator_id, ator_nome, ator_tipo, modulo, acao, registro_id, registro_tipo, registro_nome, alteracoes, criado_em)
  VALUES (ator, nome_ator, tipo_ator, TG_ARGV[0], acao_atual, registro, TG_ARGV[1], left(nome_registro, 220), mudancas, clock_timestamp() AT TIME ZONE 'UTC');
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.icorretor_registrar_atividade() FROM PUBLIC;

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.admins
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('USUARIOS', 'Usuário', 'nome', 'nome,ativo,corretor_id,permissoes', 'email');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.sessoes
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('AUTENTICACAO', 'Conta de acesso', '', '', '');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.imoveis
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('IMOVEIS', 'Imóvel', 'titulo', 'titulo,categoria_id,finalidade,preco_total,entrada,bairro,cidade,estado,quartos,banheiros,vagas,area_privativa,publicado', 'descricao,cep,logradouro,numero,complemento');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.fotos
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('IMOVEIS', 'Foto', '', 'imovel_id,ordem,principal,largura,altura', 'texto_alternativo');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.categorias_imoveis
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('CATEGORIAS', 'Categoria', 'nome', 'nome,ativa', '');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.corretores
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('CORRETORES', 'Corretor', 'nome', 'nome,ativo', 'whatsapp');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('CRM', 'Cliente', 'nome', 'nome', 'whatsapp,cpf,email');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('CRM', 'Negociação', 'titulo_imovel', 'status,etapa,origem,cliente_id,responsavel_id,imovel_id,titulo_imovel,finalidade_imovel,orcamento,valor_negociado,comissao,fechado_em', 'bairros_interesse,perfil_busca,motivo_perda');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.lead_historicos
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('CRM', 'Observação', '', 'lead_id,tipo', 'descricao');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.lead_visitas
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('AGENDA', 'Visita', 'titulo_imovel', 'lead_id,corretor_id,imovel_id,titulo_imovel,inicio,fim,status', 'observacoes');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.lead_lembretes
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('AGENDA', 'Lembrete', '', 'lead_id,prazo,concluido_em', 'titulo,descricao');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.agenda_compromissos
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('AGENDA', 'Compromisso', '', 'tipo,corretor_id,inicio,fim,status', 'titulo,local,observacoes');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.planos_parcelas
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('PARCELAS', 'Plano de parcelas', 'comprador', 'comprador,imovel_id,titulo_imovel,valor_total,valor_mensal,primeiro_vencimento,cidade,uf', 'cpf,endereco_imovel,rua,numero,complemento,bairro,nome_arquivo_pdf');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.parcelas
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('PARCELAS', 'Parcela', '', 'plano_id,numero,vencimento,valor,paga', 'ajustes_impressao');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.proprietarios_aluguel
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('ALUGUEIS', 'Proprietário', 'nome', 'nome', 'cpf,whatsapp,email');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.inquilinos_aluguel
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('ALUGUEIS', 'Inquilino', 'nome', 'nome', 'cpf,whatsapp,email');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.contratos_aluguel
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('ALUGUEIS', 'Contrato de aluguel', '', 'proprietario_id,inquilino_id,bairro,cidade,uf,inicio,termino,primeiro_vencimento,valor_aluguel,tipo_taxa_locacao,taxa_locacao,tipo_taxa_administracao,taxa_administracao,multa_percentual,tolerancia_dias,tipo_tolerancia,multa_imobiliaria_percentual,feriados', 'rua,numero,complemento');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.mensalidades_aluguel
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('ALUGUEIS', 'Mensalidade', '', 'contrato_id,numero,vencimento,valor_aluguel,tipo_taxa,valor_taxa,multa_percentual,tolerancia_dias,tipo_tolerancia,multa_imobiliaria_percentual,paga_em,multa_cobrada,multa_imobiliaria,repassada_em,cancelada', '');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.despesas_financeiras
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('FINANCEIRO', 'Despesa', '', 'categoria,valor,vencimento,recorrente,encerrada_em', 'descricao');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.pagamentos_despesas
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('FINANCEIRO', 'Pagamento de despesa', '', 'despesa_id,competencia,valor,categoria,paga_em', 'descricao');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.receitas_financeiras
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('FINANCEIRO', 'Receita', '', 'lead_id,tipo,valor,recebida_em', 'descricao');

CREATE TRIGGER auditar_atividade AFTER INSERT OR UPDATE OR DELETE ON public.configuracoes
  FOR EACH ROW EXECUTE FUNCTION public.icorretor_registrar_atividade('CONFIGURACOES', 'Configuração', '', '', 'valor');

COMMIT;
