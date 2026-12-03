# Códice: aba Itens (importar itens do 5etools para a ficha)

## Objetivo
Na aba **Códice**, adicionar a sub-aba **Itens**: importar itens do 5etools (comuns, mágicos e as variantes geradas como "+1 Longsword"), navegar com filtros e **adicionar à ficha** de um personagem já com os efeitos mapeados para os campos que a ficha aplica sozinha ao equipar.

## Decisões (confirmadas)
- Armas: entram no equipamento **e** criam também um ataque.
- Variantes mágicas (`magicvariants.json` × itens base) entram **agora**.
- O item entra **não equipado**; ao equipar, os efeitos valem como já valem hoje.
- Catálogo em IndexedDB local (licença WotC; nada vai ao Supabase). A ficha alterada segue o fluxo normal (`saveSheet`).

## Fontes de dados (3 arquivos em `{base}`)
- `items.json` → `item[]` (itens e mágicos fixos; ~2.600).
- `items-base.json` → `baseitem[]` (armas/armaduras/equipamento comuns; 230).
- `magicvariants.json` → `magicvariant[]` (modelos: `requires` = lista de critérios OU; `excludes`; `inherits` = campos aplicados).
Não há índice por livro: as fontes vêm do campo `source` dos próprios itens.

## Contratos
- `fetchItemData(baseUrl, fetcher) -> { items, baseItems, variants }` (3 requisições; URL validada antes).
- `listItemSources(data) -> string[]` (fontes presentes, incluindo as das variantes geradas).
- `expandVariants(baseItems, variants) -> RawItem[]` (puro): para cada variante e cada item base que bate em **algum** critério de `requires` (todas as chaves do critério iguais) e em **nenhum** `excludes`, gera `{ ...base, ...inherits, name: namePrefix + base.name + nameSuffix }`. Placeholders `{=campo}` nas `entries` são substituídos pelo valor do campo (`{=bonusWeapon}` → `+1`).
- `convertItem(raw, terms) -> ItemEntry` (puro) com
  `ItemEntry = { source, name, kind, rarity, equipment, attack }`:
  - `equipment`: `newEquipment()` preenchido (nome, `weight`, `description`, `kind`, `armorType`, `ac`, `acBonus`, `effects`), `qty 1`, `equipped false`.
  - `attack`: `newAttack()` ou `null` (só armas).
- Mapeamento do `kind`: `type` armadura (`LA`/`MA`/`HA`) → `armor` (+ `armorType`); `S` → `shield`; arma (`weapon`/`dmg1`) → `weapon`; `rarity` ≠ `none` ou `wondrous` → `magic`; demais → `item`. Os códigos aceitam sufixo de fonte (`HA|XPHB`).
- Mapeamento dos efeitos (só `kind: magic`):
  - `ability.static {str:19}` → efeito de atributo **SET** 19; `ability {wis:2}` → efeito **ADD** 2.
  - `bonusAc "+1"` → efeito de **CA** ADD 1; `bonusSavingThrow "+1"` → efeito de **salvaguarda** `all` ADD 1.
  - Em armadura/escudo, `bonusAc` → `acBonus` (não efeito); `ac` → `ac`.
- Ataque da arma: `dmg1` → `damage.dice`; `dmgType` (S/P/B/…) → tipo por extenso; atributo `DEX` se à distância (`type R`) ou com acuidade (`property F`), senão `STR`; `bonusWeapon "+N"` → `magicBonus N`; `range` → alcance (`"5 ft"` corpo a corpo, `"80/320"` à distância); `dmg2` (versátil) e demais propriedades vão para a `description` do ataque.
- Sem campo na ficha (`modifySpeed`, `resist`, `charges`, `bonusSpellAttack`, `reqAttune`, requisito de Força, furtividade…): vão só para a `description` do equipamento.
- Markup `{@...}` reduzido a texto puro (reuso de `stripTags`/`flattenAll`); `{@dc}`/`{@recharge}` legíveis como no bestiário.
- `filterItems(list, { query, kind, rarity, source })` (busca sem acento; AND).
- `addItemToSheet(sheet, entry) -> { sheet, added }`: acrescenta `entry.equipment` ao equipamento e, se houver, `entry.attack` aos ataques. O mesmo nome (equipamento) já na ficha **não** é duplicado (`added false`). Aceita objeto reativo (`toPlain`).
- Armazenamento: `loadItems()/saveItems()` em IndexedDB (loja própria, via `toPlain`); `mergeSource` reaproveitado.
- Erros: URL inválida/não-http(s), falha de rede, JSON sem `item[]`/`baseitem[]`/`magicvariant[]`: mensagem na tela, nada gravado, dados anteriores preservados.

## Critérios de aceite
- CA1 `fetchItemData` baixa os 3 arquivos; URL sem http(s) é rejeitada antes de qualquer fetch; falha de um arquivo aborta.
- CA2 `expandVariants`: uma variante gera um item por item base que bate em `requires` e não em `excludes`; nome = prefixo + base + sufixo.
- CA3 `expandVariants`: `{=bonusWeapon}`/`{=bonusAc}` na descrição viram o valor (`+1`).
- CA4 `convertItem` de item comum: nome, peso, descrição em texto puro, `kind item`, `equipped false`, `qty 1`.
- CA5 Armadura leve/média/pesada: `kind armor`, `armorType`, `ac`; escudo: `kind shield` com `ac` como bônus; sufixo de fonte no `type` aceito.
- CA6 Item mágico com `ability.static` → efeito SET; com `ability {wis:2}` → ADD; com `bonusAc` → efeito de CA; com `bonusSavingThrow` → efeito de salvaguarda em todas.
- CA7 `bonusAc` em armadura/escudo mágico (ex.: "+1 Plate Armor") → `acBonus`, não efeito.
- CA8 Item mágico sem efeito mapeável (ex.: `resist`, `modifySpeed`, `charges`) → `kind magic` só com descrição; nenhum efeito inventado.
- CA9 Arma corpo a corpo: `kind weapon` + ataque com dado/tipo de dano, atributo FOR, alcance corpo a corpo; com acuidade ou à distância: atributo DES e alcance normal/longo.
- CA10 `bonusWeapon "+1"` → `magicBonus 1` no ataque ("+1 Longsword").
- CA11 Dano versátil (`dmg2`) e propriedades aparecem na descrição do ataque.
- CA12 `filterItems` combina nome, categoria, raridade e fonte (AND), sem acento.
- CA13 `addItemToSheet`: adiciona equipamento (+ ataque se for arma); mesmo nome não duplica; item entra não equipado; a ficha original não é mutada.
- CA14 Importar por fonte: carregar lista de fontes, marcar, importar; reimportar uma fonte substitui os itens dela; persistem em IndexedDB.
- CA15 Sub-aba Itens no Códice (Magias/Bestiário/Mapas/Itens): URL de dados com padrão, estados de carregando/erro/sucesso (nº de itens), lista com nome/categoria/raridade/fonte e detalhe expansível com os efeitos que serão aplicados.
- CA16 "Adicionar à ficha" com seletor de personagem (mesmo padrão das magias), desabilitado sem conexão; aviso pela notificação do Owlbear.
- CA17 Textos novos em `i18n` (en e pt-BR); `convertItem` aceita dicionário de termos (inglês padrão).

## Fora de escopo
Moedas/valor, preço, itens de veículo, contêineres/capacidade de carga, sintonia automatizada (só texto), `bonusSpellAttack`/`bonusSpellSaveDc` como efeito, aplicar `resist`/`modifySpeed` na ficha, escolhas de itens ("choose"), tradução do conteúdo, sincronizar com Supabase.

## Riscos / impactos
- **Volume:** variantes × itens base podem gerar milhares de itens (estimar na implementação); IndexedDB comporta, e a lista limita os resultados exibidos.
- **Duplicatas de edição:** 5etools traz versões clássica e 2024 (`XPHB`/`XDMG`) com o mesmo nome; o filtro por fonte resolve, e a duplicidade no equipamento é barrada por nome.
- **Atributo do ataque:** a escolha FOR/DES segue uma regra simples e continua editável na ficha. [A DEFINIR] proficiência do ataque: padrão `false`.
- **Regras especiais** de itens (cargas, maldições, escolhas) ficam só no texto.
- **Licença:** conteúdo WotC fica só no dispositivo de quem importa.
- Toca `codex.js`/`bestiary.js` (reuso de helpers), `Codex.vue`, `i18n.js` + novos `src/items.js`, `src/itemsStore.js`, `src/views/CodexItems.vue`.
