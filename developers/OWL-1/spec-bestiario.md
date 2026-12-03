# Códice: aba Bestiário (importar monstros do 5etools)

## Objetivo
Na aba **Códice**, adicionar a sub-aba **Bestiário** (ao lado de **Magias**): importar monstros do 5etools por URL, navegar com filtros e criar um NPC no Diário a partir do monstro, usando o token do 5etools como imagem.

## Decisões (confirmadas)
- Escopo: importar + navegar + **Criar NPC** a partir do monstro.
- Filtros: busca por nome, ND (CR), tipo, tamanho e fonte.
- Catálogo guardado em **IndexedDB** local (licença WotC: não vai ao Supabase). A ficha de NPC criada segue o fluxo normal (`sheets` no Supabase).
- Imagens vêm do repositório `5etools-img`, com URL base própria e editável.

## Contratos
- `DEFAULT_IMG_BASE_URL = "https://cdn.jsdelivr.net/gh/5etools-mirror-3/5etools-img@main/"`.
- `fetchBestiarySources(baseUrl) -> string[]`: lê `{base}bestiary/index.json`.
- `fetchMonsters(baseUrl, imgBaseUrl, sources, terms, fetcher) -> Entry[]`: baixa `{base}bestiary/{arquivo}` por fonte e converte `monster[]`.
- `convertMonster(raw, imgBaseUrl, terms) -> Entry` (puro):
  `Entry = { source, name, cr, type, size, tokenUrl, imageUrl, npc }`, onde `npc` tem o formato de `createNpcSheet()`.
  - `tokenUrl = {img}bestiary/tokens/{source}/{name}.webp` só se `hasToken`; `imageUrl = {img}bestiary/{source}/{name}.webp` só se `hasFluffImages`/`hasFluff`; senão vazio. Nome codificado com `encodeURIComponent`.
  - `trait` → entram em `actions` só com `name` e `description` (sem ataque), antes das ações (o NPC não tem lista própria de traços).
  - `action` → `actions`; `bonus` → `bonusActions` (`hasBonusAction`); `reaction` → `reactions` (`hasReactions`); `legendary` → `legendary` (`legendaryActions` = 3 ou o definido).
  - Ataque: `{@atk mw|rw|mw,rw}` → `attack`, `kind`; `{@hit N}` → `toHit`; `reach`/alcance do texto; `{@damage ...}` → `damage1`/`damage2` (+ tipo); texto restante → `description`.
  - Demais campos: `ac` → `combat.ac`/`acType`; `hp.average`/`hp.formula` → `hpMax`/`hpFormula`; `speed`; `str..cha`; `save`; `skill`; `vulnerable`/`resist`/`immune`/`conditionImmune`; `senses`+`passive`; `languages`; `cr` → `challenge` (XP via `xpForChallenge`); tipo/tamanho/alinhamento → `type`; tamanho → `tokenSize`.
  - Markup `{@...}` reduzido a texto puro (reuso de `stripTags`/`flatten` do `codex.js`).
- `filterMonsters(list, { query, cr, type, size, source }) -> Entry[]` (busca sem acento; filtro vazio = todos).
- `createNpcFromMonster(entry)`: cria `Kind.NPC` no Diário (`title = name`, `image = tokenUrl`, visibilidade GM) + ficha `entry.npc`, sem asset picker.
- Armazenamento: `loadMonsters()`/`saveMonsters(list)` em IndexedDB (banco/loja próprios). `mergeSource` reaproveitado.
- Erros: URL inválida/não-http(s), falha de rede, JSON sem `monster[]`, fonte desconhecida: mensagem na tela, nada gravado, dados anteriores preservados.

## Critérios de aceite
- CA1 `convertMonster` converte monstro simples (nome, fonte, CA, PV + fórmula, deslocamento, atributos, ND, tipo, tamanho) para `Entry` com `npc` normalizável por `normalizeNpc`.
- CA2 ND `"1/4"` → `challenge "1/4"` e `xp 50`; ND como objeto (`{cr, lair}`) usa `cr`.
- CA3 `save`/`skill` (`"+5"`) viram números em `saves`/`skills`.
- CA4 Resistências, imunidades e vulnerabilidades (strings e objetos com `note`) viram texto legível.
- CA5 Ação de ataque corpo a corpo (`{@atk mw}`, `{@hit 4}`, `{@damage 1d4 + 2}`) vira ação com `attack`, `kind=melee`, `toHit=4`, `damage1={dice:"1d4+2", type}`; `{@atk mw,rw}` fica `melee`.
- CA6 Ação sem ataque (traits, multiataque, habilidades) vira ação só com `name` e `description`.
- CA7 `bonus`, `reaction`, `legendary` caem nas listas certas e ligam `hasBonusAction`/`hasReactions`/`legendaryActions`.
- CA8 `tokenUrl`/`imageUrl` montados a partir da URL base de imagens e do nome codificado; sem `hasToken`, `tokenUrl` vazio.
- CA9 `fetchBestiarySources` lista as fontes; URL sem http(s) é rejeitada antes de qualquer fetch.
- CA10 `fetchMonsters` baixa só as fontes escolhidas, uma requisição por fonte; falha aborta e não grava nada.
- CA11 Reimportar uma fonte substitui os monstros dela (sem duplicar); persistem em IndexedDB e reaparecem ao reabrir.
- CA12 `filterMonsters` combina nome, ND, tipo, tamanho e fonte (todos opcionais, AND).
- CA13 Sub-abas Magias/Bestiário no Códice; Magias não muda de comportamento.
- CA14 Bestiário: campos de URL de dados e de imagens (com padrões), "Carregar fontes", checkboxes, "Importar", estado de carregando/erro/sucesso (nº de monstros).
- CA15 Lista mostra token (miniatura) e nome/ND/tipo; clicar abre o detalhe com arte (se houver) e stat block resumido; máximo de resultados com aviso.
- CA16 "Criar NPC" cria entrada `Kind.NPC` com `image = tokenUrl` e a ficha convertida; desabilitado sem conexão; notificação de sucesso.
- CA17 Textos novos em `i18n` (en e pt-BR); `convertMonster` aceita dicionário de termos (inglês padrão).

## Fora de escopo
`spellcasting` do monstro, `_versions`/variantes, tradução do conteúdo, sincronizar catálogo com Supabase, cálculo de ND, mítico, embutir dados do 5etools no app, vincular o token ao mapa automaticamente (continua pelo menu de contexto).

## Riscos / impactos
- **Licença:** conteúdo WotC fica só no dispositivo de quem importa.
- **CORS/mirror:** padrão jsDelivr; URLs configuráveis para self-host.
- **Tamanho:** bestiário completo é grande; IndexedDB evita o teto de ~5 MB do `localStorage`.
- **Imagens ausentes:** nem todo monstro tem token/arte; a UI deve funcionar sem imagem.
- **Texto livre dos ataques:** reach/tipo de dano vêm de texto; casos não reconhecidos caem na `description` sem perder conteúdo.
- Toca `codex.js` (exporta helpers), `Codex.vue`, `characters.js`, `i18n.js` + novo `src/bestiary.js`.
