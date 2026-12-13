# Debugger — pendências e próximos passos

Atualizado em 12/12/2026.

Este documento concentra o que falta no debugger e o que precisa ser preservado
quando mexermos no editor inline. O estado da UI está em
`docs/debugger-ui.md`; limites e histórico ficam em
`docs/debugger-limites-e-melhorias.md`.

## Estado atual

- Engine `ohmy_dbg` v18 (constante `ENGINE_VERSION` em `debug-sql.ts`): v16 =
  batching de eventos (`buffer_evento`/`flush_events`, com flush na pausa,
  logpoint, teto de ~60 KB, saída da raiz e encerramento; `checkpoint_fn`
  segue sem SQL dinâmico); v17 = `run_cursor` por ocorrência para o replay;
  v18 = engine tolerante a tabelas/schema removidos (coleta degrada, pausa
  aborta em vez de esperar o timeout, poll recria o ambiente uma vez).
  Compatível com MySQL 5.1+ (validado em 5.1.37 real,
  5.5.62, 8.0.46 e MariaDB 12.3.4).
- Debugger em **janela separada**, maximizada. A janela principal continua
  livre para consultar dados, editar outros scripts e trocar de banco.
- Sessões de debug tentam `SET SESSION sql_log_bin=0` (conexões `debug-*` e
  pool de metadados), mantendo engine, cópia temporária e restore fora do
  binlog sem tocar no global; a janela mostra o estado ou avisa sem `SUPER`.
- Layout em **abas** ou **colunas**; no layout em colunas, **Cobertura** fica
  empilhada acima da timeline na coluna direita (cada seção se retrai sozinha
  para uma faixa; ambas recolhidas = coluna retraída estilo Vivaldi, com ícones
  clicáveis). A barra de controles é um card centralizado no rodapé do painel
  de código; o rodapé da janela só aparece com avisos/erros.
- Breakpoints com condição, hit count, logpoint, ativar/desativar, temporário e
  pausa antes de `SIGNAL`/`RESIGNAL`.
- Procedures e events pausam normalmente (o event roda como procedure
  temporária). Functions e triggers podem ser convertidos em procedure
  temporária pela opção **Debug as procedure**; no trigger, cada
  `NEW.col`/`OLD.col` usado no corpo vira parâmetro `IN` com o tipo real da
  coluna. No mock, **Preencher a partir do DML** completa INSERT com
  literais/defaults, UPDATE com a linha atual (`OLD.*`) e o SET (`NEW.*`) e
  DELETE com a linha atual (`OLD.*`); o ícone de olho
  no painel **Locals** fixa/remove a variável dos watches. Sem a conversão, o
  disparo real fica em modo trace (`checkpoint_fn`).
- Cópia temporária a partir do editor, restauração com verificação de hash,
  restauração manual e encerramento gracioso.
- **Step into sob demanda**: só a rotina raiz é instrumentada na abertura; no F7
  sobre um `CALL`, o callee é lido, instrumentado em conexão auxiliar e abre o
  próprio frame (`frameProprio`). A janela recebe fonte/pontos do módulo novo.
- **Edição de variável e Immediate Window**: clicar no valor de um local pausado
  abre o editor; o valor/expressão é aplicado no próximo retorno do checkpoint.
  O Immediate Window guarda as últimas expressões no `localStorage`.
- **Erros estruturados**: eventos de exceção guardam `errno` e `SQLSTATE`; a
  timeline e o rodapé mostram os dois campos.
- **Breakpoint de dados**: o ícone de atividade no painel Locals observa uma
  variável; o checkpoint compara o valor serializado e pausa quando ele muda.
- **Watches de expressão**: o painel Watches aceita variáveis ou expressões,
  persiste a lista no `localStorage` e reavalia as expressões a cada pausa.
- **SQL dinâmico em caixa-preta**: `PREPARE`/`EXECUTE`/`DEALLOCATE` são pontos
  normais; o SQL gerado não recebe checkpoints e a janela mostra um aviso.
- Alternância editor ↔ debugger pela faixa `BarraDebug` no topo da janela
  principal (rotina/estado/linha + **Voltar ao depurador**), pelo chip da
  `StatusBar` e pelo botão `Monitor` (que abre a aba da rotina e rola até a
  linha pausada).
- Breakpoints do gutter vão no payload da janela; alterações na janela de debug
  voltam para a janela principal via IPC/localStorage.
- O botão de bug e os breakpoints usam o banco da aba ativa
  (`procedureDaAba.banco ?? abaAtiva.banco ?? bancoAtivo`), então a remoção de
  `AbaConsulta.seguranca` não mudou o alvo da rotina.
- Uma sessão por vez (decidido): enquanto a janela está preparada ou em
  `running`/`paused`, a conexão e o banco do debug ficam travados. O `Monitor`
  reativa a conexão e a aba da rotina; outras conexões continuam livres para
  consultar dados. O botão de debug e o `Trace routine` da árvore ficam
  bloqueados enquanto houver sessão/janela ativa; sessões finalizadas liberam.
- `npm test`: suíte unitária e estática; as integrações que dependem de
  `OHMY_DEBUG_TEST_PORT` são puladas por padrão. O CI
  roda unitários, a integração do engine em MySQL 8/5.7/5.5 e MariaDB (incluindo
  cursor/handler, exceção de runtime, function/trigger em modo trace e event
  como procedure) e o E2E da UI do debugger em MariaDB (procedure, event,
  function, trigger, step into sob demanda, edição de variável, breakpoint de
  dados e watch de expressão).

## Pendências

### P0 — estabilidade e segurança

- [x] **Guard de produção**: hosts remotos (banco, SSH ou jump) **ou conexão
  marcada como produção** (mesmo em loopback) pedem confirmação antes de abrir
  a janela; o aviso é por servidor/perfil em cada execução. A detecção fica em
  `shared/debug-guard.ts` (`avaliarGuardaDebug`).
- [x] **Testes E2E automatizados da UI**: `tests/e2e/debug-ui.mjs` (script
  `test:debug-ui`) abre a janela, pausa, valida banco/conexão travados, Monitor
  e liberação após Stop. O workflow tem o job `debug-ui` com MariaDB + xvfb.
- [x] **Matriz MySQL 5.7 em CI**: jobs `engine-mysql57` (`mysql:5.7`) e
  `engine-mysql55` (`mysql:5.5`, caminho legado sem `SIGNAL`/`GET DIAGNOSTICS`).
  O MySQL 5.1 continua validado manualmente; não há imagem oficial simples.
- [x] **Análise de dados não confirmados**: a janela de debug tem **Não fazer
  ROLLBACK no final** e **Ler dados não confirmados (READ UNCOMMITTED)**, que
  ajusta a conexão principal e as abas; o isolamento é reposto ao encerrar.
- [x] **Exportar/copiar trace**: a timeline copia/exporta JSON e mostra o
  intervalo desde o evento anterior (`em` tem precisão de segundos).
- [x] **Conflito de restauração**: quando o hash muda, a janela abre um diálogo
  com **Manter minha versão**, **Restaurar original** e **Cancelar**.
- [x] **Uma sessão por vez**: decidido manter uma janela/sessão. Com a janela
  preparada ou a sessão `running`/`paused`, a conexão e o banco do debug ficam
  travados; outras conexões podem ser usadas para consulta. O `Monitor` volta
  para a conexão/aba da rotina e qualquer segunda abertura é bloqueada.

### P1 — funcionalidades de debugger maduro

- [x] **Functions, triggers e events**: functions e triggers podem ser
  **convertidos em procedure temporária** pela opção **Debug as procedure**.
  No trigger, cada `NEW.col`/`OLD.col` usado no corpo vira um parâmetro `IN`
  com o tipo real da coluna; o usuário preenche os valores em Parâmetros e
  depura passo a passo sem alterar o trigger original. O disparo real do
  trigger continua em trace (`checkpoint_fn` + DML de teste), porque o
  statement externo mantém os locks MyISAM e o MySQL proíbe SQL dinâmico dentro
  do trigger. Events são convertidos em procedure temporária (linhas
  preservadas), com pausa e Evaluate.
- [x] **Break on exception de runtime**: além de `SIGNAL`/`RESIGNAL`, a rotina
  é envolvida em `EXIT HANDLER FOR SQLEXCEPTION`; em erro de runtime o debugger
  pausa no statement, registra a mensagem e reemite o erro com `RESIGNAL`
  (MySQL 5.6+).
- [x] **Cursores e handlers**: `DECLARE CURSOR`, `OPEN`, `FETCH`, `CLOSE`,
  `DECLARE CONDITION` e handlers simples/`BEGIN...END` são aceitos. O corpo do
  handler não recebe checkpoints. SQL dinâmico (`PREPARE`/`EXECUTE`/
  `DEALLOCATE`) é aceito como caixa-preta, sem instrumentar o SQL gerado.
- [x] **Step into sob demanda** em `CALL` caixa-preta: o callee é instrumentado
  no F7, em conexão auxiliar, e usa `frameProprio`; o E2E cobre o fluxo.
- [x] **Lock entre instâncias**: `GET_LOCK` por `banco.rotina` na conexão de
  debug; liberado no encerramento (ou junto com a conexão). Outra instância do
  app recebe uma mensagem clara em vez de instrumentar a mesma rotina.
- [x] **sql_mode/charset da rotina**: a conexão de debug aplica o `sql_mode` e
  o par charset/collation gravados na rotina (`information_schema.ROUTINES` ou
  `mysql.proc` no 5.1); o `DEFINER` continua no DDL.
- [x] **Aviso forte de cópia temporária**: faixa fixa na janela de debug.
- [x] **Atalhos configuráveis / modo VS-like**: Configurações → Debugger escolhe
  Clássico ou VS-like; a janela de debug e a ajuda refletem o preset.
- **Limite — pause em statement longo**: o MySQL não suspende nem retoma um statement em
  execução; o **Stop** cancela via `KILL QUERY` e a pausa acontece no próximo
  checkpoint. É um limite do servidor, não uma pendência de implementação.
- [x] **Editar variáveis / Immediate Window**: edição de locais pausados,
  histórico de expressões e watches de expressão persistentes.
- [x] **Breakpoint de dados**: observação por variável no checkpoint
  (`data_breakpoints`), com seed do valor atual e pausa na mudança; o E2E cobre
  o fluxo.
- [x] **SQLSTATE/stack trace** nos erros: `errno`/`SQLSTATE` estruturados na
  timeline e no rodapé, com a pilha de chamadas no painel.
- [x] **Leitura incremental de result sets**: o `CALL` é lido pelo protocolo
  do `mysql2` e cada result set é publicado na aba **Saída** assim que chega,
  inclusive durante a pausa. O coletor fica em `src/main/db/resultados.ts`; o
  teste de integração e o E2E cobrem a leitura antes do fim do `CALL`.
- [x] **Tema/idioma ao vivo** na janela já aberta, via `storage` compartilhado.
- [x] **Persistir posição/tamanho da janela** de debug em
  `debug-janela.json`, com clamp nos monitores visíveis.

### P2 — avançado

- [x] Time travel de inspeção: playback da timeline com snapshot, navegação e
  volta ao atual.
- [x] Replay por reexecução: botão na timeline (evento no modo histórico)
  reexecuta do início restaurando parâmetros/locais do snapshot e pausa na
  N-ésima ocorrência da instrução (engine v17). Não é rewind do ponteiro;
  efeitos não determinísticos podem divergir. Step back/rewind "de verdade"
  segue limitação conhecida (ver limites).
- [x] Coverage/profiling: hits, tempo aproximado por instrução (segundos) e
  linhas executadas/não executadas na aba **Cobertura**.
- [x] Edit code & restart: **Edit code** (pausado) transforma o próprio painel
  de código em editor e reinicia do início com os valores atuais dos parâmetros
  (locais voltam ao `DECLARE`; triggers fora na v1). A definição original do
  servidor é a restaurada ao encerrar (`ddlEditado`). Edit-and-continue no
  ponto não existe (limite do MySQL).
- [x] Debug Console: log de expressões com resultado/erro, reutilização,
  inspeção e limpeza; várias expressões por envio (linha/`;`), em ordem,
  parando no primeiro erro. Statements SQL completos continuam no editor.
- [x] Inspeção de JSON/BLOB: valor completo, JSON formatado e dump hex, com
  cópia; sem expansão em árvore.
- [x] Source map/valores inline: as linhas são preservadas e a linha pausada
  mostra os valores das variáveis inline, com alternância.
- [x] Result sets em grids: cópia TSV, exportação CSV/JSON e comparação entre
  dois resultados (chave ou ordem, com diferenças destacadas).
- [x] “Just My Code” / caixa-preta: padrões `banco.rotina`, `banco.*` e
  `rotina`; F7 num CALL que casa vira step over sem instrumentar o callee.
  O debug remoto via SSH já usa a conexão/túnel do perfil.
- [x] Espelho de variáveis em user variables somente ao pausar/avaliar
  condição (`mirror_vars`) e escritas no `control` consolidadas.
- [x] Batching de eventos (engine v16): eventos acumulados em variáveis de
  sessão (`buffer_evento`) e gravados em lote (`flush_events`) na pausa,
  logpoint, teto de ~60 KB, saída da raiz e encerramento; `checkpoint_fn`
  mantém o insert imediato, sem SQL dinâmico.
- **Último item (decisão de produto)**: múltiplas sessões/dashboard de debug.
  O app foi desenhado para uma sessão por vez; não há motivo forte para
  múltiplas sessões e isso fica para o fim do desenvolvimento.

## Varredura da base `retguarda` (125 - Dev)

Varredura feita em 11/12/2026 no MySQL 5.1.37, com 691 rotinas (517 functions e
174 procedures), sem executar as rotinas originais:

- **Instrumentação**: 691/691 passam pelo parser/instrumentador depois das
  correções de precisão (`DECIMAL(12, 2)`), DDL/administrativos como caixa-preta
  (`CREATE`/`DROP`/`ALTER`/`TRUNCATE`/`KILL`), transações e `WHILE` rotulado.
- **Criação da cópia temporária**: 173/174 procedures e as 50 rotinas que antes
  falhavam criam normalmente. A exceção é
  `identifica_erro_controle_tributario_v3`, que gera ~2,4 MB.
- **Limite de tamanho**: 13 rotinas geram `CREATE PROCEDURE` acima do
  `max_allowed_packet` de 1 MB do servidor (até ~4 MB, em especial
  `scanntech_promocao_v4`, `promocao_dinamica_v4` e `scanntech_promocao_v3`).
  O app agora eleva o `max_allowed_packet` global para 64 MB antes de abrir a
  conexão de debug e restaura o valor depois de aplicar os planos (exige
  `SUPER`); a maior delas foi validada de ponta a ponta.
- O erro “tipo da variável não reconhecido” vinha de declarações com espaço
  depois da vírgula (`DECIMAL(12, 2)`, `DOUBLE(10, 2)`), corrigido no
  instrumentador.

## Próximos passos recomendados

1. **P1 concluído**: result sets incrementais, atalhos configuráveis, lock
   entre instâncias, `sql_mode`/charset e depuração passo a passo de
   functions/triggers via conversão para procedure. O disparo real de triggers
   continua em trace, por limite do MySQL.
2. **P2 avançado**: cobertura, comparação/exportação de result sets, valores
   inline, inspeção de JSON/BLOB, console do Immediate, cópia da pilha,
   batching de eventos (v16), Edit code & restart e replay por reexecução
   (v17) estão concluídos. Múltiplas sessões/dashboard ficam como último item,
   por decisão de produto.

## Guardrails para o editor inline

O debugger compartilha com o editor apenas o gutter de breakpoints e a extração
do `CREATE` de procedures/functions/triggers/events; o restante vive na janela
separada. Ao mexer no editor:

- **Não quebrar o gutter**:
  - `EditorSQL` recebe `linhasBreakpoint`, `aoAlternarBreakpoint` e
    `mostrarBreakpoints`;
  - `PainelConexao` calcula as linhas com `inicioLinha` e
    `rotinaAba`;
  - persistência em `oh-my-sql:debug-breakpoints`, por
    `perfil:banco:rotina`;
  - `BreakpointDebug` precisa manter `modulo`, `linha`, `condicao`,
    `ignorarAte`, `log`, `ativo`, `temporario`.
- **Não quebrar a cópia temporária**: o botão de bug usa
  `extrairProcedureDeSql`, `renomearProcedure` e `gerarNomeTemporario`; o
  payload da janela usa `perfilId`, `banco`, `rotina`, `tipo`, `ddlOriginal`,
  `fonteExibicao`, `temporaria`, `rotuloOriginal`, `capturarExcecoes`,
  `chaveBreakpoints` e (no start) `testeSql`.
- **Mapa de linhas**: o debug aberto pela árvore só destaca/associa a aba
  quando a aba da mesma rotina está ativa; se o editor inline mudar a forma
  como `DROP/CREATE`/comentários entram no documento, revisar o mapa
  `CREATE` (procedure/function/trigger/event) → linha do debug.
- **Editor principal X debugger**: o debugger é uma janela separada; não
  reintroduzir overlay modal/read-only no editor sem uma decisão explícita.
- **Seleção/execução**: mudanças inline não podem alterar o contrato de
  `EditorSQLHandle` (`selecionar`, `inserir`, `focar`) usado por
  `PainelConexao`.
- **Fechamento**: a janela de debug pede confirmação/restaura ao fechar com
  sessão ativa; o `before-quit` encerra todas as sessões. Preservar esses
  caminhos.

## Checklist antes de fechar a rodada do editor inline

- `npm test`, `npm run typecheck`, `npm run build`.
- Debug pela árvore e pelo botão de bug; pausa, F9, step, breakpoint
  condicional/temporário/logpoint.
- Breakpoints definidos antes e durante a sessão; fechar/reabrir a janela;
  conferir o gutter do editor principal.
- Layout em abas e em colunas; timeline recolhida/expandida/redimensionada.
- Consulta de dados na janela principal com o debug pausado.
- Restauração normal e conflito de hash (editar/salvar a rotina no editor
  durante o debug).
