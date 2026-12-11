# Usuários e permissões
A mesma tabela de contas e as sessões existentes são usadas. A migration
`20261211190000_usuarios_permissoes` adiciona corretor_id (FK única) e permissoes.
Contas anteriores permanecem administradores com acesso completo.

## Implantação
Faça backup do banco, aplique a migration e conceda apenas as permissões abaixo
como postgres ou proprietário. Na VPS use icorretor_app; no ambiente local
use icorretor_user. As permissões previamente concedidas de SELECT/UPDATE nas
sessões e de SELECT nos corretores continuam necessárias.

```sql
GRANT SELECT (corretor_id, permissoes) ON public.admins TO icorretor_app;
GRANT INSERT (id, nome, email, senha_hash, ativo, criado_em, atualizado_em, corretor_id, permissoes)
ON public.admins TO icorretor_app;
GRANT UPDATE (ativo, atualizado_em, permissoes) ON public.admins TO icorretor_app;
```

Não conceder DELETE nem UPDATE de corretor_id. A API não devolve senha/hash.
Contas são desativadas, não excluídas. Mudanças de permissões e desativação
revogam as sessões; cada requisição consulta a conta e suas permissões.

## Regras
- Administradores têm acesso completo; corretores têm acesso somente aos módulos
  concedidos. Visão geral do corretor não exibe o resumo financeiro global.
- CRM e operações de criação/edição de imóveis exigem visualizar imóveis;
  agenda exige CRM. Os controles do formulário ajustam essas dependências.
- CRM filtra pelo corretor responsável atual (inclusive leads do site, clientes,
  detalhes, indicadores, lembretes e visitas). Corretores não reatribuem
  oportunidades, não excluem leads ou clientes, e não editam cadastro de
  cliente compartilhado com outras oportunidades. Dados de cliente duplicado
  não são exibidos se não houver vínculo com o corretor.
- Visitas devem pertencer ao corretor e também a uma oportunidade própria.
- Financeiro, parcelas e aluguéis, se explicitamente concedidos, dão acesso
  completo ao módulo, inclusive informações globais necessárias a ele.
- Categorias: leitura para quem tem acesso a imóveis; alterações, exclusão de
  imóveis e gestão de usuários são exclusivas dos administradores.
- Leitura das cores e logotipo é compartilhada para identidade visual. Dados
  da empresa são lidos também por quem tem parcelas (emissão de documentos).
- Cadastro da conta usa um corretor já existente; o estado da conta de acesso
  é independente do estado de participação no rodízio.

## Homologação manual
1. Confirme que os administradores anteriores conseguem entrar e que o
   cabeçalho reflete o usuário e a data.
2. Cadastre dois corretores no rodízio e crie suas contas em Configurações →
   Usuários e permissões. Use senhas de teste únicas.
3. Entre em janelas separadas com cada corretor. Confira os menus e
   tente acessar URLs da API sem permissão com a sessão do corretor.
4. Crie oportunidades, clientes e visitas separadas. Teste filtro, detalhes,
   edição, troca de responsável e acesso a IDs do outro corretor.
5. Conceda/remova permissões; confira sessão revogada e menus após login.
6. Desative uma conta; confira recusa de login e sessão antiga.
7. Confira a rua no card público: abaixo da localização, alinhada com ela.
