# Paredes por cor: detectar paredes a partir das cores do mapa

> **Status:** aprovado; implementado (`colorWalls.js`, `colorWallsScene.js`), aguardando validação na sala. É a Fase 5 do plano de luz dinâmica (`spec-luz-dinamica.md`). Branch: `feat/fog-dynamic-light`.

## Objetivo
O mestre clica numa ou mais cores do mapa (por exemplo, o preto das paredes) e o módulo cria as paredes automaticamente a partir do contorno das áreas dessa cor, em vez de desenhá-las uma a uma.

## O que o spike (`src/spikeColor.js`, descartável) provou
- Os pixels do mapa do mestre **são legíveis** (sem CORS) e o contorno saiu como esperado com tolerância 1. Mapas de outras origens podem não liberar a leitura (risco aberto, ver Riscos).
- Parede desenhada com cor chapada pede tolerância baixa; o padrão da versão real é baixo e com passos finos.
- Falta medir: tempo e número de segmentos em mapas grandes (o mestre vai passar os números do spike).

## Fluxo
1. Ferramenta **Pick colour** (na ferramenta Light): clicar no mapa amostra a cor do pixel e a **soma ao conjunto** (até 5 cores). **Shift + clique** = varinha (só a região contínua a partir do clique); clique normal = global (todos os pixels das cores do conjunto).
2. Ações: **Tolerância −/+**, **Simplificação −/+**, **Limpar** (zera cores e prévia), **Criar paredes**, **Desfazer última importação**.
3. A seleção aparece como **prévia local** (contornos vermelhos); nada compartilhado até **Criar paredes**.
4. **Criar paredes** adiciona um `LINE` compartilhado por segmento, marcado como parede (o mesmo marcador de hoje), com um identificador de lote para poder desfazer.

## Contratos
Funções puras em `src/colorWalls.js` (testáveis, sem SDK nem DOM):
- `colorDistance(a, b)` e `matches(pixel, target, tolerance)` (tolerância 0–100 sobre a distância RGB máxima; pixel transparente nunca casa).
- `selectGlobal(image, colors, tolerance) -> mask` e `selectWand(image, x, y, tolerance) -> mask`.
- `traceOutlines(mask, width, height) -> loops` (laços fechados nas bordas entre selecionado e não selecionado).
- `loopArea(loop)` e `simplifyLoop(loop, epsilon)` (Douglas-Peucker em laço fechado).
- `mapTransform(item, sceneDpi) -> { toScene, toImage }` (posição, escala, rotação, dpi e deslocamento da grade).
- `loopsToSegments(loops, toScene, minArea) -> [{ from, to }]` (descarta contornos pequenos; vértices na escala da cena).

Camada com o SDK (sem teste automatizado): carregar e guardar em cache os pixels (reduzidos a no máximo 2048 px de lado), descobrir o mapa sob o ponteiro (imagem na camada MAP), a ferramenta e as ações, a prévia e a criação em lotes.

## Critérios de aceite
1. **CA1** Se os pixels do mapa não puderem ser lidos, o mestre vê uma mensagem com o motivo (não só um erro no console) e nada é criado.
2. **CA2** Clicar numa cor a adiciona ao conjunto (máx. 5); uma sexta substitui a mais antiga; a notificação mostra as cores atuais.
3. **CA3** A seleção global só marca pixels dentro da tolerância de alguma cor do conjunto; a varinha só marca a região contínua do clique.
4. **CA4** O contorno é traçado em laços fechados; uma parede grossa gera duas bordas; laços abaixo da área mínima são ignorados.
5. **CA5** A simplificação mantém todo vértice original a no máximo `epsilon` do contorno simplificado.
6. **CA6** Um ponto convertido da imagem para a cena e de volta é o mesmo, para mapas com escala diferente de 1, rotação, dpi e deslocamento.
7. **CA7** A prévia é local; **Limpar** a remove; nenhum item compartilhado é criado antes de **Criar paredes**.
8. **CA8** **Criar paredes** cria um `LINE` com marcador `wall` por segmento, em lotes; acima do limite (2000 segmentos) recusa, avisa quantos seriam e sugere aumentar a simplificação.
9. **CA9** **Desfazer última importação** remove exatamente as paredes do último lote, e só elas.
10. **CA10** `colorWalls.js` tem testes; suíte, lint e build verdes; o spike (`spikeColor.js` e a chamada em `background.js`) é removido.

## Fora de escopo
Detectar portas e janelas automaticamente (continuam sendo marcadas à mão nas paredes geradas), linha central/esqueleto da parede, várias cores por varinha, salvar conjuntos de cores, mapas hexagonais, ler pixels de um mapa que o servidor de origem não libera (CORS).

## Riscos
- **CORS:** mapas de outros sites podem não liberar a leitura; a mensagem do CA1 explica, e a alternativa é enviar o mapa ao Owlbear.
- **Quantidade de itens:** um mapa detalhado pode gerar milhares de segmentos, cada um um item da cena; por isso o limite do CA8 e o controle de simplificação.
- **Ruído:** bordas suavizadas e texturas geram contornos irregulares; mitigados por tolerância baixa, área mínima e simplificação.
- **Memória e tempo:** mapas muito grandes são analisados reduzidos; o tempo real em mapas grandes é **[A DEFINIR]** com os números do spike.
- Os contornos viram paredes que barram a luz nas bordas da área colorida; isso difere de uma linha central, mas é o comportamento desejado para paredes grossas.

## Adendo (proposto, aguardando aprovação): remover contornos e linha central
Pedido do mestre após testar: (a) tirar contornos específicos antes de criar (ex.: a borda do mapa, que estoura o limite de 2000); (b) paredes finas (ex.: 2 px) saírem como **uma linha no centro**, não uma de cada lado. Isso revoga o "linha central/esqueleto" de *Fora de escopo*.

### Fluxo
- Novo modo **Remove outline** na ferramenta: clicar perto de um contorno da prévia o exclui (some da prévia e não é criado). Ação **Restore removed** devolve todos. **Clear** também zera as exclusões.
- Ação **Centerline on/off**: com ela ligada, as áreas **mais finas que a espessura máxima** viram uma linha no centro; as mais grossas continuam como contorno. Ações **Thickness −/+** (espessura máxima, em px da cena/células) ajustam o limite.

### Contratos (puras, em `colorWalls.js`)
- `nearestLoopIndex(loops, point, maxDistance) -> index | -1` (contorno mais próximo do ponto).
- `excludeLoops(loops, excludedPoints) -> loops`: exclusões guardadas como **pontos da imagem**, para sobreviverem a mudar tolerância/simplificação (o contorno que contém/está mais perto do ponto sai).
- `splitThin(mask, width, height, maxThickness) -> { thin, thick }`: separa pixels finos (somem com erosão de raio `maxThickness/2`) dos grossos.
- `skeletonize(mask, width, height) -> mask` (afinamento até 1 px) e `tracePaths(skeleton, width, height) -> polylines abertas`; `simplifyPath(path, epsilon)`.
- `pathsToSegments(paths, toScene)`.

### Critérios de aceite
1. **CA11** Clicar perto de um contorno em modo Remove o exclui da prévia e da criação; a contagem de segmentos da notificação se atualiza; o limite de 2000 considera só os restantes.
2. **CA12** A exclusão continua valendo ao mudar tolerância ou simplificação; **Restore removed** e **Clear** a desfazem.
3. **CA13** Uma faixa de largura ≤ máxima gera **1** polilinha no centro (dentro de ±1 px do eixo), não 2 contornos; uma faixa mais grossa continua com contorno.
4. **CA14** Com Centerline desligado, o resultado é idêntico ao atual.
5. **CA15** Funções novas com testes; suíte, lint e build verdes; ícones novos em `public/`.

### Riscos
- Esqueleto de cruzamentos e cantos pode gerar pontas curtas ("espinhos"): poda de ramos menores que uma espessura. Resultado depende do mapa, a validar com o seu.
- Faixa fina junto a uma área grossa (parede encostada num bloco) pode ficar com junção imperfeita; aceitável na v1.

### Status do adendo: implementado, aguardando validação na sala
Nomes finais: `nearestShapeIndex` e `excludeShapes` (trabalham com `{ points, closed }`, para valer tanto para contornos quanto para linhas centrais), `splitThin`, `skeletonize`, `tracePaths(skeleton, w, h, minBranch)` (junções vizinhas viram um nó, espinhos menores que `minBranch` são podados), `simplifyPath`, `pathsToSegments`. Espessura em px da imagem analisada (padrão 6, de 1 a 30). Ações novas: modo **Remove outline**, **Restore removed outlines**, **Centerline on/off**, **Centerline thickness −/+**. Suíte com 792 testes, lint e build verdes.

## Adendo 2 (proposto, aguardando aprovação): painel com valores, sem notificações
Feedback do mestre: a barra só com botões de ícone, sem mostrar valores, não ajuda; e as notificações aparecem por cima do menu e atrapalham.

### Fluxo
- Ao ativar a ferramenta, abre um **painel flutuante** (popover do Owlbear, como as fichas) com tudo em texto; ao desativar, fecha. A barra fica só com os modos **Escolher cor** e **Remover contorno** (a ferramenta fica reduzida a escolher/remover no mapa).
- O painel mostra, sempre visíveis:
  - **Cores escolhidas** como amostras (com × para tirar uma) e o modo (global ou varinha).
  - **Tolerância**, **Simplificação** e **Espessura da linha central**: controles deslizantes com o valor numérico; a prévia atualiza ao soltar.
  - **Linha central** (liga/desliga) e a espessura só ativa quando ligada.
  - **Contornos removidos: N** com **Restaurar**.
  - **Resultado:** número de segmentos, limite de 2000 (vermelho se passar) e tempo em ms.
  - Botões **Criar paredes**, **Desfazer última importação**, **Limpar**, com texto; mensagens de erro/aviso aparecem **dentro do painel**, não como notificação.
- Nenhuma notificação do Owlbear é usada por esta ferramenta (os erros de leitura do mapa também vão para o painel).

### Contratos
- Estado e lógica continuam em `colorWallsScene.js`; o painel (`color.html` + `ColorPanel.vue`) só mostra o estado e envia comandos, por mensagens locais (`OBR.broadcast`, destino LOCAL): `state` (cena → painel) e `command` (painel → cena).
- Puras e testadas em `colorWallsPanel.js`: `normalizeCommand(raw) -> command | null` (valida nome e faixa dos valores) e `describeResult(count, limit, ms) -> { text, overLimit }`.

### Critérios de aceite
1. **CA16** Ativar a ferramenta abre o painel; desativar fecha; nunca abre dois.
2. **CA17** O painel mostra as cores escolhidas, a tolerância, a simplificação, a espessura, o estado da linha central, os contornos removidos e o resultado, e todos refletem o estado real após cada ação.
3. **CA18** Mexer num controle do painel atualiza a prévia com o mesmo resultado dos botões atuais; valores fora da faixa são recusados (`normalizeCommand`).
4. **CA19** Nenhuma `OBR.notification` é disparada por esta ferramenta; erros e avisos aparecem no painel.
5. **CA20** Os botões de ação da barra (12) são removidos; permanecem só os dois modos.
6. **CA21** `normalizeCommand` e `describeResult` têm testes; suíte, lint e build verdes; textos em `i18n.js` (pt/en).

### Riscos
- Popover cobre parte do mapa: posição fixa na lateral e largura estreita (~280 px); testar na sala.
- Dois iframes (fundo e painel) trocam estado só por mensagem: o painel pede o estado ao abrir.

### Status do adendo 2: implementado com o layout pedido pelo mestre, aguardando validação na sala
Layout do painel (`color.html`, `ColorPanel.vue`): **Selecionar cor** (+ **Remover contorno**) · campo numérico **Tolerância** · **Simplificar −/+** (com o valor) · campo numérico **Espessura da linha central** com **−/+** · **Linha central ON/OFF** (colorido quando ligado) · **Limpar**, **Criar paredes**, **Restaurar**. Mantidos além da lista: **Remover contorno** (sem ele não se tira a borda) e o link **Desfazer última importação**; fáceis de tirar se não quiser. Valores fora da faixa são **ajustados** (não recusados) para a faixa e o passo, em `normalizeCommand`; chave ou tipo inválido é recusado. Nenhuma `OBR.notification` na ferramenta. Barra: só os modos Escolher cor e Remover contorno. Suíte 802, lint e build verdes.

## Adendo 3 (proposto, aguardando aprovação): ignorar linhas pequenas e juntar linhas separadas por um vão
Pedido do mestre: remover linhas isoladas (sujeira) e juntar linhas muito próximas (uma linha cortada no meio, que deveria ser uma só).

### Fluxo
Dois campos novos no painel, no mesmo estilo de Tolerância (− [valor] +), no cartão de ajustes, **0 = desligado** (padrão, o resultado atual não muda):
- **Ignorar menores que** (px da imagem analisada): descarta todo contorno ou linha cuja extensão (perímetro do contorno, comprimento da linha central) seja menor que o valor.
- **Juntar vão até** (px da imagem analisada): une duas linhas centrais cujas pontas estão a no máximo esse vão, ligando-as com um segmento reto, e repete até não haver mais pares. Vale **só para linhas centrais** (abertas); contornos fechados não têm ponta, então não são afetados. Para juntar, a **Linha central** precisa estar ligada.

Ordem do processamento: contornos e linhas → **juntar vão** → **ignorar menores** (a linha juntada conta como uma só) → remoção manual de contornos.

### Contratos (puras, em `colorWalls.js`)
- `shapeLength({ points, closed }) -> number`.
- `dropShort(shapes, minLength) -> shapes` (`minLength <= 0` devolve tudo).
- `joinNearbyPaths(paths, maxGap) -> paths` (une pelas pontas mais próximas dentro do vão, orientando as pontas; nunca une um caminho a ele mesmo; `maxGap <= 0` devolve igual).
- `LIMITS` ganha `minLength` e `gap` (0 a 60, passo 1, inicial 0); `normalizeCommand` aceita as duas chaves.

### Critérios de aceite
1. **CA22** Com `minLength` ligado, um contorno ou linha menor que o valor some da prévia e não é criado; maiores continuam; com 0 nada muda.
2. **CA23** Duas linhas centrais alinhadas com vão ≤ `gap` viram uma única linha (uma polilinha, pontas ligadas); com vão maior continuam duas; com 0 nada muda.
3. **CA24** Uma cadeia de três linhas com vãos pequenos vira uma só; um caminho nunca se junta a si mesmo.
4. **CA25** Juntar acontece antes de ignorar menores: dois pedaços curtos que juntos passam do mínimo ficam.
5. **CA26** Os dois campos aparecem no painel com valor e −/+, textos em pt/en; `normalizeCommand` ajusta à faixa; suíte, lint e build verdes.

### Riscos
- Juntar por proximidade de pontas pode ligar linhas que **não** deveriam se ligar (duas paredes de corredores diferentes); por isso o padrão é 0 e o vão é pequeno.
- Não corrige vãos em **contornos** (modo sem linha central); se o mapa precisar disso, é outra técnica (fechar vãos na máscara antes de traçar), fora deste adendo.

### Status do adendo 3: implementado, aguardando validação na sala
`shapeLength`, `dropShort`, `joinNearbyPaths` (par de pontas mais próximo primeiro, repete até acabar) em `colorWalls.js`; `LIMITS.minLength` e `LIMITS.gap`; campos **Ignorar menores que** (junto de Tolerância e Simplificar) e **Juntar vão até** (junto da Espessura, apagado com a Linha central desligada). Painel um pouco mais alto (640). Suíte 813, lint e build verdes.

## Adendo 4 (proposto, aguardando aprovação): portas e janelas automáticas por semelhança
O spike `spikeDoor.js` (v2) provou que, com portas idênticas, achar todas por semelhança funciona. Entra no painel das paredes por cor; o spike é removido.

### Fluxo (cartão "Portas e janelas" no painel)
1. Escolher o tipo da amostra: **Porta** ou **Janela** (chave de dois estados).
2. **Selecionar exemplo**: modo de ferramenta em que se arrasta um retângulo sobre uma porta (ou janela) do mapa; o retângulo fica exatamente onde foi solto (API `OBR.interaction`, fluido).
3. **Buscar** acha os trechos parecidos (4 rotações × espelho). A prévia mostra retângulos verdes e o painel diz quantos. Campo **Semelhança** (− [valor] +, padrão 0,80) ajusta e refaz a busca.
4. Clicar num retângulo verde com **Remover contorno** o tira (falso positivo); **Restaurar** devolve.
5. **Criar portas** (ou janelas) transforma cada acerto num trecho de uma **parede compartilhada já existente** (criada antes por "Criar paredes" ou à mão): usa a parede mais próxima do centro do acerto e o trecho coberto pelo retângulo ao longo dela, com a mesma divisão da ferramenta de porta (`carveSegment`). Acerto sem parede por perto é pulado e contado.
Não há desfazer próprio: portas e janelas se removem pelo menu "Remove wall, door or window" ou voltam a parede.

### Contratos (puras, em `src/doorMatch.js`, testáveis)
- `greyOf`, `crop`, `shrink`, `rotate90`, `mirror`, `variantsOf` (imagens `{ data, width, height }`).
- `findMatches(grey, template, { threshold, coarseSide }) -> [{ x, y, w, h, score }]` (busca grossa com margem + refino + supressão de sobrepostos).
- `spanOnWall(rectCorners, segment) -> { t0, t1 }` (projeção do retângulo na parede, cortada em [0,1]) e `nearestWallFor(rectCorners, walls, tolerance) -> { segment, t0, t1 } | null`.
Camada SDK: modo de seleção com `OBR.interaction`, busca com indicador de carregamento, prévia, criação (uma parede por vez, relendo a cena).

### Critérios de aceite
1. **CA27** `findMatches` acha todas as cópias exatas do exemplo numa imagem sintética, inclusive giradas 90°/180°/270° e espelhadas, e não acha onde não há.
2. **CA28** Com ruído leve e deslocamento de meio pixel entre cópias, ainda acha todas acima do limiar; acertos sobrepostos viram um só.
3. **CA29** `spanOnWall` devolve o trecho da parede coberto pelo retângulo, ordenado, dentro de [0,1]; `nearestWallFor` ignora paredes fora da tolerância.
4. **CA30** No painel: tipo (porta/janela), Selecionar exemplo, Buscar, Semelhança, contagem de acertos e Criar; durante a busca aparece o carregando.
5. **CA31** O retângulo do exemplo fica onde foi solto e o arrasto é fluido.
6. **CA32** Remover contorno sobre um acerto o exclui da prévia e da criação; Restaurar o devolve; Limpar zera tudo (exemplo e acertos).
7. **CA33** Criar converte cada acerto restante em porta fechada (ou janela) na parede mais próxima, dividindo-a como a ferramenta de porta; o painel informa quantas foram criadas e quantas puladas por falta de parede.
8. **CA34** Sem exemplo selecionado, Buscar avisa no painel; sem acertos, Criar fica desabilitado.
9. **CA35** `doorMatch.js` com testes; textos pt/en; suíte, lint e build verdes; `spikeDoor.js` e a chamada em `background.js` removidos.

### Riscos
- Busca em mapas grandes leva alguns segundos e trava a página da extensão (mesmo limite do cálculo das paredes); indicador de carregamento e limite de 1500 candidatos.
- Amostras muito pequenas dão muitos falsos; o painel avisa se menor que 4 px na grade grossa.
- Portas só entram onde já há parede; se faltar parede, o acerto é pulado e contado.
- Portas de tamanhos diferentes exigem outro exemplo para cada tamanho (a busca não muda escala).

### Esclarecimento do mestre (aprovado): cada retângulo vira uma porta do tamanho desenhado
Substitui o passo 5 e os CA29/CA33: cada acerto vira **uma porta (ou janela) fechada do tamanho do retângulo**: um segmento ao longo do lado **maior**, passando pelo centro, com o comprimento do lado maior. **Não exige parede**: a porta tem cor diferente da parede, então as paredes por cor deixam um vão nela, e a porta o preenche. Se já houver uma parede paralela por baixo (mesma linha, tolerância pequena), o trecho coberto é **cortado dela** (`carveSegment`), para que uma porta aberta não continue bloqueada pela parede. Contratos finais: `doorLine(rectCorners) -> { from, to }` e `nearestWallFor(line, walls, tolerance) -> { segment, t0, t1 } | null` (parede quase paralela, a menos de `tolerance` do meio da porta, com a projeção da porta em `t0..t1` dentro de [0,1]). CA29: `doorLine` dá o lado maior pelo centro; `nearestWallFor` ignora paredes não paralelas ou longe. CA33: cada acerto restante vira uma porta/janela, cortando a parede quando existir; o painel informa quantas foram criadas.

### Status do adendo 4: implementado, aguardando validação na sala
`doorMatch.js` (puro, 14 testes: `findMatches`, `doorLine`, `nearestWallFor`, auxiliares de imagem), `colorDoorsScene.js` (SDK: modo de exemplo com `OBR.interaction`, busca com carregando, prévia, criação), cartão "Portas e janelas" no painel (tipo, Selecionar exemplo, Semelhança, Buscar, Criar). Remover contorno sobre um retângulo verde o tira. O spike `spikeDoor.js` foi removido. Suíte 831, lint e build verdes. Painel com 720 de altura (a área central rola se a tela for menor).

## Adendo 5 (Opção A escolhida pelo mestre): janelas e portas em qualquer ângulo
Hoje só acha 0°/90°/180°/270° (normais ou espelhadas) e a porta criada sai sempre reta. Passa a procurar também de 15° em 15° (24 ângulos × espelho), e a porta/janela criada segue o ângulo em que o acerto foi achado.

### Contratos (em `doorMatch.js`)
- `rotateBy(image, angle) -> { data, width, height, mask }`: gira por interpolação bilinear (sentido horário na tela, como `rotate90`); `mask` marca os pixels que vêm do original (os cantos novos ficam fora).
- Busca em ângulos intermediários com **correlação com máscara** (só os pixels válidos), na passada grossa com passo de posição 2 e amostragem dos pixels do modelo; os candidatos de todas as variantes passam por **supressão espacial** antes do limite de 1500; o refino usa resolução cheia. Só roda se o modelo tem ao menos 8 px (na grade grossa); caso contrário só as 8 variantes retas.
- Cada acerto traz `corners` (4 cantos em px, em ordem): o retângulo do tamanho do exemplo girado pelo ângulo achado; `doorLine(corners)` continua dando o lado maior pelo centro, agora no ângulo certo.

### Critérios de aceite
1. **CA36** `rotateBy` com 0 mantém a imagem e a máscara cheia; com 45° o tamanho cresce para caber o retângulo girado e os cantos novos ficam fora da máscara.
2. **CA37** `findMatches` acha uma cópia girada 30° e outra a 45° (ângulos múltiplos de 15°), e os `corners` do acerto têm o lado maior apontando para esse ângulo (±2°).
3. **CA38** Os testes de cópias retas, ruído, ausência e sobrepostos continuam passando.
4. **CA39** A porta criada a partir de um acerto diagonal sai na diagonal (via `doorLine(corners)`); clicar dentro do acerto o remove.
5. **CA40** Tempo: a busca em mapa de 2048 px com modelo de ~60 px fica em até alguns segundos, com carregando; **[A DEFINIR]** medir no mapa do mestre.

### Riscos
- Mais variantes = mais falsos e mais tempo; o limiar (Semelhança) e a supressão espacial controlam.
- Ângulos fora dos múltiplos de 15° acham só se a janela for parecida o bastante com o ângulo vizinho (até 7,5° de erro).

### Status do adendo 5: implementado, aguardando validação na sala
`rotateBy`, variantes a cada 15° (mais espelho), correlação com máscara na passada grossa (passo 2, amostragem 2) e refino em resolução cheia, supressão espacial de candidatos e `corners` por acerto; `colorDoorsScene.js` usa os `corners` (a porta/janela sai no ângulo achado). 19 testes em `doorMatch.test.js`, incluindo cópias a 30° e 45°. CA40 (tempo no mapa real) segue **[A DEFINIR]**.

## Adendo 6: motor das portas e janelas passa a ser o OpenCV.js
Decisão do mestre após o spike (`spike-opencv.md`): a busca de portas com `matchTemplate` funcionou e ficou **muito mais rápida**. Troca o motor próprio (correlação em JS) pelo OpenCV.js. As paredes por cor **não mudam** (o spike de paredes ainda não foi avaliado).

### Mudanças
- `src/opencv.js`: carregador preguiçoso e com cache do `@techstark/opencv-js` (só baixa quando o mestre usa a busca; falha de carregamento não fica em cache).
- `src/doorMatchCv.js`: `findMatches(cv, grey, template, { threshold }) -> [{ x, y, w, h, score, corners }]` com o **mesmo formato de saída** do motor antigo. 24 ângulos (15°) × espelho, `matchTemplate` (TM_SQDIFF_NORMED com máscara dos cantos girados), acertos acima de `threshold`, supressão de sobrepostos. `cv` é injetado (testável sem o SDK do Owlbear); toda `Mat` criada é liberada (`delete`) mesmo com erro.
- `doorMatch.js` fica só com `greyOf`, `crop`, `doorLine` e `nearestWallFor`; o motor antigo (variantes, correlação própria, `rotateBy`) é **removido** (sem código morto).
- `colorDoorsScene.js` usa o novo `findMatches`; o carregamento do OpenCV aparece como o "Carregando…" do painel.

### Critérios de aceite
1. **CA41** Os critérios CA27/CA28/CA36/CA37 continuam valendo para o novo motor (cópias retas, giradas, espelhadas, a 30° e 45°, com ruído, sem falso positivo, cada lugar uma vez), agora com testes que rodam o OpenCV real no Node.
2. **CA42** Erro no meio da busca não vaza memória do OpenCV (as `Mat` são liberadas) e o painel mostra a mensagem.
3. **CA43** Falha ao carregar o OpenCV mostra o erro no painel e permite tentar de novo.
4. **CA44** Suíte, lint e build verdes; o OpenCV continua num arquivo separado, carregado só ao buscar.

### Riscos
- O pacote tem ~15 MB (arquivo à parte, baixado na 1ª busca); sem internet ou com bloqueio de WebAssembly a busca falha com mensagem.
- Os testes carregam o OpenCV no Node (alguns segundos na 1ª vez).

### Status do adendo 6: implementado, aguardando validação na sala
`src/opencv.js` (carregador preguiçoso), `src/doorMatchCv.js` (8 testes com o OpenCV real no Node, incluindo cópias a 30°/45°, ruído, espelhadas e liberação de memória), `colorDoorsScene.js` usando o novo motor. O motor antigo e seus testes foram removidos (`doorMatch.js` ficou com `greyOf`, `crop`, `doorLine`, `nearestWallFor`). O arquivo do OpenCV tem 15,5 MB, cerca de 4 MB comprimido (gzip), separado do resto. Suíte 804, lint e build verdes. O spike `spikeCv.js` continua só para avaliar as paredes.

### Correção (adendo 4/6): "too many requests" ao criar portas
Criar fazia, por porta, 1 leitura da cena + 1 escrita + 1 remoção, e o Owlbear recusou a rajada. Agora `planDoors` (puro, em `doorMatch.js`) calcula tudo em memória e a cena faz **1 leitura + ceil(n/200) escritas + ceil(m/200) remoções**, independente do número de portas. **CA45** Várias portas na mesma parede removem a parede uma vez e deixam as sobras certas; porta sem parede entra sozinha; porta curta demais ou quase toda fora do fim da parede é pulada e contada; a ordem segue "criar antes de apagar" (nunca fica buraco). Testes em `doorMatch.test.js`.

## Adendo 7: parede inteligente (OpenCV) e apagar por área
Feedback do mestre: a seleção por cor "seleciona o que não deve" e apagar o que ficou errado dá muito trabalho, linha por linha. Escolhido: **parede inteligente com OpenCV**.

### Mudanças
1. **Seleção limpa pelo OpenCV** (`src/colorMask.js`, `cv` injetado): `inRange` por canal (RGB + alfa) em volta de cada cor escolhida (resolve cinzas parecidos de cores diferentes) → **abertura** (apaga linhas finas como a grade: "Ignorar linhas finas", padrão 1 px) → **fechamento** (tapa buracos de 1–2 px: "Tapar buracos", padrão 1). **Varinha** = a componente conectada onde se clicou. Substitui `selectGlobal`/`selectWand`, que são **removidos** com seus testes (sem código morto). Vale o mesmo carregamento preguiçoso do OpenCV.
2. **Apagar por área**: novo modo **Apagar área**: arrasta-se um retângulo (fluido, `OBR.interaction`) e **todo contorno ou linha que encosta no retângulo some** (um segmento que cruza o retângulo conta). Várias áreas se acumulam; **Restaurar** devolve tudo (áreas e contornos removidos). Uma moldura do mapa some com um arrasto cruzando-a.
3. **Painel mais simples**: sempre visíveis só **Tolerância** e os três modos (Selecionar cor, Remover contorno, Apagar área); **Simplificar, Ignorar menores, Linha central, Espessura, Juntar vão, Ignorar linhas finas e Tapar buracos** ficam num bloco recolhível "Avançado".
4. Os spikes `spikeCv.js` (paredes e portas) são **removidos**: as portas já estão adotadas e as paredes entram aqui.

### Contratos
- `cleanMask(cv, image, { colors, wand, tolerance, thinLines, fillGaps }) -> Uint8Array` (0/1, `width*height`); `image` é RGBA.
- Puras em `colorWalls.js`: `shapeTouchesRect(shape, rect)` e `eraseInRects(shapes, rects)`.
- `LIMITS` ganha `thinLines` (0–4, inicial 1) e `fillGaps` (0–4, inicial 1).

### Critérios de aceite
1. **CA46** `cleanMask`: linhas de 1 px (grade) somem e uma parede de 3 px fica; com `thinLines: 0` a grade fica.
2. **CA47** Duas cores de mesmo tom de cinza mas matizes diferentes: só a escolhida entra na máscara.
3. **CA48** Um buraco de 1 px numa parede é tapado; com `fillGaps: 0` não.
4. **CA49** Varinha: só a região contínua do clique entra; transparente nunca entra; tolerância 0 exige a cor exata.
5. **CA50** `shapeTouchesRect`: contorno dentro do retângulo, aresta que o atravessa sem vértice dentro, e o que está fora; `eraseInRects` tira todos os que encostam.
6. **CA51** No painel: modo Apagar área com contagem de áreas apagadas e Restaurar; bloco "Avançado" recolhido por padrão; mensagens e rótulos em pt/en.
7. **CA52** Suíte, lint e build verdes; `selectGlobal`/`selectWand` e os spikes removidos.

### Riscos
- Abertura com kernel 2×2 apaga linhas de 1 px; uma parede desenhada com 1 px some (por isso `thinLines` é ajustável, 0 desliga).
- A tolerância passa a ser por canal (±tolerância% de 255), não distância Euclidiana: o mesmo número dá uma seleção um pouco diferente de antes.
- Arrastar o retângulo sobre uma parede longa apaga a parede inteira (não corta pedaços).

**Ajuste durante o TDD:** o desfoque gaussiano planejado foi **retirado**: ele esmaecia paredes de 2 px e rachaduras para fora da faixa de cor (os testes mostraram), e a abertura já apaga a grade. Segue só `inRange` → abertura → fechamento.

### Status do adendo 7: implementado, aguardando validação na sala
`colorMask.js` (OpenCV, 10 testes com o OpenCV real), `shapeTouchesRect`/`eraseInRects` (testes), `dragRect.js` (arrasto de retângulo compartilhado com as portas), `cvMats.js` (liberação de memória compartilhada), modo **Apagar área**, `StepperField.vue`, bloco **Avançado** recolhido. `selectGlobal`/`selectWand`/`colorDistance`/`matches` e os spikes foram removidos. Suíte 823, lint e build verdes. Observação: a tolerância agora é por canal de cor (±% de 255), então o mesmo número seleciona um pouco diferente de antes.

## Adendo 8: mapas pintados (Cragmaw Castle): detectar paredes e grudar no traço
Testado com `Cragmaw Castle (Player).webp` (4500×3136, pintado, pedra e chão quase da mesma cor). O que separa parede de chão é o **contorno preto** (≈8 px na imagem original; a grade é cinza fino). No laboratório (Node, mesmo código da extensão), selecionar o preto (tolerância 8, ignorar linhas finas 2, linha central ligada com espessura 7, ignorar menores que 30) deu as paredes do castelo como uma linha por parede, sem grade, em ~0,2 s de máscara e ~5 s com a linha central (**[A DEFINIR]** acelerar). O que sobra é lixo fora do castelo (moldura, legenda, entulho), que **Apagar área** resolve.
Problemas de uso: clicar num traço de 3 px é difícil (acaba pegando a pedra), e os ajustes certos ficam escondidos.

### Mudanças
1. **Detectar paredes** (botão): escolhe sozinho a cor das linhas = média dos **5% pixels mais escuros** (opacos) do mapa, e aplica o preset para mapas pintados: tolerância 8, ignorar linhas finas 2, linha central ligada, espessura 7, ignorar menores que 30. Tudo continua ajustável. Usa o maior mapa da camada MAP.
2. **Grudar no traço** (chave, padrão ligada, ao lado de Tolerância): o clique de **Selecionar cor** usa a cor do **pixel mais escuro num raio de 6 px** (imagem analisada) em volta do clique. Desligada, usa o pixel exato (mapas de cor chapada).

### Contratos (puras, em `colorWalls.js`)
- `autoLineColor(image, share) -> [r, g, b]`: média das cores do `share` (fração) mais escuro dos pixels opacos; `null` sem pixels opacos.
- `darkestNear(image, x, y, radius) -> [r, g, b]`: cor do pixel opaco mais escuro dentro do raio (círculo), limitado à imagem.

### Critérios de aceite
1. **CA53** `autoLineColor` numa imagem com 10% de pixels pretos e o resto claro devolve o preto; ignora transparentes; sem pixels opacos devolve `null`.
2. **CA54** `darkestNear` devolve a cor mais escura dentro do raio mesmo que o clique caia num pixel claro vizinho, e ignora o que está fora do raio e fora da imagem.
3. **CA55** O botão Detectar paredes preenche cor, tolerância, linhas finas, linha central, espessura e tamanho mínimo e mostra a prévia; sem mapa na camada MAP avisa no painel.
4. **CA56** A chave Grudar no traço liga/desliga o comportamento do clique; textos pt/en.
5. **CA57** Suíte, lint e build verdes.

### Riscos
- "Mais escuro" assume linhas escuras sobre fundo mais claro; mapas com linhas claras precisam do clique manual com a chave desligada.
- A linha central em mapas grandes leva alguns segundos (esqueleto em JavaScript).

### Status do adendo 8: implementado, aguardando validação na sala
`autoLineColor`, `darkestNear` (testes), `AUTO_PRESET`, botão **Detectar paredes** e chave **Grudar no traço escuro** no painel. Suíte 832, lint e build verdes. No Cragmaw Castle a cor automática bate com o preto dos contornos; o resultado do laboratório está em `/tmp/lab/b.png`.

### Correção do adendo 8 (relato do mestre na sala): "marca a moldura e ignora mais da metade das paredes"
Hipótese: o preset tinha valores em pixels fixos (linhas finas 2, espessura 7, mínimo 30), certos para o mapa a 2048 px no laboratório, mas errados se a imagem guardada pelo Owlbear tiver outra resolução (tinta mais fina → "ignorar linhas finas" apaga também os contornos). **Mudança:** o preset passa a ser **proporcional à célula da grade** (`autoPreset(cellPx)`: linhas finas ≈ 3% da célula, espessura ≈ 10%, tamanho mínimo ≈ 45%), com testes (**CA58**: 66 px de célula dá os valores do laboratório; célula menor encolhe tudo; sempre dentro dos limites). O painel mostra "Analisado a L×A px · N px por célula" para conferir. Também `imageSmoothingQuality = "high"` ao reduzir o mapa (o padrão serrilha linhas finas). A moldura continua sendo marcada (é tinta preta como as paredes): remover com **Apagar área**.

## Adendo 9: paredes por cor removidas, ficam só portas e janelas
**Decisão do mestre:** a detecção automática de paredes (por cor, parede inteligente) marcava a moldura do mapa e perdia mais da metade das paredes (teste com `Cragmaw Castle (Player).webp`). Foi removida por inteiro.
- **Sai:** Detect walls, selecionar cor, tolerância, bloco avançado, apagar área, remover contorno, criar paredes, desfazer importação (`colorWalls.js`, `colorMask.js` e seus testes; ícones de ferramenta de cor/apagar/remover).
- **Fica:** o painel de portas e janelas (tipo, selecionar amostra, similaridade, buscar, criar, clique para descartar um achado). As paredes voltam a ser desenhadas à mão na ferramenta Light.
- Os adendos 1–8 sobre paredes ficam **superseded**; os adendos de portas (4–6) continuam valendo.
- Arquivos: `colorWallsScene.js` → `doorsScene.js`, `colorWallsPanel.js` → `doorsPanel.js`.
