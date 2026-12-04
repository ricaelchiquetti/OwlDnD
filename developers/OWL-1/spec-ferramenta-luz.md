# Ferramenta "Light": desenhar paredes e abrir portas e janelas nelas

> **Status:** implementada, **sem andares (removidos depois)** (`wallTool.js`, `wallToolScene.js`), aguardando validação na sala. Continua `spec-luz-dinamica.md` (fatia 1). Branch: `feat/fog-dynamic-light`.

## Objetivo
O mestre desenha as paredes numa ferramenta própria da barra esquerda do Owlbear, **marca porta e janela escolhendo um trecho de uma parede já desenhada**, e troca o andar ativo na mesma ferramenta (sai o card "Luz e andares" de Configurações). A ferramenta nativa de linha não pode ser estendida; o SDK permite ferramenta própria (`OBR.tool.create`, modos e ações).

## Fluxo
1. **Parede:** arrastar no mapa cria um segmento marcado como parede, no andar ativo.
2. **Porta ou janela:** primeiro existe a parede. Em modo Porta (ou Janela), o mestre arrasta **sobre a parede**; o trecho entre o início e o fim do arrasto, projetados na parede, vira porta (ou janela). A parede é dividida em até 3 segmentos: resto A, trecho, resto B.
3. **Abrir e fechar:** clicar (sem arrastar) numa porta, em modo Porta, alterna aberta/fechada.

## Contratos
Funções puras em `src/wallTool.js` (testáveis):
- `snapPoint(point, grid, free) -> point`: encaixa no canto da grade mais próximo; `free: true` (Shift) mantém o ponto.
- `segmentsOfKind(items, kind, floor)` e `nearestSegment(point, segments, tolerance) -> { segment, t } | null`: segmento (parede, ou porta para o clique) mais próximo do ponto dentro da tolerância, com `t` em [0,1] ao longo dele.
- `carveSegment(from, to, t0, t1) -> [{ from, to, role: "rest" | "span" }]`: ordena `t0`/`t1`, devolve 1 a 3 segmentos (sem pedaço de comprimento zero).
- `isLongEnough(from, to, minLength) -> boolean`.

Camada com o SDK (sem teste automatizado, como `lightScene.js`): registra a ferramenta **só para o mestre** (`roles: ["GM"]`), modos **Wall**, **Door** e **Window** (`onToolDragStart/Move/End`, `onToolClick`), prévia com um item `LINE` local durante o arrasto, e 4 ações de andar. O andar ativo fica desabilitado na barra (indica qual é) via metadata da ferramenta, e grava `FLOOR_KEY` na cena.

Ao criar, o item é um `LINE` compartilhado com `metadata["owldnd/light"]` e o estilo de `styleFor`, em coordenadas de cena absolutas (`position` 0, escala 1, sem rotação). Ao abrir porta/janela, a parede original é substituída pelos segmentos novos.

## Critérios de aceite
1. **CA1** Arrastar em modo Parede cria um `LINE` marcado `wall` no andar ativo, com as pontas encaixadas na grade; Shift desenha livre.
2. **CA2** Um arrasto menor que o comprimento mínimo (meia célula) não cria nada.
3. **CA3** Arrastar em modo Porta sobre uma parede transforma o trecho escolhido em porta fechada e divide a parede em 2 ou 3 segmentos; os restos continuam parede.
4. **CA4** Se o trecho cobre a parede inteira, a parede inteira vira porta (sem sobras de comprimento zero); se começa ou termina na ponta, sobram 2 segmentos.
5. **CA5** Janela segue a mesma regra de porta, com `kind: window`.
6. **CA6** Arrastar em modo Porta ou Janela sem nenhuma parede do andar ativo por perto não altera nada e avisa o mestre.
7. **CA7** Clicar numa porta (modo Porta) alterna aberta/fechada e todos os clientes atualizam sem recarregar.
8. **CA8** Os botões de andar 1 a 4 trocam o andar ativo; o andar atual aparece desabilitado; só o mestre vê e usa a ferramenta.
9. **CA9** O card "Luz e andares" sai de Configurações; o menu de botão direito (luz, marcar linha) continua funcionando.
10. **CA10** `snapPoint`, `segmentsOfKind`, `nearestSegment`, `carveSegment` e `isLongEnough` têm testes; suíte, lint e build verdes.

## Fora de escopo
Parede de vários segmentos num só gesto, modo Apagar (apagar continua pelo botão direito ou pela seleção nativa), encaixe nas pontas de outras paredes, editar vértices, desfazer específico, juntar de volta uma porta em parede.

## Riscos
- Linha fina é difícil de acertar com o ponteiro: por isso `nearestWall` usa tolerância em pixels de cena (proporcional à grade), não o alvo do clique do Owlbear.
- Dividir uma parede cria e apaga itens compartilhados: se a operação falhar no meio, pode sobrar a parede antiga e os trechos novos juntos. Fazer em uma única chamada de atualização e conferir na sala.
- Detalhes dos eventos de ferramenta (`pointerPosition` em coordenadas de cena, cancelar arrasto com Esc) a validar na sala.


## Atualização: andares removidos
Os andares (1 a 4) e o seletor foram retirados: não funcionavam bem e o mestre preferiu cortar. Marcadores antigos com `floor` continuam válidos (o campo é ignorado). Os critérios de aceite sobre andares (CA5 da fatia 1; CA8 da ferramenta) deixam de valer. Se voltarem, será com spec novo.

## Atualização: ícone sobre a porta (só o mestre)
Cada porta ganha, **só no cliente do mestre**, um ícone local (meia célula, flutuando meia célula acima do meio da porta; marrom = fechada, verde = aberta). Clicar nele abre/fecha a porta: o Owlbear não tem evento de clique em itens, então o clique aparece como a seleção do ícone; tratamos e limpamos a seleção (mesmo recurso de `hpOverlay.js`). O ícone entra na mesma sincronização das paredes (`deriveLocalItems` com `doorHandles`, `diffLocalItems` com o tipo `HANDLE`, `pressedDoorIds`), com testes. Jogadores não recebem o ícone.

## Atualização: espessura removida
A espessura de parede (campo em px) foi implementada e retirada a pedido: a ideia passa a ser marcar paredes a partir da cor do mapa (ver `spec-paredes-por-cor.md`, quando existir).

## Adendo: encaixe em meia célula, pontas coladas e junção de paredes
**Pedido do mestre:** não dava para fazer parede de meio quadrado; pontas de paredes vizinhas deixavam fresta; várias linhas seguidas na mesma reta deveriam virar uma só.
- **CA-A1** O encaixe da parede é em meia célula (Shift continua livre). `MIN_SEGMENT_CELLS` cai para 0,25 (ignora só cliques acidentais).
- **CA-A2** `snapToEnds(point, segments, tolerance)`: se o ponto está a até a tolerância de uma ponta de parede existente, vira essa ponta; senão não muda. Vale na prévia e no resultado.
- **CA-A3** `joinWall(wall, others, tolerance)`: parede nova cuja ponta toca a ponta de outra parede na mesma direção (até ~3°) vira um item só; devolve a parede resultante e os ids absorvidos. Repete até não haver mais vizinha. Cantos em L e paredes sem contato não se juntam.
- **CA-A4** Só paredes (`kind: wall`) se juntam; portas e janelas nunca. A parede nova entra antes e as absorvidas saem depois (nunca fica buraco).
- Fora de escopo: juntar cantos em L; unir paredes só sobrepostas; juntar as sobras ao cortar porta/janela (já eram parte de uma parede unida).

## Adendo: formas (linha, retângulo, círculo)
**Pedido do mestre:** criar paredes também como retângulo e círculo. Só paredes (porta e janela continuam nos seus modos).
- **CA-F1** Modo **Line** (o Wall atual): arrastar cria 1 parede.
- **CA-F2** Modo **Rectangle**: arrastar de um canto ao oposto cria 4 paredes fechadas, alinhadas aos eixos. Se qualquer lado for menor que o mínimo (0,25 célula), não cria nada.
- **CA-F3** Modo **Circle**: arrastar do centro à borda cria um polígono fechado de paredes. Lados = arco / meia célula, entre 12 e 48; o primeiro vértice fica onde está o ponteiro. Raio menor que o mínimo não cria nada.
- **CA-F4** Todas as formas usam o encaixe de meia célula e a atração das pontas (Shift = livre), mostram a forma inteira como prévia e passam cada lado pela junção de paredes. Os lados da mesma forma não se fundem entre si.
- **CA-F5** A forma toda entra numa só chamada; as paredes absorvidas pela junção saem depois.
- Fora de escopo: elipse, polígono livre, retângulo girado, editar a forma depois, divisor visual na barra (o SDK não tem separador; a ordem Line, Rectangle, Circle, Door, Window agrupa os modos).

## Adendo: borracha de área
**Pedido do mestre:** apagar tudo que está sob um retângulo; uma linha só em parte dentro perde só esse trecho e mantém as partes de fora inteiras.
- **CA-E1** Modo **Erase** (retângulo arrastado, prévia vermelha). Atinge paredes, portas e janelas (linhas de luz).
- **CA-E2** Linha toda dentro: apagada. Linha só tocando a borda ou fora: não muda.
- **CA-E3** Linha cruzando: sobram as partes de fora (até 2), com o mesmo marcador (tipo, porta aberta/fechada). Sobra menor que `MIN_STUB_CELLS` é descartada.
- **CA-E4** `clipSegment(from, to, rect, minLength) -> { pieces } | null` (null = intocada) e `planErase(segments, rect, minLength) -> { add, remove }`, puras e testadas.
- **CA-E5** Os pedaços novos entram antes das linhas antigas saírem, em lotes de 200.
- Ao contrário do desenho, a borracha não usa a grade: o retângulo apagado é o que aparece na prévia. Fora de escopo: borracha redonda, apagar luzes.

## Adendo: modo Light source (foco de luz) e remoção do Polygon
**Polygon removido** (ruim de usar); Edit point não será feito.
- **CA-L1** Modo **Light source**: um clique cria um token de fogueira (`public/campfire.png`, camada PROP, visível a todos) no centro da célula clicada (Shift = ponto exato).
- **CA-L2** O token nasce com o marcador de luz do preset `campfire` (40/80 ft); a luz acompanha o token e o menu do token continua trocando o alcance.
- **CA-L3** `cellCenter(point, grid)` pura e testada. `LIGHT_PRESETS.campfire` aparece também no menu do token (texto em en e pt-BR).
- Fora de escopo: vários focos na barra, luz animada, escolher o alcance antes de clicar.

## Adendo: luzes SECONDARY
**Problema:** luz PRIMARY aparecia sempre, revelando o outro lado do mapa. **CA-L4** Toda luz derivada do marcador (fogueira, tocha, lanterna, vela) é `lightType: "SECONDARY"`: só ilumina o que um token já enxerga. `deriveLocalItems` tem teste.
**Correção (CA-L4):** a luz de um token de **personagem** (camada CHARACTER) volta a ser PRIMARY, porque é a visão do jogador. Só luz em outros itens (fogueira, props) é SECONDARY.
