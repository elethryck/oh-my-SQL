# POC — Trace de rotinas MySQL/MariaDB

**Atualização (11/12/2026):** cursores (`DECLARE CURSOR`/`OPEN`/`FETCH`/`CLOSE`),
`DECLARE CONDITION`, handlers simples ou `BEGIN...END`, break on exception de
runtime, functions/triggers em modo trace ou convertidos em procedure temporária,
events como procedure temporária, step into sob demanda, edição de variáveis,
Immediate Window, watch pelo painel Locals, result sets incrementais e
`errno`/`SQLSTATE` nos erros foram implementados depois deste POC. As seções
marcadas como "fase futura", "próximos passos" ou "fora do escopo" ficam como
**registro histórico**; o estado atual está em
`docs/debugger-limites-e-melhorias.md`. O texto abaixo preserva o histórico do
POC.

> **Nota (12/12):** schema, assinaturas e números de polling das seções
> normativas abaixo são do desenho original de 11/12 — o engine atual é a
> v17 (`trace` com 9 argumentos, `mirror_vars`, colunas `err_no`/`sql_state`/
> `edit_*`/`abort_reason` e a tabela `data_breakpoints`, batching de eventos
> `buffer_evento`/`flush_events` da v16 e `run_cursor` por ocorrência da v17
> para o replay), poll da UI a cada
> 150 ms e `sleep_ms` de 20 ms no checkpoint. Vale o código em
> `debug-sql.ts`/`debug.ts` e os docs `debugger-ui.md`/`debugger-limites-e-melhorias.md`.

**Status:** fases 1–5 implementadas para o subconjunto — motor de trace,
instrumentador automático (parâmetros, controle de fluxo e chamadas aninhadas),
breakpoints no editor/painel (condição, hit count, logpoint), passo a passo,
watches, avaliação de expressões, locais por frame, result sets/warnings, cópia
temporária pelo editor, restauração verificada/manual e encerramento gracioso.
GET_LOCK, result sets incrementais e testes E2E também estão cobertos.
Functions e triggers podem ser convertidos em procedure temporária para
depuração passo a passo; no trigger, cada `NEW.col`/`OLD.col` usado no corpo
vira parâmetro. Sem a conversão, o disparo real fica em modo trace (sem pausa).
Events executam o corpo como procedure temporária. SQL dinâmico é executado
como caixa-preta. Limites e roadmap em
`docs/debugger-limites-e-melhorias.md`.
**Data:** 2026-12-09 (motor inicial em 2026-12-10; modo interativo em
2026-12-10).
**Objetivo:** depurar stored procedures no servidor de testes com trace,
breakpoints e passo a passo (F7/F8/F9/F10), restaurando sempre a rotina
original.

## 1. Contexto e decisão

O caso de uso é **desenvolvimento**, nunca a base do cliente. O fluxo é:

1. dump do cliente;
2. restore em um servidor de testes controlado por nós;
3. traçar/depurar a rotina nesse servidor;
4. ajustar a rotina no app;
5. recompilar/restaurar o dump se necessário.

Isso torna aceitável criar um schema de debug, conceder privilégios e
instrumentar temporariamente as rotinas. A alternativa de transpilar a rotina
para JavaScript/Node foi descartada como aposta principal: o debugger seria
pronto, mas a fidelidade de execução e a reimplementação de handlers, cursores,
`DEFINER`, triggers e funções em SQL continuariam sendo um projeto de pesquisa.

A referência conceitual é o debug engine do dbForge (schema `cr_debug` + trace
calls inseridos na rotina). **Não vamos copiar código nem depender do produto**;
a ideia é a mesma: a rotina real roda no servidor e o trace registra o estado.

## 2. Escopo do POC

### Dentro do escopo

- Stored **procedures** com parâmetros `IN`, `OUT` e `INOUT`.
- `BEGIN ... END` com blocos aninhados.
- `DECLARE` de variáveis (sem handlers nem cursores).
- `SET`, `SELECT ... INTO`, DML (`INSERT`, `UPDATE`, `DELETE`, `REPLACE`).
- `IF / ELSEIF / ELSE`, `CASE` simples.
- `WHILE`, `REPEAT`, `LOOP`, `LEAVE`, `ITERATE` e labels.
- `CALL` de outra procedure: quando ela também está no subconjunto, é
  instrumentada e vira um frame (step in/out); caso contrário, roda como
  caixa-preta.
- `SIGNAL`/erro para registrar a última instrução e a falha.
- Breakpoints por linha e passo a passo interativo (`F7` step in, `F8` step over,
  `Shift+F8` step out, `F9` continuar até o breakpoint, `F10` executar até o
  cursor).
- Watch ao vivo das variáveis do frame atual, watches fixados, avaliação de
  expressões no frame pausado e pilha de chamadas.
- Leitura do trace em tempo real.
- Restauração automática da rotina original e recuperação após queda do app.

### Fora do escopo (por agora)

- Suporte interativo a functions/triggers (apenas modo trace na época; depois
  implementado via conversão para procedure temporária).
- SQL dinâmico (`PREPARE`/`EXECUTE`).
- Edição de variáveis, watches de expressões persistentes e exibição dos result
  sets da rotina.
- Breakpoints condicionais e no editor principal.
- Instrumentar recursão de forma ilimitada (a recursão é apenas cercada por um
  frame; não há limite de profundidade).
- Rodar em base de cliente ou produção.
- Garantia de fidelidade absoluta em todos os `sql_mode`, collations e versões.

Se o parser encontrar um constructo fora do escopo, o trace deve **abortar com
mensagem clara**, sem instalar uma rotina parcialmente instrumentada.

## 3. Arquitetura

```text
┌────────────────────────────── App Electron ──────────────────────────────┐
│ Rotina original (SHOW CREATE) → parser → instrumentador → DDL instrumentado │
│                          │                                                │
│                          ├── instala/restaura no MySQL de testes          │
│                          ├── abre conexão de debug (CALL)                 │
│                          ├── abre conexão leitora (trace)                 │
│                          └── UI: timeline, variáveis, resultados, stop    │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │
                     MySQL/MariaDB de testes
                     ├── schema ohmy_dbg (tabelas + procedure trace)
                     └── rotina temporariamente instrumentada
```

Componentes:

1. **Capture/parser**: lê `SHOW CREATE PROCEDURE`, tokeniza e monta a árvore de
   blocos/instruções do subconjunto suportado.
2. **Instrumentador**: gera a rotina com `CALL ohmy_dbg.trace(...)` antes/depois
   das instruções; passa IDs de instrução, linha original, `ROW_COUNT()` e um
   JSON com parâmetros/variáveis.
3. **Runner**: instala a rotina instrumentada, abre uma conexão dedicada, define
   `@ohmy_dbg_session`/`@ohmy_dbg_frame`, executa o `CALL` e coleta resultados.
4. **Leitor de trace**: uma segunda conexão consulta `ohmy_dbg.events` e envia
   os eventos ao renderer (polling curto ou leitura ao final).
5. **UI**: painel de trace, linha atual, variáveis, erros, resultados e botão de
   parar.
6. **Restaurador**: devolve a rotina original em `finally` e mantém um mecanismo
   de recuperação se o app cair durante o debug.

## 4. Schema de debug (`ohmy_dbg`)

Nome configurável; sugestão `ohmy_dbg`. As tabelas de trace usam **MyISAM**
(MySQL) ou **Aria** (MariaDB) para o estado sobreviver a `ROLLBACK` da rotina.
Se o servidor não permitir, o POC deve avisar e oferecer uma alternativa.

```sql
CREATE DATABASE IF NOT EXISTS ohmy_dbg;

CREATE TABLE IF NOT EXISTS ohmy_dbg.sessions (
  id           CHAR(36)     NOT NULL PRIMARY KEY,
  conexao_id   VARCHAR(64)  NULL,
  schema_name  VARCHAR(64)  NOT NULL,
  routine_name VARCHAR(64)  NOT NULL,
  routine_type VARCHAR(16)  NOT NULL DEFAULT 'PROCEDURE',
  app_version  VARCHAR(32)  NULL,
  server_info  VARCHAR(255) NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'running', -- running|done|error|cancelled
  started_at   DATETIME  NOT NULL,
  finished_at  DATETIME  NULL,
  error_text   TEXT         NULL
) ENGINE=MyISAM;

CREATE TABLE IF NOT EXISTS ohmy_dbg.routines (
  id             CHAR(36)     NOT NULL PRIMARY KEY,
  session_id     CHAR(36)     NOT NULL,
  schema_name    VARCHAR(64)  NOT NULL,
  routine_name   VARCHAR(64)  NOT NULL,
  original_ddl   LONGTEXT     NOT NULL,
  original_hash  CHAR(64)     NOT NULL,
  instrumented_ddl LONGTEXT   NULL,
  instrumented_hash CHAR(64)  NULL,
  created_at     DATETIME  NOT NULL
) ENGINE=MyISAM;

CREATE TABLE IF NOT EXISTS ohmy_dbg.frames (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  session_id  CHAR(36)     NOT NULL,
  parent_id   CHAR(36)     NULL,
  module_name VARCHAR(128) NOT NULL,
  depth       INT          NOT NULL DEFAULT 0,
  created_at  DATETIME  NOT NULL
) ENGINE=MyISAM;

CREATE TABLE IF NOT EXISTS ohmy_dbg.events (
  id            BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id    CHAR(36)     NOT NULL,
  frame_id      CHAR(36)     NULL,
  event         VARCHAR(16)  NOT NULL, -- enter|before|after|exit|call|error
  module_name   VARCHAR(128) NOT NULL,
  stmt_id       INT          NULL,
  line_no       INT          NULL,
  row_count     BIGINT       NULL,
  variables_json LONGTEXT    NULL,
  message       TEXT         NULL,
  occurred_at   DATETIME  NOT NULL
) ENGINE=MyISAM;

CREATE INDEX idx_events_session ON ohmy_dbg.events (session_id, id);
CREATE INDEX idx_sessions_status ON ohmy_dbg.sessions (status, started_at);
```

Procedures do engine:

```sql
DROP PROCEDURE IF EXISTS ohmy_dbg.trace;

CREATE PROCEDURE ohmy_dbg.trace(
  IN p_event       VARCHAR(16),
  IN p_module      VARCHAR(128),
  IN p_stmt        INT,
  IN p_line        INT,
  IN p_row_count   BIGINT,
  IN p_vars        LONGTEXT,
  IN p_message     TEXT
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_session CHAR(36) DEFAULT NULL;

  SET v_session = @ohmy_dbg_session;

  IF v_session IS NOT NULL THEN
    INSERT INTO ohmy_dbg.events
      (session_id, frame_id, event, module_name, stmt_id, line_no,
       row_count, variables_json, message, occurred_at)
    VALUES
      (v_session, @ohmy_dbg_frame, p_event, p_module, p_stmt, p_line,
       p_row_count, p_vars, p_message, NOW());
  END IF;
END;
```

Notas:

- `@ohmy_dbg_session` e `@ohmy_dbg_frame` são **variáveis de sessão** definidas na
  conexão que executa o `CALL`. A rotina instrumentada as enxerga.
- Sem `@ohmy_dbg_session`, o trace não grava nada. Isso protege uma rotina que
  ficou instrumentada por algum motivo.
- O trace procedure é `SQL SECURITY DEFINER`, criado pelo dono do `ohmy_dbg`.
  O usuário/definer da rotina precisa de `EXECUTE` no procedure de trace.
- Para functions (fase futura), `CALL` não é permitido dentro de function; será
  necessário um `trace_fn(...)` que retorna um valor e grava a tabela.

### Engine interativo (implementado)

Além de `trace`, o app cria:

```sql
CREATE TABLE ohmy_dbg.control (
  session_id     CHAR(36)     NOT NULL PRIMARY KEY,
  action         VARCHAR(16)  NOT NULL DEFAULT 'run',
  cursor_stmt    INT          NULL,
  cursor_line    INT          NULL,
  cursor_module  VARCHAR(128) NULL,
  breakpoints    TEXT         NULL, -- CSV: modulo:linha
  status         VARCHAR(16)  NOT NULL DEFAULT 'running',
  current_stmt   INT          NULL,
  current_line   INT          NULL,
  current_module VARCHAR(128) NULL,
  current_frame  CHAR(36)     NULL,
  start_depth    INT          NULL,
  sleep_ms       INT          NOT NULL DEFAULT 20,
  pause_timeout_ms INT        NOT NULL DEFAULT 300000,
  event_count    INT          NOT NULL DEFAULT 0,
  max_events     INT          NOT NULL DEFAULT 100000,
  eval_id        BIGINT       NOT NULL DEFAULT 0,
  eval_expr      TEXT         NULL,
  eval_status    VARCHAR(16)  NULL,
  eval_result    LONGTEXT     NULL,
  eval_error     TEXT         NULL,
  updated_at     DATETIME  NOT NULL
) ENGINE=MyISAM;

CREATE TABLE ohmy_dbg.meta (
  chave VARCHAR(64)  NOT NULL PRIMARY KEY,
  valor VARCHAR(255) NOT NULL
) ENGINE=MyISAM;

CREATE TABLE ohmy_dbg.breakpoints (
  session_id  CHAR(36)     NOT NULL,
  module_name VARCHAR(128) NOT NULL,
  line_no     INT          NOT NULL,
  condicao    TEXT         NULL,
  ignorar_ate INT          NULL,
  log_message TEXT         NULL,
  enabled     TINYINT      NOT NULL DEFAULT 1,
  temporary   TINYINT      NOT NULL DEFAULT 0,
  hits        INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, module_name, line_no)
) ENGINE=MyISAM;
```

- `checkpoint('before', modulo, stmt, linha, variaveis)` insere o evento
  `before`, atualiza `current_*` e decide pausar:
  - `step_in` (F7): pausa no próximo checkpoint, inclusive dentro de um `CALL`
    instrumentado;
  - `step_over` (F8): pausa no próximo checkpoint com profundidade menor ou
    igual a `start_depth` (executa a chamada inteira e para na próxima linha);
  - `step_out` (Shift+F8): pausa quando o frame atual fica mais raso que
    `start_depth`;
  - `continue` (F9): consulta `ohmy_dbg.breakpoints` para `modulo:linha`;
    respeita `enabled`, condição SQL, hit count e logpoint; um breakpoint
    temporário é removido depois da primeira pausa;
  - `run_cursor` (F10): pausa no primeiro `stmt >= cursor_stmt` do módulo do
    cursor;
  - `stop`: `CALL ohmy_dbg.abortar('Debug stopped')` (a sessão é marcada como
    `cancelled`). O procedure `abortar` grava o motivo em `control.abort_reason`
    e força um erro de tabela inexistente; MySQL 5.1 não tem `SIGNAL`.
- Quando pausa, grava `status='paused'` e fica em
  `WHILE ... DO SLEEP(sleep_ms/1000)` (20 ms configurável) até a conexão
  leitora trocar `action`. O timeout é por tempo de parede
  (`pause_timeout_ms`, padrão 5 min) e cada sessão tem um limite de eventos
  (`max_events`, padrão 100k).
- `enter_frame(modulo, linha, variaveis)` cria um frame filho (`parent_id`),
  atualiza `@ohmy_dbg_frame` e grava o evento `call`; `leave_frame()` restaura
  o frame pai. O instrumentador cerca cada `CALL` de uma procedure que também
  foi instrumentada: F7 entra nela; F8 (step over) executa a chamada inteira e
  para na próxima instrução do chamador.
- O `checkpoint` chama `mirror_vars(p_vars)` somente quando vai pausar ou
  avaliar uma condição; ela monta um `SET @ohmy_dbg_v_<nome> = ...` a partir do
  snapshot. Em free-run não há espelho por variável. Enquanto pausado, o
  `checkpoint` lê `eval_id`/`eval_expr` de
  `control`; se houver um pedido `pending`, executa
  `SELECT <expr> INTO @ohmy_dbg_eval_result` via `PREPARE`/`EXECUTE` e grava
  `eval_status`/`eval_result`/`eval_error`. Um `EXIT HANDLER` captura erros de
  sintaxe, múltiplas linhas/colunas etc. sem derrubar a sessão.
- A versão do engine fica em `ohmy_dbg.meta` (`engine`). Ela evita recriar as
  procedures a cada sessão (o `DROP PROCEDURE` esperaria uma sessão pausada) e
  permite migrar o schema uma vez, depois da limpeza das sessões órfãs.

### Cópia temporária do editor

Para depurar uma procedure em desenvolvimento sem tocar na original:

1. O usuário abre/edita o `CREATE PROCEDURE` na aba do editor.
2. O botão de bug da barra superior extrai o primeiro `CREATE PROCEDURE` da aba
   (ignorando `DROP`/comandos anteriores), gera um nome único
   `__ohmy_dbg_<nome>_<sufixo>` e troca o nome no cabeçalho.
3. O runner instrumenta/executa essa cópia; a rotina original permanece
   intacta.
4. No fim (ou no Stop), a cópia é dropada. A tabela `routines` grava
   `temporary=1`; a limpeza de órfãs também apenas dropa cópias temporárias.
5. A UI exibe o nome original e um aviso de cópia temporária; o código do painel
   é o CREATE original (os números de linha batem com a cópia).

Limitações: só o primeiro CREATE da aba, `DEFINER` do usuário atual quando o
CREATE não traz um, recursão pelo nome original continua apontando para a
original e a cópia aparece em `information_schema` com o nome `__ohmy_dbg_...`.

## 5. Protocolo de trace

### Sessão

1. O runner gera `session_id` (UUID) e `frame_id` (UUID do frame raiz).
2. Insere a sessão e o frame raiz nas tabelas.
3. Na conexão de debug:
   ```sql
   SET @ohmy_dbg_session = '<uuid>';
   SET @ohmy_dbg_frame = '<uuid>';
   ```
4. Insere a linha em `control` com `action='step_in'`, os breakpoints e o
   cursor; os parâmetros `IN`/`INOUT` viram `@ohmy_dbg_argN`.
5. Executa `CALL schema.procedure(@ohmy_dbg_arg0, ...)` na conexão dedicada.
6. A conexão leitora consulta `control`, `events` e `frames` a cada ~200 ms e
   entrega ao renderer; os comandos atualizam `action`.
7. No fim, atualiza a sessão (`done`/`error`/`cancelled`), restaura todas as
   rotinas e remove o lock.

### Eventos

| Evento | Quando | Dados |
|---|---|---|
| `enter` | depois do bloco de `DECLARE`, no início da rotina | parâmetros, variáveis declaradas |
| `before` | antes de uma instrução executável | linha, variáveis no escopo |
| `after` | depois da instrução | variáveis, `ROW_COUNT()` para DML |
| `call` | ao entrar em um `CALL` instrumentado | módulo chamado, linha e variáveis do chamador |
| `exit` | no fim normal | variáveis finais, inclusive `OUT`/`INOUT` |
| `error` | quando o `CALL` falha | última linha, mensagem/SQLSTATE |

O `before`/`after` de cada instrução permite calcular duração aproximada pelo
timestamp. O custo do próprio trace entra na medição; o POC não promete
profiling de precisão.

### Variáveis

O instrumentador serializa os nomes e valores do escopo em texto
`nome=HEX(valor);...`, com `~` para `NULL`. O formato não usa `JSON_OBJECT`,
que não existe no MySQL 5.1:

```sql
CALL ohmy_dbg.trace(
  'before', 'demo.p', 12, 34, NULL,
  CONCAT('x=', IFNULL(HEX(LEFT(CAST(x AS CHAR), 8000)), '~'),
         ';v=', IFNULL(HEX(LEFT(CAST(v AS CHAR), 8000)), '~'),
         ';y=', IFNULL(HEX(LEFT(CAST(y AS CHAR), 8000)), '~')),
  NULL
);
```

Cuidados:

- `NULL` vira `~`; strings são lidas de volta como UTF-8 a partir do HEX.
- `DECIMAL`/`BIGINT` devem ser tratados como texto na leitura (mysql2 com
  `decimalNumbers: false`/`supportBigNumbers`).
- `BLOB`/`BINARY` podem exigir `HEX()`; o POC pode omiti-los ou tratá-los como
  hex.
- Variáveis muito grandes devem ser truncadas com aviso (limite configurável).
- Para `OUT`/`INOUT`, o evento `exit` é a fonte do valor final.

## 6. Instrumentação

### Exemplo

Original:

```sql
CREATE PROCEDURE demo.p(IN x INT, OUT y INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  SET v = x + 1;
  IF v > 10 THEN
    SET y = v;
  ELSE
    SET y = 0;
  END IF;
END
```

Instrumentada (resumida):

```sql
CREATE PROCEDURE demo.p(IN x INT, OUT y INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  CALL ohmy_dbg.trace('enter', 'demo.p', 1, 1, NULL,
    CONCAT('x=', IFNULL(HEX(x), '~')), NULL);

  CALL ohmy_dbg.trace('before', 'demo.p', 2, 4, NULL,
    CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~')), NULL);
  SET v = x + 1;
  CALL ohmy_dbg.trace('after', 'demo.p', 2, 4, NULL,
    CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~')), NULL);

  CALL ohmy_dbg.trace('before', 'demo.p', 3, 5, NULL,
    CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~'), ';y=', IFNULL(HEX(y), '~')), NULL);
  IF v > 10 THEN
    CALL ohmy_dbg.trace('before', 'demo.p', 4, 6, NULL,
      CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~'), ';y=', IFNULL(HEX(y), '~')), NULL);
    SET y = v;
    CALL ohmy_dbg.trace('after', 'demo.p', 4, 6, NULL,
      CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~'), ';y=', IFNULL(HEX(y), '~')), NULL);
  ELSE
    CALL ohmy_dbg.trace('before', 'demo.p', 5, 8, NULL,
      CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~'), ';y=', IFNULL(HEX(y), '~')), NULL);
    SET y = 0;
    CALL ohmy_dbg.trace('after', 'demo.p', 5, 8, NULL,
      CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~'), ';y=', IFNULL(HEX(y), '~')), NULL);
  END IF;

  CALL ohmy_dbg.trace('exit', 'demo.p', 6, 10, NULL,
    CONCAT('x=', IFNULL(HEX(x), '~'), ';v=', IFNULL(HEX(v), '~'), ';y=', IFNULL(HEX(y), '~')), NULL);
END
```

Regras:

1. `DECLARE` fica sempre no início do bloco; o `enter` vem depois.
2. Não instrumentar `DECLARE` como se fosse instrução executável.
3. `CALL` de outra rotina recebe `before`/`after`. Se a rotina chamada também
   for instrumentável, o instrumentador cerca a chamada com `enter_frame`/
   `leave_frame` e a instrumenta; se não, ela roda como caixa-preta.
4. Para DML, passar `ROW_COUNT()` no evento `after`; ele é avaliado antes do
   `CALL` do trace.
5. Preservar exatamente o cabeçalho e as características da rotina (`DEFINER`,
   `SQL SECURITY`, `COMMENT`, `DETERMINISTIC`, `READS/MODIFIES SQL DATA`,
   `SQL_MODE`, charset).
6. Cada `CALL` de trace é uma instrução adicional; não instrumentar o próprio
   trace.
7. Linhas e IDs de instrução são **originais**; o UI usa esses valores, não a
   linha da rotina instrumentada.

### Parser necessário

Para o POC, não é preciso interpretar expressões: basta reconhecer a estrutura
de blocos/instruções e os nomes declarados. Ainda assim, é um parser de verdade:

- tokenizer com strings, comentários, crases, `DELIMITER` e números;
- árvore: `BEGIN...END`, `IF...END IF`, `CASE...END CASE`, `WHILE...END WHILE`,
  `REPEAT...UNTIL...END REPEAT`, `LOOP...END LOOP`, labels e `DECLARE`;
- separação de instruções por `;` respeitando os blocos;
- coleta de parâmetros e variáveis `DECLARE` (nome/tipo/escopo);
- delimitação de blocos para `LEAVE`/`ITERATE` e para o trace;
- rejeição de SQL dinâmico, functions/triggers e constructs fora do escopo na
  versão inicial; cursores e handlers são aceitos desde 10/12/2026 e, hoje,
  SQL dinâmico roda como caixa-preta e functions/triggers usam trace ou
  conversão para procedure temporária.

Não usar o `dividirDeclaracoes`/tokenizador do formatador como parser de rotina:
ele serve para instruções soltas, não para a estrutura interna de um `BEGIN`.

## 7. Ciclo de vida e recuperação

### Pré-requisitos

- Servidor de testes identificado (não cliente).
- Rotina original capturada com `SHOW CREATE PROCEDURE`.
- Hash SHA-256 do corpo original; armazenado em `ohmy_dbg.routines` e no
  userData do app.
- Confirmação do usuário de que a rotina será temporariamente instrumentada.

### Instalação

1. `SHOW CREATE PROCEDURE schema.rotina`.
2. Parse e instrumentação.
3. `DROP PROCEDURE` e `CREATE` da versão instrumentada (uma instrução; o driver
   envia o corpo com `;` internos sem precisar de `DELIMITER`).
4. Verificar o `SHOW CREATE` instrumentado; registrar hash.
5. Criar sessão/frame e executar.

### Restauração

- Sempre em `finally`, inclusive erro/cancelamento:
  1. `DROP` da versão instrumentada;
  2. `CREATE` da DDL original;
  3. conferir hash;
  4. atualizar a sessão e liberar o lock.
- Se a restauração falhar, manter a DDL original em `ohmy_dbg.routines` e no
  userData e mostrar um aviso destacado com o SQL para restauração manual.

### Queda do app

- No arranque, consultar `ohmy_dbg.sessions` com status `running`.
- Para cada sessão, se a rotina ainda estiver instrumentada, oferecer
  **Restaurar rotina** usando `original_ddl`.
- Não restaurar automaticamente sem comparar hash se a rotina foi alterada
  depois; mostrar o conflito.

### Concorrência

- Um lock por rotina (`schema.nome`) no app/servidor impede dois traces
  simultâneos na mesma rotina.
- O POC pode permitir traces em rotinas diferentes ao mesmo tempo.
- A sessão leitora é separada da conexão de execução; a conexão de execução fica
  ocupada no `CALL`.

### Cancelamento

- Botão **Stop** envia `KILL QUERY` na thread da conexão de debug (segunda
  conexão), como o app já faz nas consultas.
- Se o KILL não puder ser enviado, destruir a conexão de debug.
- Após o cancelamento, restaurar a rotina.

## 8. Transações e efeitos colaterais

- A conexão de debug começa com `autocommit=0`/`START TRANSACTION` e, por padrão,
  faz `ROLLBACK` ao final.
- As tabelas do `ohmy_dbg` são não transacionais, então o trace sobrevive ao
  rollback.
- `COMMIT`/`ROLLBACK`/DDL dentro da rotina podem encerrar a transação; o trace
  não consegue desfazer esses efeitos. Avisar e oferecer a opção **Manter
  alterações** (sem rollback).
- Rotinas que fazem `COMMIT` explícito terão o efeito mantido mesmo com o
  rollback padrão.
- Nada disso roda na base do cliente; o pior caso é restaurar o dump de testes.

## 9. UI (implementada)

- Ação **Trace routine** no menu de contexto da rotina abre o `DialogoDebug`.
- O painel mostra o **código original** com números de linha e um gutter:
  linhas executáveis têm um ponto; clicar alterna o breakpoint (antes ou
  durante a sessão). A linha atual fica destacada e há um badge
  “Linha atual: N”. O código acompanha o frame atual: ao entrar em uma
  procedure chamada, a fonte dela é exibida; clicar na pilha volta ao frame
  externo. Breakpoints são por módulo/linha. O código é colorido com as cores de
  sintaxe do tema e cada variável do frame atual tem um tooltip com o valor
  corrente (sublinhado pontilhado).
- Parâmetros `IN`/`OUT`/`INOUT`: valores de `IN`/`INOUT` são digitados no
  painel; `OUT` mostra o tipo durante a execução e o valor final depois. Em
  branco = `NULL`.
- Controles: **F7** step in, **F8** step over, **Shift+F8** step out, **F9**
  continuar, **F10** até o cursor e **Stop**; os atalhos são capturados no
  painel e não executam a consulta do editor.
- **Watches**: variáveis fixadas pelo usuário, atualizadas a cada evento.
- **Result sets/warnings**: grids compactos; no app atual, cada result set
  aparece na aba **Saída** assim que chega, inclusive durante a pausa.
- **Hover**: passar o mouse em uma variável do frame exibido mostra
  `nome = valor` no tooltip; fora do frame atual não há valor para mostrar.
- **Evaluate**: avalia uma expressão SQL no frame pausado, usando as variáveis
  espelhadas em `@ohmy_dbg_v_<nome>`; o resultado (ou o erro) aparece no
  painel.
- **Watcher ao vivo**: variáveis do frame atual, com destaque para valores que
  mudaram, atualizado durante a execução e ao pausar.
- **Pilha de chamadas** com o frame atual em destaque, profundidade e locais
  por frame (snapshot). Breakpoints no gutter do editor principal são
  persistidos por rotina; no painel aceitam condição, hit count e logpoint.
- **Linha do tempo** compacta com evento, linha, módulo, `ROW_COUNT` e erros.
- Status running/paused/done/error/cancelled e indicador de rotina restaurada;
  se a restauração falhar, o erro aparece no rodapé.
- Fechar com uma sessão ativa pede confirmação, envia **Stop** e restaura a
  rotina.
- Aviso explícito: “rotina temporariamente instrumentada; restaurada ao final”.

## 10. Permissões e segurança

No servidor de testes:

- `CREATE`, `DROP`, `ALTER ROUTINE` no schema da rotina;
- `CREATE`, `DROP`, `SELECT`, `INSERT` no `ohmy_dbg`;
- `SHOW CREATE PROCEDURE`/`SHOW CREATE FUNCTION`;
- `EXECUTE` no `ohmy_dbg.trace` para o usuário e para os definers das rotinas;
- `KILL` para cancelar (se necessário).

O trace **não precisa de `PROCESS` global** (diferente do dbForge), porque não
consulta `SHOW PROCESSLIST`; o cancelamento usa `KILL QUERY` na thread conhecida.

Cuidados:

- **`DEFINER`**: a rotina roda com o definer; os trace calls também. Se o definer
  não tiver `EXECUTE`/`INSERT`, o trace falha. Conceder ao definer ou criar o
  trace com um definer privilegiado e `SQL SECURITY DEFINER`.
- **`SQL SECURITY INVOKER`**: o usuário da conexão precisa das permissões.
- **Evaluator**: o `SELECT` preparado roda dentro do `checkpoint`
  (`SQL SECURITY DEFINER`), com os privilégios do definer; ele pode consultar
  tabelas e chamar funções SQL. Use somente no servidor de testes e evite
  expressões com efeitos colaterais.
- **Binlog**: procedures instrumentadas geram DDL no binlog; functions em fase
  futura podem exigir `log_bin_trust_function_creators`.
- **Nunca** executar em cliente/produção; exigir um checkbox/confirmação e
  mostrar o host.
- O SQL da rotina é dado não confiável; o instrumentador deve gerar SQL apenas
  a partir de um parser validado, nunca concatenar texto sem escaping. O trace
  call usa parâmetros e serialização HEX; nomes de rotina/variáveis são validados.

## 11. Limitações do POC

> **Nota histórica:** esta seção descreve o POC original. O estado atual está em
> [debugger-limites-e-melhorias.md](debugger-limites-e-melhorias.md). Step over,
> breakpoints temporários/exception, step into sob demanda, edição de variáveis,
> Immediate Window e SQL dinâmico como caixa-preta já foram implementados.

- Na época, functions/triggers só tinham trace (sem pausa); hoje podem ser
  convertidos em procedure temporária para passo a passo, e o disparo real
  continua em trace. Events, cursores, `DECLARE CONDITION` e handlers são
  suportados. Na época, SQL dinâmico era recusado; hoje ele roda como
  caixa-preta (sem instrumentar o SQL gerado).
- Na época, `CALL` de uma procedure fora do subconjunto era caixa-preta e o F7
  não entrava nela; hoje o step into sob demanda instrumenta o callee.
- Na época não havia step over dedicado; hoje há F8/F10 e o step into sob
  demanda. Watches de expressão persistentes também já existem.
- Na época não havia edição de variáveis, Immediate Window, breakpoints
  temporários/exception. Hoje há edição, histórico, SQLSTATE/errno e result sets
  publicados na aba **Saída** assim que chegam, inclusive durante a pausa.
  O evaluator aceita uma expressão por vez, sem `;`/comentários.
- Na época os breakpoints ficavam só no gutter do painel; hoje o editor
  principal também tem gutter.
- Variáveis declaradas em blocos aninhados aparecem no watcher somente dentro
  do bloco (o escopo é calculado pelo parser).
- `ROW_COUNT()` após `SET`/`IF` não é significativo; só DML.
- O trace altera a rotina; o `SHOW CREATE` durante o debug mostra a versão
  instrumentada (a UI mostra a original).
- Performance piora; o trace deve ser removido ao final. Cada checkpoint faz
  INSERT + UPDATE em `control`; loops muito longos geram muitos eventos.
- Mudanças de `sql_mode`, charset/collation e `DEFINER` podem alterar o
  comportamento; o POC deve registrar esses valores na sessão.
- Expressões complexas não são decompostas; só a instrução inteira é registrada.
- A recuperação após queda do app depende de `ohmy_dbg.routines` e só ocorre na
  próxima inicialização (ou quando outra sessão de debug é aberta).

## 12. Testes e critérios de aceite

> Critérios do POC original, atualizados onde o comportamento mudou (SQL
> dinâmico como caixa-preta e watches de expressão).

### Fixtures

1. Procedure com `SET`, `IF/ELSE`, `WHILE`, `SELECT ... INTO` e `OUT`.
2. Procedure com `INSERT/UPDATE/DELETE` e `ROW_COUNT`.
3. Procedure que chama outra procedure instrumentável (frames/step in/out) e
   uma fora do subconjunto (caixa-preta).
4. Procedure com `SIGNAL`/erro no meio.
5. Procedimento com parâmetros `IN`, `OUT` e `INOUT`.
6. Rotina com `SQL SECURITY DEFINER` e com definer diferente do usuário.
7. SQL dinâmico (`PREPARE`/`EXECUTE`/`DEALLOCATE`), para validar a execução
   como caixa-preta.

### Aceite

- A timeline contém todos os eventos na ordem, com linhas originais corretas.
- As variáveis após `SET`/`SELECT INTO` e no `exit` batem com a execução real.
- O `CALL` retorna os mesmos resultados/OUT que a execução normal.
- A rotina original é restaurada ao final e após cancelamento/queda simulada.
- O schema `ohmy_dbg` não fica com sessão `running` órfã após restauração.
- Nenhum objeto é criado na base do cliente (por construção; validar host).
- O trace funciona em MySQL 5.5 (SQL compatível com 5.1), MySQL 8 e MariaDB 11
  do servidor de testes.
- SQL dinâmico roda como caixa-preta, sem instrumentar o SQL gerado; cursores
  e handlers são aceitos.

## 13. Fases e esforço (ordem de grandeza)

1. **Schema/engine**: 3–5 dias.
2. **Parser/scanner do subconjunto + instrumentador**: 2–4 semanas.
3. **Runner/leitor de trace/restauração/cancelamento**: 1–2 semanas.
4. **UI do painel + integração no editor**: 1–2 semanas.
5. **Testes em MySQL/MariaDB, recuperação e documentação**: 1–2 semanas.

Total POC: cerca de **6–10 semanas** para uma pessoa, dependendo da qualidade do
parser e da UI. O debugger interativo completo (breakpoints/step/call stack/
funções/triggers) é um projeto de vários meses.

## 14. Decisões abertas

1. Instrumentar a rotina **original** (com backup/restauração) ou criar uma
   **cópia** `_dbg`? A cópia é mais segura, mas recursão/chamadas internas e
   dependências apontam para o nome original.
2. Usar `MyISAM`/`Aria` para as tabelas de trace ou outro mecanismo que sobreviva
   a `ROLLBACK`.
3. Capturar variáveis em **todas** as instruções ou só depois de atribuições/
   `SELECT INTO`/`FETCH` (custo/ruído).
4. Trace **ao vivo** (polling na segunda conexão) ou apenas ao final.
5. Rollback padrão ou manter alterações por padrão.
6. Limite de eventos/tamanho de variáveis e retenção das sessões.
7. Suporte inicial a functions/triggers ou só procedures.
8. Local do painel: janela separada do debugger (implementado), com layout em abas ou colunas.
9. Estratégia de parser: scanner próprio para o subconjunto vs. gramática ANTLR
   de MySQL (mais completa, mais pesada).

## 15. Evolução para debugger interativo (histórico)

Já implementado nesta rodada:

- tabela `control` com ação, breakpoints, cursor, frame/linha e pedidos de
  avaliação;
- `checkpoint` bloqueante com polling de 50 ms, timeout e evaluator preparado;
- breakpoints por linha, “run to cursor” e comandos F7/F8/Shift+F8/F9/F10;
- frames/call stack e instrumentação das procedures chamadas por `CALL`;
- step in/over/out com base em frame/depth;
- watcher ao vivo, watches fixados, avaliação de expressões e valores finais de
  `OUT`/`INOUT`;
- recuperação de sessões órfãs após queda do app.

Próximos passos:

- breakpoints condicionais e no gutter do editor principal (com source map);
- watches de expressões persistentes;
- ~~functions com `trace_fn`, triggers e events~~ (implementado; functions e
  triggers também via procedure temporária, e events como procedure);
- ~~leitura incremental de result sets durante a pausa~~ (implementada);
- step over dedicado e “pause” assíncrono sem esperar o próximo checkpoint;
- limites configuráveis de eventos/variáveis e limpeza automática das tabelas;
- compile/uncompile persistente ou instrumentação sob demanda;
- testes automatizados de parser e engine no CI.

## 16. Referências conceituais

- Devart/dbForge: debug engine `cr_debug`, “Compile for Debugging”, trace calls,
  privilégios e limitações (documentação pública).
- MySQL Reference Manual: `SHOW CREATE PROCEDURE`, `ROW_COUNT`,
  `GET DIAGNOSTICS`, compound statements, `SQL SECURITY`, `DEFINER`.
- MariaDB Knowledge Base: `SHOW CREATE PROCEDURE`, `Aria`, `GET DIAGNOSTICS`,
  `SQL SECURITY`.
- Percona: comparação entre controle de execução no servidor e interpretação no
  cliente para depuração de stored procedures.

---

**Fora de escopo absoluto:** rodar este POC contra a base de um cliente. O
instrumentador modifica a rotina; o fluxo é sempre dump → servidor de testes →
trace → restauração.
