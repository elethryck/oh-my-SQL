# POC — Trace de rotinas MySQL/MariaDB

**Status:** fase 1 concluída e fase 2/3 iniciadas — motor de trace/restauração,
instrumentador mínimo de procedures sem parâmetros/corpo plano e diálogo de
timeline implementados; faltam parâmetros, IF/loops, functions/triggers,
breakpoints e integração no editor.
**Data:** 2026-12-09 (motor inicial em 2026-12-10).
**Objetivo:** validar a instrumentação de stored procedures no servidor de testes
para produzir uma linha do tempo de execução (trace), sem breakpoints nem passo
a passo interativo.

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
- `CALL` de outra procedure como **caixa-preta** (sem entrar nela).
- `SIGNAL`/erro para registrar a última instrução e a falha.
- Leitura do trace em tempo real ou ao final.
- Restauração automática da rotina original e recuperação após queda do app.

### Fora do escopo (por agora)

- Functions, triggers e events.
- Cursors e `DECLARE ... HANDLER`/`CONTINUE`/`EXIT`.
- SQL dinâmico (`PREPARE`/`EXECUTE`).
- Breakpoints, pausa, step over/into/out, call stack interativo.
- Watch/evaluate e edição de variáveis.
- Instrumentar recursão/chamadas aninhadas.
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
  started_at   DATETIME(6)  NOT NULL,
  finished_at  DATETIME(6)  NULL,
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
  created_at     DATETIME(6)  NOT NULL
) ENGINE=MyISAM;

CREATE TABLE IF NOT EXISTS ohmy_dbg.frames (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  session_id  CHAR(36)     NOT NULL,
  parent_id   CHAR(36)     NULL,
  module_name VARCHAR(128) NOT NULL,
  depth       INT          NOT NULL DEFAULT 0,
  created_at  DATETIME(6)  NOT NULL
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
  occurred_at   DATETIME(6)  NOT NULL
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
       p_row_count, p_vars, p_message, NOW(6));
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

## 5. Protocolo de trace

### Sessão

1. O runner gera `session_id` (UUID) e `frame_id` (UUID do frame raiz).
2. Insere a sessão e o frame raiz nas tabelas.
3. Na conexão de debug:
   ```sql
   SET @ohmy_dbg_session = '<uuid>';
   SET @ohmy_dbg_frame = '<uuid>';
   ```
4. Executa `CALL schema.procedure(...)` com os parâmetros.
5. A conexão leitora consulta `events` por `session_id` e entrega ao renderer.
6. No fim, atualiza a sessão (`done`/`error`/`cancelled`), restaura a rotina e
   remove o lock.

### Eventos

| Evento | Quando | Dados |
|---|---|---|
| `enter` | depois do bloco de `DECLARE`, no início da rotina | parâmetros, variáveis declaradas |
| `before` | antes de uma instrução executável | linha, variáveis no escopo |
| `after` | depois da instrução | variáveis, `ROW_COUNT()` para DML |
| `call` | antes de um `CALL` de outra rotina | linha, argumentos |
| `exit` | no fim normal | variáveis finais, inclusive `OUT`/`INOUT` |
| `error` | quando o `CALL` falha | última linha, mensagem/SQLSTATE |

O `before`/`after` de cada instrução permite calcular duração aproximada pelo
timestamp. O custo do próprio trace entra na medição; o POC não promete
profiling de precisão.

### Variáveis

O instrumentador gera, para cada evento, um `JSON_OBJECT` com os nomes e valores
disponíveis no escopo:

```sql
CALL ohmy_dbg.trace(
  'before', 'demo.p', 12, 34, NULL,
  JSON_OBJECT('x', x, 'v', v, 'y', y),
  NULL
);
```

Cuidados:

- `NULL` é preservado pelo `JSON_OBJECT`.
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
    JSON_OBJECT('x', x), NULL);

  CALL ohmy_dbg.trace('before', 'demo.p', 2, 4, NULL,
    JSON_OBJECT('x', x, 'v', v), NULL);
  SET v = x + 1;
  CALL ohmy_dbg.trace('after', 'demo.p', 2, 4, NULL,
    JSON_OBJECT('x', x, 'v', v), NULL);

  CALL ohmy_dbg.trace('before', 'demo.p', 3, 5, NULL,
    JSON_OBJECT('x', x, 'v', v, 'y', y), NULL);
  IF v > 10 THEN
    CALL ohmy_dbg.trace('before', 'demo.p', 4, 6, NULL,
      JSON_OBJECT('x', x, 'v', v, 'y', y), NULL);
    SET y = v;
    CALL ohmy_dbg.trace('after', 'demo.p', 4, 6, NULL,
      JSON_OBJECT('x', x, 'v', v, 'y', y), NULL);
  ELSE
    CALL ohmy_dbg.trace('before', 'demo.p', 5, 8, NULL,
      JSON_OBJECT('x', x, 'v', v, 'y', y), NULL);
    SET y = 0;
    CALL ohmy_dbg.trace('after', 'demo.p', 5, 8, NULL,
      JSON_OBJECT('x', x, 'v', v, 'y', y), NULL);
  END IF;

  CALL ohmy_dbg.trace('exit', 'demo.p', 6, 10, NULL,
    JSON_OBJECT('x', x, 'v', v, 'y', y), NULL);
END
```

Regras:

1. `DECLARE` fica sempre no início do bloco; o `enter` vem depois.
2. Não instrumentar `DECLARE` como se fosse instrução executável.
3. `CALL` de outra rotina recebe `before`/`after` e um evento `call`; o conteúdo
   da chamada não é instrumentado no POC.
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
- rejeição de cursores, handlers, SQL dinâmico, functions/triggers e constructs
  fora do escopo.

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

## 9. UI proposta

- Ação **Trace routine** no menu de contexto/editor da rotina.
- Diálogo de parâmetros: `IN`/`OUT`/`INOUT` com tipos e valores; opções:
  - rollback ao final (padrão);
  - limite de eventos/variáveis;
  - tempo máximo.
- Painel/dock de trace:
  - **timeline**: hora, evento, linha, trecho do SQL, `ROW_COUNT`, duração;
  - **variáveis**: JSON expandido por evento;
  - **resultados**: result sets da rotina;
  - **erro**: SQLSTATE/mensagem e última linha;
  - **status**: running/done/error/cancelled, rotina instrumentada/restaurada;
  - **Stop**, **Clear**, **Copy trace**.
- Clique em um evento → seleciona a linha original no editor.
- Sem breakpoints no POC; a linha atual é a do último evento.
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
- **Binlog**: procedures instrumentadas geram DDL no binlog; functions em fase
  futura podem exigir `log_bin_trust_function_creators`.
- **Nunca** executar em cliente/produção; exigir um checkbox/confirmação e
  mostrar o host.
- O SQL da rotina é dado não confiável; o instrumentador deve gerar SQL apenas
  a partir de um parser validado, nunca concatenar texto sem escaping. O trace
  call usa parâmetros e JSON_OBJECT; nomes de rotina/variáveis são validados.

## 11. Limitações do POC

- Não entra em `CALL` aninhado, functions, triggers, cursors, handlers ou SQL
  dinâmico.
- Não pausa; o trace é uma linha do tempo, não um passo a passo.
- Variáveis em escopos aninhados podem não ser capturadas na primeira versão.
- `ROW_COUNT()` após `SET`/`IF` não é significativo; só DML.
- O trace altera a rotina; o `SHOW CREATE` durante o debug mostra a versão
  instrumentada (a UI mostra a original).
- Performance piora; o trace deve ser removido ao final.
- Mudanças de `sql_mode`, charset/collation e `DEFINER` podem alterar o
  comportamento; o POC deve registrar esses valores na sessão.
- Expressões complexas não são decompostas; só a instrução inteira é registrada.

## 12. Testes e critérios de aceite

### Fixtures

1. Procedure com `SET`, `IF/ELSE`, `WHILE`, `SELECT ... INTO` e `OUT`.
2. Procedure com `INSERT/UPDATE/DELETE` e `ROW_COUNT`.
3. Procedure que chama outra procedure (CALL caixa-preta).
4. Procedure com `SIGNAL`/erro no meio.
5. Procedimento com parâmetros `IN`, `OUT` e `INOUT`.
6. Rotina com `SQL SECURITY DEFINER` e com definer diferente do usuário.
7. Constructo fora do escopo (cursor), para validar a recusa limpa.

### Aceite

- A timeline contém todos os eventos na ordem, com linhas originais corretas.
- As variáveis após `SET`/`SELECT INTO` e no `exit` batem com a execução real.
- O `CALL` retorna os mesmos resultados/OUT que a execução normal.
- A rotina original é restaurada ao final e após cancelamento/queda simulada.
- O schema `ohmy_dbg` não fica com sessão `running` órfã após restauração.
- Nenhum objeto é criado na base do cliente (por construção; validar host).
- O trace funciona em MySQL 8 e MariaDB 11 do servidor de testes.
- Cursor/handler/dynamic SQL são recusados com mensagem clara.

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
8. Local do painel: dock inferior (como resultados) ou lateral.
9. Estratégia de parser: scanner próprio para o subconjunto vs. gramática ANTLR
   de MySQL (mais completa, mais pesada).

## 15. Evolução para debugger interativo

O POC valida parser, engine, UI e restauração. Para o passo a passo:

- adicionar tabela `control` (`session_id`, `mode`, `breakpoints`, `step_mode`,
  `waiting`) e um trace call que **bloqueia** até o cliente liberar (via
  `GET_LOCK` ou polling com `SLEEP`);
- breakpoints por linha/instrução, condicionais e “run to cursor”;
- frames/call stack para `CALL` aninhado (instrumentar as rotinas chamadas);
- step over/into/out com base no frame/depth;
- watches/evaluate e edição de variáveis;
- functions com `trace_fn`, triggers e events;
- source maps para o gutter do editor e linha atual;
- compile/uncompile persistente ou instrumentação sob demanda;
- limites de timeout e limpeza se o cliente cair.

## 16. Referências conceituais

- Devart/dbForge: debug engine `cr_debug`, “Compile for Debugging”, trace calls,
  privilégios e limitações (documentação pública).
- MySQL Reference Manual: `SHOW CREATE PROCEDURE`, `JSON_OBJECT`, `ROW_COUNT`,
  `GET DIAGNOSTICS`, compound statements, `SQL SECURITY`, `DEFINER`.
- MariaDB Knowledge Base: `SHOW CREATE PROCEDURE`, `Aria`, `GET DIAGNOSTICS`,
  `SQL SECURITY`.
- Percona: comparação entre controle de execução no servidor e interpretação no
  cliente para depuração de stored procedures.

---

**Fora de escopo absoluto:** rodar este POC contra a base de um cliente. O
instrumentador modifica a rotina; o fluxo é sempre dump → servidor de testes →
trace → restauração.
