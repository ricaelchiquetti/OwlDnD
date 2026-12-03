# OwlDnD

Extensão do Owlbear Rodeo para D&D 5e: Diário (personagens e NPCs), ficha de personagem, Códice (magias, bestiário, mapas e itens do 5etools), chat com dados, iniciativa e barra de vida sobre o token.

## Instalar

No Owlbear Rodeo: Perfil → Extensões → Adicionar extensão, e cole:

```
https://ricaelchiquetti.github.io/OwlDnD/manifest.json
```

O deploy é automático (GitHub Actions) a cada push na `main`.

## Rodar

```bash
npm install
npm run dev      # servidor local; manifest em http://localhost:5173/OwlDnD/manifest.json
npm test         # testes (vitest)
npm run build
```

## Configurar o banco (Supabase)

As fichas podem ficar num banco Supabase, em vez da metadata da sala (que aceita só 16 kB no total e comporta poucas fichas). **Só o mestre configura**; todos os jogadores da sala passam a usar o mesmo banco. Sem configuração, a extensão continua gravando na metadata da sala, como antes.

### 1. Criar o projeto
1. Crie uma conta em [supabase.com](https://supabase.com) e um **New project** (o plano gratuito basta).
2. Escolha a região mais próxima dos jogadores (no Brasil: *South America (São Paulo)*) e gere uma senha do banco. Guarde a senha: a extensão não a usa, mas o painel a exige.
3. Nas opções de segurança do assistente:
   - **Enable Data API:** marcado (é obrigatório: a extensão fala com a API REST).
   - **Grant API access to new tables automatically:** desmarcado (o script do passo 2 libera só a tabela das fichas).
   - **Enable RLS on new tables automatically:** marcado (tabelas novas nascem protegidas).
4. Não precisa ativar o Realtime.

### 2. Criar a tabela
No painel, abra **SQL Editor**, cole o conteúdo de [`developers/OWL-1/sheets.sql`](developers/OWL-1/sheets.sql) e rode uma vez. O Supabase avisa que a consulta "inclui operações destrutivas": são só `drop policy/trigger if exists` de objetos que o próprio script cria (num projeto novo não existe nada para apagar). Confira depois, no **Table Editor**, se a tabela `sheets` apareceu (com 4 policies em *Authentication → Policies*).

### 3. Copiar a URL e a chave
Em **Project Settings → API**, copie:
- **Project URL** (`https://xxxx.supabase.co`);
- a chave **anon** / **publishable** (`sb_publishable_...`).

> **Use só a chave pública (anon/publishable).** Nunca a `service_role` nem a `sb_secret_...`: o valor fica visível a todos da sala, e a extensão recusa chaves secretas. A proteção dos dados vem do RLS da tabela, não do sigilo da chave.

### 4. Configurar na extensão
No Owlbear, abra a extensão → **Configurações** → **Banco de dados**, cole a URL e a chave, clique em **Testar conexão** e, se aparecer *Conectado*, em **Salvar**. A configuração fica gravada na sala (`owldnd/db`) e todos passam a usá-la sem recarregar. As fichas que ainda estavam na sala são copiadas para o banco pelo mestre, uma única vez, e só depois removidas da metadata.

### Limites e cuidados
- **Isolamento por sala, não autenticação:** o banco separa as salas pelo id da sala (cabeçalho `x-room-id`). Quem souber o id de outra sala consegue ler as fichas dela pela API. É pensado para jogar entre amigos.
- Qualquer jogador consegue, por fora da tela, sobrescrever a configuração da sala; a restrição ao mestre vale só na interface.
- **Projeto gratuito pausa por inatividade.** Se aparecer "Banco indisponível", o dono precisa clicar em *Restore project* no painel. Os dados não são apagados.
- Cada ficha tem um teto de 100 kB no banco.
- Os dados dos jogadores ficam fora do Owlbear, no seu projeto Supabase.
- **Nunca commite** a senha do banco nem chaves secretas; `.env` está no `.gitignore`.

## Onde cada coisa é salva

| Dado | Onde | Chave | Quem enxerga |
|---|---|---|---|
| Lista do Diário (título, tipo, dono, visibilidade, imagem do personagem) | Metadata da **sala** | `owldnd/journal` | Todos (filtrado por `isVisible` na tela) |
| Fichas (com o banco configurado) | **Supabase** (tabela `sheets`, por sala) | linha `(room_id, id)` | Todos da sala (filtrado por `isVisible` na tela) |
| Fichas (sem banco configurado) | Metadata da **sala** | `owldnd/sheet/<id>` | Todos (filtrado por `isVisible`) |
| Configuração do banco (URL + chave pública) | Metadata da **sala** | `owldnd/db` | Todos (por isso só a chave pública é aceita) |
| Marcador de revisão de cada ficha | Metadata da **sala** | `owldnd/rev/<id>` (timestamp) | Todos; avisa que a ficha mudou no banco |
| Vínculo token → ficha | Metadata do **token** | `owldnd/sheet` (guarda o id da ficha) | Todos |
| Iniciativa de cada token | Metadata do **token** | `owldnd/initiative` (`{ value, bonus }`) | Todos |
| PV atual de **NPC** (por token) | Metadata do **token** | `owldnd/hp` (`{ current, temp }`) | Todos |
| Turno e rodada da iniciativa | Metadata da **cena** | `owldnd/turn` | Todos |
| Histórico do chat | Metadata da **cena** (uma chave por mensagem, máx. 50 por cena) | `owldnd/chat/<id>` | Todos na cena |
| Idioma | localStorage | `owldnd.locale` | Só o próprio navegador |
| Tema (claro/escuro) | localStorage | `owldnd.theme` | Só o próprio navegador |
| Códice: magias importadas | localStorage | `owldnd.codex.spells` | Só o próprio navegador |
| Códice: bestiário importado | IndexedDB | `owldnd.codex` / `bestiary` | Só o próprio navegador |
| Códice: itens importados | IndexedDB | `owldnd.codex.items` / `items` | Só o próprio navegador |
| Códice: metadados dos mapas importados (sem imagens) | IndexedDB | `owldnd.codex.maps` / `maps` | Só o próprio navegador |
| Barra de vida sobre o token | Itens **locais** da cena (não são salvos) | metadata `owldnd/hp-overlay` | Só quem a vê; é desenhada de novo a cada seleção |

### Limites e consequências

- **Sala: 16 kB no total, compartilhados com todas as extensões** (vale para o Diário e, sem banco configurado, para as fichas). Uma ficha preenchida tem ~13 kB e uma vazia ~1,5 kB, então hoje só cabem poucas fichas. No teste real, a sala aceitou cerca de 11,5 kB no total.
- **Cena, token e jogador:** sem limite encontrado até 256 kB (Configurações → *Teste de armazenamento*).
- **Metadata do jogador não persiste:** é limpa ao dar F5 ou reconectar (confirmado no teste *A metadata do jogador sobrevive?*). Por isso a extensão não a usa.
- **O chat é por cena:** cada cena tem o seu histórico (cena nova = chat vazio), limitado a 50 mensagens; a 51ª apaga a mais antiga. Sem cena aberta, o chat avisa e não envia. Por ser metadata da cena, pela documentação do Owlbear as mensagens entram na pilha de desfazer (Ctrl+Z) de quem as enviou, e duplicar a cena leva o chat junto. O histórico antigo (localStorage) foi descartado.
- **O vínculo vive no token.** Se o token for apagado ou recriado (outra cena, outra cópia sem a metadata), é preciso vincular de novo pelo menu do token.
- **Apagar um personagem** remove a entrada do Diário e a ficha na mesma gravação.
- Última gravação vence: duas pessoas editando a mesma ficha ao mesmo tempo podem sobrescrever uma à outra.

## Como funciona

### Diário e fichas
- `src/store.js` mantém `items` (Diário) e `sheets` em memória e os sincroniza com a metadata da sala (`room.onMetadataChange`). `saveItems`, `saveSheet` e `deleteItem` gravam.
- Visibilidade (`src/journal.js`): o mestre e o dono sempre veem; `ALL` mostra a todos; `PLAYERS` mostra só aos jogadores escolhidos.
- Criar personagens (`src/characters.js`): o seletor de assets do Owlbear cria uma entrada do Diário por imagem e uma ficha vazia. A URL da imagem fica no item (`image`) e aparece como ícone ao lado do nome. Personagens antigos recebem a imagem quando um token é vinculado a eles.
- A ficha abre num popover (`src/views/ItemModal.vue`) e é editada por `setPath`, sempre gravando a ficha inteira.

### Adicionar à cena
Botão **＋** no topo da ficha e em cada item do Diário (mestre: qualquer item; jogador: só o próprio personagem; NPC só o mestre). Cria na camada *Personagem*, no centro da sua tela e alinhado à grade, um token já ligado à ficha: imagem e nome do item, tamanho pelo `tokenSize` do NPC (personagem = 1 quadrado) e sempre visível aos jogadores. Adicionar o mesmo item de novo desloca cada token uma célula. Arrastar a ficha para o mapa não existe no SDK do Owlbear. Código: `src/sceneToken.js`, `src/tokenPlan.js`.

**PV por token:** o PV atual de um NPC fica no token (`owldnd/hp`), então vários tokens do mesmo NPC têm vida independente; o máximo vem da ficha. O de um personagem continua na ficha. Token de NPC sem essa chave (anterior a isso) usa o PV da ficha até o primeiro dano. Código: `src/tokenHp.js`, `src/hpStore.js`.

### Vincular token e abrir a ficha
Menu de contexto de um token da camada *Personagem* (`src/background.js`): **Link character**, **Open sheet**, **HP temp** (só aparece com vida temporária > 0), **HP** (campo que aceita `-5`, `+5`, `12`), **Add to initiative**, **Remove from initiative**.

### Rolagens
Num ataque da ficha (nome ou bônus + dano), se o d20 mantido atingir o alcance de crítico da arma (padrão 20; um 1 nunca é crítico), os dados de cada linha de dano são rolados em dobro e o cartão mostra "Crítico!"; o valor fixo não dobra. Os botões da ficha (atributos, resistências, perícias, ferramentas, ataques, iniciativa) mandam uma rolagem de d20 ao chat. O seletor **Rolagens** (Vantagem / Normal / Desvantagem), acima de *Características*, define o modo padrão; Shift (vantagem) e Ctrl/Cmd (desvantagem) no clique têm prioridade. A escolha do seletor não é salva.

### Códice (5etools)
Aba com quatro sub-abas. Nada do conteúdo vai embutido no app: cada usuário importa por URL (padrão: mirror no jsDelivr; os campos são editáveis para self-host) e o conteúdo fica só no navegador de quem importou (conteúdo da WotC).
- **Magias:** importa por livro, filtra por nome e nível, e **Adicionar** copia a magia para a ficha de um personagem.
- **Bestiário:** importa por livro, filtra por nome, ND, tipo, tamanho e fonte, mostra token e arte (repositório `5etools-img`, URL própria) e **Criar NPC** gera o NPC no Diário com o token como imagem. Fica em IndexedDB porque o catálogo completo passa do limite do localStorage. Fora de escopo: magias do monstro e variantes.
- **Mapas:** importa os mapas das aventuras (só metadados; a cena aponta para a imagem no CDN). Só o mestre vê **Adicionar à cena** (centro da tela, na escala da grade quadrada) e **Criar cena** (o Owlbear pergunta se é cena nova ou existente). Mapas com versão do jogador (sem segredos e armadilhas) têm uma opção para trocar. Grade hexagonal ou sem grade entra sem ajuste de escala.
- **Itens:** importa `items.json`, os itens base e as variantes geradas ("+1 Longsword" etc., combinando `magicvariants` com cada item base). **Adicionar à ficha** põe o item no equipamento, **não equipado**, já com os efeitos mapeados (atributo definir/somar, CA, salvaguardas; bônus de armadura em `acBonus`), e as armas também criam o ataque (dano, atributo FOR/DES, bônus mágico). Efeitos sem campo na ficha (resistência, velocidade, cargas, sintonia) ficam só na descrição.
- Specs: `spec-codex-import.md`, `spec-bestiario.md`, `spec-mapas.md`, `spec-itens.md`. Código: `src/codex.js`, `src/bestiary.js`, `src/maps.js`, `src/mapScene.js`, `src/items.js`, `src/views/Codex*.vue`.

### Chat
`/r 2d6+3` rola dados; texto simples vai direto ao histórico. As rolagens da ficha viram cartões. Cada mensagem é gravada na metadata da cena (`owldnd/chat/<id>`) e todos a recebem por `scene.onMetadataChange`; não há mais broadcast. A lógica (ordem, corte em 50, ignorar chaves de outras extensões) está em `src/chat.js`.

### Iniciativa
Botão na barra de ferramentas esquerda abre o rastreador para todos. A iniciativa de cada token fica na metadata do token; turno e rodada ficam na metadata da cena.

### Barra de vida
- `src/hpOverlay.js` desenha, com itens locais presos ao token selecionado, uma barra `atual/máx` (e uma segunda, azul, para vida temporária) com o escudo da CA da ficha ao lado. Ela se redesenha quando a seleção, a ficha ou o token mudam. Quem não enxerga a ficha não vê a barra.
- **Clicar na barra para digitar:** segure **Ctrl** e clique na barra de vida. O Owlbear não tem evento de clique em itens da cena, então o clique aparece como a barra sendo *selecionada* (Ctrl permite selecionar itens travados). A extensão devolve a seleção ao token e abre uma caixa (`src/views/HpEdit.vue`) sobre a barra: `-5` dano, `+5` cura (até o máximo), `12` define o valor; Enter aplica. Clicar na barra azul edita a vida temporária (`+n`, `-n` ou `n`). Dano consome a temporária primeiro (`src/hp.js`).

## Estrutura

```
src/background.js     menus de contexto, barra de vida
src/store.js          Diário, fichas e chat (leitura/gravação)
src/sheetsDb.js, dbConfig.js, sheetRevs.js, sheetSource.js   banco Supabase: cliente, configuração, sincronização e leitura pelo segundo plano
src/journal.js        tipos, visibilidade e chaves de metadata
src/sheet.js          modelo e cálculos da ficha
src/codex.js, bestiary.js, maps.js, items.js   Códice (magias, bestiário, mapas, itens)
src/chat.js           dados, rolagens e cartões
src/hp.js, hpOverlay.js, views/HpEdit.vue   barra de vida
src/initiative*.js    iniciativa
developers/OWL-1/     specs (fonte da verdade de cada funcionalidade)
```

## Em andamento

`developers/OWL-1/spec-persistencia-mestre.md` propõe mover Diário e fichas para o localStorage do mestre (com cópia ao vivo na metadata do jogador e backup em arquivo), para sair do limite de 16 kB da sala. **Ainda não implementado**: hoje tudo continua como descrito acima.
