# Testes das máscaras

Execute na raiz do repositório com Bash, as dependências do projeto já instaladas e Node 24. Os testes de navegador usam o Chrome em modo headless, um perfil temporário e dados de teste locais.

Para executar os testes dos formatadores:

```bash
node --test --test-isolation=none apps/web/src/utils/formatters.test.mjs
```

Para executar os testes de navegador, indique o executável do Chrome em `CHROME_BIN`. Use um Node do mesmo sistema do Chrome. No Linux, por exemplo:

```bash
export CHROME_BIN='/usr/bin/google-chrome'
export BROWSER_NODE=node
```

No WSL com Chrome e Node instalados no Windows, use:

```bash
export CHROME_BIN='C:\Program Files\Google\Chrome\Application\chrome.exe'
export BROWSER_NODE=node.exe
```

Com essas variáveis definidas, execute:

```bash
set -o pipefail
node_modules/.bin/esbuild apps/web/tests/currency-forms.fixture.jsx \
  --bundle --jsx=automatic --loader:.css=empty \
  --define:import.meta.env='{"DEV":true}' \
  --define:process.env.NODE_ENV='"production"' |
  "$BROWSER_NODE" apps/web/tests/currency-forms.browser.mjs "$CHROME_BIN"
```
