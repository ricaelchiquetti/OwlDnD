# Adicionar à cena: token pronto a partir da ficha (+ PV por token para NPC)

## Objetivo
Um botão **Adicionar à cena** (na ficha e na lista do Diário) cria na cena um token já configurado e ligado à ficha: imagem, nome, tamanho, vínculo e visibilidade. Para NPC, o PV atual passa a viver **no token**, para que vários tokens do mesmo NPC (3 goblins) tenham vida independente. Personagem continua com o PV na ficha.

## Decisões (confirmadas)
- Arrastar a ficha para o mapa **não é possível** (o SDK do Owlbear não tem evento de soltar no mapa); a solução é o botão.
- PV por token **só para NPC**; personagem (PJ) segue como hoje, lendo e gravando na ficha.
- O botão aparece na ficha (popover) e na lista do Diário.
- O token **sempre** entra visível para os jogadores (inclusive NPC "só mestre"); o mestre oculta depois pelo próprio Owlbear, se quiser.

## Contratos

### PV por token (NPC)
- `HP_TOKEN_KEY = "owldnd/hp"`: metadata do token `{ current, temp }`. O máximo continua em `sheet.combat.hpMax`.
- `hpOfToken(sheet, tokenMetadata) -> { hpCurrent, hpMax, hpTemp }` (puro):
  - ficha de NPC **com** `HP_TOKEN_KEY` no token: `current` limitado a `[0, hpMax]`, `temp >= 0`, `hpMax` da ficha;
  - NPC **sem** a chave (token antigo ou ligado pelo menu "Link character"): valores da própria ficha (comportamento atual);
  - personagem: sempre os valores da ficha.
- `saveHp({ sheetId, tokenId, sheet, current, temp })`: NPC grava `HP_TOKEN_KEY` na metadata do token (`OBR.scene.items.updateItems`), sem tocar a ficha; personagem grava `combat.hpCurrent`/`hpTemp` na ficha (`saveSheet`, como hoje).
- Leem/gravam por aqui: `hpOverlay.js` (barra), `HpEmbed.vue` (menu do token) e `HpEdit.vue` (clique na barra). `showHpEdit` passa a receber também o `tokenId`.
- A regra de dano (temporário primeiro) continua em `applyHpInput`/`applyTempInput`.

### Adicionar à cena
- `tokenPlan(entry, sheet) -> { name, cells, metadata }` (puro):
  - `name = entry.title`; `cells` = `tokenSize` do NPC (inteiro ≥ 1) ou `1` para personagem;
  - `metadata = { [SHEET_TOKEN_KEY]: entry.id }` e, para NPC, `+ { [HP_TOKEN_KEY]: { current: hpMax, temp: 0 } }`.
- `staggerOffset(count, cellSize) -> { x, y }`: deslocamento para não empilhar tokens do mesmo item (`count` tokens já ligados na cena × uma célula na diagonal).
- `addTokenToScene(entry, sheet)`: carrega a imagem de `entry.image` (largura/altura reais), monta um item de imagem na camada **CHARACTER** com `name` e `metadata` (sempre visível), grade `dpi = largura / cells` e deslocamento no centro da imagem; posição = centro da tela do usuário, alinhada à grade (`OBR.scene.grid.snapPosition`) e deslocada por `staggerOffset`; adiciona com `OBR.scene.items.addItems`.
- Erros (notificação, nada é criado): sem cena aberta; entrada sem imagem; imagem que não carrega.
- Permissão: mestre para qualquer item; dono (`canChangeVisibility`) para o próprio **personagem**; **NPC só o mestre**.

## Critérios de aceite
- CA1 `hpOfToken` de NPC com metadata no token usa o PV do token e o máximo da ficha; `current` acima do máximo é limitado, abaixo de 0 vira 0.
- CA2 `hpOfToken` de NPC sem metadata no token usa os valores da ficha.
- CA3 `hpOfToken` de personagem ignora a metadata do token e usa a ficha.
- CA4 Dois tokens do mesmo NPC têm PV independente: dano num não muda o outro nem a ficha.
- CA5 `saveHp` de NPC grava só a metadata do token; `saveHp` de personagem grava só a ficha.
- CA6 Barra de vida, menu "HP" do token e clique na barra mostram e editam o PV do token para NPC e o da ficha para personagem (dano consome o temporário primeiro).
- CA7 Baixar o `hpMax` da ficha abaixo do PV do token limita a barra ao novo máximo.
- CA8 `tokenPlan` de personagem: `cells 1` e metadata só com o vínculo.
- CA9 `tokenPlan` de NPC: `cells = tokenSize`, metadata com vínculo e `{ current: hpMax, temp: 0 }`; `tokenSize` inválido (0, negativo, decimal) vira `1`.
- CA10 O plano não oculta o token: NPC com visibilidade "só mestre" também gera token visível (sem campo `visible`).
- CA11 `staggerOffset(0)` é `{0,0}`; cada token a mais desloca uma célula na diagonal.
- CA12 `addTokenToScene` cria o token na camada CHARACTER, ligado à ficha, com nome, tamanho em células visível, no centro da tela alinhado à grade.
- CA13 Sem imagem, imagem que não carrega ou sem cena aberta: aviso por notificação e nenhum token criado.
- CA14 Botão **Adicionar à cena** na ficha (popover) e em cada item da lista do Diário, só para quem pode (regra de permissão acima); desabilitado sem conexão.
- CA15 Adicionar o mesmo NPC duas vezes cria dois tokens com PV cheio cada um.
- CA16 Token já existente ligado a um NPC (sem metadata de PV) continua funcionando com o PV da ficha até o primeiro dano, que grava no token.
- CA17 Textos novos em `i18n` (en e pt-BR).

## Fora de escopo
Arrastar a ficha para o mapa; clonar o NPC; entrar na iniciativa automaticamente; rolar a fórmula de PV por token; migrar tokens antigos de NPC (só o fallback do CA2/CA16); "Criar NPC e adicionar à cena" no Bestiário; vincular tokens de personagens a mais de uma ficha.

## Riscos / impactos
- **Tamanho da imagem:** a imagem é carregada no navegador só para ler suas dimensões; imagens do 5etools/Owlbear carregam sem CORS para isso.
- **Metadata do token:** conforme o teste de armazenamento do README, token não tem limite encontrado; o PV ocupa poucos bytes.
- **Concorrência:** dois usuários editando o PV do mesmo token ao mesmo tempo: última gravação vence (mesmo comportamento das fichas).
- **Token de NPC visível:** o jogador vê o token e o nome; a barra de vida e a ficha seguem as regras de visibilidade do Diário (a barra só aparece a quem enxerga a ficha).
- **Visibilidade da barra:** a regra existente (quem não enxerga a ficha não vê a barra) permanece; um NPC "só mestre" mostra a barra só ao mestre.
- Toca `hp.js` (ou novo `tokenHp.js`), `hpOverlay.js`, `HpEmbed.vue`, `HpEdit.vue`, `itemModal.js`, `ItemModal.vue`, `Journal.vue`, `i18n.js` + novo `src/sceneToken.js`.
