# Gestão de administradores

As contas usam o modelo Admin existente, sem migration. Cada administrador ativo
tem acesso completo. Não há exclusão de conta nem alteração da própria situação.
Desativação revoga as sessões existentes. Cadastros usam bcrypt e validação de
senha existente. A API não retorna o hash. O acesso de corretores permanece
separado do painel administrativo até a definição de suas permissões.

A aplicação precisa de INSERT nas colunas necessárias e UPDATE de ativo, além
das permissões existentes. Como postgres ou proprietário das tabelas:

```sql
GRANT INSERT (id, nome, email, senha_hash, ativo, criado_em, atualizado_em)
ON public.admins TO icorretor_app;
GRANT UPDATE (ativo, atualizado_em) ON public.admins TO icorretor_app;
```

No ambiente local, use icorretor_user. Não conceder DELETE nem ampliação de
privilégios do banco. As permissões existentes de sessão devem permitir
SELECT e UPDATE de revogada_em.

Teste com duas contas: cadastro, login independente, cabeçalho e barra lateral,
desativação de outra conta e recusa de login após desativação.
