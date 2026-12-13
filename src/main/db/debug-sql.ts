import type { BreakpointDebug } from '../../shared/tipos'

/** SQL do engine de debug, sem dependencias do Electron para testes. */
export const SCHEMA = 'ohmy_dbg'
export const ENGINE_VERSION = '18'
export const MAX_MODULOS = 24
export const RETENCAO_DIAS = 7

export const CRIAR_SESSOES = `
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

export const CRIAR_FRAMES = `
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

export const CRIAR_EVENTS = `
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
  err_no         INT          NULL,
  sql_state      VARCHAR(5)   NULL,
  occurred_at    DATETIME  NOT NULL,
  INDEX idx_events_session (session_id, id)
) ENGINE=MyISAM
`

export const CRIAR_CONTROLE = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.control (
  session_id     CHAR(36)     NOT NULL PRIMARY KEY,
  action         VARCHAR(16)  NOT NULL DEFAULT 'run',
  cursor_stmt    INT          NULL,
  cursor_line    INT          NULL,
  cursor_module  VARCHAR(128) NULL,
  cursor_occurrence INT       NULL,
  cursor_seen    INT          NOT NULL DEFAULT 0,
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
  edit_id        BIGINT       NOT NULL DEFAULT 0,
  edit_name      VARCHAR(64)  NULL,
  edit_expr      TEXT         NULL,
  edit_status    VARCHAR(16)  NULL,
  edit_result    LONGTEXT     NULL,
  edit_error     TEXT         NULL,
  abort_reason   VARCHAR(64)  NULL,
  updated_at     DATETIME  NOT NULL,
  INDEX idx_control_status (status)
) ENGINE=MyISAM
`

export const CRIAR_META = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.meta (
  chave VARCHAR(64)  NOT NULL PRIMARY KEY,
  valor VARCHAR(255) NOT NULL
) ENGINE=MyISAM
`

export const CRIAR_BREAKPOINTS = `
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

export const CRIAR_DADOS = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.data_breakpoints (
  session_id  CHAR(36)     NOT NULL,
  module_name VARCHAR(128) NOT NULL,
  var_name    VARCHAR(64)  NOT NULL,
  enabled     TINYINT      NOT NULL DEFAULT 1,
  ultimo_valor  TEXT         NULL,
  hits        INT          NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL,
  PRIMARY KEY (session_id, module_name, var_name),
  INDEX idx_dados_session (session_id)
) ENGINE=MyISAM
`

export const CRIAR_ROTINAS = `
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

/**
 * Espelha o snapshot `nome=HEX;...` em user variables `@ohmy_dbg_v_<nome>`.
 * Chamado pelo checkpoint apenas quando vai avaliar condição, expressão ou
 * pausa; em free-run não há custo por variável.
 */
export const CRIAR_MIRROR = `
CREATE PROCEDURE ${SCHEMA}.mirror_vars(IN p_vars LONGTEXT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_restante LONGTEXT DEFAULT NULL;
  DECLARE v_parte    LONGTEXT DEFAULT NULL;
  DECLARE v_nome     VARCHAR(64) DEFAULT NULL;
  DECLARE v_hex      LONGTEXT DEFAULT NULL;

  IF p_vars IS NOT NULL AND p_vars <> '' THEN
    SET v_restante = p_vars;
    SET @ohmy_dbg_mirror_sql = 'SET ';

    WHILE v_restante IS NOT NULL AND v_restante <> '' DO
      SET v_parte = SUBSTRING_INDEX(v_restante, ';', 1);
      IF v_parte = v_restante THEN
        SET v_restante = NULL;
      ELSE
        SET v_restante = SUBSTRING(v_restante, LENGTH(v_parte) + 2);
      END IF;

      IF LOCATE('=', v_parte) > 0 THEN
        SET v_nome = SUBSTRING_INDEX(v_parte, '=', 1);
        SET v_hex = SUBSTRING(v_parte, LENGTH(v_nome) + 2);

        IF v_nome REGEXP '^[A-Za-z0-9_$]+$' THEN
          IF v_hex = '~' THEN
            SET @ohmy_dbg_mirror_sql = CONCAT(
              @ohmy_dbg_mirror_sql, '@ohmy_dbg_v_', v_nome, ' = NULL, '
            );
          ELSE
            SET @ohmy_dbg_mirror_sql = CONCAT(
              @ohmy_dbg_mirror_sql, '@ohmy_dbg_v_', v_nome,
              ' = CONVERT(UNHEX(', CHAR(39), v_hex,
              CHAR(39), ') USING utf8), '
            );
          END IF;
        END IF;
      END IF;
    END WHILE;

    IF @ohmy_dbg_mirror_sql <> 'SET ' THEN
      SET @ohmy_dbg_mirror_sql = LEFT(
        @ohmy_dbg_mirror_sql, LENGTH(@ohmy_dbg_mirror_sql) - 2
      );
      BEGIN
        DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN END;
        PREPARE ohmy_dbg_mirror_stmt FROM @ohmy_dbg_mirror_sql;
        EXECUTE ohmy_dbg_mirror_stmt;
        DEALLOCATE PREPARE ohmy_dbg_mirror_stmt;
      END;
    END IF;
  END IF;
END
`

/**
 * Grava um lote de eventos com um INSERT só. Os eventos são acumulados como
 * texto em variáveis de sessão da conexão do executor (`@ohmy_dbg_buffer_sql`)
 * e despejados por `flush_events`. O flush acontece no checkpoint ao pausar,
 * no logpoint, na saída do frame raiz, ao passar de ~60 KB de buffer e no
 * encerramento da sessão (camada Node). Com `@ohmy_dbg_buffer_on` desligado
 * (functions/triggers em modo trace), o comportamento é o insert imediato de
 * sempre — `checkpoint_fn` não pode executar SQL dinâmico.
 *
 * Textos livres (módulo e mensagem) vão como X'hex' para sobreviver ao
 * PREPARE sem depender de escaping nem de sql_mode.
 */
export const CRIAR_FLUSH_EVENTS = `
CREATE PROCEDURE ${SCHEMA}.flush_events()
SQL SECURITY DEFINER
BEGIN
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;

  IF @ohmy_dbg_session IS NOT NULL
     AND IFNULL(@ohmy_dbg_buffer_n, 0) > 0
     AND @ohmy_dbg_buffer_sql IS NOT NULL THEN
    BEGIN
      DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN END;
      PREPARE ohmy_dbg_flush_stmt FROM @ohmy_dbg_buffer_sql;
      EXECUTE ohmy_dbg_flush_stmt;
      SET @ohmy_dbg_flush_last =
        LAST_INSERT_ID() + ROW_COUNT() - 1;
      DEALLOCATE PREPARE ohmy_dbg_flush_stmt;
    END;
    UPDATE ${SCHEMA}.control
       SET event_count = event_count + @ohmy_dbg_buffer_n
     WHERE session_id = @ohmy_dbg_session;
    SET @ohmy_dbg_buffer_sql = NULL;
    SET @ohmy_dbg_buffer_n = 0;
  END IF;
END
`

export const CRIAR_BUFFER_EVENTO = `
CREATE PROCEDURE ${SCHEMA}.buffer_evento(
  IN p_event       VARCHAR(16),
  IN p_module      VARCHAR(128),
  IN p_stmt        INT,
  IN p_line        INT,
  IN p_row_count   BIGINT,
  IN p_vars        LONGTEXT,
  IN p_message     TEXT,
  IN p_err_no      INT,
  IN p_sql_state   VARCHAR(5)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_linha       LONGTEXT DEFAULT NULL;
  DECLARE v_event_count INT      DEFAULT 0;
  DECLARE v_max_events  INT      DEFAULT 100000;

  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  -- Tabelas ausentes/renomeadas: sem evento em vez de erro na rotina.
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;

  SET @ohmy_dbg_evento_ok = 0;
  SET @ohmy_dbg_evento_id = NULL;

  IF @ohmy_dbg_session IS NULL THEN
    -- Sem sessão (rotina instrumentada fora do debugger): não registra.
    DO 0;
  ELSEIF IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
    IF IFNULL(@ohmy_dbg_event_count, 0)
       < IFNULL(@ohmy_dbg_max_events, 100000) THEN
      SET v_linha = CONCAT(
        '(', CHAR(39), @ohmy_dbg_session, CHAR(39), ',',
        IF(@ohmy_dbg_frame IS NULL, 'NULL',
           CONCAT(CHAR(39), @ohmy_dbg_frame, CHAR(39))), ',',
        CHAR(39), p_event, CHAR(39), ',',
        'X', CHAR(39), HEX(p_module), CHAR(39), ',',
        IFNULL(p_stmt, 'NULL'), ',',
        IFNULL(p_line, 'NULL'), ',',
        IFNULL(p_row_count, 'NULL'), ',',
        IF(p_vars IS NULL, 'NULL',
           CONCAT('X', CHAR(39), HEX(p_vars), CHAR(39))), ',',
        IF(p_message IS NULL, 'NULL',
           CONCAT('X', CHAR(39), HEX(p_message), CHAR(39))), ',',
        IFNULL(p_err_no, 'NULL'), ',',
        IF(p_sql_state IS NULL, 'NULL',
           CONCAT(CHAR(39), p_sql_state, CHAR(39))), ',',
        CHAR(39), DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s'), CHAR(39),
        ')'
      );

      IF IFNULL(@ohmy_dbg_buffer_n, 0) = 0 THEN
        SET @ohmy_dbg_buffer_sql = CONCAT(
          'INSERT INTO ${SCHEMA}.events',
          ' (session_id, frame_id, event, module_name, stmt_id, line_no,',
          ' row_count, variables_json, message, err_no, sql_state,',
          ' occurred_at) VALUES ',
          v_linha
        );
      ELSE
        SET @ohmy_dbg_buffer_sql =
          CONCAT(@ohmy_dbg_buffer_sql, ',', v_linha);
      END IF;
      SET @ohmy_dbg_buffer_n = IFNULL(@ohmy_dbg_buffer_n, 0) + 1;
      SET @ohmy_dbg_event_count = IFNULL(@ohmy_dbg_event_count, 0) + 1;
      SET @ohmy_dbg_evento_ok = 1;

      IF LENGTH(@ohmy_dbg_buffer_sql) > 60000 THEN
        CALL ${SCHEMA}.flush_events();
      END IF;
    END IF;
  ELSE
    SELECT event_count, max_events
      INTO v_event_count, v_max_events
      FROM ${SCHEMA}.control
     WHERE session_id = @ohmy_dbg_session;

    IF v_event_count < v_max_events THEN
      INSERT INTO ${SCHEMA}.events
        (session_id, frame_id, event, module_name, stmt_id, line_no,
         row_count, variables_json, message, err_no, sql_state, occurred_at)
      VALUES
        (@ohmy_dbg_session, @ohmy_dbg_frame, p_event, p_module, p_stmt,
         p_line, p_row_count, p_vars, p_message, p_err_no, p_sql_state,
         NOW());
      SET @ohmy_dbg_evento_ok = 1;
      SET @ohmy_dbg_evento_id = LAST_INSERT_ID();
      UPDATE ${SCHEMA}.control
         SET event_count = event_count + 1
       WHERE session_id = @ohmy_dbg_session;
    END IF;
  END IF;
END
`

export const CRIAR_TRACE = `
CREATE PROCEDURE ${SCHEMA}.trace(
  IN p_event       VARCHAR(16),
  IN p_module      VARCHAR(128),
  IN p_stmt        INT,
  IN p_line        INT,
  IN p_row_count   BIGINT,
  IN p_vars        LONGTEXT,
  IN p_message     TEXT,
  IN p_err_no      INT,
  IN p_sql_state   VARCHAR(5)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_depth INT DEFAULT 0;

  -- SELECT ... INTO sem linha gera NOT FOUND; não pode vazar para o handler
  -- do usuário (cursor) que estiver no bloco instrumentado.
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  -- Engine sem tabelas (alguém apagou o schema): perde o evento, não a
  -- execução da rotina do usuário.
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;

  CALL ${SCHEMA}.buffer_evento(
    p_event, p_module, p_stmt, p_line, p_row_count, p_vars,
    p_message, p_err_no, p_sql_state
  );

  -- Na saída do frame raiz o lote é despejado: sem isso os últimos eventos
  -- da execução só apareceriam no encerramento da sessão.
  IF p_event = 'exit' AND IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
    SELECT depth INTO v_depth
      FROM ${SCHEMA}.frames
     WHERE id = @ohmy_dbg_frame;
    IF IFNULL(v_depth, 0) = 0 THEN
      CALL ${SCHEMA}.flush_events();
    END IF;
  END IF;
END
`

export const CRIAR_CHECKPOINT = `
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
  DECLARE v_cursor_occurrence INT      DEFAULT NULL;
  DECLARE v_cursor_seen   INT          DEFAULT 0;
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
  DECLARE v_edit_id       BIGINT       DEFAULT 0;
  DECLARE v_ultimo_edit   BIGINT       DEFAULT 0;
  DECLARE v_edit_nome     VARCHAR(64)  DEFAULT NULL;
  DECLARE v_edit_expr     TEXT         DEFAULT NULL;
  DECLARE v_edit_status   VARCHAR(16)  DEFAULT NULL;
  DECLARE v_sql           TEXT         DEFAULT NULL;
  DECLARE v_msg           TEXT         DEFAULT NULL;
  DECLARE v_msg_pendente  TEXT         DEFAULT NULL;
  DECLARE v_bp_cond       TEXT         DEFAULT NULL;
  DECLARE v_bp_ignore     INT          DEFAULT NULL;
  DECLARE v_bp_log        TEXT         DEFAULT NULL;
  DECLARE v_bp_enabled    INT          DEFAULT 0;
  DECLARE v_bp_hits       INT          DEFAULT 0;
  DECLARE v_bp_ok         INT          DEFAULT 0;
  DECLARE v_not_found     INT          DEFAULT 0;
  DECLARE v_data_nome     VARCHAR(64)  DEFAULT NULL;
  DECLARE v_data_valor    TEXT         DEFAULT NULL;
  DECLARE v_data_atual    TEXT         DEFAULT NULL;
  DECLARE v_data_procura  VARCHAR(80)  DEFAULT NULL;
  DECLARE v_data_ini      INT          DEFAULT 0;
  DECLARE v_data_todos    LONGTEXT     DEFAULT NULL;
  DECLARE v_mirror_feito  INT          DEFAULT 0;
  -- Robustez: o engine pode perder tabelas (alguém apagou o schema). A coleta
  -- degrada em silêncio; o controle de pausa aborta a rotina em vez de
  -- continuar às cegas.
  DECLARE v_engine_erro   INT          DEFAULT 0;
  DECLARE cur_dados CURSOR FOR
    SELECT var_name, ultimo_valor
      FROM ${SCHEMA}.data_breakpoints
     WHERE session_id = v_session AND module_name = p_module AND enabled = 1;

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_not_found = 1;

  SET v_session = @ohmy_dbg_session;

  IF v_session IS NOT NULL THEN
    -- __INICIO_BUFFER__
    BEGIN
      DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;

    IF IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
      IF IFNULL(@ohmy_dbg_event_count, 0)
         < IFNULL(@ohmy_dbg_max_events, 100000) THEN
        CALL ${SCHEMA}.buffer_evento(
          p_event, p_module, p_stmt, p_line, NULL, p_vars,
          NULL, NULL, NULL
        );
        SET v_evento_inserido = 1;
      END IF;
    ELSE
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
      END IF;
    END IF;

    -- Em 'before' o incremento vai junto da atualização de linha abaixo.
    -- No modo bufferizado quem conta é o flush (event_count += lote).
    IF p_event <> 'before' AND v_evento_inserido = 1
       AND IFNULL(@ohmy_dbg_buffer_on, 0) <> 1 THEN
      UPDATE ${SCHEMA}.control
         SET event_count = event_count + 1
       WHERE session_id = v_session;
    END IF;
    END;
    -- __FIM_BUFFER__

    IF p_event = 'before' THEN
      -- Sonda: se control sumiu, encerra a rotina em vez de seguir sem
      -- estado (evita a "pausa fantasma" até o timeout).
      BEGIN
        DECLARE EXIT HANDLER FOR SQLEXCEPTION SET v_engine_erro = 1;
        SET v_not_found = 0;
        SELECT action, cursor_stmt, cursor_module, start_depth,
               cursor_occurrence
          INTO v_action, v_cursor_stmt, v_cursor_module, v_start_depth,
               v_cursor_occurrence
          FROM ${SCHEMA}.control
         WHERE session_id = v_session;
        IF v_not_found = 1 THEN
          SET v_engine_erro = 1;
        END IF;
      END;

      IF v_engine_erro = 1 THEN
        CALL ${SCHEMA}.abortar('Debug engine unavailable');
      END IF;

      BEGIN
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
        UPDATE ${SCHEMA}.control
           SET event_count = event_count + IF(
             IFNULL(@ohmy_dbg_buffer_on, 0) = 1, 0,
             IF(v_evento_inserido = 1, 1, 0)),
               current_stmt = p_stmt, current_line = p_line,
               current_module = p_module, current_frame = @ohmy_dbg_frame,
               updated_at = NOW()
         WHERE session_id = v_session;

        SET v_not_found = 0;
        SELECT depth INTO v_depth
          FROM ${SCHEMA}.frames
         WHERE id = @ohmy_dbg_frame;
      END;

      IF v_action IN ('step', 'step_in') THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'step_over' AND v_depth <= IFNULL(v_start_depth, 0) THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'step_out' AND v_depth < IFNULL(v_start_depth, 0) THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'run_cursor'
             AND p_module = v_cursor_module
             AND p_stmt = v_cursor_stmt THEN
        IF v_cursor_occurrence IS NULL THEN
          SET v_pausar = 1;
        ELSE
          -- Replay: conta as ocorrências desta instrução até a alvo e só
          -- pausa na N-ésima (ex.: 3ª passagem pelo corpo do loop).
          UPDATE ${SCHEMA}.control
             SET cursor_seen = cursor_seen + 1
           WHERE session_id = v_session;
          SELECT cursor_seen INTO v_cursor_seen
            FROM ${SCHEMA}.control
           WHERE session_id = v_session;
          IF v_cursor_seen >= v_cursor_occurrence THEN
            SET v_pausar = 1;
          END IF;
        END IF;
      ELSEIF v_action = 'run_cursor'
             AND p_module = v_cursor_module
             AND p_stmt > IFNULL(v_cursor_stmt, 2147483647) THEN
        SET v_pausar = 1;
      ELSEIF v_action = 'continue' THEN
        SET v_bp_enabled = 0;
        SET v_bp_cond = NULL;
        SET v_bp_ignore = NULL;
        SET v_bp_log = NULL;
        SET v_bp_hits = 0;
        SET v_bp_temp = 0;

        BEGIN
          DECLARE EXIT HANDLER FOR SQLEXCEPTION SET v_bp_enabled = 0;
          SELECT condicao, ignorar_ate, log_message, enabled, hits, temporary
            INTO v_bp_cond, v_bp_ignore, v_bp_log, v_bp_enabled, v_bp_hits,
                 v_bp_temp
            FROM ${SCHEMA}.breakpoints
           WHERE session_id = v_session
             AND module_name = p_module
             AND line_no = p_line;
        END;

        IF v_bp_enabled = 1 THEN
          SET v_bp_hits = v_bp_hits + 1;
          BEGIN
            DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
            UPDATE ${SCHEMA}.breakpoints
               SET hits = v_bp_hits
             WHERE session_id = v_session
               AND module_name = p_module
               AND line_no = p_line;
          END;

          IF v_bp_log IS NOT NULL AND v_bp_log <> '' THEN
            IF IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
              -- A mensagem entra no lote: o flush abaixo (ou o da pausa)
              -- grava a linha e o id dela volta em @ohmy_dbg_flush_last.
              SET v_msg_pendente = v_bp_log;
            ELSEIF v_evento_inserido = 1 THEN
              UPDATE ${SCHEMA}.events
                 SET message = v_bp_log
               WHERE id = LAST_INSERT_ID();
            END IF;

            IF v_bp_temp = 1 THEN
              BEGIN
                DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
                DELETE FROM ${SCHEMA}.breakpoints
                 WHERE session_id = v_session
                   AND module_name = p_module
                   AND line_no = p_line;
              END;
            END IF;

            -- __INICIO_LOGFLUSH__
            IF v_msg_pendente IS NOT NULL
               AND IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
              CALL ${SCHEMA}.flush_events();
              IF @ohmy_dbg_flush_last IS NOT NULL THEN
                UPDATE ${SCHEMA}.events
                   SET message = v_msg_pendente
                 WHERE id = @ohmy_dbg_flush_last;
              END IF;
              SET v_msg_pendente = NULL;
            END IF;
            -- __FIM_LOGFLUSH__

            SET v_pausar = 0;
          ELSEIF v_bp_ignore IS NOT NULL AND v_bp_hits < v_bp_ignore THEN
            SET v_pausar = 0;
          ELSEIF v_bp_cond IS NOT NULL AND v_bp_cond <> '' THEN
            IF v_mirror_feito = 0 THEN
              CALL ${SCHEMA}.mirror_vars(p_vars);
              SET v_mirror_feito = 1;
            END IF;
            SET v_bp_ok = 0;
            -- __INICIO_CONDICAO__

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
            -- __FIM_CONDICAO__
          ELSE
            SET v_pausar = 1;
          END IF;
        END IF;
      END IF;

      -- __INICIO_DADOS__
      -- Breakpoint de dados: compara o valor serializado (HEX) da variável
      -- observada com o último snapshot. A primeira observação só semeia.
      IF @ohmy_dbg_session IS NOT NULL THEN
        BEGIN
          DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
        SET v_data_todos = CONCAT(';', p_vars);
        OPEN cur_dados;
        dados: LOOP
          SET v_not_found = 0;
          FETCH cur_dados INTO v_data_nome, v_data_valor;
          IF v_not_found = 1 THEN
            LEAVE dados;
          END IF;

          SET v_data_procura = CONCAT(';', v_data_nome, '=');
          SET v_data_ini = LOCATE(v_data_procura, v_data_todos);
          IF v_data_ini > 0 THEN
            SET v_data_atual = SUBSTRING_INDEX(
              SUBSTRING(v_data_todos, v_data_ini + LENGTH(v_data_procura)),
              ';', 1
            );

            IF v_data_valor IS NULL THEN
              UPDATE ${SCHEMA}.data_breakpoints
                 SET ultimo_valor = v_data_atual
               WHERE session_id = v_session
                 AND module_name = p_module
                 AND var_name = v_data_nome;
            ELSEIF v_data_atual <> v_data_valor THEN
              UPDATE ${SCHEMA}.data_breakpoints
                 SET ultimo_valor = v_data_atual, hits = hits + 1
               WHERE session_id = v_session
                 AND module_name = p_module
                 AND var_name = v_data_nome;

              SET v_pausar = 1;
              SET v_msg_pendente =
                CONCAT('data breakpoint: ', v_data_nome);
            END IF;
          END IF;
        END LOOP;
        CLOSE cur_dados;
        END;
      END IF;
      -- __FIM_DADOS__

      -- Handler de exceção de runtime marca esta variável e chama o checkpoint.
      IF @ohmy_dbg_exception = 1 THEN
        SET v_pausar = 1;
        SET @ohmy_dbg_exception = 0;
      END IF;

      -- __INICIO_PAUSA__
      IF v_pausar = 1 THEN
        -- O lote de eventos precisa estar na tabela antes da pausa: é dela
        -- que a janela lê a timeline e o snapshot das variáveis.
        IF IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
          CALL ${SCHEMA}.flush_events();
        END IF;
        IF v_msg_pendente IS NOT NULL THEN
          IF IFNULL(@ohmy_dbg_buffer_on, 0) = 1 THEN
            IF @ohmy_dbg_flush_last IS NOT NULL THEN
              UPDATE ${SCHEMA}.events
                 SET message = v_msg_pendente
               WHERE id = @ohmy_dbg_flush_last;
            END IF;
          ELSEIF v_evento_inserido = 1 THEN
            UPDATE ${SCHEMA}.events
               SET message = v_msg_pendente
             WHERE id = LAST_INSERT_ID();
          END IF;
          SET v_msg_pendente = NULL;
        END IF;

        -- O espelho é feito uma vez por pausa, a partir do snapshot.
        IF v_mirror_feito = 0 THEN
          CALL ${SCHEMA}.mirror_vars(p_vars);
          SET v_mirror_feito = 1;
        END IF;

        IF v_bp_temp = 1 THEN
          BEGIN
            DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
            DELETE FROM ${SCHEMA}.breakpoints
             WHERE session_id = v_session
               AND module_name = p_module
               AND line_no = p_line;
          END;
        END IF;

        UPDATE ${SCHEMA}.control
           SET status = 'paused', action = 'pause',
               current_stmt = p_stmt, current_line = p_line,
               current_module = p_module, current_frame = @ohmy_dbg_frame,
               start_depth = v_depth, updated_at = NOW()
         WHERE session_id = v_session;

        SET v_inicio = NOW();
        pausa: WHILE v_pausar = 1 DO
          -- Se control sumiu durante a pausa, sair do laço em vez de dormir
          -- até o timeout: o estado do debug não existe mais.
          SET v_engine_erro = 0;
          BEGIN
            DECLARE EXIT HANDLER FOR SQLEXCEPTION SET v_engine_erro = 1;
            SET v_not_found = 0;
            SELECT eval_id, eval_expr, eval_status,
                   edit_id, edit_name, edit_expr, edit_status
              INTO v_eval_id, v_eval_expr, v_eval_status,
                   v_edit_id, v_edit_nome, v_edit_expr, v_edit_status
              FROM ${SCHEMA}.control
             WHERE session_id = v_session;
            IF v_not_found = 1 THEN
              SET v_engine_erro = 1;
            END IF;
          END;

          IF v_engine_erro = 1 THEN
            LEAVE pausa;
          END IF;

          IF v_eval_id > v_ultimo_eval THEN
            SET v_ultimo_eval = v_eval_id;

            IF v_eval_status = 'pending' AND v_eval_expr IS NOT NULL THEN
              -- __INICIO_EVAL__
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
              -- __FIM_EVAL__
            END IF;
          END IF;

          IF v_edit_id > v_ultimo_edit THEN
            SET v_ultimo_edit = v_edit_id;

            IF v_edit_status = 'pending'
               AND v_edit_nome IS NOT NULL
               AND v_edit_expr IS NOT NULL THEN
              BEGIN
                DECLARE EXIT HANDLER FOR SQLEXCEPTION
                BEGIN
                  __CAPTURA_ERRO__
                  UPDATE ${SCHEMA}.control
                     SET edit_status = 'error', edit_error = v_msg,
                         edit_result = NULL, updated_at = NOW()
                   WHERE session_id = v_session;
                END;

                SET @ohmy_dbg_edit_result = NULL;
                SET @ohmy_dbg_edit_sql = CONCAT(
                  'SELECT ', v_edit_expr, ' INTO @ohmy_dbg_edit_result'
                );

                BEGIN
                  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
                  DEALLOCATE PREPARE ohmy_dbg_edit_stmt;
                END;

                PREPARE ohmy_dbg_edit_stmt FROM @ohmy_dbg_edit_sql;
                EXECUTE ohmy_dbg_edit_stmt;
                DEALLOCATE PREPARE ohmy_dbg_edit_stmt;

                SET @ohmy_dbg_edit_nome = v_edit_nome;
                SET @ohmy_dbg_edit_aplicar = 1;

                UPDATE ${SCHEMA}.control
                   SET edit_status = 'done',
                       edit_result = CAST(@ohmy_dbg_edit_result AS CHAR),
                       edit_error = NULL, updated_at = NOW()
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

        IF v_engine_erro = 1 THEN
          -- abortar grava o motivo (se ainda houver control) e força o erro,
          -- encerrando a rotina em vez de continuar sem estado de debug.
          CALL ${SCHEMA}.abortar('Debug engine unavailable');
        END IF;

        BEGIN
          DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;
          UPDATE ${SCHEMA}.control
             SET status = 'running', updated_at = NOW()
           WHERE session_id = v_session;
        END;
      END IF;
      -- __FIM_PAUSA__
    END IF;
  END IF;
END
`

export const CRIAR_ENTER_FRAME = `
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

  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;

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

    -- @ohmy_dbg_frame já é o frame novo neste ponto.
    CALL ${SCHEMA}.buffer_evento(
      'call', p_module, 0, p_line, NULL, p_vars, NULL, NULL, NULL
    );
  END IF;
END
`

export const CRIAR_LEAVE_FRAME = `
CREATE PROCEDURE ${SCHEMA}.leave_frame()
SQL SECURITY DEFINER
BEGIN
  DECLARE v_pai CHAR(36) DEFAULT NULL;

  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;

  IF @ohmy_dbg_session IS NOT NULL THEN
    SELECT parent_id INTO v_pai
      FROM ${SCHEMA}.frames
     WHERE id = @ohmy_dbg_frame;

    SET @ohmy_dbg_frame = v_pai;
  END IF;
END
`

export const CRIAR_ABORTAR = `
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


/** GET DIAGNOSTICS so existe a partir do MySQL 5.6/MariaDB 10. */
export function suportaGetDiagnostics(versao: string): boolean {
  const limpa = versao.replace(/^5\.5\.5-/, '')
  const encontrado = /(\d+)\.(\d+)\.(\d+)/.exec(limpa)
  if (!encontrado) return false
  const maior = Number(encontrado[1])
  const menor = Number(encontrado[2])
  return maior > 5 || (maior === 5 && menor >= 6)
}

/**
 * Variante do checkpoint para functions e triggers. O MySQL recusa qualquer
 * PREPARE/EXECUTE (mesmo em ramo não executado) quando a procedure é chamada
 * de dentro de uma function ou trigger. Além disso, o statement externo mantém
 * os locks das tabelas MyISAM até terminar, então a segunda conexão não
 * consegue ler/escrever o controle enquanto a rotina está pausada. Por isso
 * esta variante só registra eventos/breakpoints (modo trace) e não pausa; ela
 * também não avalia expressões.
 */
function recortar(
  texto: string,
  inicio: string,
  fim: string,
  substituicao: string
): string {
  const a = texto.indexOf(inicio)
  const b = texto.indexOf(fim, a + inicio.length)
  if (a === -1 || b === -1) return texto
  return texto.slice(0, a) + substituicao + texto.slice(b + fim.length)
}

export function criarCheckpoint(detalhado: boolean, simples = false): string {
  let sql = CRIAR_CHECKPOINT.replaceAll(
    '__CAPTURA_ERRO__',
    detalhado
      ? 'GET DIAGNOSTICS CONDITION 1 v_msg = MESSAGE_TEXT;'
      : "SET v_msg = 'Expressao invalida';"
  )

  if (simples) {
    sql = sql.replace(
      `CREATE PROCEDURE ${SCHEMA}.checkpoint(`,
      `CREATE PROCEDURE ${SCHEMA}.checkpoint_fn(`
    )
    sql = recortar(
      sql,
      '-- __INICIO_CONDICAO__',
      '-- __FIM_CONDICAO__',
      '            SET v_pausar = 1;'
    )
    sql = recortar(
      sql,
      '-- __INICIO_EVAL__',
      '-- __FIM_EVAL__',
      `              UPDATE ${SCHEMA}.control
                 SET eval_status = 'error',
                     eval_error = 'Avaliacao de expressoes nao esta disponivel dentro de functions e triggers.',
                     eval_result = NULL, updated_at = NOW()
               WHERE session_id = v_session;`
    )
    sql = recortar(
      sql,
      '-- __INICIO_DADOS__',
      '-- __FIM_DADOS__',
      '      -- Modo trace: sem breakpoints de dados.'
    )
    sql = recortar(
      sql,
      '-- __INICIO_PAUSA__',
      '-- __FIM_PAUSA__',
      '      -- Modo trace: functions e triggers nao pausam (SQL dinamico e' +
        ' COMMIT sao proibidos no statement externo).'
    )
    // Functions/triggers nunca bufferizam: insert direto, como antes.
    sql = recortar(
      sql,
      '-- __INICIO_BUFFER__',
      '-- __FIM_BUFFER__',
      `    SELECT event_count, max_events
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
      END IF;

      IF p_event <> 'before' AND v_evento_inserido = 1 THEN
        UPDATE ${SCHEMA}.control
           SET event_count = event_count + 1
         WHERE session_id = v_session;
      END IF;`
    )
    sql = recortar(sql, '-- __INICIO_LOGFLUSH__', '-- __FIM_LOGFLUSH__', '')

    // Protege contra a remoção acidental dos marcadores: SQL dinâmico dentro
    // de function/trigger falha em runtime (erro 1336).
    if (/\b(PREPARE|EXECUTE|DEALLOCATE)\b/.test(sql)) {
      throw new Error(
        'checkpoint_fn não pode conter SQL dinâmico; confira os marcadores do template.'
      )
    }
  }

  return sql
}

/**
 * Le o formato atual (nome=HEX;nome2=HEX) e, por compatibilidade, o JSON das
 * sessoes antigas. HEX evita depender de JSON_OBJECT (indisponivel no 5.1).
 */
export function lerVariaveis(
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

/** Acrescenta breakpoints automáticos nos pontos SIGNAL/RESIGNAL. */
export function criarBreakpointsExcecao(
  pontos: Array<{ modulo: string; linha: number; tipo: string }>,
  atuais: BreakpointDebug[]
): BreakpointDebug[] {
  const resultado = [...atuais]
  const vistos = new Set(
    atuais.map((ponto) => `${ponto.modulo}:${Math.trunc(ponto.linha)}`)
  )

  for (const ponto of pontos) {
    if (ponto.tipo !== 'signal') continue
    const chave = `${ponto.modulo}:${ponto.linha}`
    if (vistos.has(chave)) continue
    vistos.add(chave)
    resultado.push({
      modulo: ponto.modulo,
      linha: ponto.linha,
      ativo: true,
      temporario: false
    })
  }

  return resultado
}
