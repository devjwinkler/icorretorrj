# Busca de imóveis por perfil — homologação

A funcionalidade fica na ficha da oportunidade do CRM. O perfil salvo é independente dos dados da negociação e dos snapshots da captação.

## Banco de dados

Migration aditiva `20261211210000_crm_perfil_busca`: coluna JSONB opcional em `leads`. Aplicar com `npm run db:migrate:deploy` após backup. As demais colunas e registros são preservados.

A conta da API deve ter SELECT e UPDATE na nova coluna, além dos privilégios preexistentes de leads. Se os privilégios já são concedidos à tabela inteira, não há novo GRANT necessário. Caso sejam por coluna, o DBA pode conceder apenas o necessário, usando o papel identificado na instalação:

```sql
GRANT SELECT (perfil_busca), UPDATE (perfil_busca) ON TABLE public.leads TO icorretor_app;
```

No ambiente de desenvolvimento, o papel pode ser `icorretor_user` em vez de `icorretor_app`. Não alterar os scripts de autorização nem conceder privilégios administrativos ao usuário da API.

## Testes manuais

- Abrir oportunidade com orçamento e bairros; confirmar preenchimento inicial.
- Venda com orçamento máximo de R$ 150 mil, entrada máxima de R$ 30 mil e mínimo de 2 quartos: somente imóveis publicados que satisfazem todos os filtros aparecem; entrada nula não atende ao critério.
- Remover entrada máxima: imóveis sem entrada informada voltam a ser elegíveis. Entrada zero explícita é aceita. Aluguel não apresenta entrada.
- Selecionar dois bairros separados por vírgula: anúncios de qualquer um dos bairros podem aparecer, mantidos os outros critérios.
- Buscar sem salvar, fechar e reabrir: pesquisa temporária não modifica o perfil.
- Salvar perfil e reabrir: critérios persistem; dados da captação e negociação permanecem iguais.
- Conferir paginação, foto, preço, detalhes e anúncio público. Compartilhamento abre o WhatsApp do cliente identificado com texto preenchido, sem enviar automaticamente ou criar outro lead.
- Corretor com CRM e imóveis acessa somente oportunidades próprias; sem permissões, acesso negado pela API.
- Conferir leiaute em desktop e celular.
