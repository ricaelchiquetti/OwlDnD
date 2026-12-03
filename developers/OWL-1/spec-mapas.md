# Códice: aba Mapas (importar mapas de aventuras do 5etools)

## Objetivo
Na aba **Códice**, adicionar a sub-aba **Mapas**: importar a lista de aventuras e seus mapas do 5etools, navegar com miniatura e filtro, e (mestre) adicionar o mapa à cena do Owlbear já na escala da grade.

## Decisões (padrões assumidos; ajustar se necessário)
- Só metadados vão para o IndexedDB (título, aventura, URL, tamanho, grade). **Nenhuma imagem é baixada nem guardada**: a cena aponta para a URL do 5etools.
- Grade quadrada (`type: "square"`): escala automática pelo tamanho da célula. Hexagonal ou sem grade: o mapa é adicionado **sem ajuste de escala** (com aviso); não tentamos converter hex.
- Só o mestre vê "Adicionar à cena".
- Mesmo molde do Bestiário: URL de dados + URL de imagens editáveis, importação por fonte (aventura), `mergeSource`.

## Contratos
- `DEFAULT_IMG_BASE_URL` reaproveitado do bestiário.
- `fetchAdventures(baseUrl) -> { id, name }[]`: lê `{base}adventures.json` (`adventure[]`).
- `fetchMaps(baseUrl, imgBaseUrl, ids, fetcher) -> MapEntry[]`: baixa `{base}adventure/adventure-{id lower}.json` por aventura e extrai todo nó `type:"image"` com `imageType:"map"` (busca recursiva).
- `MapEntry = { source: <id da aventura>, title, url, width, height, grid: { type, size, offsetX, offsetY, units } | null, credit }`; `url = {img}{href.path}` com cada segmento do caminho codificado; só `href.type:"internal"`.
- `mapDpi(entry) -> number | null`: `grid.size` se `grid.type === "square"`, senão `null`.
- `filterMaps(list, { query, source })` (busca sem acento).
- `addMapToScene(entry)`: cria um item de imagem na camada MAP na posição central da cena, com `dpi = mapDpi(entry)` quando houver. Falha de carregamento da imagem vira notificação de erro; nada é gravado.
- Armazenamento: `loadMaps()/saveMaps()` (IndexedDB, loja própria, via `toPlain`).
- Erros: URL inválida/não-http(s), falha de rede, JSON sem dados: mensagem na tela, nada gravado, dados anteriores preservados.

## Critérios de aceite
- CA1 `fetchAdventures` lista as aventuras; URL sem http(s) é rejeitada antes de qualquer fetch.
- CA2 `fetchMaps` baixa só as aventuras escolhidas, uma requisição por aventura; falha aborta e não grava nada.
- CA3 Extrai imagens `imageType:"map"` em qualquer profundidade; ignora imagens que não são mapa e `href` não interno.
- CA4 `url` montada a partir da URL base de imagens com o caminho codificado (espaços e parênteses).
- CA5 `mapDpi` devolve o `size` da grade quadrada; hexagonal, sem grade ou sem `size` devolvem `null`.
- CA6 `filterMaps` combina nome e aventura (AND).
- CA7 Reimportar uma aventura substitui os mapas dela; persistem em IndexedDB e reaparecem ao reabrir.
- CA8 Sub-aba Mapas: URLs (com padrões), "Carregar aventuras", checkboxes, "Importar", estado de carregando/erro/sucesso (nº de mapas).
- CA9 Lista com miniatura (carregamento preguiçoso), título, aventura e tamanho; busca por nome e filtro por aventura; limite de resultados com aviso.
- CA10 "Adicionar à cena" só para o mestre e com conexão; cria o item na camada MAP com `dpi` da grade quadrada; sem grade quadrada, adiciona sem escala e avisa.
- CA13 "Criar cena" (só mestre): cria uma cena nova na biblioteca (`buildSceneUpload` + `uploadScenes`), grade quadrada, com o mapa na origem e a mesma escala; a cena aberta não muda. Confirmado na sala: o Owlbear abre o seu modal (cena nova ou adicionar a uma existente) e cria o mapa certo a partir da URL externa.
- CA14 Versão do jogador (sem segredos/armadilhas): imagens `imageType:"mapPlayer"` ligam-se ao mapa do mestre por `mapParent.id` e viram `player` (url, tamanho, grade) dele, sem aparecer como mapa próprio; sem pai conhecido são descartadas. Na lista, mapas com `player` têm uma opção para trocar miniatura, tamanho e os botões Adicionar/Criar cena para a versão do jogador.
- CA11 Erro ao carregar a imagem ou ao criar o item mostra notificação e não deixa item pela metade.
- CA12 Textos novos em `i18n` (en e pt-BR).

## Fora de escopo
Baixar/hospedar imagens no Owlbear, converter grade hexagonal, mapas de livros (`book/`), regiões/pins do mapa, créditos na tela além de texto simples, importar tokens/NPCs das aventuras.

## Riscos / [A DEFINIR]
- Resolvido: o Owlbear aceita `buildImage` com URL externa, tanto em "Adicionar à cena" quanto em "Criar cena" (testado na sala).
- **Dependência do mirror:** se o jsDelivr sair do ar, mapas já adicionados somem; URL editável permite self-host.
- **Peso:** imagens de vários MB carregadas por todos os jogadores a partir do CDN.
- **Licença:** conteúdo WotC; só metadados ficam no dispositivo de quem importa.
- Toca `bestiary.js` (reuso de `DEFAULT_IMG_BASE_URL`), `codex.js`, `Codex.vue`, `i18n.js` + novo `src/maps.js`, `src/mapsStore.js`, `src/views/CodexMaps.vue`.
