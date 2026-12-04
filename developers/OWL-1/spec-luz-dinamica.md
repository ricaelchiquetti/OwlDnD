# Exploração: luz dinâmica, paredes, portas e visão no escuro

> **Status:** fatia 1 implementada (**andares removidos a pedido do mestre; ficha toda numa só camada**) (`light.js`, `lightService.js`, `lightScene.js`, `LightSettings.vue`), aguardando validação numa sala real. Branch: `feat/fog-dynamic-light`.
> Fatias: **1** núcleo (paredes, portas, janelas, luz, andares) → **2** visão/Darkvision por token → **3** vínculo com ficha/bestiário → **4** memória do explorado → **5** auto-detecção de paredes. Este spec detalha a **fatia 1**; as demais ganham spec próprio.

## Objetivo
Dar ao mestre ferramentas melhores de exploração no Owlbear: paredes, janelas, portas que abrem e fecham, fontes de luz e andares, com o fog dinâmico nativo do Owlbear fazendo luz e sombra.

## O que o spike provou (sala real, 2026-12-04)
- `OBR.scene.items.addItems` **rejeita** `LIGHT` e `WALL` ("does not match any of the allowed types"). `OBR.scene.local.addItems` **aceita** os dois: cada cliente cria os seus.
- A luz criada localmente funciona; a parede criada localmente funciona; alternar `blocking` de uma parede local abre/fecha a porta (luz passa/não passa).
- Sem extensão o Owlbear só escurece a tela: não há luz de personagem nativa, e o explorado não é lembrado (fatia 4 é nossa).
- Ainda **[A DEFINIR]**: comportamento de `AUXILIARY` (fatia 2) e a luz no cliente do jogador (verificado na sincronização, ver CA7).

## Decisão de design: dados compartilhados, itens nativos locais
Cada cliente (mestre e jogadores) **deriva** os itens `LIGHT`/`WALL` locais a partir de itens compartilhados da cena, e mantém os dois em sincronia (`scene.items.onChange`):
- **Parede / porta / janela:** item compartilhado do tipo `LINE` com `metadata["owldnd/light"] = { kind: "wall"|"door"|"window", floor: 1..4, open?: boolean }`. O mestre desenha e edita com as ferramentas nativas; o cliente converte em `WALL` local (`points` em coordenadas de cena, `blocking`). Janela = `blocking: false`; porta = `blocking: !open`.
- **Fonte de luz:** item compartilhado (ícone) com `metadata["owldnd/light"] = { kind: "light", floor, bright, dim }` em pés; o cliente converte em `LIGHT` local `PRIMARY` na posição do item (e `attachedTo` quando for um token).
- **Andar ativo:** `scene metadata["owldnd/light/floor"] = 1..4`. O cliente só cria itens locais do andar ativo (os de outros andares não existem localmente), sem usar `zIndex` como elevação.
- **Sem limite de 16 kB da metadata da sala:** os dados vivem nos itens da cena, não na metadata.
- Itens `LINE` de parede ficam com traço fino/discreto; jogadores os veem como desenho (aceitável para jogar entre amigos, como já assume o restante do projeto).

## Contratos
Funções puras em `src/light.js` (testáveis):
- `feetToScene(feet, gridDpi, gridScaleFeet) -> px`.
- `lightSpec({ bright, dim }, dpi, scale) -> { sourceRadius, attenuationRadius, falloff }`.
- `wallSpec(lineItem) -> { points, blocking, doubleSided } | null` (null se faltar pontos ou `kind` inválido).
- `toggleDoor(meta) -> meta` (inverte `open`; só para `kind: "door"`).
- `onActiveFloor(meta, activeFloor) -> boolean`.
- `deriveLocalItems(sharedItems, activeFloor, grid) -> { lights, walls }` (função pura: dado o estado compartilhado, devolve o que deve existir localmente).
- `diffLocalItems(current, desired) -> { add, update, remove }` (ids estáveis derivados do id compartilhado).

Camada com SDK injetado, estilo `sheetsService`: `createLightService({ obr, getGrid })` com `start()` que assiste `items.onChange` e `scene.onMetadataChange` e mantém os itens locais; `stop()`. O mestre ganha ações: `setDoorOpen`, `setActiveFloor`, `tagAsWall/Door/Window/Light`.

## Critérios de aceite (fatia 1)
1. **CA1** Um item `LINE` marcado como `wall` vira um `WALL` local `blocking: true`; a luz não o atravessa.
2. **CA2** Um `LINE` `door` aberta (`open: true`) vira `WALL` com `blocking: false` (luz passa); fechada, `blocking: true`. Alternar `open` no item compartilhado atualiza o `WALL` local em todos os clientes, sem recarregar.
3. **CA3** Um `LINE` `window` vira `WALL` com `blocking: false` e continua desenhado como janela.
4. **CA4** Um item de luz com `{ bright, dim }` em pés vira `LIGHT` local com raios convertidos para a escala da grade; presets: tocha 20/40, lanterna 30/60, vela 5/10.
5. **CA5** Há 4 andares; trocar o andar ativo (só o mestre) recria os itens locais só com os daquele andar.
6. **CA6** Apagar ou mover o item compartilhado remove ou atualiza o item local correspondente; reconectar recria tudo a partir da cena (idempotente, sem duplicar).
7. **CA7** Os jogadores recebem os mesmos itens locais a partir dos dados da cena; só o mestre altera `metadata["owldnd/light"]` e o andar ativo (a interface não oferece edição aos jogadores).
8. **CA8** Dados inválidos (andar fora de 1–4, `kind` desconhecido, parede sem 2 pontos, feet negativo ou não numérico) são ignorados com aviso ao mestre; nunca derrubam a sincronização dos demais itens.
9. **CA9** `deriveLocalItems` e `diffLocalItems` têm testes de unidade (incluindo idempotência e limpeza); suíte, lint e build verdes.
10. **CA10** O código do spike (`src/spike.js` e a chamada em `background.js`) é removido ao final.

## Fora de escopo (fatia 1)
Configuração de Darkvision no token (fatia 2), vínculo com ficha/monstro (3), memória do explorado em preto e branco (4), detecção automática de paredes (5), ferramenta própria de desenhar paredes (usamos as ferramentas nativas de linha e marcamos o item), luz colorida/animada, bloqueio de movimento de tokens.

## Riscos
- O comportamento do `AUXILIARY` e a visão do jogador ainda não foram vistos; a fatia 2 começa com um teste rápido.
- Cada cliente cria muitos itens locais em cenas grandes: `diffLocalItems` evita recriar tudo a cada mudança, e o `sourceRadius: 0` (caminho rápido do Owlbear) é uma opção de desempenho.
- Itens compartilhados `LINE` são visíveis e editáveis por jogadores com acesso às ferramentas nativas; confiamos nos jogadores da mesa, como no resto do projeto.
- O preto e branco (fatia 4) continua dependendo de efeito/blend que o app pode recusar, como os itens `EFFECT` (verificar via `scene.local` antes).


## Atualização: andares removidos
Os andares (1 a 4) e o seletor foram retirados: não funcionavam bem e o mestre preferiu cortar. Marcadores antigos com `floor` continuam válidos (o campo é ignorado). Os critérios de aceite sobre andares (CA5 da fatia 1; CA8 da ferramenta) deixam de valer. Se voltarem, será com spec novo.

## Adendo: fatia 4 (memória do explorado) fora de escopo
O SDK 3.1.0 não tem configuração de persistência: `OBR.scene.fog` só tem `color`, `strokeWidth` e `filled` (get/set e `onChange`). O app também não mostra opção de persistência nas configurações. Um overlay cinza não funciona (testado: o fog nativo cobre tudo que a extensão desenha; ver memória do projeto). A memória em preto e branco fica **fora de escopo** até o Owlbear expor isso.

## Adendo: "Explorado" com luzes locais (substitui o fora de escopo da fatia 4)
**Descoberta (teste na sala):** luzes locais soltas (PRIMARY, SECONDARY ou AUXILIARY) revelam o mapa com o visual apagado do "caminho já explorado". Então o explorado vira luzes locais guardadas na cena.
- **CA-X1** Explorador = item da camada CHARACTER com marcador de luz nosso e **sem** `owldnd/hp` (monstros/NPCs da app não contam).
- **CA-X2** Com "Explored" ligado, o cliente do mestre grava a posição e o raio (`dim`, em ft) de cada explorador parado há ~0,5 s em `scene metadata["owldnd/explored"] = { enabled, points: [{x,y,r}] }`.
- **CA-X3** Ponto novo só entra se nenhum ponto existente de raio igual ou maior estiver a menos de meio raio dele. Limite de 300 pontos; passando disso não grava e avisa o mestre.
- **CA-X4** Todo cliente cria uma luz local `PRIMARY` (ver correção abaixo) por ponto (id estável pela posição), pelo mesmo `diffLocalItems`; paredes bloqueiam essas luzes. Desligado ou sem pontos: nenhuma luz.
- **CA-X5** Ações do mestre na ferramenta Light: **Explored on/off** (padrão desligado) e **Reset explored** (apaga os pontos para todos).
- Limites aceitos: não é preto e branco real; tokens em área lembrada continuam visíveis ao vivo; só grava com o cliente do mestre aberto. Fora de escopo: dessaturar com EFFECT, esconder tokens, memória por jogador.

## Adendo: visão do personagem (fatia 2)
**Pedido do mestre:** a visão é uma luz **só do dono**; a tocha/lanterna continua visível a todos. Padrão: humano no escuro, 5 ft (convenção nossa; as regras 5e não têm alcance para humano no escuro). Configurável na ficha.
- **CA-V1** A ficha ganha `vision: { ft, type }`, padrão `{ 5, "normal" }`. Tipos: `normal`, `darkvision`, `blindsight`, `tremorsense`, `truesight` (o tipo é só um rótulo; o Owlbear não diferencia a aparência). `ft` é inteiro entre 0 e 500; valor inválido volta ao padrão.
- **CA-V2** Settings da ficha: bloco **Visão** com alcance em ft e tipo (en e pt-BR).
- **CA-V3** Ao salvar a ficha, o mapa `scene... room metadata["owldnd/vision"] = { [idDaFicha]: { ft, type } }` é atualizado (só grava se mudou).
- **CA-V4** Cada cliente **não-GM** cria uma luz local `PRIMARY`, presa ao token, para cada token da camada CHARACTER vinculado a uma ficha **personagem de que é dono** (campo `owner` do diário); raio = visão do mapa, ou o padrão se a ficha não estiver no mapa. `ft` 0: sem luz. Outros jogadores e o GM não recebem essa luz.
- **CA-V5** A luz de visão entra no mesmo `diffLocalItems` das demais (id estável por token). Com tocha, as luzes `PRIMARY` se somam: vale a maior. NPCs não ganham visão.
- Fora de escopo: aparência por tipo, visão de token sem ficha, limpar do mapa a visão de fichas apagadas.
**Correção (CA-V4):** o cliente do **GM** cria a luz de visão de **todos** os tokens de personagem vinculados (não só dos seus); NPCs continuam sem. A frase "o GM não recebe essa luz" deixa de valer.

## Adendo: Visão no Escuro em preto e branco e alcance por tipo
**Regra 5e (texto do mestre):** Darkvision enxerga luz fraca como clara e escuridão como luz fraca, sem cor: só tons de cinza.
**Teste na sala:** um `EFFECT` local com shader cinza e `blendMode` SATURATION/COLOR dessatura o mapa embaixo. Itens locais só aparecem onde há luz, então o efeito some sozinho onde o personagem não enxerga.
- **CA-V6** Tipo **Normal**: sem campo de alcance; 5 ft fixos (convenção nossa). Outros tipos: campo de alcance, com padrão ao trocar de tipo: Visão no Escuro 60, Percepção às Cegas 10, Sentido Sísmico 10, Visão Verdadeira 120 (ft). `sanitizeVision` fixa Normal em 5 ft.
- **CA-V7** Para fichas de tipo **Darkvision**, o cliente do **dono** (não o GM) cria também um `EFFECT` local circular (diâmetro = 2 × alcance), preso ao token, que dessatura o que há embaixo (`SATURATION`, borda suavizada). Outros tipos não têm efeito.
- **CA-V8** O efeito entra no mesmo `diffLocalItems` (campos id, type, position, attachedTo, width, height).
- Limite aceito: o disco cinza cobre também áreas já iluminadas por tochas dentro do alcance (o shader não sabe quanto de luz há). Fora de escopo: cinza só onde é escuro; cinza para o GM; efeito no token.

## Adendo: dono da ficha
**Problema:** não havia como passar uma ficha a um jogador (o `owner` é quem criou), então a visão própria não podia ser testada.
- **CA-O1** Nas configurações do item, o **mestre** vê, além de "Visível para", o seletor **Dono** (só fichas de personagem), com ele mesmo e os jogadores da sala.
- **CA-O2** `setOwner(item, ownerId)` troca o `owner` e tira o novo dono de `players` (quem é dono já vê). Visibilidade e demais campos não mudam.
- **CA-O3** Só o mestre troca o dono; NPCs não têm o seletor. Mudar o dono não apaga a ficha nem o vínculo dos tokens.

## Adendo: cor onde há luz dentro do disco cinza
**Pedido do mestre:** a parte iluminada por luz colorida (tocha etc.) fica colorida; o cinza só onde é escuro.
- **CA-C1** `lightSources(items)` lista as luzes marcadas da cena como `{ x, y, bright, dim }` (ft).
- **CA-C2** `greyEffects` recebe as luzes e acrescenta ao disco até **8 buracos** `{ x, y, radius }` (relativos ao canto do disco, em px de cena; `radius` = alcance `dim`), só das luzes que tocam o disco, as mais próximas primeiro. Dentro de metade do raio o buraco é pleno (cor); até o raio, some em degradê (`HOLE_INNER_SHARE` = 0,5, que é a proporção de todos os presets).
- **CA-C3** O shader recebe os buracos como uniformes `hole0..hole7` (x, y, raio; raio 0 = sem buraco) e reduz o cinza onde há buraco. A lista de buracos faz parte da comparação do `diffLocalItems`, então o disco se atualiza quando uma luz se move.
- Limites aceitos: o buraco ignora paredes (luz atrás de parede continua pintando o buraco, mas ali o fog já esconde); mais de 8 luzes no alcance: valem as 8 mais próximas; a luz de visão dos jogadores não faz buraco.
**Correção (CA-X4):** as luzes do explorado são `PRIMARY`, não `AUXILIARY`. O teste das três luzes foi visto só pelo mestre, que vê o mapa inteiro mesmo sob o fog; o jogador não via as `AUXILIARY`. Com `PRIMARY` o jogador vê a área lembrada (e, como já avisado, o que estiver nela ao vivo).
