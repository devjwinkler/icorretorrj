# Testes da API

## Ambiente

Copie `.env.test.example` para `.env.test` na raiz do repositório. Para executar a suíte atual, configure `DATABASE_URL` como uma URL PostgreSQL sintaticamente válida que aponte exatamente para `icorretor_test`; não é necessário que as credenciais permitam conexão, pois os testes atuais não conectam ao banco. Credenciais funcionais são necessárias somente para operações reais no PostgreSQL, como migrations ou futuras integrações.

Quando um arquivo de teste é descoberto, o setup do Vitest falha antes de importar a aplicação se `.env.test` estiver ausente, se `WEB_ORIGIN` não estiver definido ou se o banco indicado não for `icorretor_test`. Ele carrega `.env.test` explicitamente e nunca carrega o `.env` de desenvolvimento.

## Preparação do banco de testes

A preparação do banco é uma etapa manual e separada da execução dos testes:

1. Copie `.env.test.example` para `.env.test` na raiz do repositório.
2. Preencha `DATABASE_URL` com as credenciais de acesso ao banco exclusivo de testes.
3. Antes de qualquer operação, confirme que a URL em `.env.test` aponta exatamente para `icorretor_test`.
4. Se o banco ainda não existir, sua criação deve ser manual e autorizada. A infraestrutura de testes não cria bancos automaticamente.

Depois de confirmar que o banco existe e obter autorização, use os comandos oficiais de migração a partir da raiz do repositório. Eles utilizam o executor isolado `run-prisma-migrate.ts`, que lê `DATABASE_URL` de `.env` e `MIGRATION_DATABASE_URL` de `.env.migrate`, valida ambas e repassa ao Prisma somente as variáveis necessárias. Antes de executar, confirme que ambas as credenciais apontam para o banco de testes `icorretor_test`; não use credenciais de desenvolvimento ou produção para esta preparação. `.env.test` é usado pela suíte de testes e não é a fonte de credenciais do executor de migração.

```bash
npm run db:migrate:status
npm run db:migrate:deploy
```

O primeiro comando consulta o estado das migrations; o segundo aplica as pendentes. Não documente nem compartilhe senhas ou URLs completas.

Não utilize `prisma migrate reset` nem `prisma db push`. Nunca execute migrations ou testes contra o banco `icorretor`.

As migrations não são executadas automaticamente durante a suíte. A suíte não cria bancos nem altera o schema.

## Execução

O Vitest está configurado para descobrir arquivos `src/**/*.test.ts` e usa `src/test/setup.ts` antes dos arquivos de teste. Atualmente há 10 arquivos e 144 casos de teste. Os casos parametrizados estão incluídos nessa contagem.

Para executar a suíte completa, a partir da raiz do repositório:

```bash
npm test
```

O script encaminha a execução para `@icorretor/api`, cujo comando é `vitest run`. Para executar um arquivo individual, por exemplo, a partir da raiz:

```bash
npm --workspace @icorretor/api test -- src/lib/csrf.test.ts
```

`passWithNoTests: true` continua permitindo que o Vitest termine sem falha se nenhum arquivo de teste for encontrado; isso não significa que a suíte atual esteja vazia. Os 144 casos foram executados individualmente até o momento. Esta documentação não afirma que todos passaram em uma única execução da suíte completa.

## Arquivos de teste atuais

- `src/lib/csrf.test.ts`: comparação de tokens CSRF com seus hashes.
- `src/lib/session.test.ts`: utilitários de geração e hash de tokens de sessão.
- `src/middlewares/auth.middleware.test.ts`: autenticação e validação da sessão pelo middleware.
- `src/middlewares/csrf.middleware.test.ts`: validação de Origin e proteção CSRF pelo middleware.
- `src/routes/auth.routes.test.ts`: fluxos HTTP de login e logout.
- `src/routes/categoria.routes.test.ts`: integração HTTP das rotas de categorias, com aplicação Express e Supertest.
- `src/routes/health.test.ts`: resposta HTTP do endpoint de saúde.
- `src/schemas/categoria.schema.test.ts`: validação dos schemas de categorias.
- `src/schemas/login.schema.test.ts`: validação do schema de login.
- `src/services/categoria.service.test.ts`: regras do serviço de categorias, incluindo slug, transações e conflitos.

## Banco de dados e escopo dos testes

Os testes atuais são unitários, de middleware e HTTP. Eles usam mocks para as operações Prisma necessárias e não exigem conexão real com PostgreSQL. Os testes HTTP usam a aplicação Express e Supertest, sem iniciar um servidor em uma porta fixa. Ainda assim, o setup exige `.env.test`, `WEB_ORIGIN` e uma `DATABASE_URL` PostgreSQL sintaticamente válida cujo nome seja exatamente `icorretor_test`; isso protege contra configuração acidental do banco de desenvolvimento, mas não conecta ao banco.

As instruções de preparação e migrations acima são procedimentos manuais para quando o banco de testes for necessário, por exemplo, em futuras integrações reais. Somente nesse caso são necessárias credenciais funcionais e um banco de testes preparado. Antes de qualquer operação de banco em testes, utilize `executarNoBancoDeTeste`, que valida novamente a URL do ambiente. A suíte não cria bancos, não executa migrations automaticamente e não altera o schema.
