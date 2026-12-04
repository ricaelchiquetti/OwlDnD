# Lint: ESLint no projeto (sem Prettier por enquanto)

> **Status:** implementado (10 achados corrigidos; `vue/multi-word-component-names` desligada de propósito). Configuração/tooling: spec leve.

## Objetivo
Pegar erros reais antes do deploy (variável não usada, nome indefinido, `await` esquecido, erros de template Vue) com `npm run lint`, rodando também no CI.

## Decisão: ESLint sim, Prettier não (agora)
O código segue um estilo denso e consistente (aspas duplas, `;`, 2 espaços), mas com **194 linhas acima de 160 colunas** só nos `.js` (e linhas de 1.600 colunas em `i18n.js`). Um Prettier que respeite isso exigiria `printWidth` enorme e ainda reescreveria centenas de linhas, um diff gigante que atrapalha o `git blame` e não pega nenhum bug. ESLint dá o ganho de qualidade; formatação fica para quando houver dor (ex.: dois estilos brigando em PR).

## Contratos
- Devs novos: `eslint`, `@eslint/js`, `eslint-plugin-vue`, `globals` (só `devDependencies`).
- `eslint.config.js` (flat config): `js.configs.recommended` + `vue/flat/essential`; globals de browser; `no-unused-vars` com `argsIgnorePattern: "^_"` (o código já usa `_removed`); **sem regras de estilo** (aspas, ponto e vírgula, tamanho de linha).
- Ignora `dist/`, `node_modules/`.
- `package.json`: script `"lint": "eslint ."`.
- `.github/workflows/deploy.yml`: `npm run lint` antes de `npm test`.

## Critérios de aceite
1. **CA1** `npm run lint` termina com **0 erros** no repositório.
2. **CA2** Cada achado é resolvido corrigindo o código (variável não usada removida, etc.); regra só é desligada com justificativa de uma linha em `eslint.config.js`. Nenhum `eslint-disable` espalhado sem motivo.
3. **CA3** Correções não mudam comportamento: `npm test` (686) e `npm run build` continuam verdes.
4. **CA4** O CI roda `npm run lint` antes dos testes e falha o deploy se houver erro.
5. **CA5** Nenhum arquivo é reformatado em massa: o diff contém só config, `package.json`/lock, workflow e correções pontuais dos achados.

## Fora de escopo
Prettier/EditorConfig, TypeScript, regras de estilo, hook de pre-commit (husky), reescrever código além do que um achado exige.

## Riscos
- Número de achados é **[A DEFINIR]** até rodar a primeira vez. Se passar de ~30, reporto a lista antes de corrigir tudo.
- `vue/essential` pode apontar `v-for` sem `key` ou props mutadas; cada caso é verificado na tela, não corrigido às cegas.
- 4 pacotes novos de desenvolvimento (não vão para o bundle; `npm ci` do CI fica um pouco mais lento).
