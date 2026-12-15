# Debugger de rotinas — limites atuais e evolução

**Status:** debugger interativo para procedures, events e functions/triggers
convertidos em procedure; o disparo real de triggers fica em modo trace. Cópia
temporária a partir do editor, breakpoints (inclusive
condicionais/hit count/logpoint) no editor e no painel, **breakpoints de dados**,
step in/over/out sob demanda, run to cursor, watcher, watches de variável ou
expressão, avaliação e edição de variáveis, Immediate Window com histórico,
`errno`/`SQLSTATE` nos erros, locais por frame, result sets publicados durante a
pausa e recuperação/restauração. Engine v18: batching de eventos (v16), `run_cursor` por ocorrência para o
replay (v17) e tolerância a engine removido/perdido (v18); **Edit code & restart** e
**replay** por reexecução na timeline.
**Data:** 2026-12-13.
**Escopo:** MySQL/MariaDB, somente servidor de testes.

Este documento registra o que ainda falta e a ordem sugerida para chegar perto
de um debugger maduro (Visual Studio/Rider/DataGrip). A especificação técnica do
POC continua em `docs/poc-trace-rotinas.md`.

## 1. O que já existe

- Procedures com parâmetros `IN`/`OUT`/`INOUT`.
- Functions e triggers em **modo trace** no disparo real: os eventos, hits e
  logpoints são registrados, mas a execução não pausa. O engine usa
  `checkpoint_fn`, sem SQL dinâmico, porque o statement externo mantém os locks
  MyISAM até terminar. Functions e triggers podem ser convertidos em **procedure
  temporária** pela opção **Debug as procedure** para depuração passo a passo;
  no trigger, cada `NEW.col`/`OLD.col` usado no corpo vira parâmetro `IN`.
- Events: o corpo é convertido em uma procedure temporária (linhas preservadas)
  na conexão de debug, então pausa, step, breakpoints condicionais e Evaluate
  funcionam como em uma procedure. O event original não é alterado.
- `BEGIN...END` aninhado, `DECLARE`, `SET`, `SELECT INTO`, DML, `CALL`,
  `SIGNAL`, `IF/ELSEIF/ELSE`, `CASE`, `WHILE`, `REPEAT`, `LOOP`, labels,
  `LEAVE`/`ITERATE`, `DO`, `GET DIAGNOSTICS`, `RESIGNAL` e `WITH`.
- Breakpoints por linha no **editor principal** e no painel, persistidos por
  rotina; condição, hit count e logpoint no painel.
- F7 step in, F8 step over, Shift+F8 step out, F9 continuar e F10 executar até o
  cursor. O **step into é sob demanda**: callees não são preparados na abertura;
  no F7 sobre um `CALL`, o app lê o `SHOW CREATE`, instrumenta em uma conexão
  auxiliar e o callee abre o próprio frame (`enter_frame`/`leave_frame`).
- Pilha de chamadas, código do frame atual, syntax highlighting do tema e
  tooltip com o valor da variável no hover.
- Watcher automático, watches fixados (**variáveis ou expressões**, persistidos
  e reavaliados a cada pausa) e Evaluate de uma expressão SQL no frame pausado;
  locais por frame e variáveis simples em frames externos.
- **Breakpoint de dados**: clique no ícone de atividade ao lado de um local para
  pausar quando o valor mudar; o checkpoint compara o HEX serializado com o
  último snapshot.
- **SQL dinâmico em caixa-preta**: `PREPARE`/`EXECUTE`/`DEALLOCATE` viram pontos
  normais; o SQL montado em runtime não recebe checkpoints. O mesmo vale para
  DDL/administrativos (`CREATE`/`DROP`/`ALTER`/`TRUNCATE`/`RENAME`/`KILL`) e
  comandos de transação (`START TRANSACTION`/`COMMIT`/`ROLLBACK`/`SAVEPOINT`/`RELEASE`).
  DDL/`TRUNCATE`/`COMMIT` não são desfeitos pelo rollback.
- `OUT`/`INOUT` finais, `ROW_COUNT()` nos eventos de DML.
- Result sets da rotina e `SHOW WARNINGS` no painel.
- Restauração com verificação do SHOW CREATE aplicado, restauração manual e
  encerramento gracioso no quit.
- Cópia temporária ao depurar o SQL do editor: o original não é alterado e a
  cópia é removida no final (ou na próxima limpeza, se o app cair).
- Restauração de rotinas, limpeza de sessões órfãs, proteção contra
  instrumentação dupla e lock por processo/rotina.

## 2. Limitações atuais

### 2.1 Escopo de objetos e SQL

- Functions e triggers **não pausam no disparo real**: o MySQL recusa SQL
  dinâmico dentro deles e o statement externo segura os locks MyISAM do engine
  até o fim, então a segunda conexão não conseguiria falar com o checkpoint
  pausado. Nesses tipos, breakpoints condicionais não são avaliados (o hit é
  registrado) e o Evaluate fica desabilitado. Para depurar a lógica, use
  **Debug as procedure**; no trigger, `NEW.col`/`OLD.col` viram parâmetros.
- O disparo real de triggers precisa do **DML de teste** no painel; a transação
  é revertida por padrão. `NEW`/`OLD` só aparecem como parâmetros na conversão.
- Events exigem corpo `BEGIN...END` e permissão para criar procedures
  temporárias; o `event_scheduler` não é usado. O event original não é alterado.
- Functions exigem permissão de `CREATE ROUTINE`; com binlog ligado pode ser
  necessário `log_bin_trust_function_creators`.
- Cursores, `DECLARE CONDITION` e handlers simples ou `BEGIN...END` são
  aceitos; o corpo do handler não é instrumentado. SQL dinâmico
  (`PREPARE`/`EXECUTE`/`DEALLOCATE`) é aceito como **caixa-preta**: os
  checkpoints ficam ao redor, mas o SQL gerado em runtime não é instrumentado;
  a janela mostra um aviso. DDL/`COMMIT` executados dinamicamente não são
  desfeitos pelo rollback.
- `CALL` de uma rotina com constructo fora do subconjunto continua
  **caixa-preta**: o F7 tenta instrumentar sob demanda e mostra o erro do
  instrumentador.
- Limite de 24 módulos instrumentados por sessão.
- Rotinas muito grandes podem gerar um `CREATE PROCEDURE` acima do
  `max_allowed_packet` (a serialização de variáveis é repetida em cada
  checkpoint). O debug eleva o limite global para 64 MB antes de abrir a
  conexão e restaura depois de aplicar os planos; exige `SUPER`. Em `retguarda`
  (125 - Dev, 1 MB) 13 rotinas chegam a ~4 MB.
- Parâmetros são enviados como texto; BLOB/binário e tipos exóticos não têm
  tratamento dedicado.
- Result sets e warnings aparecem na aba **Saída**; cada result set é limitado a
  200 linhas.
- O `sql_mode` e o par charset/collation da rotina são aplicados na conexão de
  debug; o `DEFINER` é preservado no DDL. Ainda assim, privilégios do definer e
  diferenças de `SQL SECURITY` podem mudar o comportamento.
- `COMMIT`/`ROLLBACK`/DDL dentro da rotina podem encerrar a transação; o
  rollback padrão não desfaz esses efeitos.
- O binlog é suprimido **por sessão** nas conexões do debug/engine
  (`sql_log_bin=0`), não globalmente. Exige `SUPER`/`SYSTEM_VARIABLES_ADMIN`;
  sem privilégio, a janela avisa que o metadata pode replicar. No modo sem
  rollback, o DML mantido também não é binlogado.

### 2.2 Breakpoints e passo a passo

- Breakpoints por linha no editor e no painel, persistidos por rotina.
- Condição, hit count e logpoint implementados. O logpoint aceita `{variavel}`
  e grava o valor do snapshot na mensagem; placeholders desconhecidos ficam como
  estão. O hit count pausa a partir da N-ésima execução. Breakpoints podem ser
  ativados/desativados e temporários (somem após a primeira pausa).
- Break on exception (**opt-in desligado por padrão**, exige suporte a
  `SIGNAL`): quando ligado, pausa antes de `SIGNAL`/`RESIGNAL` e em erros de
  runtime (duplicate key, deadlock etc.) no MySQL 5.6+, reemitindo o erro ao
  continuar.
- **Breakpoint de dados** disponível: o Locals observa uma variável e pausa
  quando o valor muda. O editor principal destaca a linha pausada da rotina
  aberta na aba ativa; a janela de debug continua sendo a superfície principal.
- **Pause** pausa no próximo checkpoint (não no meio de uma instrução); Stop
  cancela e restaura.
- O passo a passo só acontece **entre instruções** (checkpoints). Não dá para
  pausar no meio de um `UPDATE`/`SELECT` longo.
- Sem rewind de verdade, “set next statement” ou “jump to line”. O que existe
  é **replay por reexecução**: da timeline, reexecuta do início com os valores
  do snapshot do evento e pausa na N-ésima ocorrência da instrução; efeitos
  não determinísticos (`NOW()`, `RAND()`, escritas externas) podem divergir.
- Step into cobre `CALL` de procedures; funções chamadas dentro de expressões
  não são instrumentadas. **Decisão de produto (2026-12-14):** não perseguir
  step into dentro de expressões — exigiria reescrever a instrução trocando
  chamadas por cópias-procedure com `OUT`, transformação frágil; quem
  desconfiar de uma function a depura separadamente com **Debug as
  procedure**.

### 2.3 Variáveis e evaluation

- O watcher e os watches acompanham o **frame selecionado**; snapshots dos
  frames externos são exibidos e atualizados a cada evento.
- Evaluate roda no **frame atual**. Em um frame externo selecionado, apenas
  variáveis simples são inspecionadas localmente; expressões complexas mostram
  um aviso.
- Watches aceitam variáveis ou expressões, são persistidos por rotina e as
  expressões são reavaliadas a cada pausa.
- Evaluate aceita **várias expressões por envio** (uma por linha ou `;`),
  avaliadas em ordem, com timeout de ~4 s por expressão; a primeira com erro
  interrompe o lote. Statements SQL completos não são executados no console.
- **Editar variável** e **Immediate Window** com histórico estão disponíveis no
  frame atual pausado (procedures/events e functions/triggers convertidos). No
  disparo real em trace não há frame pausado para editar. A edição é aplicada
  à variável local quando a execução continua.
- Valores são strings; o inspetor mostra o valor completo, JSON formatado e
  dump hex/binário, mas não há expansão em árvore de objetos JSON aninhados nem
  decimais de alta precisão. O JSON do watcher é truncado em 8 KB por variável.
- O evaluator roda como o definer do `ohmy_dbg.checkpoint`
  (`SQL SECURITY DEFINER`) e pode chamar funções SQL; use só em testes.

### 2.4 Frames, pilha e resultados

- A pilha mostra os frames instrumentados e os **locais de cada frame** (último
  snapshot); clicar no frame troca o código e o watcher.
- Evaluate complexo continua restrito ao frame atual (ver 2.3).
- O step into sob demanda cobre `CALL` de procedures; funções chamadas dentro de
  expressões não entram na instrumentação.
- Result sets e `SHOW WARNINGS` são capturados pelo protocolo do `mysql2`; cada
  result set aparece na aba **Saída** assim que chega, inclusive durante a
  pausa. O `SHOW WARNINGS` continua sendo lido ao final.
- O **SQLSTATE/errno** do erro aparece na timeline e no rodapé, com a pilha do
  chamadas no painel. A pilha copia o stack trace ou exporta JSON com rotina,
  status, linha atual, frames e dados do erro.
- `ROW_COUNT` aparece só nos eventos `after` de DML.

### 2.5 Cópia temporária do editor

Implementada: a aba ativa precisa conter um `CREATE` de procedure, function,
trigger ou event; o app extrai o CREATE, gera `__ohmy_dbg_<nome>_<sufixo>`,
instrumenta/executa a cópia e a remove no final. O original não é alterado.

Limitações:

- Só o **primeiro** `CREATE` de rotina da aba é usado.
- `DROP PROCEDURE`/`DROP FUNCTION`/`DROP TRIGGER`/`DROP EVENT` e outros comandos
  antes do CREATE são ignorados.
- Se o CREATE não tiver `DEFINER`, a cópia é criada com o definer do usuário
  atual; isso pode diferir do definer da rotina original.
- Grants/definer da rotina original não são copiados automaticamente; o usuário
  precisa de `CREATE ROUTINE`/`EXECUTE` no schema.
- Chamadas recursivas pelo **nome original** continuam apontando para a rotina
  original, não para a cópia.
- A cópia aparece em `information_schema`/`SHOW PROCESSLIST` com o nome
  `__ohmy_dbg_...`; a UI traduz o rótulo para o nome original.
- Se o app cair, a cópia fica no servidor até a próxima limpeza de órfãs
  (`debug:preparar`/início de outra sessão).
- Uma faixa fixa avisa que a cópia é temporária, que a rotina original não é
  alterada e que a cópia será removida; não há um checkbox de confirmação antes
  de abrir.

### 2.6 Recuperação, concorrência e segurança

- A rotina é temporariamente alterada; exige servidor de testes e privilégios de
  `CREATE`/`DROP ROUTINE`, `KILL`, etc.
- A restauração compara o **SHOW CREATE aplicado**; se a rotina foi alterada
  durante o debug, ela não é sobrescrita automaticamente e o usuário pode usar
  **Restaurar manualmente** (com confirmação).
- O encerramento normal do app para as sessões ativas, espera a restauração e
  só então fecha.
- O lock entre instâncias do app usa `GET_LOCK` por `banco.rotina` na própria
  conexão de debug; a segunda instância recebe um aviso em vez de instrumentar a
  mesma rotina.
- Queda abrupta (SIGKILL) ainda deixa sessão/cópia órfã até a próxima limpeza.
- Fechar a aba de conexão durante o debug pode quebrar a restauração.
- Hosts remotos (banco, SSH ou jump) ou conexão marcada como produção (mesmo
  local) pedem confirmação uma vez por servidor/perfil em cada execução
  (`avaliarGuardaDebug` em `shared/debug-guard.ts`).
- Timeout de pausa de ~5 min; sem configuração.
- O evaluator pode executar subqueries/funções com os privilégios do definer.

### 2.7 Performance e armazenamento

- Eventos são **bufferizados** na sessão do executor (`buffer_evento`) e
  gravados em lote (`flush_events`) na pausa, no logpoint, ao passar de ~60 KB,
  na saída da raiz e no encerramento (engine v16); `checkpoint_fn` mantém o
  insert imediato. O `control` é atualizado por checkpoint.
- Loops longos geram muitos eventos e ficam lentos; a UI mostra só os últimos
  600, mas o banco cresce sem retenção.
- A pausa usa polling de `SLEEP(0.02)` (configurável em `control.sleep_ms`) —
  latência de até ~20 ms no engine; a UI consulta o estado a cada 150 ms.
- O JSON do watcher é truncado em 8 KB por variável; result sets em 200 linhas.
- Retenção automática de 7 dias para eventos/sessões antigas e limite de 100k
  eventos por sessão (`control.max_events`).
- Tabelas em MyISAM; sem compactação automática além da retenção.

### 2.8 UI e experiência

- Debug em **janela separada** (maximizada); o editor principal continua
  editável e mantém o gutter/persistência de breakpoints. Em janelas largas há
  layout em **colunas** (parâmetros/breakpoints à esquerda, código no centro,
  locals/watches à direita) e, na coluna direita fixa, **Cobertura** empilhada
  acima da timeline; cada seção se retrai sozinha para uma faixa e, ambas
  recolhidas, a coluna fica retraída estilo Vivaldi (ícones clicáveis).
  A seta da linha pausada no gutter é amarela (`#FFCC00`).
- Barra de ícones (restart, stop, play/pause, passos, run to cursor, mute e
  Monitor) num card centralizado no rodapé do painel de código, inspirada no
  Android Studio; aparece desde a abertura e o play verde inicia a sessão.
  O rodapé da janela só aparece com avisos/erros.
- Abas **Locais/Breaks/Watch/Pilha/Trace**, **Saída** para result sets/warnings,
  filtro no trace e contadores implementados; o trace pode ser copiado ou
  exportado em JSON e mostra o intervalo desde o evento anterior.
- O **Immediate Window** aceita várias expressões por envio (com histórico);
  não é um Debug Console multi-statement.
- Erros do engine em português mesmo no idioma inglês.
- Atalhos configuráveis apenas entre os presets Clássico e VS, sem
  remapeamento tecla a tecla.
- O botão de debug da barra aparece quando a aba ativa tem um `CREATE` de
  procedure, function, trigger ou event.

### 2.9 Compatibilidade e testes

- SQL compatível com **MySQL 5.1**: sem `DATETIME(6)`/`NOW(6)`,
  `JSON_OBJECT`, `SIGNAL` ou `GET DIAGNOSTICS` obrigatório; stop via
  `ohmy_dbg.abortar` e variáveis em HEX. Validado em MySQL 5.1 (manual), 5.5.62,
  8.0.46 e MariaDB. O CI cobre MySQL 8.0, 5.7, 5.5 e MariaDB; a matriz 5.1
  continua manual.
- Há suíte de integração do engine (`tests/debug-engine.test.ts`, acionada por
  `OHMY_DEBUG_TEST_PORT`), testes estáticos de compatibilidade e E2E da UI
  (`tests/e2e/debug-ui.mjs`, com xvfb).
- `DEFINER`, `SQL SECURITY`, `sql_mode` e collation podem mudar o comportamento
  entre ambientes.

## 3. Melhorias e ordem sugerida

Pendências priorizadas e guardrails do editor inline:
`docs/debugger-pendencias.md`.

### P0 — maturidade básica (maior impacto)

- [x] Cópia temporária a partir do editor, sem alterar a rotina original.
- [x] **Gutter de breakpoints no editor principal** e persistência por rotina.
  (Linha atual/run-to-cursor no editor continuam no painel.)
- [x] **Breakpoints avançados**: condição, hit count, logpoint,
  ativar/desativar e temporário.
- [x] **Break on exception**: pausa antes de `SIGNAL`/`RESIGNAL` e em erros de
  runtime (MySQL 5.6+), com reemissão via `RESIGNAL`.
- [x] **Locals por frame**: snapshots por frame e seleção na pilha; Evaluate
  simples em frame externo, expressões no frame atual.
- [x] **Result sets e warnings**: captura do `CALL` e `SHOW WARNINGS`, com
  leitura incremental dos result sets durante a pausa.
- [x] **Restauração segura**: verificação do SHOW CREATE aplicado e
  “Restaurar manualmente”.
- [x] **Encerramento gracioso**: no `before-quit`, para sessões, restaura e só
  então fecha.
- [x] **Limites e retenção**: truncamento de variáveis (8 KB), result sets
  (200 linhas), retenção de 7 dias, limite de 100k eventos/sessão e timeout de
  pausa configurável em `control`.
- [x] **Baixa latência**: polling reduzido para 20 ms (configurável); o lock
  entre instâncias usa `GET_LOCK` na própria conexão de debug, liberado por ela
  ao encerrar.
- [x] **Testes**: `npm test` cobre parser/instrumentador; o engine roda em
  MySQL 8/5.7/5.5 e MariaDB no CI e o E2E da UI roda com xvfb/MariaDB.

### P1 — cara de debugger maduro

- [x] Step into sob demanda em CALL caixa-preta: callees são instrumentados no
  F7, com frame próprio e DDL em conexão auxiliar.
- [x] **Limite documentado — pause em statement longo**: o MySQL não suspende
  nem retoma um statement; o Stop cancela via `KILL QUERY` e a pausa ocorre no
  próximo checkpoint.
- [x] Editar variáveis locais no frame pausado, Immediate Window com histórico
  e watches de expressão persistentes.
- [x] Functions, triggers e events: functions/triggers podem ser convertidos
  em procedure temporária (**Debug as procedure**); no trigger, `NEW.col`/
  `OLD.col` viram parâmetros `IN` com o tipo da coluna e o mock aceita
  **Preencher a partir do DML**: INSERT usa literais/defaults; UPDATE lê a
  linha atual pelo WHERE e avalia o SET; DELETE usa a linha atual. O disparo real continua em trace (`checkpoint_fn`, DML de teste).
  Events via procedure temporária (pausa e Evaluate).
- [x] Breakpoints de dados (parar quando uma variável observada mudar).
- [x] Janela separada do debug, com abas e layout em colunas, Saída e filtro no
  trace, cópia/exportação JSON e duração por evento.
- [x] Tema/idioma ao vivo e posição/tamanho da janela persistidos.
- [x] Atalhos configuráveis e modo “VS-like” opcional (F5/F10/F11/Shift+F11).
- [x] Guard de produção (confirmação por host remoto ou conexão marcada como
  produção) e lock entre instâncias
  do app (`GET_LOCK` por `banco.rotina`).
- [x] Aplicar `sql_mode` e charset/collation da rotina e preservar o `DEFINER`
  no DDL. `COMMIT`/DDL continuam fora do rollback (limite do servidor).
- [x] Aviso forte de que a cópia temporária é descartável (faixa fixa na janela).

### P2 — avançado

- [x] Time travel de inspeção: playback da timeline com snapshot, navegação
  anterior/próximo e volta ao estado atual.
- [x] Replay por reexecução (step-back por reexecução): da timeline, volta ao
  início com parâmetros/locais do snapshot e pausa na N-ésima ocorrência
  (engine v17). Rewind do ponteiro não existe; não determinismo pode divergir.
- [x] Coverage/profiling: hits, tempo aproximado por instrução (precisão de
  segundos) e linhas executadas/não executadas na aba **Cobertura**.
- [x] Edit code & restart: editar o fonte (pausado) no próprio painel de
  código da janela de debug (sem modal adicional) e reiniciar do início com os
  parâmetros atuais (locais voltam ao `DECLARE`; triggers fora na v1); a
  definição original é a restaurada.
  Edit-and-continue no ponto não existe no MySQL/MariaDB.
- [x] “Just My Code” / caixa-preta: padrões `banco.rotina`, `banco.*` e
  `rotina`; F7 num CALL que casa vira step over sem instrumentar o callee.
  O debug remoto via SSH já usa o túnel do perfil.
- [x] Debug Console: log de expressões com resultado/erro, reutilização,
  inspeção e limpeza. Aceita várias expressões por envio (linha/`;`), em ordem,
  parando no primeiro erro; statements SQL completos continuam no editor.
- [x] Inspeção de JSON/BLOB: valor completo, JSON formatado e dump hex, com
  cópia; sem expansão em árvore.
- [x] Source map/valores inline: o instrumentador preserva as linhas (o painel
  mostra a fonte original) e a linha pausada exibe os valores das variáveis
  inline, com alternância.
- [x] Result sets em grids: cópia TSV, exportação CSV/JSON e comparação entre
  dois resultados (chave ou ordem, com diferenças destacadas).
- [x] Espelho de variáveis em user variables somente ao pausar/avaliar
  condição (`mirror_vars`), sem `SET` por checkpoint.
- [x] Escritas no `control` consolidadas: `event_count` incrementa junto da
  atualização de linha do checkpoint.
- [x] Batching de eventos (engine v16): `buffer_evento`/`flush_events` em lote
  na pausa/logpoint/teto de ~60 KB/saída da raiz/finally; `checkpoint_fn` sem
  SQL dinâmico segue com insert imediato.
- [ ] **Último item (decisão de produto)**: múltiplas sessões em um dashboard
  de debug. O app é uma sessão por vez; não há motivo forte para múltiplas
  sessões e isso fica para o fim.

## 4. Limites fundamentais

- Não existe API nativa de debug no MySQL/MariaDB; instrumentação é o caminho —
  e ela **altera temporariamente** a rotina (ou uma cópia).
- Não dá para pausar **dentro** de uma única instrução SQL; os checkpoints são
  entre instruções.
- Editar e continuar de verdade não é viável para rotinas compiladas; dá para
  editar variáveis ou editar o fonte e reiniciar do início (Edit code).
- Step back confiável é difícil por causa de efeitos colaterais; o replay por
  reexecução cobre o caso comum, com divergência possível em efeitos não
  determinísticos.
- `DEFINER`, transações, `COMMIT`/DDL e privilégios são realidades do servidor,
  não do app.

## 5. Sprint inicial (histórico)

Os itens abaixo foram entregues no sprint inicial; o roadmap atual está em
[debugger-pendencias.md](debugger-pendencias.md).

1. Gutter de breakpoints no editor principal + persistência + condição/hit
   count/logpoint.
2. Locals por frame + Evaluate no frame selecionado.
3. Result sets/warnings e grid de saída.
4. Restauração com hash + “Restore routine” manual + encerramento gracioso.
5. Retenção/limites + `GET_LOCK` para baixa latência.
6. Testes automatizados do parser/engine e da cópia temporária.
