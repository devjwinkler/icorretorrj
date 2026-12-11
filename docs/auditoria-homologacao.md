# Histórico de atividades — homologação

## Regras

- Somente administradores podem consultar o histórico; corretores não têm acesso nem via API.
- Gatilhos PostgreSQL registram alterações efetivas em 22 tabelas de negócio na mesma transação. O ator vem da sessão validada, não do corpo da requisição. Login e logout explícito são registrados; expiração, manutenção e consultas não.
- Cada evento contém o nome e tipo do ator no momento da ação, módulo, ação, identificação do registro, data/hora e campos que mudaram. CPF, telefone, e-mail, textos privados e demais campos sensíveis previstos na lista de proteção recebem o marcador Valor protegido; hashes, tokens e senhas nunca são copiados. Nomes de pessoas e títulos são visíveis a administradores.
- Operações em lote/cascata podem registrar mais de uma linha; a criação de planos/contratos já representa a emissão do cronograma, sem duplicar os eventos de cada parcela. Imprimir PDF no navegador não é uma alteração de banco e não gera evento separado.
- A tela começa nos últimos sete dias; os indicadores são do dia atual em America/Sao_Paulo. Filtros de até 366 dias, paginação de 30 itens.
- Não há importação retroativa nem alteração/exclusão pela aplicação. O proprietário da tabela e o superusuário continuam tendo privilégios administrativos no banco. Não há retenção ou expurgo automático nesta versão.

## Procedimento local

1. Faça backup do banco, aplique `npm run db:migrate:deploy` e ajuste o papel de execução:

```sql
REVOKE ALL ON TABLE public.atividades_auditoria FROM icorretor_user;
GRANT SELECT ON TABLE public.atividades_auditoria TO icorretor_user;
```

Na VPS use `icorretor_app` no lugar de `icorretor_user` (confirme o papel configurado). O proprietário da função/tabela deve continuar sendo o migrador; o papel de execução não precisa gravar diretamente na tabela.

2. Valide os gatilhos no banco local (não execute em produção):

```bash
sudo -u postgres psql -d icorretor -v ON_ERROR_STOP=1 -v papel=icorretor_user -f docs/auditoria-validacao.sql
```

O script usa uma transação revertida, valida cadastro e alteração, proteção do WhatsApp, rollback, no-op, login/logout e permissões. Não grava dados de teste ao final.

3. Rode `npm run build` e `npm run test --workspace=@icorretor/api`. Reinicie os servidores locais.
4. Entre como administrador. Abra Histórico de atividades e verifique o login, o nome real da conta, contadores e data.
5. Cadastre e altere um imóvel, um cliente, uma negociação, um compromisso e uma parcela usando dados fictícios. Verifique os eventos, filtros e detalhes antes/depois.
6. Com uma conta de corretor, altere um registro permitido. Confirme que não há acesso ao histórico por menu ou API; volte ao admin e confira o nome e tipo Corretor.
7. Confira que um clique de contato no site cria um evento Sistema / Site público; que o logout aparece após entrar novamente; que os campos privados estão protegidos; e que não há botão de edição/exclusão.

## Validação da implementação

Build completo e testes automatizados executados no ambiente de desenvolvimento. O teste SQL acima e a homologação visual devem ser feitos em PostgreSQL/navegador local antes de publicar; não há servidor PostgreSQL disponível no ambiente de desenvolvimento usado para preparar a branch.
