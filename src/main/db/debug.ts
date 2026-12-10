import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import type { Connection, Pool } from 'mysql2/promise'
import {
  conexaoDaAba,
  cancelarAba,
  fecharConexaoAba,
  obterMeta
} from './sessoes'
import {
  ddlPareceInstrumentada,
  instrumentarProcedure,
  reescreverExpressao,
  type ProcedureInstrumentada
} from '../../shared/instrumentador-procedure'
import type {
  AcaoDebug,
  AvaliacaoDebug,
  ResultadoDebug,
  BreakpointDebug,
  EstadoDebug,
  EstadoSessaoDebug,
  EventoTrace,
  FrameDebug,
  ParametroDebug,
  PedidoInicioDebug,
  PedidoTrace,
  ResultadoInicioDebug,
  ResultadoTrace
} from '../../shared/tipos'

const SCHEMA = 'ohmy_dbg'
const ENGINE_VERSION = '8'
const MAX_MODULOS = 24
const RETENCAO_DIAS = 7

const CRIAR_SESSOES = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.sessions (
  id           CHAR(36)     NOT NULL PRIMARY KEY,
  conexao_id   VARCHAR(64)  NULL,
  profile_id   VARCHAR(64)  NULL,
  thread_id    BIGINT       NULL,
  process_id   BIGINT       NULL,
  schema_name  VARCHAR(64)  NOT NULL,
  routine_name VARCHAR(64)  NOT NULL,
  routine_type VARCHAR(16)  NOT NULL DEFAULT 'PROCEDURE',
  app_version  VARCHAR(32)  NULL,
  server_info  VARCHAR(255) NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'running',
  started_at   DATETIME  NOT NULL,
  finished_at  DATETIME  NULL,
  error_text   TEXT         NULL,
  INDEX idx_sessions_status (status, started_at)
) ENGINE=MyISAM
`

const CRIAR_FRAMES = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.frames (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  session_id  CHAR(36)     NOT NULL,
  parent_id   CHAR(36)     NULL,
  module_name VARCHAR(128) NOT NULL,
  depth       INT          NOT NULL DEFAULT 0,
  created_at  DATETIME  NOT NULL,
  INDEX idx_frames_session (session_id)
) ENGINE=MyISAM
`

const CRIAR_EVENTS = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.events (
  id             BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  session_id     CHAR(36)     NOT NULL,
  frame_id       CHAR(36)     NULL,
  event          VARCHAR(16)  NOT NULL,
  module_name    VARCHAR(128) NOT NULL,
  stmt_id        INT          NULL,
  line_no        INT          NULL,
  row_count      BIGINT       NULL,
  variables_json LONGTEXT     NULL,
  message        TEXT         NULL,
  occurred_at    DATETIME  NOT NULL,
  INDEX idx_events_session (session_id, id)
) ENGINE=MyISAM
`

const CRIAR_CONTROLE = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.control (
  session_id     CHAR(36)     NOT NULL PRIMARY KEY,
  action         VARCHAR(16)  NOT NULL DEFAULT 'run',
  cursor_stmt    INT          NULL,
  cursor_line    INT          NULL,
  cursor_module  VARCHAR(128) NULL,
  breakpoints    TEXT         NULL,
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
  updated_at     DATETIME  NOT NULL,
  INDEX idx_control_status (status)
) ENGINE=MyISAM
`

const CRIAR_META = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.meta (
  chave VARCHAR(64)  NOT NULL PRIMARY KEY,
  valor VARCHAR(255) NOT NULL
) ENGINE=MyISAM
`

const CRIAR_BREAKPOINTS = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.breakpoints (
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
) ENGINE=MyISAM
`

const CRIAR_ROTINAS = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.routines (
  id                CHAR(36)     NOT NULL PRIMARY KEY,
  session_id        CHAR(36)     NOT NULL,
  schema_name       VARCHAR(64)  NOT NULL,
  routine_name      VARCHAR(64)  NOT NULL,
  original_ddl      LONGTEXT     NOT NULL,
  original_hash     CHAR(64)     NOT NULL,
  instrumented_ddl  LONGTEXT     NULL,
  instrumented_hash CHAR(64)     NULL,
  temporary         TINYINT      NOT NULL DEFAULT 0,
  created_at        DATETIME  NOT NULL,
  INDEX idx_routines_session (session_id)
) ENGINE=MyISAM
`

const CRIAR_TRACE = `
CREATE PROCEDURE ${SCHEMA}.trace(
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
  DECLARE v_session     CHAR(36) DEFAULT NULL;
  DECLARE v_event_count INT DEFAULT 0;
  DECLARE v_max_events  INT DEFAULT 100000;

  SET v_session = @ohmy_dbg_session;

  IF v_session IS NOT NULL THEN
    SELECT event_count, max_events
      INTO v_event_count, v_max_events
      FROM ${SCHEMA}.control
     WHERE session_id = v_session;

    IF v_event_count < v_max_events THEN
      INSERT INTO ${SCHEMA}.events
        (session_id, frame_id, event, module_name, stmt_id, line_no,
         row_count, variables_json, message, occurred_at)
      VALUES
        (v_session, @ohmy_dbg_frame, p_event, p_module, p_stmt, p_line,
         p_row_count, p_vars, p_message, NOW());

      UPDATE ${SCHEMA}.control
         SET event_count = event_count + 1
       WHERE session_id = v_session;
    END IF;
  END IF;
END
`

const CRIAR_CHECKPOINT = `
CREATE PROCEDURE ${SCHEMA}.checkpoint(
  IN p_event  VARCHAR(16),
  IN p_module VARCHAR(128),
  IN p_stmt   INT,
  IN p_line   INT,
  IN p_vars   LONGTEXT
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_session       CHAR(36)     DEFAULT NULL;
  DECLARE v_action        VARCHAR(16)  DEFAULT NULL;
  DECLARE v_cursor_stmt   INT          DEFAULT NULL;
  DECLARE v_cursor_module VARCHAR(128) DEFAULT NULL;
  DECLARE v_start_depth   INT          DEFAULT NULL;
  DECLARE v_depth         INT          DEFAULT 0;
  DECLARE v_pausar        INT          DEFAULT 0;
  DECLARE v_sleep_ms      INT          DEFAULT 20;
  DECLARE v_timeout_ms    INT          DEFAULT 300000;
  DECLARE v_inicio        DATETIME  DEFAULT NULL;
  DECLARE v_event_count   INT          DEFAULT 0;
  DECLARE v_max_events    INT          DEFAULT 100000;
  DECLARE v_evento_inserido INT        DEFAULT 0;
  DECLARE v_bp_temp       INT          DEFAULT 0;
  DECLARE v_eval_id       BIGINT       DEFAULT 0;
  DECLARE v_ultimo_eval   BIGINT       DEFAULT 0;
  DECLARE v_eval_expr     TEXT         DEFAULT NULL;
  DECLARE v_eval_status   VARCHAR(16)  DEFAULT NULL;
  DECLARE v_sql           TEXT         DEFAULT NULL;
  DECLARE v_msg           TEXT         DEFAULT NULL;
  DECLARE v_bp_cond       TEXT         DEFAULT NULL;
  DECLARE v_bp_ignore     INT          DEFAULT NULL;
  DECLARE v_bp_log        TEXT         DEFAULT NULL;
  DECLARE v_bp_enabled    INT          DEFAULT 0;
  DECLARE v_bp_hits       INT          DEFAULT 0;
  DECLARE v_bp_ok         INT          DEFAULT 0;

  SET v_session = @ohmy_dbg_session;

  IF v_session IS NOT NULL THEN
    SELECT event_count, max_events
      INTO v_event_count, v_max_events
      FROM ${SCHEMA}.control
     WHERE session_id = v_session;

    IF v_event_count < v_max_events THEN
      INSERT INTO ${SCHEMA}.events
        (session_id, frame_id, event, module_name, stmt_id, line_no,
         row_count, variables_json, message, occurred_at)
      VALUES
        (v_session, @ohmy_dbg_frame, p_event, p_module, p_stmt, p_line,
         NULL, p_vars, NULL, NOW());

      SET v_evento_inserido = 1;

      UPDATE ${SCHEMA}.control
         SET event_count = event_count + 1
       WHERE session_id = v_session;
    END IF;

    IF p_event = 'before' THEN
      UPDATE ${SCHEMA}.control
         SET current_stmt = p_stmt, current_line = p_line,
             current_module = p_module, current_frame = @ohmy_dbg_frame,
             updated_at = NOW()
       WHERE session_id = v_session;

      SELECT action, cursor_stmt, cursor_module, start_depth
        INTO v_action, v_cursor_stmt, v_cursor_module, v_start_depth
        FROM ${SCHEMA}.control
       WHERE session_id = v_session;

      SELECT depth INTO v_depth
        FROM ${SCHEMA}.frames
       WHERE id = @ohmy_dbg_frame;

      IF v_action IN ('step', 'step_in') THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'step_over' AND v_depth <= IFNULL(v_start_depth, 0) THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'step_out' AND v_depth < IFNULL(v_start_depth, 0) THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'run_cursor'
             AND p_module = v_cursor_module
             AND p_stmt >= IFNULL(v_cursor_stmt, 2147483647) THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'continue' THEN
        SET v_bp_enabled = 0;
        SET v_bp_cond = NULL;
        SET v_bp_ignore = NULL;
        SET v_bp_log = NULL;
        SET v_bp_hits = 0;
        SET v_bp_temp = 0;

        SELECT condicao, ignorar_ate, log_message, enabled, hits, temporary
          INTO v_bp_cond, v_bp_ignore, v_bp_log, v_bp_enabled, v_bp_hits,
               v_bp_temp
          FROM ${SCHEMA}.breakpoints
         WHERE session_id = v_session
           AND module_name = p_module
           AND line_no = p_line;

        IF v_bp_enabled = 1 THEN
          SET v_bp_hits = v_bp_hits + 1;
          UPDATE ${SCHEMA}.breakpoints
             SET hits = v_bp_hits
           WHERE session_id = v_session
             AND module_name = p_module
             AND line_no = p_line;

          IF v_bp_log IS NOT NULL AND v_bp_log <> '' THEN
            IF v_evento_inserido = 1 THEN
              UPDATE ${SCHEMA}.events
                 SET message = v_bp_log
               WHERE id = LAST_INSERT_ID();
            END IF;

            IF v_bp_temp = 1 THEN
              DELETE FROM ${SCHEMA}.breakpoints
               WHERE session_id = v_session
                 AND module_name = p_module
                 AND line_no = p_line;
            END IF;

            SET v_pausar = 0;
          ELSEIF v_bp_ignore IS NOT NULL AND v_bp_hits < v_bp_ignore THEN
            SET v_pausar = 0;
          ELSEIF v_bp_cond IS NOT NULL AND v_bp_cond <> '' THEN
            SET v_bp_ok = 0;

            BEGIN
              DECLARE EXIT HANDLER FOR SQLEXCEPTION
              BEGIN
                SET v_bp_ok = 0;
              END;

              SET @ohmy_dbg_bp_result = NULL;
              SET @ohmy_dbg_bp_sql = CONCAT(
                'SELECT (', v_bp_cond, ') INTO @ohmy_dbg_bp_result'
              );

              BEGIN
                DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
                DEALLOCATE PREPARE ohmy_dbg_bp_stmt;
              END;

              PREPARE ohmy_dbg_bp_stmt FROM @ohmy_dbg_bp_sql;
              EXECUTE ohmy_dbg_bp_stmt;
              DEALLOCATE PREPARE ohmy_dbg_bp_stmt;

              IF @ohmy_dbg_bp_result IS NOT NULL
                 AND @ohmy_dbg_bp_result <> 0 THEN
                SET v_bp_ok = 1;
              END IF;
            END;

            IF v_bp_ok = 1 THEN
              SET v_pausar = 1;
            END IF;
          ELSE
            SET v_pausar = 1;
          END IF;
        END IF;
      END IF;

      IF v_pausar = 1 THEN
        IF v_bp_temp = 1 THEN
          DELETE FROM ${SCHEMA}.breakpoints
           WHERE session_id = v_session
             AND module_name = p_module
             AND line_no = p_line;
        END IF;

        UPDATE ${SCHEMA}.control
           SET status = 'paused', action = 'pause',
               current_stmt = p_stmt, current_line = p_line,
               current_module = p_module, current_frame = @ohmy_dbg_frame,
               start_depth = v_depth, updated_at = NOW()
         WHERE session_id = v_session;

        SET v_inicio = NOW();
        pausa: WHILE v_pausar = 1 DO
          SELECT eval_id, eval_expr, eval_status
            INTO v_eval_id, v_eval_expr, v_eval_status
            FROM ${SCHEMA}.control
           WHERE session_id = v_session;

          IF v_eval_id > v_ultimo_eval THEN
            SET v_ultimo_eval = v_eval_id;

            IF v_eval_status = 'pending' AND v_eval_expr IS NOT NULL THEN
              BEGIN
                DECLARE EXIT HANDLER FOR SQLEXCEPTION
                BEGIN
                  __CAPTURA_ERRO__
                  UPDATE ${SCHEMA}.control
                     SET eval_status = 'error', eval_error = v_msg,
                         eval_result = NULL, updated_at = NOW()
                   WHERE session_id = v_session;
                END;

                SET @ohmy_dbg_eval_result = NULL;
                SET @ohmy_dbg_eval_sql = CONCAT(
                  'SELECT ', v_eval_expr, ' INTO @ohmy_dbg_eval_result'
                );

                BEGIN
                  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
                  DEALLOCATE PREPARE ohmy_dbg_eval_stmt;
                END;

                PREPARE ohmy_dbg_eval_stmt FROM @ohmy_dbg_eval_sql;
                EXECUTE ohmy_dbg_eval_stmt;
                DEALLOCATE PREPARE ohmy_dbg_eval_stmt;

                UPDATE ${SCHEMA}.control
                   SET eval_status = 'done',
                       eval_result = CAST(@ohmy_dbg_eval_result AS CHAR),
                       eval_error = NULL, updated_at = NOW()
                 WHERE session_id = v_session;
              END;
            END IF;
          END IF;

          SELECT action, sleep_ms, pause_timeout_ms
            INTO v_action, v_sleep_ms, v_timeout_ms
            FROM ${SCHEMA}.control
           WHERE session_id = v_session;

          IF v_action = 'stop' THEN
            CALL ${SCHEMA}.abortar('Debug stopped');
          ELSEIF v_action <> 'pause' THEN
            SET v_pausar = 0;
          ELSE
            IF v_timeout_ms IS NOT NULL
               AND v_timeout_ms > 0
               AND TIMESTAMPDIFF(SECOND, v_inicio, NOW()) * 1000
                   > v_timeout_ms THEN
              UPDATE ${SCHEMA}.control
                 SET status = 'cancelled', action = 'stop',
                     abort_reason = 'Debug timeout', updated_at = NOW()
               WHERE session_id = v_session;
              CALL ${SCHEMA}.abortar('Debug timeout');
            END IF;

            DO SLEEP(IFNULL(v_sleep_ms, 20) / 1000);
          END IF;
        END WHILE pausa;

        UPDATE ${SCHEMA}.control
           SET status = 'running', updated_at = NOW()
         WHERE session_id = v_session;
      END IF;
    END IF;
  END IF;
END
`

const CRIAR_ENTER_FRAME = `
CREATE PROCEDURE ${SCHEMA}.enter_frame(
  IN p_module VARCHAR(128),
  IN p_line   INT,
  IN p_vars   LONGTEXT
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_session CHAR(36) DEFAULT NULL;
  DECLARE v_parent  CHAR(36) DEFAULT NULL;
  DECLARE v_novo    CHAR(36) DEFAULT NULL;
  DECLARE v_depth   INT DEFAULT 0;

  SET v_session = @ohmy_dbg_session;

  IF v_session IS NOT NULL THEN
    SET v_parent = @ohmy_dbg_frame;
    SET v_novo = UUID();

    SELECT IFNULL(depth + 1, 0) INTO v_depth
      FROM ${SCHEMA}.frames
     WHERE id = v_parent;

    INSERT INTO ${SCHEMA}.frames
      (id, session_id, parent_id, module_name, depth, created_at)
    VALUES
      (v_novo, v_session, v_parent, p_module, v_depth, NOW());

    SET @ohmy_dbg_frame = v_novo;

    INSERT INTO ${SCHEMA}.events
      (session_id, frame_id, event, module_name, stmt_id, line_no,
       row_count, variables_json, message, occurred_at)
    VALUES
      (v_session, v_novo, 'call', p_module, 0, p_line,
       NULL, p_vars, NULL, NOW());
  END IF;
END
`

const CRIAR_LEAVE_FRAME = `
CREATE PROCEDURE ${SCHEMA}.leave_frame()
SQL SECURITY DEFINER
BEGIN
  DECLARE v_pai CHAR(36) DEFAULT NULL;

  IF @ohmy_dbg_session IS NOT NULL THEN
    SELECT parent_id INTO v_pai
      FROM ${SCHEMA}.frames
     WHERE id = @ohmy_dbg_frame;

    SET @ohmy_dbg_frame = v_pai;
  END IF;
END
`

const CRIAR_ABORTAR = `
CREATE PROCEDURE ${SCHEMA}.abortar(IN p_motivo VARCHAR(64))
SQL SECURITY DEFINER
BEGIN
  IF @ohmy_dbg_session IS NOT NULL THEN
    UPDATE ${SCHEMA}.control
       SET abort_reason = p_motivo
     WHERE session_id = @ohmy_dbg_session;
  END IF;

  -- MySQL 5.1 nao tem SIGNAL: o erro de tabela inexistente aborta a rotina
  -- instrumentada e o runner traduz o motivo lido de control.abort_reason.
  SELECT 1 FROM ${SCHEMA}.__abortar_inexistente;
END
`

function identificador(valor: string): string {
  return `\`${valor.replace(/`/g, '``')}\``
}

function alvo(banco: string, rotina: string): string {
  return `${identificador(banco)}.${identificador(rotina)}`
}

function mensagemDe(falha: unknown): string {
  return falha instanceof Error ? falha.message : String(falha)
}

function hash(texto: string): string {
  return createHash('sha256').update(texto).digest('hex')
}

/** Prefixa o nome da rotina com o schema, já que SHOW CREATE não qualifica. */
function qualificarDdl(ddl: string, banco: string): string {
  const encontrado = /(\bPROCEDURE\s+)(`[^`]+`|[A-Za-z0-9_$]+)/i.exec(ddl)
  if (!encontrado) return ddl

  const apos = encontrado.index + encontrado[0].length
  if (/^\s*\./.test(ddl.slice(apos))) return ddl

  const nome = encontrado[2].replace(/`/g, '')
  return (
    ddl.slice(0, encontrado.index) +
    encontrado[1] +
    identificador(banco) +
    '.' +
    identificador(nome) +
    ddl.slice(apos)
  )
}

async function garantirColuna(
  conexao: Connection,
  tabela: string,
  coluna: string,
  definicao: string
): Promise<void> {
  const [linhas] = await conexao.query(
    `SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [SCHEMA, tabela, coluna]
  )
  if ((linhas as unknown[]).length === 0) {
    await conexao.query(
      `ALTER TABLE ${SCHEMA}.${identificador(tabela)} ADD COLUMN ${identificador(
        coluna
      )} ${definicao}`
    )
  }
}

/**
 * Encerra sessões que ficaram pausadas por uma queda do app: mata a thread,
 * restaura as rotinas originais gravadas em ohmy_dbg.routines e marca a sessão
 * como encerrada. Sessões do processo atual são preservadas.
 */
function processoVivo(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (falha) {
    return (falha as NodeJS.ErrnoException).code === 'EPERM'
  }
}

async function limparSessoesOrfas(conexao: Connection): Promise<void> {
  const [linhas] = await conexao.query(
    `SELECT id, thread_id, process_id
       FROM ${SCHEMA}.sessions
      WHERE status = 'running'
        AND (process_id IS NULL OR process_id <> ?)`,
    [process.pid]
  )

  for (const linha of linhas as Array<Record<string, unknown>>) {
    const sessaoId = String(linha.id)
    const threadId = Number(linha.thread_id)
    const pidSessao = Number(linha.process_id)
    // Outra instância viva do app pode estar usando esta sessão; não mexe.
    if (pidSessao > 0 && pidSessao !== process.pid && processoVivo(pidSessao)) {
      continue
    }

    if (Number.isFinite(threadId) && threadId > 0) {
      // Confere se a thread ainda é a sessão pausada no engine. IDs podem ser
      // reutilizados depois de um reinício do servidor; matar outra consulta
      // seria pior do que deixar a rotina instrumentada.
      const [threads] = await conexao
        .query(
          `SELECT DB, INFO FROM information_schema.PROCESSLIST WHERE ID = ?`,
          [Math.trunc(threadId)]
        )
        .catch(() => [[], []])
      const thread = (threads as Array<Record<string, unknown>>)[0]
      const info = String(thread?.INFO ?? '')
      const bancoThread = String(thread?.DB ?? '')
      if (
        info.includes('SLEEP') ||
        info.includes('ohmy_dbg') ||
        bancoThread === SCHEMA
      ) {
        await conexao
          .query(`KILL ${Math.trunc(threadId)}`)
          .then(() => esperarThreadEncerrar(conexao, threadId))
          .catch(() => undefined)
      }
    }

    const [rotinas] = await conexao.query(
      `SELECT schema_name, routine_name, original_ddl, temporary
         FROM ${SCHEMA}.routines
        WHERE session_id = ?`,
      [sessaoId]
    )

    for (const rotina of rotinas as Array<Record<string, unknown>>) {
      const banco = String(rotina.schema_name)
      const nome = String(rotina.routine_name)
      try {
        await conexao.query(`DROP PROCEDURE IF EXISTS ${alvo(banco, nome)}`)
        if (Number(rotina.temporary) !== 1) {
          await conexao.query(qualificarDdl(String(rotina.original_ddl), banco))
        }
      } catch {
        // A rotina pode ter sido removida manualmente; segue para as outras.
      }
    }

    await conexao
      .query(
        `UPDATE ${SCHEMA}.sessions
            SET status = 'error', finished_at = NOW(),
                error_text = 'Sessão órfã encerrada na inicialização'
          WHERE id = ?`,
        [sessaoId]
      )
      .catch(() => undefined)
    await conexao
      .query(
        `UPDATE ${SCHEMA}.control
            SET status = 'cancelled', action = 'stop', updated_at = NOW()
          WHERE session_id = ?`,
        [sessaoId]
      )
      .catch(() => undefined)
    await conexao
      .query(`DELETE FROM ${SCHEMA}.breakpoints WHERE session_id = ?`, [sessaoId])
      .catch(() => undefined)
  }
}

/** GET DIAGNOSTICS so existe a partir do MySQL 5.6/MariaDB 10. */
function suportaGetDiagnostics(versao: string): boolean {
  const limpa = versao.replace(/^5\.5\.5-/, '')
  const encontrado = /(\d+)\.(\d+)\.(\d+)/.exec(limpa)
  if (!encontrado) return false
  const maior = Number(encontrado[1])
  const menor = Number(encontrado[2])
  return maior > 5 || (maior === 5 && menor >= 6)
}

function criarCheckpoint(detalhado: boolean): string {
  return CRIAR_CHECKPOINT.replace(
    '__CAPTURA_ERRO__',
    detalhado
      ? 'GET DIAGNOSTICS CONDITION 1 v_msg = MESSAGE_TEXT;'
      : "SET v_msg = 'Expressao invalida';"
  )
}

/** KILL e assincrono; espera a thread sumir antes de recriar rotinas. */
async function esperarThreadEncerrar(
  conexao: Connection,
  threadId: number
): Promise<void> {
  for (let i = 0; i < 50; i++) {
    const [threads] = await conexao
      .query('SELECT 1 FROM information_schema.PROCESSLIST WHERE ID = ?', [
        Math.trunc(threadId)
      ])
      .catch(() => [[], []])
    if ((threads as unknown[]).length === 0) return
    await new Promise((resolver) => setTimeout(resolver, 100))
  }
}

async function garantirAmbiente(conexao: Connection): Promise<void> {
  // Evita travar para sempre atrás de um metadata lock de uma sessão órfã.
  // MySQL 5.5+; no 5.1 (sem metadata locks) o comando simplesmente falha.
  await conexao.query('SET SESSION lock_wait_timeout = 15').catch(() => undefined)

  const [caracteres] = await conexao.query(
    'SELECT @@character_set_connection AS cs'
  )
  const charset =
    String((caracteres as Array<{ cs?: string }>)[0]?.cs ?? '') === 'utf8mb4'
      ? 'utf8mb4'
      : 'utf8'

  await conexao.query(
    `CREATE DATABASE IF NOT EXISTS ${identificador(
      SCHEMA
    )} DEFAULT CHARACTER SET ${charset}`
  )

  // Só o necessário para localizar e encerrar sessões órfãs antes de qualquer
  // DDL que possa estar bloqueado pelos locks dessas sessões.
  await conexao.query(CRIAR_SESSOES)
  await conexao.query(CRIAR_ROTINAS)
  await garantirColuna(conexao, 'sessions', 'profile_id', 'VARCHAR(64) NULL')
  await garantirColuna(conexao, 'sessions', 'thread_id', 'BIGINT NULL')
  await garantirColuna(conexao, 'sessions', 'process_id', 'BIGINT NULL')
  await garantirColuna(
    conexao,
    'routines',
    'temporary',
    'TINYINT NOT NULL DEFAULT 0'
  )

  await limparSessoesOrfas(conexao)

  await conexao.query(CRIAR_FRAMES)
  await conexao.query(CRIAR_EVENTS)
  await conexao.query(CRIAR_CONTROLE)
  await conexao.query(CRIAR_BREAKPOINTS)
  await conexao.query(CRIAR_META)

  // Migra tabelas criadas por versões anteriores do POC.
  await garantirColuna(conexao, 'control', 'cursor_stmt', 'INT NULL')
  await garantirColuna(conexao, 'control', 'cursor_module', 'VARCHAR(128) NULL')
  await garantirColuna(conexao, 'control', 'current_module', 'VARCHAR(128) NULL')
  await garantirColuna(conexao, 'control', 'current_frame', 'CHAR(36) NULL')
  await garantirColuna(conexao, 'control', 'start_depth', 'INT NULL')
  await garantirColuna(conexao, 'control', 'sleep_ms', 'INT NOT NULL DEFAULT 20')
  await garantirColuna(
    conexao,
    'control',
    'pause_timeout_ms',
    'INT NOT NULL DEFAULT 300000'
  )
  await garantirColuna(conexao, 'control', 'event_count', 'INT NOT NULL DEFAULT 0')
  await garantirColuna(conexao, 'control', 'max_events', 'INT NOT NULL DEFAULT 100000')
  await garantirColuna(
    conexao,
    'breakpoints',
    'temporary',
    'TINYINT NOT NULL DEFAULT 0'
  )
  await garantirColuna(
    conexao,
    'control',
    'eval_id',
    'BIGINT NOT NULL DEFAULT 0'
  )
  await garantirColuna(conexao, 'control', 'eval_expr', 'TEXT NULL')
  await garantirColuna(conexao, 'control', 'eval_status', 'VARCHAR(16) NULL')
  await garantirColuna(conexao, 'control', 'eval_result', 'LONGTEXT NULL')
  await garantirColuna(conexao, 'control', 'eval_error', 'TEXT NULL')
  await garantirColuna(conexao, 'control', 'abort_reason', 'VARCHAR(64) NULL')

  const [versao] = await conexao.query(
    `SELECT valor FROM ${SCHEMA}.meta WHERE chave = 'engine'`
  )
  const atual = (versao as Array<{ valor?: string }>)[0]?.valor ?? ''
  const precisaAtualizar = atual !== ENGINE_VERSION

  if (precisaAtualizar) {
    for (const sessao of sessoesInterativas.values()) {
      if (sessao.ativa) {
        throw new Error(
          'O engine de debug foi atualizado. Encerre as sessões de debug abertas e tente novamente.'
        )
      }
    }
  }

  const [versaoLinhas] = await conexao.query('SELECT VERSION() AS versao')
  const versaoServidor = String(
    (versaoLinhas as Array<{ versao?: string }>)[0]?.versao ?? ''
  )

  const procedimentos: Array<[string, string]> = [
    ['trace', CRIAR_TRACE],
    ['checkpoint', criarCheckpoint(suportaGetDiagnostics(versaoServidor))],
    ['enter_frame', CRIAR_ENTER_FRAME],
    ['leave_frame', CRIAR_LEAVE_FRAME],
    ['abortar', CRIAR_ABORTAR]
  ]

  for (const [nome, sql] of procedimentos) {
    const [existentes] = await conexao.query(
      `SELECT ROUTINE_NAME FROM information_schema.ROUTINES
        WHERE ROUTINE_SCHEMA = ? AND ROUTINE_NAME = ?`,
      [SCHEMA, nome]
    )
    const existe = (existentes as unknown[]).length > 0
    if (precisaAtualizar || !existe) {
      if (existe) await conexao.query(`DROP PROCEDURE IF EXISTS ${SCHEMA}.${nome}`)
      await conexao.query(sql)
    }
  }

  if (precisaAtualizar) {
    await conexao.query(
      `INSERT INTO ${SCHEMA}.meta (chave, valor) VALUES ('engine', ?)
       ON DUPLICATE KEY UPDATE valor = VALUES(valor)`,
      [ENGINE_VERSION]
    )
  }

  // Retenção simples: não deixa eventos/sessões de testes antigos crescendo.
  await conexao
    .query(
      `DELETE FROM ${SCHEMA}.events
        WHERE occurred_at < NOW() - INTERVAL ${RETENCAO_DIAS} DAY`
    )
    .catch(() => undefined)
  await conexao
    .query(
      `DELETE FROM ${SCHEMA}.breakpoints
        WHERE session_id IN (
          SELECT id FROM ${SCHEMA}.sessions
           WHERE started_at < NOW() - INTERVAL ${RETENCAO_DIAS} DAY
        )`
    )
    .catch(() => undefined)
  await conexao
    .query(
      `DELETE FROM ${SCHEMA}.routines
        WHERE session_id IN (
          SELECT id FROM ${SCHEMA}.sessions
           WHERE started_at < NOW() - INTERVAL ${RETENCAO_DIAS} DAY
        )`
    )
    .catch(() => undefined)
  await conexao
    .query(
      `DELETE FROM ${SCHEMA}.frames
        WHERE session_id IN (
          SELECT id FROM ${SCHEMA}.sessions
           WHERE started_at < NOW() - INTERVAL ${RETENCAO_DIAS} DAY
        )`
    )
    .catch(() => undefined)
  await conexao
    .query(
      `DELETE FROM ${SCHEMA}.control
        WHERE session_id IN (
          SELECT id FROM ${SCHEMA}.sessions
           WHERE started_at < NOW() - INTERVAL ${RETENCAO_DIAS} DAY
        )`
    )
    .catch(() => undefined)
  await conexao
    .query(
      `DELETE FROM ${SCHEMA}.sessions
        WHERE started_at < NOW() - INTERVAL ${RETENCAO_DIAS} DAY
          AND status <> 'running'`
    )
    .catch(() => undefined)
}

async function lerEventos(
  conexao: Connection | Pool,
  sessaoId: string,
  depoisDe = 0
): Promise<EventoTrace[]> {
  const [linhas] = await conexao.query(
    `SELECT id, session_id AS sessaoId, frame_id AS frameId,
            event AS evento, module_name AS modulo, stmt_id AS instrucao,
            line_no AS linha, row_count AS linhas,
            variables_json AS variaveis, message AS mensagem,
            occurred_at AS em
       FROM ${SCHEMA}.events
      WHERE session_id = ? AND id > ?
      ORDER BY id`,
    [sessaoId, depoisDe]
  )

  return (linhas as Array<Record<string, unknown>>).map((linha) => ({
    id: Number(linha.id),
    sessaoId: String(linha.sessaoId),
    frameId: linha.frameId ? String(linha.frameId) : null,
    evento: String(linha.evento),
    modulo: String(linha.modulo),
    instrucao:
      linha.instrucao === null || linha.instrucao === undefined
        ? null
        : Number(linha.instrucao),
    linha:
      linha.linha === null || linha.linha === undefined
        ? null
        : Number(linha.linha),
    linhas:
      linha.linhas === null || linha.linhas === undefined
        ? null
        : Number(linha.linhas),
    variaveis:
      linha.variaveis === null || linha.variaveis === undefined
        ? null
        : String(linha.variaveis),
    mensagem:
      linha.mensagem === null || linha.mensagem === undefined
        ? null
        : String(linha.mensagem),
    em: new Date(String(linha.em)).toISOString()
  }))
}

/**
 * Le o formato atual (nome=HEX;nome2=HEX) e, por compatibilidade, o JSON das
 * sessoes antigas. HEX evita depender de JSON_OBJECT (indisponivel no 5.1).
 */
function lerVariaveis(
  texto: string | null | undefined
): Record<string, string | null> | null {
  if (!texto) return null
  const limpo = texto.trim()
  const normalizado: Record<string, string | null> = {}

  if (limpo.startsWith('{')) {
    try {
      const dados = JSON.parse(limpo) as Record<string, unknown>
      for (const [chave, valor] of Object.entries(dados)) {
        normalizado[chave] =
          valor === null || valor === undefined ? null : String(valor)
      }
      return normalizado
    } catch {
      return null
    }
  }

  for (const parte of limpo.split(';')) {
    if (!parte) continue
    const separador = parte.indexOf('=')
    if (separador <= 0) continue
    const nome = parte.slice(0, separador)
    const hex = parte.slice(separador + 1)
    normalizado[nome] =
      hex === '~' ? null : Buffer.from(hex, 'hex').toString('utf8')
  }

  return normalizado
}

interface PlanoRotina {
  banco: string
  rotina: string
  modulo: string
  original: string
  instrumentada: ProcedureInstrumentada
  temporaria: boolean
  aplicada: boolean
  restaurada: boolean
  /** Definição efetivamente aplicada (SHOW CREATE após o CREATE). */
  aplicadaDdl?: string
  aplicadaHash?: string
}

interface SessaoInterativa {
  pedido: PedidoInicioDebug
  conexaoId: string
  conexao: Connection
  sessaoId: string
  frameId: string
  planos: PlanoRotina[]
  pontos: ProcedureInstrumentada['pontos']
  parametros: ParametroDebug[]
  variaveis: string[]
  argumentos: string[]
  valores: Array<string | null>
  parametrosFinais: Record<string, string | null> | null
  resultados: ResultadoDebug[]
  avisos: string[]
  ultimoEvalId: number
  ativa: boolean
  finalizando: boolean
  cancelada: boolean
  status: EstadoSessaoDebug
  restaurada: boolean
  erro?: string
  erroRestauracao?: string
}

const sessoesInterativas = new Map<string, SessaoInterativa>()

async function lerDefinicaoRotina(
  conexao: Connection,
  banco: string,
  rotina: string
): Promise<string | null> {
  try {
    const [linhas] = await conexao.query(
      `SHOW CREATE PROCEDURE ${alvo(banco, rotina)}`
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    const ddl = linha?.['Create Procedure'] ?? linha?.['Create Function']
    return ddl ? String(ddl) : null
  } catch {
    return null
  }
}

/** Monta o plano de instrumentação, incluindo as procedures chamadas por CALL. */
async function montarPlano(
  conexao: Connection,
  pedido: PedidoInicioDebug
): Promise<PlanoRotina[]> {
  const vistos = new Set<string>()
  const planos = new Map<string, PlanoRotina>()
  const fila: Array<{
    banco: string
    rotina: string
    ddl: string
    raiz: boolean
    temporaria: boolean
  }> = [
    {
      banco: pedido.banco,
      rotina: pedido.rotina,
      ddl: pedido.ddlOriginal,
      raiz: true,
      temporaria: Boolean(pedido.temporaria)
    }
  ]

  while (fila.length > 0 && planos.size < MAX_MODULOS) {
    const item = fila.shift()
    if (!item) break
    const chave = `${item.banco}.${item.rotina}`.toLowerCase()
    if (vistos.has(chave)) continue
    vistos.add(chave)

    if (ddlPareceInstrumentada(item.ddl)) {
      throw new Error(
        `A rotina ${item.banco}.${item.rotina} já está instrumentada por outra sessão de debug. Encerre-a ou restaure a rotina antes de continuar.`
      )
    }

    let instrumentada: ProcedureInstrumentada
    try {
      instrumentada = instrumentarProcedure(item.banco, item.rotina, item.ddl)
    } catch (falha) {
      if (item.raiz) throw falha
      continue
    }

    planos.set(chave, {
      banco: item.banco,
      rotina: item.rotina,
      modulo: `${item.banco}.${item.rotina}`,
      original: item.ddl,
      instrumentada,
      temporaria: item.temporaria,
      aplicada: false,
      restaurada: false
    })

    for (const chamada of instrumentada.chamadas) {
      const chaveChamada = `${chamada.banco}.${chamada.rotina}`.toLowerCase()
      if (vistos.has(chaveChamada)) continue
      const ddl = await lerDefinicaoRotina(conexao, chamada.banco, chamada.rotina)
      if (ddl) {
        fila.push({
          banco: chamada.banco,
          rotina: chamada.rotina,
          ddl,
          raiz: false,
          temporaria: false
        })
      }
    }
  }

  const modulos = [...planos.values()].map((plano) => plano.modulo)
  for (const plano of planos.values()) {
    plano.instrumentada = instrumentarProcedure(
      plano.banco,
      plano.rotina,
      plano.original,
      { instrumentadas: modulos }
    )
  }

  return [...planos.values()]
}

async function aplicarPlano(
  conexao: Connection,
  plano: PlanoRotina
): Promise<void> {
  await conexao.query(
    `DROP PROCEDURE IF EXISTS ${alvo(plano.banco, plano.rotina)}`
  )
  // A rotina já foi removida: mesmo que o CREATE abaixo falhe, o finally
  // precisa recriar a original.
  plano.aplicada = true
  await conexao.query(qualificarDdl(plano.instrumentada.ddl, plano.banco))

  const aplicada = await lerDefinicaoRotina(conexao, plano.banco, plano.rotina)
  if (aplicada) {
    plano.aplicadaDdl = aplicada
    plano.aplicadaHash = hash(aplicada)
  }
}

async function restaurarPlanos(
  conexao: Connection,
  planos: PlanoRotina[]
): Promise<string | undefined> {
  let erro: string | undefined

  for (const plano of [...planos].reverse()) {
    if (!plano.aplicada || plano.restaurada) continue
    try {
      if (!plano.temporaria && plano.aplicadaHash) {
        const atual = await lerDefinicaoRotina(
          conexao,
          plano.banco,
          plano.rotina
        )
        if (atual && hash(atual) !== plano.aplicadaHash) {
          erro = `${erro ? `${erro}\n` : ''}${plano.modulo}: a rotina foi alterada durante o debug; a definição original não foi aplicada automaticamente.`
          continue
        }
      }

      await conexao.query(
        `DROP PROCEDURE IF EXISTS ${alvo(plano.banco, plano.rotina)}`
      )
      if (!plano.temporaria) {
        await conexao.query(qualificarDdl(plano.original, plano.banco))
      }
      plano.restaurada = true
    } catch (falha) {
      erro = `${erro ? `${erro}\n` : ''}${plano.modulo}: ${mensagemDe(falha)}`
    }
  }

  return erro
}

async function finalizarSessao(sessao: SessaoInterativa): Promise<void> {
  const { pedido } = sessao

  sessao.finalizando = true

  let erroRestauracao: string | undefined

  try {
    await sessao.conexao.query('ROLLBACK').catch(() => undefined)
    erroRestauracao = await restaurarPlanos(sessao.conexao, sessao.planos)
  } catch (falha) {
    erroRestauracao = mensagemDe(falha)
  }

  if (erroRestauracao) {
    // A conexão de debug pode ter caído (rede/KILL). Tenta restaurar por uma
    // conexão nova antes de desistir.
    const conexaoNovaId = `debug-restore-${randomUUID()}`
    const conexaoNova = await conexaoDaAba(
      pedido.perfilId,
      conexaoNovaId,
      pedido.banco
    ).catch(() => null)
    if (conexaoNova) {
      erroRestauracao = await restaurarPlanos(conexaoNova, sessao.planos).catch(
        (falha) => mensagemDe(falha)
      )
      await fecharConexaoAba(pedido.perfilId, conexaoNovaId).catch(
        () => undefined
      )
    }
  }

  sessao.erroRestauracao = erroRestauracao
  sessao.restaurada = !sessao.erroRestauracao

  if (sessao.cancelada) sessao.status = 'cancelled'
  else if (sessao.status === 'running' || sessao.status === 'paused') {
    sessao.status = sessao.erro ? 'error' : 'done'
  }

  sessao.ativa = false
  sessao.finalizando = false

  const meta = obterMeta(pedido.perfilId)
  await meta
    .query(
      `UPDATE ${SCHEMA}.control
          SET status = ?, updated_at = NOW()
        WHERE session_id = ?`,
      [sessao.status, sessao.sessaoId]
    )
    .catch(() => undefined)
  await meta
    .query(
      `UPDATE ${SCHEMA}.sessions
          SET status = ?, finished_at = NOW(), error_text = ?
        WHERE id = ?`,
      [sessao.status, sessao.erro ?? null, sessao.sessaoId]
    )
    .catch(() => undefined)
  await meta
    .query(`DELETE FROM ${SCHEMA}.breakpoints WHERE session_id = ?`, [
      sessao.sessaoId
    ])
    .catch(() => undefined)

  await fecharConexaoAba(pedido.perfilId, sessao.conexaoId).catch(
    () => undefined
  )

  const temporizador = setTimeout(() => {
    const atual = sessoesInterativas.get(sessao.sessaoId)
    if (atual && !atual.ativa) sessoesInterativas.delete(sessao.sessaoId)
  }, 5 * 60 * 1000)
  temporizador.unref?.()
}

function normalizarResultados(
  retorno: unknown,
  campos: unknown
): ResultadoDebug[] {
  const retornoArray = Array.isArray(retorno)
  const camposColunas =
    Array.isArray(campos) &&
    campos.length > 0 &&
    campos.every(
      (campo) => campo && typeof campo === 'object' && 'name' in campo
    )
  // mysql2 devolve [rows, fields] para um único result set e [rows[], fields[]]
  // para múltiplos (CALL com vários SELECTs).
  const pareceLinhas =
    retornoArray && (retorno.length === 0 || !Array.isArray(retorno[0]))
  const unicoResultado =
    retornoArray &&
    pareceLinhas &&
    (camposColunas || retorno.length > 0)
  const lista = unicoResultado
    ? [retorno]
    : retornoArray
      ? retorno
      : [retorno]
  const fieldSets = unicoResultado
    ? [campos]
    : Array.isArray(campos)
      ? campos
      : [campos]
  const resultados: ResultadoDebug[] = []
  const limite = 200

  lista.forEach((item, indice) => {
    if (!Array.isArray(item)) return
    const linhas = item as Array<Record<string, unknown>>
    const fields = fieldSets[indice]
    const colunas =
      Array.isArray(fields) && fields.length > 0
        ? (fields as Array<{ name?: string }>).map((field) =>
            String(field.name ?? '?')
          )
        : linhas.length > 0
          ? Object.keys(linhas[0])
          : []

    const valores = linhas.slice(0, limite).map((linha) =>
      colunas.map((coluna) => {
        const valor = linha[coluna]
        if (valor === null || valor === undefined) return 'NULL'
        if (Buffer.isBuffer(valor)) return valor.toString('hex')
        if (valor instanceof Date) return valor.toISOString()
        return String(valor)
      })
    )

    resultados.push({
      colunas,
      linhas: valores,
      truncado: linhas.length > limite
    })
  })

  return resultados
}

async function inserirEventoErro(
  sessao: SessaoInterativa,
  mensagem: string
): Promise<void> {
  try {
    const meta = obterMeta(sessao.pedido.perfilId)
    const [linhas] = await meta.query(
      `SELECT current_stmt, current_line, current_module, current_frame
         FROM ${SCHEMA}.control WHERE session_id = ?`,
      [sessao.sessaoId]
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    await meta.query(
      `INSERT INTO ${SCHEMA}.events
         (session_id, frame_id, event, module_name, stmt_id, line_no,
          row_count, variables_json, message, occurred_at)
       VALUES (?, ?, 'error', ?, ?, ?, NULL, NULL, ?, NOW())`,
      [
        sessao.sessaoId,
        linha?.current_frame ? String(linha.current_frame) : sessao.frameId,
        linha?.current_module ? String(linha.current_module) : '',
        linha?.current_stmt === null || linha?.current_stmt === undefined
          ? null
          : Number(linha.current_stmt),
        linha?.current_line === null || linha?.current_line === undefined
          ? null
          : Number(linha.current_line),
        mensagem
      ]
    )
  } catch {
    // O evento de erro é informativo; a falha original já será mostrada.
  }
}

async function rodarSessao(sessao: SessaoInterativa): Promise<void> {
  const { pedido, conexao } = sessao
  let transacao = false

  try {
    await conexao.query(
      'SET @ohmy_dbg_session = ?, @ohmy_dbg_frame = ?',
      [sessao.sessaoId, sessao.frameId]
    )

    for (let i = 0; i < sessao.argumentos.length; i++) {
      await conexao.query(`SET @ohmy_dbg_arg${i} = ?`, [sessao.valores[i] ?? null])
    }

    if (pedido.rollback !== false) {
      await conexao.query('START TRANSACTION')
      transacao = true
    }

    const [retorno, campos] = await conexao.query(
      `/* ohmy_dbg:${sessao.sessaoId} */ CALL ${alvo(
        pedido.banco,
        pedido.rotina
      )}(${sessao.argumentos.join(', ')})`
    )
    sessao.resultados = normalizarResultados(retorno, campos)

    try {
      const [avisos] = await conexao.query('SHOW WARNINGS')
      sessao.avisos = (avisos as Array<Record<string, unknown>>).map(
        (aviso) =>
          `${String(aviso.Level ?? '')}: ${String(aviso.Message ?? '')}`
      )
    } catch {
      sessao.avisos = []
    }

    if (sessao.argumentos.length > 0) {
      const colunas = sessao.parametros
        .map((parametro, i) => `@ohmy_dbg_arg${i} AS ${identificador(`p${i}`)}`)
        .join(', ')
      const [linhas] = await conexao.query(`SELECT ${colunas}`)
      const linha = (linhas as Array<Record<string, unknown>>)[0]
      if (linha) {
        const valores: Record<string, string | null> = {}
        sessao.parametros.forEach((parametro, i) => {
          const valor = linha[`p${i}`]
          valores[parametro.nome] =
            valor === null || valor === undefined ? null : String(valor)
        })
        sessao.parametrosFinais = valores
      }
    }
  } catch (falha) {
    sessao.erro = mensagemDe(falha)
    try {
      const meta = obterMeta(pedido.perfilId)
      const [linhas] = await meta.query(
        `SELECT action, abort_reason
           FROM ${SCHEMA}.control WHERE session_id = ?`,
        [sessao.sessaoId]
      )
      const registro = (
        linhas as Array<{ action?: string; abort_reason?: string | null }>
      )[0]
      const acao = registro?.action
      const motivo =
        registro?.abort_reason === null || registro?.abort_reason === undefined
          ? undefined
          : String(registro.abort_reason)
      if (acao === 'stop') {
        sessao.cancelada = true
        if (motivo && motivo !== 'Debug stopped') {
          sessao.erro = motivo
        } else if (
          motivo === 'Debug stopped' ||
          /debug stopped|interrupted|killed/i.test(sessao.erro)
        ) {
          sessao.erro = undefined
        }
      }
    } catch {
      // A sessão continua "running" até a restauração terminar; o estado final
      // (error/cancelled) é publicado por finalizarSessao.
    }
    if (!sessao.cancelada) {
      await inserirEventoErro(sessao, sessao.erro ?? mensagemDe(falha))
    }
  } finally {
    if (transacao) await conexao.query('ROLLBACK').catch(() => undefined)
    await finalizarSessao(sessao)
  }
}

async function gravarBreakpoints(
  sessao: SessaoInterativa,
  breakpoints: BreakpointDebug[]
): Promise<void> {
  const meta = obterMeta(sessao.pedido.perfilId)
  await meta.query(
    `DELETE FROM ${SCHEMA}.breakpoints WHERE session_id = ?`,
    [sessao.sessaoId]
  )

  const vistos = new Set<string>()
  for (const ponto of breakpoints) {
    const linha = Math.trunc(Number(ponto.linha))
    if (!ponto.modulo || !Number.isFinite(linha) || linha <= 0) continue
    const chave = `${ponto.modulo}:${linha}`
    if (vistos.has(chave)) continue
    vistos.add(chave)

    // Só linhas instrumentadas têm checkpoint; as demais são ignoradas.
    const alvo = sessao.pontos.find(
      (item) => item.modulo === ponto.modulo && item.linha === linha
    )
    if (!alvo) continue

    let condicao = ponto.condicao?.trim() || null
    if (condicao) {
      try {
        condicao = reescreverExpressao(condicao, alvo.variaveis)
      } catch (falha) {
        throw new Error(`Breakpoint L${linha}: ${mensagemDe(falha)}`)
      }
    }

    const ignorarAte =
      ponto.ignorarAte && ponto.ignorarAte > 0
        ? Math.trunc(ponto.ignorarAte)
        : null
    const log = ponto.log?.trim() || null

    await meta.query(
      `INSERT INTO ${SCHEMA}.breakpoints
         (session_id, module_name, line_no, condicao, ignorar_ate,
          log_message, enabled, temporary, hits)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        sessao.sessaoId,
        ponto.modulo,
        linha,
        condicao,
        ignorarAte,
        log,
        ponto.ativo === false ? 0 : 1,
        ponto.temporario ? 1 : 0
      ]
    )
  }
}

/** Cria o schema/tabelas/procedures de debug no servidor conectado. */
export async function prepararAmbienteDebug(
  perfilId: string
): Promise<{ schema: string }> {
  const conexaoId = `debug-setup-${randomUUID()}`
  const conexao = await conexaoDaAba(perfilId, conexaoId)

  try {
    await garantirAmbiente(conexao)
    return { schema: SCHEMA }
  } finally {
    await fecharConexaoAba(perfilId, conexaoId).catch(() => undefined)
  }
}

/**
 * Executa uma procedure já instrumentada em uma conexão dedicada, lê o trace e
 * restaura a definição original. Modo passivo, sem pausa/breakpoints.
 */
export async function executarTrace(pedido: PedidoTrace): Promise<ResultadoTrace> {
  const conexaoId = `debug-${randomUUID()}`
  const sessaoId = randomUUID()
  const frameId = randomUUID()
  const conexao = await conexaoDaAba(perfilIdDoPedido(pedido), conexaoId, pedido.banco)

  let eventos: EventoTrace[] = []
  let restaurada = false
  let erro: string | undefined
  let erroRestauracao: string | undefined
  let objetoRemovido = false
  let transacao = false

  const alvoRotina = alvo(pedido.banco, pedido.rotina)

  try {
    await garantirAmbiente(conexao)

    await conexao.query(
      `INSERT INTO ${SCHEMA}.sessions
         (id, conexao_id, profile_id, thread_id, process_id, schema_name,
          routine_name, routine_type, app_version, status, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PROCEDURE', ?, 'running', NOW())`,
      [
        sessaoId,
        conexaoId,
        pedido.perfilId,
        conexao.threadId ?? null,
        process.pid,
        pedido.banco,
        pedido.rotina,
        app.getVersion()
      ]
    )
    await conexao.query(
      `INSERT INTO ${SCHEMA}.frames
         (id, session_id, parent_id, module_name, depth, created_at)
       VALUES (?, ?, NULL, ?, 0, NOW())`,
      [frameId, sessaoId, `${pedido.banco}.${pedido.rotina}`]
    )

    await conexao.query(`DROP PROCEDURE IF EXISTS ${alvoRotina}`)
    objetoRemovido = true
    await conexao.query(pedido.ddlInstrumentado)

    await conexao.query(
      'SET @ohmy_dbg_session = ?, @ohmy_dbg_frame = ?',
      [sessaoId, frameId]
    )

    if (pedido.rollback !== false) {
      await conexao.query('START TRANSACTION')
      transacao = true
    }

    try {
      await conexao.query(`/* ohmy_dbg:${sessaoId} */ CALL ${alvoRotina}()`)
    } catch (falha) {
      erro = mensagemDe(falha)
    }

    eventos = await lerEventos(conexao, sessaoId)
  } catch (falha) {
    erro = mensagemDe(falha)
    eventos = await lerEventos(conexao, sessaoId).catch(() => [])
  } finally {
    if (transacao) {
      await conexao.query('ROLLBACK').catch(() => undefined)
    }

    try {
      if (objetoRemovido) {
        await conexao.query(`DROP PROCEDURE IF EXISTS ${alvoRotina}`)
        await conexao.query(`${pedido.ddlOriginal.trim().replace(/;+$/, '')};`)
        restaurada = true
      }
    } catch (falha) {
      erroRestauracao = mensagemDe(falha)
    }

    await conexao
      .query(
        `UPDATE ${SCHEMA}.sessions
            SET status = ?, finished_at = NOW(), error_text = ?
          WHERE id = ?`,
        [erro ? 'error' : 'done', erro ?? null, sessaoId]
      )
      .catch(() => undefined)

    await fecharConexaoAba(perfilIdDoPedido(pedido), conexaoId).catch(
      () => undefined
    )
  }

  return { sessaoId, eventos, restaurada, erro, erroRestauracao }
}

/** Mantém o tipo do pedido explícito sem depender de variável global. */
function perfilIdDoPedido(pedido: PedidoTrace): string {
  return pedido.perfilId
}

/** Inicia uma sessão interativa; o CALL fica bloqueado nos checkpoints. */
export async function iniciarTraceInterativo(
  pedido: PedidoInicioDebug
): Promise<ResultadoInicioDebug> {
  for (const sessao of sessoesInterativas.values()) {
    if (
      sessao.ativa &&
      sessao.pedido.banco === pedido.banco &&
      sessao.pedido.rotina === pedido.rotina
    ) {
      throw new Error(
        `A rotina ${pedido.banco}.${pedido.rotina} já está em depuração.`
      )
    }
  }

  const conexaoId = `debug-${randomUUID()}`
  const sessaoId = randomUUID()
  const frameId = randomUUID()
  const conexao = await conexaoDaAba(pedido.perfilId, conexaoId, pedido.banco)
  let planos: PlanoRotina[] = []

  try {
    await garantirAmbiente(conexao)

    if (pedido.temporaria && !/^__ohmy_dbg_[A-Za-z0-9_$]+$/.test(pedido.rotina)) {
      throw new Error('Nome inválido para a cópia temporária de debug.')
    }

    // A definição enviada pelo renderer pode ter sido lida antes da limpeza de
    // uma sessão órfã. Relê do servidor para nunca instrumentar uma rotina que
    // já está instrumentada (o que dobraria os CALLs de trace).
    const definicaoAtual = await lerDefinicaoRotina(
      conexao,
      pedido.banco,
      pedido.rotina
    )
    if (pedido.temporaria && definicaoAtual) {
      throw new Error(
        `O nome temporário ${pedido.rotina} já existe; tente novamente.`
      )
    }
    const ddlBase = definicaoAtual ?? pedido.ddlOriginal
    if (ddlPareceInstrumentada(ddlBase)) {
      throw new Error(
        `A rotina ${pedido.banco}.${pedido.rotina} já está instrumentada por outra sessão de debug. Encerre-a ou restaure a rotina antes de continuar.`
      )
    }
    pedido = { ...pedido, ddlOriginal: ddlBase }

    planos = await montarPlano(conexao, pedido)
    const raiz = planos[0]
    if (!raiz) throw new Error('Não foi possível instrumentar a rotina.')

    for (const ativa of sessoesInterativas.values()) {
      if (!ativa.ativa) continue
      const emUso = new Set(
        ativa.planos.map((plano) => plano.modulo.toLowerCase())
      )
      for (const plano of planos) {
        if (emUso.has(plano.modulo.toLowerCase())) {
          throw new Error(
            `A rotina ${plano.modulo} já está em uso por outra sessão de debug.`
          )
        }
      }
    }

    const parametros: ParametroDebug[] = raiz.instrumentada.parametros.map(
      (parametro) => ({
        nome: parametro.nome,
        modo: parametro.modo,
        tipo: parametro.tipo
      })
    )
    const argumentos = parametros.map(
      (_parametro, indice) => `@ohmy_dbg_arg${indice}`
    )
    const valores = parametros.map((parametro) => {
      if (parametro.modo === 'OUT') return null
      const valor = pedido.valores?.[parametro.nome]
      return valor === undefined ? null : valor
    })

    await conexao.query(
      `INSERT INTO ${SCHEMA}.sessions
         (id, conexao_id, profile_id, thread_id, process_id, schema_name,
          routine_name, routine_type, app_version, status, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PROCEDURE', ?, 'running', NOW())`,
      [
        sessaoId,
        conexaoId,
        pedido.perfilId,
        conexao.threadId ?? null,
        process.pid,
        pedido.banco,
        pedido.rotina,
        app.getVersion()
      ]
    )
    await conexao.query(
      `INSERT INTO ${SCHEMA}.frames
         (id, session_id, parent_id, module_name, depth, created_at)
       VALUES (?, ?, NULL, ?, 0, NOW())`,
      [frameId, sessaoId, `${pedido.banco}.${pedido.rotina}`]
    )

    for (const plano of planos) {
      await conexao.query(
        `INSERT INTO ${SCHEMA}.routines
           (id, session_id, schema_name, routine_name, original_ddl,
            original_hash, instrumented_ddl, instrumented_hash, temporary,
            created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          randomUUID(),
          sessaoId,
          plano.banco,
          plano.rotina,
          plano.original,
          hash(plano.original),
          plano.instrumentada.ddl,
          hash(plano.instrumentada.ddl),
          plano.temporaria ? 1 : 0
        ]
      )
    }

    for (const plano of planos) {
      await aplicarPlano(conexao, plano)
      if (plano.aplicadaDdl) {
        await conexao.query(
          `UPDATE ${SCHEMA}.routines
              SET instrumented_ddl = ?, instrumented_hash = ?
            WHERE session_id = ? AND schema_name = ? AND routine_name = ?`,
          [
            plano.aplicadaDdl,
            plano.aplicadaHash,
            sessaoId,
            plano.banco,
            plano.rotina
          ]
        )
      }
    }

    await conexao.query(
      `INSERT INTO ${SCHEMA}.control
         (session_id, action, cursor_stmt, cursor_line, cursor_module,
          breakpoints, status, start_depth, updated_at)
       VALUES (?, 'step_in', NULL, NULL, NULL, NULL, 'running', 0, NOW())`,
      [sessaoId]
    )

    const sessao: SessaoInterativa = {
      pedido,
      conexaoId,
      conexao,
      sessaoId,
      frameId,
      planos,
      pontos: planos.flatMap((plano) => plano.instrumentada.pontos),
      parametros,
      variaveis: raiz.instrumentada.variaveis,
      argumentos,
      valores,
      parametrosFinais: null,
      resultados: [],
      avisos: [],
      ultimoEvalId: Date.now(),
      ativa: true,
      finalizando: false,
      cancelada: false,
      status: 'running',
      restaurada: false
    }
    await gravarBreakpoints(sessao, pedido.breakpoints ?? [])
    sessoesInterativas.set(sessaoId, sessao)
    void rodarSessao(sessao)

    return {
      sessaoId,
      pontos: planos.flatMap((plano) => plano.instrumentada.pontos),
      fontes: Object.fromEntries(
        planos.map((plano) => [plano.modulo, plano.original])
      ),
      variaveis: raiz.instrumentada.variaveis,
      parametros,
      frameRaiz: frameId,
      modulos: planos.map((plano) => plano.modulo)
    }
  } catch (falha) {
    if (planos.some((plano) => plano.aplicada)) {
      const erroRestauracao = await restaurarPlanos(conexao, planos).catch(
        (erro) => mensagemDe(erro)
      )
      await fecharConexaoAba(pedido.perfilId, conexaoId).catch(() => undefined)
      if (erroRestauracao) {
        throw new Error(
          `${mensagemDe(falha)} — falha ao restaurar a rotina: ${erroRestauracao}`
        )
      }
    } else {
      await fecharConexaoAba(pedido.perfilId, conexaoId).catch(() => undefined)
    }
    throw falha
  }
}

export async function estadoTrace(
  sessaoId: string,
  depoisDe = 0
): Promise<EstadoDebug> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')

  const meta = obterMeta(sessao.pedido.perfilId)
  const [controle] = await meta.query(
    `SELECT status, action, current_stmt, current_line, current_module,
            current_frame, cursor_stmt, cursor_line, cursor_module,
            eval_id, eval_status, eval_result, eval_error
       FROM ${SCHEMA}.control
      WHERE session_id = ?`,
    [sessaoId]
  )
  const linha = (controle as Array<Record<string, unknown>>)[0]
  const eventos = await lerEventos(meta, sessaoId, depoisDe)

  const [quadros] = await meta.query(
    `SELECT id, module_name, depth, parent_id
       FROM ${SCHEMA}.frames
      WHERE session_id = ?
      ORDER BY depth, created_at`,
    [sessaoId]
  )
  const todosFrames: FrameDebug[] = (
    quadros as Array<Record<string, unknown>>
  ).map((quadro) => ({
    id: String(quadro.id),
    modulo: String(quadro.module_name),
    profundidade: Number(quadro.depth),
    paiId: quadro.parent_id ? String(quadro.parent_id) : null
  }))
  const porId = new Map(todosFrames.map((frame) => [frame.id, frame]))

  let status: EstadoSessaoDebug = sessao.status
  if (sessao.finalizando) {
    // A rotina ainda está sendo restaurada; não deixa a UI iniciar outra
    // sessão nem consultar a definição antes do fim.
    status = 'running'
  } else if (!sessao.ativa) {
    status = sessao.status
  } else if (linha?.status === 'paused') {
    status = 'paused'
  } else if (sessao.status === 'error' || sessao.status === 'cancelled') {
    status = sessao.status
  } else {
    status = 'running'
  }

  const frameAtual = linha?.current_frame
    ? String(linha.current_frame)
    : sessao.frameId

  // A pilha é a cadeia de pais do frame atual; frames já retornados ficam de
  // fora, mesmo permanecendo na tabela para o histórico.
  const frames: FrameDebug[] = []
  let cursorFrame: string | null = frameAtual
  while (cursorFrame) {
    const frame = porId.get(cursorFrame)
    if (!frame) break
    frames.push(frame)
    cursorFrame = frame.paiId
  }
  frames.reverse()
  let variaveis: Record<string, string | null> | null = null

  if (frameAtual) {
    const [ultimos] = await meta.query(
      `SELECT variables_json
         FROM ${SCHEMA}.events
        WHERE session_id = ? AND frame_id = ? AND variables_json IS NOT NULL
        ORDER BY id DESC
        LIMIT 1`,
      [sessaoId, frameAtual]
    )
    const ultimo = (ultimos as Array<Record<string, unknown>>)[0]
    variaveis = lerVariaveis(
      ultimo?.variables_json === undefined || ultimo?.variables_json === null
        ? null
        : String(ultimo.variables_json)
    )
  }

  const [porFrame] = await meta.query(
    `SELECT e.frame_id, e.variables_json
       FROM ${SCHEMA}.events e
       JOIN (
         SELECT frame_id, MAX(id) AS id
           FROM ${SCHEMA}.events
          WHERE session_id = ?
            AND frame_id IS NOT NULL
            AND variables_json IS NOT NULL
          GROUP BY frame_id
       ) ultimo ON ultimo.id = e.id`,
    [sessaoId]
  )
  const framesAtivos = new Set(frames.map((frame) => frame.id))
  const variaveisPorFrame: Record<string, Record<string, string | null>> = {}
  for (const item of porFrame as Array<Record<string, unknown>>) {
    const id = item.frame_id ? String(item.frame_id) : null
    if (!id || !framesAtivos.has(id)) continue
    const valores = lerVariaveis(
      item.variables_json === null || item.variables_json === undefined
        ? null
        : String(item.variables_json)
    )
    if (valores) variaveisPorFrame[id] = valores
  }

  return {
    sessaoId,
    status,
    eventos,
    linhaAtual:
      linha?.current_line === null || linha?.current_line === undefined
        ? null
        : Number(linha.current_line),
    instrucaoAtual:
      linha?.current_stmt === null || linha?.current_stmt === undefined
        ? null
        : Number(linha.current_stmt),
    moduloAtual: linha?.current_module ? String(linha.current_module) : null,
    frameAtual,
    frames,
    variaveis,
    variaveisPorFrame,
    resultados: sessao.resultados,
    avisos: sessao.avisos,
    avaliacao:
      linha?.eval_id === null || linha?.eval_id === undefined
        ? null
        : {
            id: Number(linha.eval_id),
            status: (String(linha.eval_status ?? 'idle') as AvaliacaoDebug['status']),
            resultado:
              linha.eval_result === null || linha.eval_result === undefined
                ? null
                : String(linha.eval_result),
            erro:
              linha.eval_error === null || linha.eval_error === undefined
                ? null
                : String(linha.eval_error)
          },
    parametrosFinais: sessao.parametrosFinais,
    restaurada: sessao.restaurada,
    erro: sessao.erro,
    erroRestauracao: sessao.erroRestauracao
  }
}

export async function comandoTrace(
  sessaoId: string,
  acao: AcaoDebug,
  linha?: number,
  modulo?: string
): Promise<null> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')

  if (!sessao.ativa || sessao.finalizando) return null

  let acaoBanco: string = acao
  let cursorStmt: number | null = null
  let cursorLine: number | null = null
  let cursorModule: string | null = null

  if (acao === 'step') acaoBanco = 'step_in'
  if (acao === 'run_cursor') {
    const moduloDestino =
      modulo ?? `${sessao.pedido.banco}.${sessao.pedido.rotina}`
    const candidatos = sessao.pontos.filter(
      (item) => item.modulo === moduloDestino
    )
    const alvoLinha = linha ?? 0
    const ponto =
      candidatos.find((item) => item.linha >= alvoLinha) ??
      candidatos[candidatos.length - 1]
    if (!ponto) throw new Error('A rotina não possui instruções executáveis.')
    acaoBanco = 'run_cursor'
    cursorStmt = ponto.id
    cursorLine = ponto.linha
    cursorModule = moduloDestino
  }

  const meta = obterMeta(sessao.pedido.perfilId)
  await meta.query(
    `UPDATE ${SCHEMA}.control
        SET action = ?, cursor_stmt = ?, cursor_line = ?, cursor_module = ?,
            status = CASE WHEN ? = 'stop' THEN status ELSE 'running' END,
            updated_at = NOW()
      WHERE session_id = ?`,
    [acaoBanco, cursorStmt, cursorLine, cursorModule, acao, sessaoId]
  )

  if (acao === 'stop') {
    // Pausado, o checkpoint acorda sozinho em até 50 ms e encerra com a
    // conexão saudável; KILL QUERY só é necessário se a rotina estiver
    // executando uma instrução longa.
    const [linhas] = await meta.query(
      `SELECT status FROM ${SCHEMA}.control WHERE session_id = ?`,
      [sessaoId]
    )
    const pausado =
      (linhas as Array<{ status?: string }>)[0]?.status === 'paused'
    if (!pausado) {
      await cancelarAba(sessao.pedido.perfilId, sessao.conexaoId).catch(
        () => undefined
      )
    }
  }

  return null
}

/** Avalia uma expressão no frame pausado, usando as variáveis espelhadas. */
export async function avaliarExpressao(
  sessaoId: string,
  expressao: string
): Promise<AvaliacaoDebug> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')
  if (!sessao.ativa || sessao.finalizando) {
    throw new Error('A sessão de debug não está ativa.')
  }

  const meta = obterMeta(sessao.pedido.perfilId)
  const [controle] = await meta.query(
    `SELECT status, current_frame FROM ${SCHEMA}.control WHERE session_id = ?`,
    [sessaoId]
  )
  const linhaControle = (controle as Array<Record<string, unknown>>)[0]
  if (linhaControle?.status !== 'paused') {
    throw new Error('Pause a execução antes de avaliar uma expressão.')
  }

  const frameId = linhaControle.current_frame
    ? String(linhaControle.current_frame)
    : sessao.frameId
  const [eventos] = await meta.query(
    `SELECT variables_json
       FROM ${SCHEMA}.events
      WHERE session_id = ? AND frame_id = ? AND variables_json IS NOT NULL
      ORDER BY id DESC
      LIMIT 1`,
    [sessaoId, frameId]
  )
  const ultimo = (eventos as Array<Record<string, unknown>>)[0]
  const variaveis = lerVariaveis(
    ultimo?.variables_json === undefined || ultimo?.variables_json === null
      ? null
      : String(ultimo.variables_json)
  )
  const nomes = variaveis ? Object.keys(variaveis) : []
  const simples = /^[A-Za-z0-9_$]+$/.test(expressao.trim())
  if (simples && !nomes.includes(expressao.trim())) {
    throw new Error(`A variável ${expressao.trim()} não está no escopo atual.`)
  }

  const reescrita = reescreverExpressao(expressao, nomes)
  const id = ++sessao.ultimoEvalId

  await meta.query(
    `UPDATE ${SCHEMA}.control
        SET eval_id = ?, eval_expr = ?, eval_status = 'pending',
            eval_result = NULL, eval_error = NULL, updated_at = NOW()
      WHERE session_id = ?`,
    [id, reescrita, sessaoId]
  )

  const limite = Date.now() + 4000
  while (Date.now() < limite) {
    const [linhas] = await meta.query(
      `SELECT eval_id, eval_status, eval_result, eval_error
         FROM ${SCHEMA}.control WHERE session_id = ?`,
      [sessaoId]
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    if (linha && Number(linha.eval_id) === id) {
      const status = String(linha.eval_status ?? 'idle')
      if (status === 'done' || status === 'error') {
        return {
          id,
          status: status as AvaliacaoDebug['status'],
          resultado:
            linha.eval_result === null || linha.eval_result === undefined
              ? null
              : String(linha.eval_result),
          erro:
            linha.eval_error === null || linha.eval_error === undefined
              ? null
              : String(linha.eval_error)
        }
      }
    }
    await new Promise((resolver) => setTimeout(resolver, 50))
  }

  return {
    id,
    status: 'pending',
    resultado: null,
    erro: 'Tempo esgotado ao avaliar a expressão.'
  }
}

export async function atualizarBreakpoints(
  sessaoId: string,
  breakpoints: BreakpointDebug[]
): Promise<null> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')

  if (sessao.ativa && !sessao.finalizando) {
    await gravarBreakpoints(sessao, breakpoints)
  }

  return null
}

/** Indica se há sessão de debug executando/pausada ou finalizando. */
export function temSessoesDebugAtivas(): boolean {
  for (const sessao of sessoesInterativas.values()) {
    if (sessao.ativa || sessao.finalizando) return true
  }
  return false
}

/** Para todas as sessões e espera a restauração antes do quit do app. */
export async function encerrarTodasSessoesDebug(): Promise<void> {
  const ativas = [...sessoesInterativas.values()].filter(
    (sessao) => sessao.ativa && !sessao.finalizando
  )

  for (const sessao of ativas) {
    const meta = obterMeta(sessao.pedido.perfilId)
    await meta
      .query(
        `UPDATE ${SCHEMA}.control
            SET action = 'stop', updated_at = NOW()
          WHERE session_id = ?`,
        [sessao.sessaoId]
      )
      .catch(() => undefined)

    const [linhas] = await meta
      .query(
        `SELECT status FROM ${SCHEMA}.control WHERE session_id = ?`,
        [sessao.sessaoId]
      )
      .catch(() => [[], []])
    const pausado =
      (linhas as Array<{ status?: string }>)[0]?.status === 'paused'
    if (!pausado) {
      await cancelarAba(sessao.pedido.perfilId, sessao.conexaoId).catch(
        () => undefined
      )
    }
  }

  const limite = Date.now() + 10_000
  while (Date.now() < limite) {
    if (!temSessoesDebugAtivas()) return
    await new Promise((resolver) => setTimeout(resolver, 100))
  }
}

/** Restaura manualmente a última definição original salva para a rotina. */
export async function restaurarRotinaManual(
  perfilId: string,
  banco: string,
  rotina: string
): Promise<{ restaurada: boolean; temporaria: boolean }> {
  const conexaoId = `debug-restore-${randomUUID()}`
  const conexao = await conexaoDaAba(perfilId, conexaoId, banco)

  try {
    await garantirAmbiente(conexao)

    const [linhas] = await conexao.query(
      `SELECT original_ddl, temporary
         FROM ${SCHEMA}.routines
        WHERE schema_name = ? AND routine_name = ?
        ORDER BY created_at DESC
        LIMIT 1`,
      [banco, rotina]
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    if (!linha) {
      throw new Error('Não há definição original salva para esta rotina.')
    }

    const temporaria = Number(linha.temporary) === 1
    await conexao.query(`DROP PROCEDURE IF EXISTS ${alvo(banco, rotina)}`)
    if (!temporaria) {
      await conexao.query(
        qualificarDdl(String(linha.original_ddl ?? ''), banco)
      )
    }

    return { restaurada: true, temporaria }
  } finally {
    await fecharConexaoAba(perfilId, conexaoId).catch(() => undefined)
  }
}

export async function encerrarTrace(sessaoId: string): Promise<null> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) return null

  if (sessao.ativa) {
    const meta = obterMeta(sessao.pedido.perfilId)
    await meta
      .query(
        `UPDATE ${SCHEMA}.control
            SET action = 'stop', updated_at = NOW()
          WHERE session_id = ?`,
        [sessaoId]
      )
      .catch(() => undefined)
    const [linhas] = await meta
      .query(
        `SELECT status FROM ${SCHEMA}.control WHERE session_id = ?`,
        [sessaoId]
      )
      .catch(() => [[], []])
    const pausado =
      (linhas as Array<{ status?: string }>)[0]?.status === 'paused'
    if (!pausado) {
      await cancelarAba(sessao.pedido.perfilId, sessao.conexaoId).catch(
        () => undefined
      )
    }
  } else {
    sessoesInterativas.delete(sessaoId)
  }

  return null
}
