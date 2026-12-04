# Refactor: extrair `sheetsService` do `store.js`

> **Status:** aguardando aprovação. Refactor sem mudança de comportamento (spec leve).

## Objetivo
`store.js` mistura itens, chat, fichas, banco, fila de salvamento e revisões, com estado mutável de módulo (`db`, `queue`, `seenRevs`, `pending`...). Extrair a persistência das fichas para um service com dependências injetadas, deixando o `store.js` só com os `ref`s do Vue e a ligação com o Owlbear.

## Contratos
`src/sheetsService.js` exporta `createSheetsService({ obr, createDb, getUser, onSheets, onDbState, notify })`:
- `obr`: `{ roomId, setRoomMetadata(patch) }` (adaptador fino sobre `OBR.room`).
- `createDb(config)`: factory do cliente de banco (hoje `createSheetsDb` com `roomId`).
- `getUser()`, `onSheets(fn)`, `onDbState(state)`, `notify(message, level)`: saídas/entradas que hoje são `ref`s e `OBR.notification`.
- Devolve `{ applyMetadata(metadata), save(id, sheet, { connected }), remove(id), retry() }`, com a fila (`enqueue`), `pending`, `seenRevs` e `db` **dentro** do closure (um estado por instância, sem estado de módulo).

`store.js` mantém **exatamente** as exportações atuais: `items, messages, sceneReady, sheets, user, players, connected, dbState, saveItems, saveSheet, deleteItem, retryDb, sendChat, sendSheetRoll, sendFeature, init`. Nenhum consumidor muda.

## Critérios de aceite
1. **CA1** Os 14 testes de `store.db.test.js` passam sem alteração de asserções (rede de segurança do comportamento).
2. **CA2** `npm test` completo continua verde (663+).
3. **CA3** Novo `sheetsService.test.js`, só com `db`/`obr` falsos (sem `vi.mock` do SDK nem `vi.resetModules`):
   - salvar com banco falhando mantém a ficha em `pending`, avisa e relança o erro; `retry()` salva de novo e limpa o erro;
   - eventos de metadata concorrentes são processados em ordem, um por vez;
   - duas instâncias não compartilham estado.
4. **CA4** `store.js` não contém mais `let db`, `let queue`, `let seenRevs` nem `pending`.

## Fora de escopo
Chat, itens (`saveItems`), `hpOverlay`, `idbList`; novas funcionalidades; trocar o Supabase; mover para `services/` ou criar classes/interfaces.

## Riscos
- Ordem das operações em `applyMetadata`/`reloadSheets` (migração do mestre, `seenRevs` zerado ao trocar de config): coberta pelo CA1.
- Hoje `reloadSheets` lê `sheets.value` na falha (`{...legacy, ...sheets.value}`): o service precisa de um `getSheets()` além de `onSheets`. Ajuste previsto no contrato ao implementar.
