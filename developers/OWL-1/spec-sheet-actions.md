# Refactor: extrair `sheetActions` do `ItemModal.vue`

> **Status:** implementado (`src/sheetActions.js`, `sheetActions.test.js`; `ItemModal.vue` só liga as ações). Refactor sem mudança de comportamento (spec leve).

## Objetivo
`ItemModal.vue` mistura a tela (abas, header, popover) com a lógica das ações da ficha (rolar, imprimir característica, rolar iniciativa, editar, renomear). Essa lógica está presa ao componente e ao Owlbear, então não tem teste. Extrair para um módulo sem Vue, com dependências injetadas, no mesmo estilo de `sheetsService`.

## Contratos
`src/sheetActions.js` exporta `createSheetActions({ itemId, tokenId, getItem, getSheet, canEdit, sendSheetRoll, sendFeature, saveSheet, saveItems, getItems, initiativeTokens, setInitiative, openTracker, notify })` e devolve `{ rollFromSheet(spec), printFeature(feature), rollInitiative(mode), updateSheet(path, value), rename(title) }`.
- `getItem()`/`getSheet()`/`canEdit()` são funções (valores reativos lidos na hora da ação).
- `notify(text, level)` substitui `OBR.notification.show`; a tradução (`t`) e `summarizeSheetMessage`, `initiative`, `npcModifier`, `setPath`, `setNpcPath` (puros) são importados direto pelo módulo.
- Nenhuma ação lança: erros viram `notify(`${t("initiative.failed")}: ${msg}`, "ERROR")`, como hoje.

`ItemModal.vue` mantém template, abas, `closeFrame` e as props/eventos atuais; só troca as funções locais pelas do service.

## Critérios de aceite
1. **CA1** `rollFromSheet`: envia `{ ...spec, character: título }`; em sucesso notifica `summarizeSheetMessage(message)`.
2. **CA2** `rollFromSheet` com `result.error` (ex.: `noScene`) notifica `t("chat.<erro>")` em `ERROR` e não segue.
3. **CA3** `printFeature`: sucesso notifica `chat.featureSent` (`DEFAULT`); `result.error` notifica `chat.<erro>` (`WARNING`).
4. **CA4** `rollInitiative` sem token notifica `initiative.noToken` (`WARNING`) e não rola.
5. **CA5** `rollInitiative` de personagem usa `initiative(sheet)`; de NPC usa `npcModifier(dex)`; rola com `{ label, modifier, mode }`, grava `setInitiative(tokens, total, bonus)` e chama `openTracker`.
6. **CA6** `rollInitiative` cuja rolagem falhou (`announce` devolve `null`) não grava iniciativa nem abre o tracker.
7. **CA7** Qualquer exceção (rede, SDK) em uma ação vira notificação `initiative.failed: <mensagem>` em `ERROR`, sem propagar.
8. **CA8** `updateSheet` sem permissão (`canEdit() === false`) não salva; com permissão usa `setPath` (personagem) ou `setNpcPath` (NPC) e chama `saveSheet(itemId, ficha)`.
9. **CA9** `rename` ignora título vazio ou só com espaços; com título válido salva os itens trocando só o título (com `trim`) do item atual.
10. **CA10** Suíte completa verde; nenhuma prop, evento ou aparência de `ItemModal.vue` muda.

## Fora de escopo
Abas, header/minimizar/mover (`popoverFrame.js`), `SheetTab`/`NpcSheet` e demais views, mudar mensagens ou textos de i18n, testes de componentes Vue.

## Riscos
- `rollInitiative` encadeia 4 passos assíncronos (tokens → rolar → gravar → tracker): a ordem atual é preservada e coberta por CA4–CA6.
- Os valores reativos precisam ser lidos no momento da ação (não capturados na criação): por isso `getItem/getSheet/canEdit` são funções.
