# Trace de rotinas MySQL/MariaDB — especificação e histórico do POC

**Estado:** implementado e em manutenção. Engine **v18**
(`ENGINE_VERSION` em `src/main/db/debug-sql.ts`), janela separada de debug
(`DialogoDebug`), testes unitários + integração real + E2E.
**Última revisão deste documento:** 2026-12-13.

Este arquivo nasceu como POC (prova de conceito) em 2026-12-09 e hoje é a
**especificação técnica do engine de trace**. O código em
`src/main/db/debug-sql.ts` (SQL do engine), `src/main/db/debug.ts` (camada
Node) e `src/shared/instrumentador-procedure.ts` (instrumentador) é a fonte da
verdade; quando houver divergência, vale o código. Os documentos
`debugger-ui.md` (janela/editor), `debugger-limites-e-melhorias.md` (limites e
roadmap) e `debugger-pendencias.md` (pendências) complementam este texto.

## 1. Objetivo e premissas

Depurar stored procedures **no servidor**, com fidelidade total de execução: a
rotina real roda no MySQL/MariaDB e o app apenas registra e controla o estado.

Premissas:

- o uso é de **desenvolvimento** (dump do cliente restaurado num servidor de
  testes nosso), nunca na base do cliente em produção;
- é aceitável criar um schema de debug e instrumentar temporariamente a rotina;
- a definição original é **sempre restaurada** ao final, inclusive após queda
  do app;
- a instrumentação é uma **cópia**: o editor e a árvore continuam apontando
  para a rotina original (quando o debug parte do editor, o app cria uma cópia
  `__ohmy_dbg_<nome>_<sufixo>` e a dropa no fim).

Alternativa descartada: transpilar a rotina para outra linguagem e depurar
nela — perderia `DEFINER`, handlers, cursores, triggers, collations e
`sql_mode`.

## 2. O que o engine faz (visão de 30 segundos)

1. Lê o `SHOW CREATE` da rotina.
2. O **instrumentador** reescreve o corpo inserindo chamadas ao engine antes e
   depois de cada instrução, com ID do ponto, linha original e o snapshot das
   variáveis visíveis (`nome=HEX;nome2=HEX;…`, sem JSON para caber no 5.1).
3. O app instala a versão instrumentada numa **conexão dedicada**, define
   `@ohmy_dbg_session`/`@ohmy_dbg_frame` e dispara o `CALL`.
4. O `checkpoint` (chamado antes de cada instrução) grava o evento, avalia
   breakpoints/condições, compara breakpoints de dados e, se for o caso,
   **pausa** num laço que lê o `control` até receber uma ação (step, continue,
   stop…).
5. A UI (janela separada) lê `control`/`events`/`frames` a cada 150 ms e manda
   comandos para `control`.
6. Ao terminar, a rotina original volta e a cópia/engine ficam limpos.

## 3. Escopo atual

**Suportado**

- `BEGIN…END` (inclusive aninhado e rotulado), `IF/ELSEIF/ELSE`, `CASE`
  (simples e pesquisado), `WHILE`, `REPEAT`, `LOOP`, `LEAVE`, `ITERATE`.
- `DECLARE` de variáveis (inclusive várias por linha, com precisão
  `DECIMAL(12, 2)`, `NATIONAL/CHARACTER/LONG/SERIAL`), `DECLARE CURSOR`,
  `DECLARE CONDITION` e handlers (`CONTINUE`/`EXIT` em uma linha ou
  `BEGIN…END`; o corpo do handler não é instrumentado).
- `SET`, `SELECT … INTO`, DML (`INSERT/UPDATE/DELETE/REPLACE`), `CALL`,
  `OPEN/FETCH/CLOSE`, `SIGNAL/RESIGNAL`, `GET DIAGNOSTICS`, `RETURN`.
- `CALL` de outra procedure: instrumentada sob demanda no **F7** (frame
  próprio) ou tratada como caixa-preta.
- Breakpoints por linha com condição, hit count, logpoint, ativar/desativar e
  temporário; breakpoint de dados (pausa quando o valor de uma variável muda).
- Passo a passo (F7/F8/Shift+F8), continuar, "até o cursor" e replay.
- Avaliação de expressões no frame pausado e **edição de variável**.
- Functions/triggers via **Debug as procedure** (conversão), e modo trace
  quando disparados de verdade. Events executam como procedure temporária.
- Cobertura por instrução (hits/tempo aproximado), result sets e avisos do
  `CALL` publicados durante a pausa.

**Caixa-preta (checkpoints ao redor, sem instrumentar o conteúdo)**

SQL dinâmico (`PREPARE/EXECUTE/DEALLOCATE`), DDL e administrativos
(`CREATE/DROP/ALTER/TRUNCATE/RENAME/KILL`), transações
(`START TRANSACTION/COMMIT/ROLLBACK/SAVEPOINT/RELEASE`).

**Fora do escopo**

- Rodar em base de cliente/produção (há guarda de confirmação para hosts
  remotos e conexões marcadas como produção).
- Fidelidade absoluta em todo `sql_mode`/collation exótico.
- Recursão com profundidade ilimitada (há `MAX_MODULOS = 24` para módulos
  distintos; recursão é cercada por frame, sem limite de profundidade).

Constructo desconhecido no corpo **aborta com mensagem clara** — nunca instala
uma rotina parcialmente instrumentada.

## 4. Arquitetura

```text
┌────────────────────────────── Electron ─────────────────────────────────┐
│ main/db/debug.ts        sessões interativas, conexão dedicada, restore   │
│ shared/instrumentador   parser + instrumentador (SQL puro, testável)     │
│ main/db/debug-sql.ts    DDL do schema + procedures do engine             │
│ renderer/DialogoDebug   janela separada: código, Locals, timeline, etc.  │
└───────────────┬─────────────────────────────────────────────────────────┘
                │ mysql2 (conexão de debug + pool de metadados)
      MySQL/MariaDB de testes
      ├── schema ohmy_dbg (tabelas + procedures)
      └── rotina temporariamente instrumentada
```

Dois planos distintos:

- **plano de controle** (Node): abre/fecha conexão, instala, restaura, resolve
  conflito de hash, limpa órfãs, aplica `sql_mode`/charset da rotina, suprime
  binlog da sessão, adquire `GET_LOCK`.
- **plano de execução** (SQL engine rodando dentro da conexão do `CALL`):
  grava eventos, avalia condições, segura a execução na pausa, aplica edição
  de variável e aborta quando pedido.

## 5. Schema `ohmy_dbg`

Tabelas **MyISAM** (e Aria no MariaDB): o estado precisa sobreviver ao
`ROLLBACK` da rotina. `RETENCAO_DIAS = 7` limpa eventos/sessões antigos a cada
`garantirAmbiente`.

| Tabela | Papel | Colunas principais |
|---|---|---|
| `sessions` | uma linha por sessão | `id`, `conexao_id`, `profile_id`, `thread_id`, `process_id`, `schema_name`, `routine_name`, `routine_type`, `app_version`, `server_info`, `status`, `started_at`, `finished_at`, `error_text` |
| `routines` | DDL original e instrumentado (backup/restore) | `id`, `session_id`, `schema_name`, `routine_name`, `original_ddl`, `original_hash`, `instrumented_ddl`, `instrumented_hash`, `temporary` |
| `frames` | pilha de chamadas | `id`, `session_id`, `parent_id`, `module_name`, `depth` |
| `events` | timeline | `id`, `session_id`, `frame_id`, `event` (`enter`/`before`/`after`/`exit`/`call`/`error`/`exception`), `module_name`, `stmt_id`, `line_no`, `row_count`, `variables_json`, `message`, `err_no`, `sql_state`, `occurred_at` |
| `control` | estado/ações da pausa | `action`, `status`, `current_*`, `start_depth`, `cursor_*`, `cursor_occurrence`, `cursor_seen`, `sleep_ms`, `pause_timeout_ms`, `event_count`, `max_events`, `eval_*`, `edit_*`, `abort_reason`, `updated_at` |
| `breakpoints` | por módulo+linha (PK) | `condicao`, `ignorar_ate`, `log_message`, `enabled`, `temporary`, `hits` |
| `data_breakpoints` | variável observada (PK) | `var_name`, `enabled`, `ultimo_valor` (HEX), `hits` |
| `meta` | versão do engine | `chave`, `valor` |

Versão do engine fica em `meta.engine`. Mudou a procedure do engine? Suba
`ENGINE_VERSION` — com sessão ativa o app recusa atualizar e pede para encerrar
o debug antes.

## 6. Procedures do engine

### 6.1 `trace` (9 argumentos) — eventos

```
trace(p_event, p_module, p_stmt, p_line, p_row_count,
      p_vars, p_message, p_err_no, p_sql_state)
```

- Delega para `buffer_evento` e, no `exit` do frame raiz (depth 0), chama
  `flush_events()`.
- `enter`/`exit` marcam entrada/saída de módulo; `after` carrega
  `ROW_COUNT()` para DML.

### 6.2 `buffer_evento` (9) e `flush_events` — batching (v16)

Motivo: cada evento custava INSERT + UPDATE de contagem. Agora os eventos são
acumulados como texto em variáveis de sessão da conexão do executor
(`@ohmy_dbg_buffer_sql`, `@ohmy_dbg_buffer_n`) e despejados num **único
INSERT** montado com `PREPARE`.

- Textos livres (módulo/mensagem) entram como `X'hex'`, sem depender de
  escaping nem de `sql_mode`.
- `occurred_at` é fotografado na coleta, não no flush.
- **Pontos de flush**: pausa (a UI lê a tabela), logpoint (flush + patch da
  mensagem), saída do frame raiz, lote > ~60 KB, e o `finally` da camada Node.
- `@ohmy_dbg_buffer_on = 0` (functions/triggers em trace) volta ao **INSERT
  imediato** — `checkpoint_fn` não pode executar SQL dinâmico.
- `event_count` do `control` é somado por lote no flush; o teto
  (`max_events`, padrão 100 000) limita eventos por sessão.

### 6.3 `checkpoint` (5 argumentos) — passo a passo

```
checkpoint(p_event, p_module, p_stmt, p_line, p_vars)
```

Para `before`, em uma passada:

1. registra o evento (buffer) e atualiza `current_*`/`current_frame`;
2. lê `action`, `cursor_*`, `start_depth` e o `depth` do frame;
3. decide pausar:
   - `step`/`step_in` → sempre;
   - `step_over` → `depth <= start_depth` (não entra no callee);
   - `step_out` → `depth < start_depth` (volta ao chamador);
   - `run_cursor` → mesma instrução (`p_stmt = cursor_stmt`) com contagem de
     ocorrências (`cursor_occurrence`/`cursor_seen`, v17) ou qualquer instrução
     posterior no módulo (`p_stmt > cursor_stmt`);
   - `continue` → avalia breakpoints: `enabled`, logpoint (grava mensagem e não
     pausa), `ignorar_ate` (hit count), condição SQL (via `PREPARE`, com
     `mirror_vars` antes) e `temporary` (remove depois da pausa);
4. breakpoints de dados: compara o snapshot serializado (HEX) com
   `ultimo_valor`; a primeira observação semeia, mudanças pausam e gravam
   `data breakpoint: <var>`;
5. `@ohmy_dbg_exception = 1` (handler de exceção do instrumentador) pausa uma
   vez;
6. se pausar: `status='paused'`, `start_depth=depth`, espelha variáveis e entra
   no laço de pausa.

Laço de pausa (a cada `sleep_ms`, padrão 20 ms):

- processa `eval_id` novo (`SELECT <expr> INTO @ohmy_dbg_eval_result` via
  `PREPARE`) e grava `eval_status/result/error`;
- processa `edit_id` novo (mesma mecânica); o valor final fica em
  `@ohmy_dbg_edit_result` e o instrumentador aplica no local (`EDIT` do código);
- `stop` → `abortar('Debug stopped')`;
- `pause_timeout_ms` (padrão 300 s, tempo de parede) → `cancelled` +
  `abortar('Debug timeout')`;
- qualquer outra ação encerra o laço e a execução segue.

### 6.4 `checkpoint_fn` (5) — modo trace

Mesma assinatura, mas gerada por `criarCheckpoint(detalhado, simples=true)`,
que **recorta** do template: condição, avaliação de expressões, breakpoints de
dados, pausa e batching. Usado por functions e triggers disparados de verdade
(o statement externo mantém locks e proíbe SQL dinâmico). Registra
eventos/hits/logpoints, **não pausa** e responde a avaliação com erro explícito.
Há teste estático garantindo que esse DDL não contém `PREPARE`/`EXECUTE`/
`buffer_evento`.

### 6.5 `mirror_vars` (1), `enter_frame` (3), `leave_frame`, `abortar` (1)

- `mirror_vars(p_vars)`: espelha `nome=HEX` em `@ohmy_dbg_v_<nome>` — só quando
  vai avaliar condição/expressão ou pausar (em free-run não há custo por
  variável).
- `enter_frame(modulo, linha, vars)`: cria frame filho (depth+1) e emite evento
  `call`.
- `leave_frame()`: volta `@ohmy_dbg_frame` ao pai.
- `abortar(motivo)`: grava `abort_reason` e força erro (no 5.1 usa SELECT em
  tabela inexistente, porque não há `SIGNAL`).

## 7. Instrumentador (`shared/instrumentador-procedure.ts`)

- Tokeniza o DDL e gera a versão instrumentada, com `CALL checkpoint(...)`
  antes de cada instrução, `CALL trace('after', …)` depois (com `ROW_COUNT()`
  para DML) e `enter`/`exit` por módulo.
- `DECLARE` fica no topo; o modo `valoresIniciais` (usado pelo replay) injeta
  `SET <var> = '<valor>'` logo após o `DECLARE` correspondente.
- `capturarExcecoes` (MySQL 5.6+) envolve cada instrução em `EXIT HANDLER FOR
  SQLEXCEPTION` que registra `err_no`/`sql_state`/mensagem, pausa se
  `@ohmy_dbg_parar_excecao = 1` e reemite com `RESIGNAL`.
- `<CALL>` de módulo instrumentado vira `enter_frame` + `CALL` + `leave_frame`,
  com handler que desempilha se a exceção atravessar.
- `IF`/`WHILE`/`REPEAT`/`LOOP`/`CASE`, labels, `LEAVE`/`ITERATE`, cursores e
  handlers são aceitos; o corpo do handler não é instrumentado.
- Conversões: `funcaoComoProcedimento` (RETURN → parâmetro `OUT`
  `PARAMETRO_RETORNO_FUNCAO`; cada `RETURN` vira `SET …; LEAVE …`),
  `triggerComoProcedimento` (`NEW.col`/`OLD.col` → parâmetros `IN` tipados pela
  tabela) e `eventoComoProcedimento` (corpo como procedure, linhas preservadas).
- O DDL gerado é detectado por `ddlPareceInstrumentada`, o que impede
  instrumentar duas vezes (erro 1318 clássico de aridade).

## 8. Camada Node (`main/db/debug.ts`)

- **Sessão interativa**: `conexaoDaAba(perfilId, 'debug-*')` (conexão própria,
  não a sessão principal), `SET @ohmy_dbg_session/frame/parar_excecao` e as
  variáveis de buffer; `GET_LOCK` por `banco.rotina` bloqueia segunda
  instância; `sql_log_bin` é desligado só na sessão de debug.
- **Ambiente**: `garantirAmbiente` cria schema/tabelas/procedures, migra
  colunas antigas e limpa sessões órfãs antes do DDL (evita metadata lock).
  Para rotinas com DDL ≥ 4 KB o `max_allowed_packet` global é elevado e
  restaurado depois.
- **Planos**: a raiz e os `CALL` conhecidos entram em `routines` com hash;
  `aplicarPlano` instala; no fim `restaurarPlanos` recria o original. Se o hash
  mudou (alguém alterou a rotina no meio), a UI abre o diálogo de conflito.
- **Execução**: `CALL` roda em conexão dedicada; result sets vêm pelo protocolo
  do mysql2 (`coletarResultados`) e são publicados durante a pausa; `ROLLBACK`
  por padrão (a menos que o usuário peça para manter as alterações).
- **F7 sob demanda**: se o `CALL` atual não está instrumentado e não casa com a
  lista de black box, o main lê o `SHOW CREATE` do callee, instrumenta numa
  conexão auxiliar com `frameProprio` e entrega os pontos novos em
  `EstadoDebug.modulosNovos`.
- **Polling**: `estadoTrace` roda 5 leituras em paralelo no pool de metadados e
  a UI consulta a cada 150 ms com guarda de igualdade (`estadoDebugIgual`), para
  não re-renderizar sem mudança.
- **Restore garantido**: `finally` restaura rotinas, remove a linha de
  `sessions` e fecha a conexão. `encerrarTodasSessoesDebug` roda no quit.

## 9. Janela de debug (UI)

Janela própria maximizada, com o código no centro e painéis à direita
(Locals, Breaks, Watch, Stack, Trace, Coverage) — em telas largas vira layout
em colunas com timeline lateral redimensionável. Recursos principais:

- gutter com breakpoints e **seta amarela** na linha pausada; valores inline;
- `Locals` com inspeção/edição de valor e data breakpoint por variável;
- `Immediate Window` (avaliação de expressões no frame pausado, várias por
  envio, parando no primeiro erro) com console;
- `Timeline` com filtro, snapshot histórico e **Rewind** (replay);
- `Coverage` por instrução, `Output` com result sets e avisos;
- `Edit code` (pausado) para ajustar o fonte e reiniciar do início com os
  valores atuais dos parâmetros;
- barra de controles (restart/stop/play/steps/até o cursor/mudo/monitor) num
  card no rodapé do painel de código.

Detalhes de layout e atalhos em `docs/debugger-ui.md` e no guia publicado
(`docs/ajuda/debugger.md`).

## 10. Replay (v17)

Com um evento selecionado no modo histórico, o Rewind:

1. encerra a sessão atual;
2. reabre com `valoresIniciais` = snapshot do evento (locais) e parâmetros do
   momento;
3. manda `run_cursor` com a **ocorrência** da instrução (contagem de eventos
   `before` do mesmo módulo/instrução até aquele id);
4. pausa na N-ésima execução daquela instrução.

Limite honesto: efeitos não determinísticos (`NOW()`, `RAND()`, escritas de
outra conexão) podem divergir. O diálogo avisa isso antes de rodar.

## 11. Compatibilidade

- **MySQL 5.1+**: sem `SIGNAL`, sem `GET DIAGNOSTICS`, sem `JSON_OBJECT` —
  variáveis vão em `nome=HEX;…`, aborto por tabela inexistente e mensagem de
  erro genérica.
- **MySQL 5.6+/MariaDB 10+**: `GET DIAGNOSTICS` (mensagem real), handlers de
  exceção e break on exception.
- `json` só aparece no designer em 5.7+/MariaDB 10.2+.
- Matriz de CI: MySQL 8, 5.7, 5.5 e MariaDB 11 rodam a suíte de integração do
  engine; unitários cobrem parser/instrumentador e o E2E (`xvfb`) cobre a
  janela.

## 12. Limites e riscos conhecidos

- Functions e triggers **disparados de verdade** mantêm locks MyISAM do
  statement externo e não aceitam SQL dinâmico: ficam em modo trace (sem
  pausa). Depuração passo a passo exige **Debug as procedure**.
- `checkpoint_fn` não pausa por design; Break on exception nesses casos só
  registra.
- DDL, `TRUNCATE` e `COMMIT` dentro da rotina não são desfeitos pelo rollback
  do debug.
- SQL dinâmico é caixa-preta: o SQL gerado não é instrumentado.
- Recursão ilimitada pode gerar muitos módulos (limite de 24 módulos distintos).
- `max_allowed_packet` alto exige `SUPER`; sem isso, o erro real é exibido.
- Só uma sessão por rotina (lock) e uma janela de debug por vez no app.

## 13. Testes

- **Unitários**: `tests/instrumentador.test.ts` (constructos, aridade,
  conversões, `valoresIniciais`), `tests/engine-compat.test.ts` (sintaxe 5.1,
  ausência de SQL dinâmico no `checkpoint_fn`), `tests/breakpoints.test.ts`,
  `tests/logpoint.test.ts`, `tests/variaveis.test.ts` etc.
- **Integração do engine** (`npm run test:debug-engine`, servidor descartável):
  pausa/passos, step over/out por profundidade, breakpoints (condição/hit/
  log/temporário/desativado), `run_cursor` por ocorrência, data breakpoints,
  edição de variável, exceção de runtime e `SIGNAL`, cursores, batching
  (flush/pausa/teto), PREPARE como caixa-preta, function→procedure e event.
- **E2E de UI** (`npm run test:debug-ui`, xvfb): abre a janela, pausa, valida
  travas, timeline, replay, inspetor, black box, watch e encerramento.

## 14. Histórico do POC (resumo)

- **2026-12-09** — POC: schema `ohmy_dbg`, `trace` + `checkpoint` por polling,
  instrumentador para procedures com parâmetros, `BEGIN…END`, `IF`,
  `WHILE/REPEAT/LOOP`, DML e `CALL`; passos e breakpoints por linha.
- **2026-12-10** — modo interativo: controle por `control`, edição de
  variáveis, result sets incrementais, restauração verificada, `GET_LOCK`,
  E2E inicial.
- **2026-12-11** — cursores/handlers/conditions, break on exception, functions
  e triggers como procedure (parâmetros `NEW`/`OLD`), events, step into sob
  demanda, Immediate Window, `errno`/`SQLSTATE`, watch pelo Locals.
- **2026-12-12** — auditoria (frame em exceção, vazamento de temporárias,
  DECLARE exóticos, divergência editor/servidor), supressão de binlog, guarda
  de produção, decomposição da janela, **v15** colunas de edição e abort,
  **v16** batching de eventos, **v17** `run_cursor` por ocorrência + replay e
  Edit code & restart.
- **2026-12-13** — documentação consolidada; guia público publicado em
  `docs/ajuda/debugger.md`. **v18**: engine tolerante a schema/tabelas
  removidos (DML do engine degrada em silêncio, a pausa aborta com mensagem em
  vez de esperar o timeout, o poll tenta recriar o ambiente uma vez e encerra
  com restore se não conseguir).
