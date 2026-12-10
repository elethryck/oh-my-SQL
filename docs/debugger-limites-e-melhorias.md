# Debugger de procedures — limites atuais e evolução

**Status:** debugger interativo implementado para o subconjunto de procedures;
cópia temporária a partir do editor, breakpoints, step in/over/out, run to
cursor, watcher, watches, avaliação de expressões e recuperação de órfãs.
**Data:** 2026-12-10.
**Escopo:** MySQL/MariaDB, somente servidor de testes.

Este documento registra o que ainda falta e a ordem sugerida para chegar perto
de um debugger maduro (Visual Studio/Rider/DataGrip). A especificação técnica do
POC continua em `docs/poc-trace-rotinas.md`.

## 1. O que já existe

- Procedures com parâmetros `IN`/`OUT`/`INOUT`.
- `BEGIN...END` aninhado, `DECLARE`, `SET`, `SELECT INTO`, DML, `CALL`,
  `SIGNAL`, `IF/ELSEIF/ELSE`, `CASE`, `WHILE`, `REPEAT`, `LOOP`, labels,
  `LEAVE`/`ITERATE`, `DO`, `GET DIAGNOSTICS`, `RESIGNAL` e `WITH`.
- Breakpoints por linha no painel, F7 step in, F8 step over, Shift+F8 step out,
  F9 continuar e F10 executar até o cursor.
- Pilha de chamadas, código do frame atual, syntax highlighting do tema e
  tooltip com o valor da variável no hover.
- Watcher automático, watches fixados (variáveis) e Evaluate de uma expressão
  SQL no frame pausado.
- `OUT`/`INOUT` finais, `ROW_COUNT()` nos eventos de DML.
- Cópia temporária ao depurar o SQL do editor: o original não é alterado e a
  cópia é removida no final (ou na próxima limpeza, se o app cair).
- Restauração de rotinas, limpeza de sessões órfãs, proteção contra
  instrumentação dupla e lock por processo/rotina.

## 2. Limitações atuais

### 2.1 Escopo de objetos e SQL

- Somente **procedures**. Functions, triggers e events não são depuráveis.
- Cursores, `DECLARE HANDLER`, `DECLARE CONDITION` e SQL dinâmico
  (`PREPARE`/`EXECUTE`) são recusados.
- `CALL` de uma rotina fora do subconjunto continua **caixa-preta**: F7 não
  entra nela.
- Limite de 24 módulos instrumentados por sessão.
- Parâmetros são enviados como texto; BLOB/binário e tipos exóticos não têm
  tratamento dedicado.
- Result sets produzidos pela rotina não são exibidos.
- `sql_mode`, charset/collation e `DEFINER` não são registrados/restaurados
  explicitamente.
- `COMMIT`/`ROLLBACK`/DDL dentro da rotina podem encerrar a transação; o
  rollback padrão não desfaz esses efeitos.

### 2.2 Breakpoints e passo a passo

- Breakpoints só por **linha**, no gutter do painel de debug — não no editor
  principal.
- Sem breakpoint condicional, hit count, logpoint, temporário, “break on
  exception” ou “break when variable changes”.
- Breakpoints não persistem ao fechar o painel.
- Não há **Pause** de uma rotina em execução; Stop cancela e restaura.
- O passo a passo só acontece **entre instruções** (checkpoints). Não dá para
  pausar no meio de um `UPDATE`/`SELECT` longo.
- Sem step back, “set next statement” ou “jump to line”.
- Sem step into forçado para rotina caixa-preta.

### 2.3 Variáveis e evaluation

- Watcher/watches/evaluate usam apenas o **frame atual**.
- Watches são de variáveis; **watch de expressão persistente** ainda não existe.
- Evaluate aceita **uma expressão**, sem `;`/comentários, no frame atual, com
  timeout de ~4 s.
- Sem edição de variáveis, “set value” ou Immediate Window com histórico.
- Valores são strings; sem expansão de JSON/objetos, hex/binário, BLOB ou
  decimais de alta precisão.
- O evaluator roda como o definer do `ohmy_dbg.checkpoint`
  (`SQL SECURITY DEFINER`) e pode chamar funções SQL; use só em testes.
- Variáveis de frames anteriores não são inspecionáveis.

### 2.4 Frames, pilha e resultados

- A pilha mostra os frames instrumentados, mas os locais de frames anteriores
  não são exibidos.
- Clicar na pilha troca o código exibido, mas o Evaluate continua no frame
  atual.
- Sem “step into on demand” para uma procedure ainda não instrumentada.
- Sem grid de result sets, warnings detalhados, SQLSTATE ou stack trace da
  rotina.
- `ROW_COUNT` aparece só nos eventos `after` de DML.

### 2.5 Cópia temporária do editor

Implementada: a aba ativa precisa conter um `CREATE PROCEDURE`; o app extrai o
CREATE, gera `__ohmy_dbg_<nome>_<sufixo>`, instrumenta/executa a cópia e a
remove no final. O original não é alterado.

Limitações:

- Só o **primeiro** `CREATE PROCEDURE` da aba é usado.
- `DROP PROCEDURE` e outros comandos antes do CREATE são ignorados.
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
- Não há confirmação de “a cópia é descartável”; o usuário precisa saber que
  está depurando o SQL atual, não a rotina salva.

### 2.6 Recuperação, concorrência e segurança

- A rotina é temporariamente alterada; exige servidor de testes e privilégios de
  `CREATE`/`DROP ROUTINE`, `KILL`, etc.
- A restauração é **incondicional**: não compara hash/DDL atual antes de
  sobrescrever. Alterações externas durante o debug podem ser perdidas.
- Não há lock entre **instâncias** do app; o lock é por processo.
- Queda do app deixa sessão/cópia órfã; a recuperação só ocorre quando o
  debugger é aberto/iniciado de novo.
- Fechar a aba de conexão durante o debug pode quebrar a restauração.
- Não há confirmação/guard de produção nem lista de hosts permitidos.
- Timeout de pausa de ~5 min; sem configuração.
- O evaluator pode executar subqueries/funções com os privilégios do definer.

### 2.7 Performance e armazenamento

- Cada checkpoint faz `INSERT` em `events`, `UPDATE` em `control` e `SET` das
  user variables.
- Loops longos geram muitos eventos e ficam lentos; a UI mostra só os últimos
  600, mas o banco cresce sem retenção.
- A pausa usa polling de `SLEEP(0.05)` — latência de até ~50 ms por comando.
- Sem limites/truncamento configuráveis de variáveis, eventos ou resultados.
- Tabelas em MyISAM; sem compactação/limpeza automática.

### 2.8 UI e experiência

- Painel **modal**, não dockável; sem integração com o gutter do editor
  principal.
- Sem abas Locals/Watch/Call Stack/Breakpoints/Output, busca no trace,
  exportação/cópia do trace ou duração dos eventos.
- Sem Debug Console/Immediate Window.
- Erros do engine em português mesmo no idioma inglês.
- Sem personalização de atalhos.
- Sem breakpoints no editor principal; o botão de debug só aparece na barra
  superior e depende de a aba ativa ter um `CREATE PROCEDURE`.

### 2.9 Compatibilidade e testes

- Validado basicamente em MariaDB local; MySQL 8 ainda não tem matriz de testes.
- Sem testes automatizados de parser/engine no CI; os testes de integração
  foram manuais.
- `DEFINER`, `SQL SECURITY`, `sql_mode` e collation podem mudar o comportamento
  entre ambientes.

## 3. Melhorias e ordem sugerida

### P0 — maturidade básica (maior impacto)

- [x] Cópia temporária a partir do editor, sem alterar a rotina original.
- [ ] **Gutter de breakpoints no editor principal**, com linha atual e “run to
  cursor” no código-fonte; persistir breakpoints por rotina.
- [ ] **Breakpoints avançados**: condição, hit count, logpoint, temporário,
  enable/disable, break on exception/`SIGNAL`.
- [ ] **Locals por frame**: guardar o último snapshot por frame, selecionar a
  pilha e avaliar no frame escolhido.
- [ ] **Result sets e warnings**: capturar os resultados do `CALL`, `SHOW
  WARNINGS`, SQLSTATE e a última instrução.
- [ ] **Restauração segura**: comparar hash/DDL antes de restaurar, oferecer
  “Restore routine” manual e um painel de sessões órfãs.
- [ ] **Encerramento gracioso**: no `before-quit`, parar sessões, restaurar e só
  então fechar.
- [ ] **Limites e retenção**: truncar variáveis, limitar eventos, limpar
  sessões/eventos antigos, timeout configurável.
- [ ] **Baixa latência**: trocar o polling por `GET_LOCK`/`RELEASE_LOCK` (ou
  outro wake-up), mantendo `SLEEP` como fallback.
- [ ] **Otimizar**: só espelhar variáveis em user variables quando
  watch/eval estiverem habilitados; batching de eventos.
- [ ] **Testes**: fixtures de parser, integração MariaDB/MySQL em CI, E2E do
  painel e da cópia temporária.

### P1 — cara de debugger maduro

- [ ] Step into sob demanda em CALL caixa-preta (instrumentar o callee no
  momento do F7).
- [ ] Pause real de rotina em execução (marcar “pausar no próximo checkpoint”;
  para statement longo, KILL QUERY com aviso).
- [ ] Editar variáveis e Immediate Window com histórico; watches de expressão
  persistentes.
- [ ] Functions, triggers e events (`trace_fn`, `NEW`/`OLD`, disparo controlado
  de DML/evento).
- [ ] Breakpoints de dados (parar quando uma variável mudar).
- [ ] Painel dockável com abas Locals/Watch/Stack/Breakpoints/Output, busca e
  filtro no trace, copiar/exportar.
- [ ] Atalhos configuráveis e modo “VS-like” opcional (F5/F10/F11/Shift+F11).
- [ ] Lock entre instâncias e guard de produção (host allowlist/confirmação).
- [ ] Registrar/restaurar `sql_mode`, charset/collation e `DEFINER`; avisar
  sobre `COMMIT`/DDL.
- [ ] Confirmação/indicação mais forte de que a cópia temporária é descartável.

### P2 — avançado

- [ ] Time travel/replay da timeline e step back aproximado.
- [ ] Coverage/profiling: hit counts, tempo por instrução, linhas não
  executadas.
- [ ] Edit and continue: no MySQL/MariaDB não existe nativamente; o máximo é
  recompilar e reiniciar de um checkpoint, perdendo o estado.
- [ ] Múltiplas sessões em um dashboard, debug remoto via SSH, “Just My Code” e
  lista de rotinas caixa-preta.
- [ ] Debug Console completo, avaliação de múltiplas instruções somente leitura,
  inspeção de JSON/BLOB.
- [ ] Source maps do código instrumentado para o original e valores inline no
  gutter.
- [ ] Result sets em grids com exportação e comparação.

## 4. Limites fundamentais

- Não existe API nativa de debug no MySQL/MariaDB; instrumentação é o caminho —
  e ela **altera temporariamente** a rotina (ou uma cópia).
- Não dá para pausar **dentro** de uma única instrução SQL; os checkpoints são
  entre instruções.
- Editar e continuar de verdade não é viável para rotinas compiladas; dá para
  editar variáveis ou recompilar/reiniciar.
- Step back confiável é difícil por causa de efeitos colaterais; replay de
  timeline é o que é realista.
- `DEFINER`, transações, `COMMIT`/DDL e privilégios são realidades do servidor,
  não do app.

## 5. Próximo sprint sugerido

1. Gutter de breakpoints no editor principal + persistência + condição/hit
   count/logpoint.
2. Locals por frame + Evaluate no frame selecionado.
3. Result sets/warnings e grid de saída.
4. Restauração com hash + “Restore routine” manual + encerramento gracioso.
5. Retenção/limites + `GET_LOCK` para baixa latência.
6. Testes automatizados do parser/engine e da cópia temporária.

Cada item pode entrar de forma incremental, mantendo a cópia temporária como
caminho seguro para experimentar sem tocar na rotina original.
