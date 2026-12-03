# Fichas em banco externo (Supabase), isoladas por sala

> **Status:** implementado (cliente, configuração no Settings, migração, marcador de revisão e leitura da barra de vida). Testes: `sheetsDb`, `dbConfig`, `sheetRevs` e `store.db.test.js`. Falta validar contra um projeto Supabase real (CA5 e o `connect-src` do Owlbear).

## Problema
A metadata da sala aceita 16 kB no total (~11,5 kB no teste real) e uma ficha preenchida tem ~13 kB. Quase nenhuma ficha cabe. Alternativa a `spec-persistencia-mestre.md` (localStorage do mestre): aqui a fonte durável é um banco externo, sem depender do navegador do mestre.

## Decisão
- **Só as fichas** saem da metadata da sala. O Diário (`owldnd/journal`) e o vínculo token→ficha continuam onde estão (poucos bytes).
- **Banco:** Supabase (Postgres + Realtime), acessado direto do front com a chave anônima. Sem API própria.
- **Chave composta `(room_id, id)`:** `room_id` vem de `OBR.room.id`; `id` é o id da ficha do Diário. Uma sala nunca vê nem grava ficha de outra.
- **Isolamento imposto no banco (RLS):** o front envia o header `x-room-id`; a policy só permite linhas com `room_id` igual ao header. Não é autenticação (quem souber o id de outra sala consegue acessá-la); ver Riscos.

## Contratos
Tabela:

```sql
create table sheets (
  room_id    text not null,
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (room_id, id)
);
alter table sheets enable row level security;
-- policy: using / with check (room_id = current_setting('request.headers', true)::json->>'x-room-id')
```

Config (**guardada na sala**, nunca no repositório nem em variável de build): metadata da sala `owldnd/db = { url, anonKey }`. O mestre a preenche em **Configurações**; como é metadata da sala, todos os jogadores a recebem e usam o mesmo banco. Poucos bytes (cabe folgado nos 16 kB).
- `parseDbConfig({ url, anonKey }) -> { ok, config?, error? }` (puro): remove espaços e barra final, e `/rest/v1` colado por engano; exige `https://` (`http://` só para `localhost`/`127.0.0.1`); exige chave não vazia.
- **Recusa chave secreta:** a `service_role` (JWT cujo payload tem `role: "service_role"`) e a `sb_secret_...`. Só a chave anônima/pública (`anon` ou `sb_publishable_...`) é aceita, porque o valor fica visível a todos da sala.

Funções em `src/store.js` (assinaturas atuais mantidas):
- `saveSheet(id, sheet)` → upsert `(roomId, id, data)` com `onConflict: "room_id,id"`. Erro: lança e a UI mostra; o estado local não é descartado.
- `readSheets` → `select` filtrado por `room_id`; devolve `{ [id]: data }`.
- `deleteItem(id)` → remove a entrada do Diário (metadata) e a linha da ficha (banco).
- Sincronização entre jogadores **sem Realtime**: ao gravar uma ficha, o cliente atualiza o marcador de revisão `owldnd/rev/<id> = <timestamp>` na metadata da sala; quem vê o marcador mudar recarrega só aquela ficha do banco (e quem vê o marcador sumir, remove a ficha local).
- `hpOverlay.js` (barra de vida) passa a ler a ficha do banco (com cache), não mais da metadata.

## Critérios de aceite
- CA1 Ao abrir, a extensão carrega só as fichas da sala atual (`room_id = OBR.room.id`).
- CA2 Duas salas com o mesmo `id` de ficha guardam fichas distintas e não se enxergam (mesma `id`, `room_id` diferentes).
- CA3 Editar uma ficha grava só aquela linha (upsert por `(room_id, id)`); nunca regrava as outras.
- CA4 Uma edição feita por um jogador aparece para os demais da mesma sala (via marcador de revisão, sem recarregar a página); não chega a quem está em outra sala.
- CA5 O banco recusa leitura e gravação quando o header `x-room-id` não bate com o `room_id` da linha (testado direto contra a API, sem passar pelo front).
- CA6 `isVisible` continua filtrando a lista exibida (regra do Diário inalterada).
- CA7 Apagar um personagem remove a entrada do Diário e a linha da ficha. Se a remoção da linha falhar, o erro é mostrado e a entrada do Diário não é removida (evita ficha órfã).
- CA8 Falha de rede ou de gravação é mostrada ao usuário, nunca silenciada; a edição não é perdida na tela.
- CA9 Migração: se a sala ainda tem `owldnd/sheet/*` na metadata e o banco não tem essas fichas, o mestre as importa uma vez para o banco e só depois remove as chaves da sala (libera o limite de 16 kB). Se o upsert falhar, nada é removido.
- CA10 Sem configuração em `owldnd/db`, a extensão avisa claramente (para o mestre: onde configurar; para o jogador: pedir ao mestre) e não quebra o Diário.
- CA11 Nenhum secret no repositório nem em logs; só a chave anônima/pública é usada no front e `parseDbConfig` recusa chaves secretas.
- CA12 Banco inacessível (projeto pausado por inatividade, rede fora ou erro 5xx/timeout): ao carregar ou gravar, a tela mostra o aviso "Banco indisponível; se o projeto foi pausado, o dono precisa clicar em Restore no painel do Supabase" e um botão "Tentar de novo". O Diário continua funcionando; a edição pendente fica na tela e é regravada no retry bem-sucedido; ao voltar, as fichas carregam sem recarregar a página.

### Configuração no Settings (novo)
- CA13 Em **Configurações**, o mestre vê os campos **URL do Supabase** e **Chave anônima** (tipo senha, com opção de mostrar) e os botões **Testar conexão** e **Salvar**; jogador vê só o estado ("Banco configurado pelo mestre" ou "Banco não configurado"), sem os campos nem a chave.
- CA14 **Testar conexão** valida com `parseDbConfig` e faz uma leitura real (`load`) com o `room_id` atual; mostra "Conectado" ou o motivo (URL inválida, chave recusada, rede, banco pausado). Não grava nada.
- CA15 **Salvar** só habilita após a validação passar; grava `owldnd/db` na metadata da sala; todos os clientes passam a usar o banco sem recarregar a página.
- CA16 Chave `service_role` ou `sb_secret_...` é recusada com aviso claro e **nunca** é gravada na sala.
- CA17 Trocar a configuração por outro projeto recarrega as fichas do novo banco; as do banco antigo não são apagadas nem copiadas.
- CA18 Textos novos em `i18n` (en e pt-BR).

## Fora de escopo
Login de usuário, autenticação do jogador no servidor, criptografia dos dados, edição offline, histórico/versões de ficha, exportar/importar fichas em JSON (backup), mover o Diário ou o chat, dois clientes editando a mesma ficha com merge (continua "última gravação vence").

## Riscos / [A DEFINIR]
- **Sem autenticação real:** o `room_id` funciona como segredo compartilhado. Quem estiver ou já tiver estado na sala conhece o id e pode ler/editar as fichas daquela sala pela API. `isVisible` continua sendo só filtro de tela. **Decidido:** aceito, o uso é só entre amigos; sem servidor de validação.
- **Dependência externa:** se o Supabase cair, ou pausar o projeto grátis por inatividade, as fichas ficam indisponíveis; tratado em CA12 (os dados não são apagados, o dono restaura pelo painel). A mensagem não consegue distinguir "pausado" de "sem rede", por isso cita as duas causas. **Decidido:** sem backup/exportação nesta entrega (fora de escopo); o risco é aceito.
- **Realtime e RLS:** o filtro do canal é por `room_id`, mas o Realtime não aplica a policy por header da mesma forma que o REST. [A DEFINIR] validar na prática (CA4/CA5) e, se não isolar, usar só polling ou broadcast.
- **Privacidade:** os dados dos jogadores passam a ficar fora do Owlbear; avisar no README.
- **Chave na metadata da sala:** quem está na sala (e outras extensões instaladas nela) pode ler `owldnd/db`. Por isso só a chave anônima/pública é aceita (CA16), e a proteção real vem do RLS. Qualquer jogador conseguiria sobrescrever a configuração chamando a API do Owlbear; a restrição ao mestre é só da tela. **Decidido:** aceito (uso entre amigos).
- **Trocar a chave no meio da sessão** deixa jogadores sem banco até receberem a metadata nova; tratado por CA15/CA12.
- **`deleteItem` deixa de ser atômico** (metadata + banco); tratado em CA7.
- Toca `store.js` (`saveSheet`, `deleteItem`, `applyMetadata`), `views/Settings.vue` + novo `src/dbConfig.js`, `journal.js` (`readSheets`, `sheetKey`) e possivelmente `hpOverlay.js` se ele lê a ficha pela sala. README ("Onde cada coisa é salva") precisa ser atualizado.
- CORS e CSP: o domínio do Supabase precisa estar permitido; nada de wildcard. Como a URL é livre (vem da sala), o manifesto/CSP não pode fixar o domínio. [A DEFINIR] conferir se o Owlbear restringe `connect-src` das extensões.
