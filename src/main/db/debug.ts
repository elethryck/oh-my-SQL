import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import type { Connection } from 'mysql2/promise'
import { conexaoDaAba, fecharConexaoAba } from './sessoes'
import type {
  EventoTrace,
  PedidoTrace,
  ResultadoTrace
} from '../../shared/tipos'

const SCHEMA = 'ohmy_dbg'

const CRIAR_SESSOES = `
CREATE TABLE IF NOT EXISTS ${SCHEMA}.sessions (
  id           CHAR(36)     NOT NULL PRIMARY KEY,
  conexao_id   VARCHAR(64)  NULL,
  schema_name  VARCHAR(64)  NOT NULL,
  routine_name VARCHAR(64)  NOT NULL,
  routine_type VARCHAR(16)  NOT NULL DEFAULT 'PROCEDURE',
  app_version  VARCHAR(32)  NULL,
  server_info  VARCHAR(255) NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'running',
  started_at   DATETIME(6)  NOT NULL,
  finished_at  DATETIME(6)  NULL,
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
  created_at  DATETIME(6)  NOT NULL,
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
  occurred_at    DATETIME(6)  NOT NULL,
  INDEX idx_events_session (session_id, id)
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
  created_at        DATETIME(6)  NOT NULL,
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
  DECLARE v_session CHAR(36) DEFAULT NULL;

  SET v_session = @ohmy_dbg_session;

  IF v_session IS NOT NULL THEN
    INSERT INTO ${SCHEMA}.events
      (session_id, frame_id, event, module_name, stmt_id, line_no,
       row_count, variables_json, message, occurred_at)
    VALUES
      (v_session, @ohmy_dbg_frame, p_event, p_module, p_stmt, p_line,
       p_row_count, p_vars, p_message, NOW(6));
  END IF;
END
`

function identificador(valor: string): string {
  return `\`${valor.replace(/`/g, '``')}\``
}

function alvo(banco: string, rotina: string): string {
  return `${identificador(banco)}.${identificador(rotina)}`
}

async function garantirAmbiente(conexao: Connection): Promise<void> {
  await conexao.query(`CREATE DATABASE IF NOT EXISTS ${identificador(SCHEMA)}`)
  await conexao.query(CRIAR_SESSOES)
  await conexao.query(CRIAR_FRAMES)
  await conexao.query(CRIAR_EVENTS)
  await conexao.query(CRIAR_ROTINAS)

  const [rotinas] = await conexao.query(
    `SELECT ROUTINE_NAME
       FROM information_schema.ROUTINES
      WHERE ROUTINE_SCHEMA = ? AND ROUTINE_NAME = 'trace'`,
    [SCHEMA]
  )
  if ((rotinas as unknown[]).length === 0) {
    await conexao.query(CRIAR_TRACE)
  }
}

async function lerEventos(
  conexao: Connection,
  sessaoId: string
): Promise<EventoTrace[]> {
  const [linhas] = await conexao.query(
    `SELECT id, session_id AS sessaoId, frame_id AS frameId,
            event AS evento, module_name AS modulo, stmt_id AS instrucao,
            line_no AS linha, row_count AS linhas,
            variables_json AS variaveis, message AS mensagem,
            occurred_at AS em
       FROM ${SCHEMA}.events
      WHERE session_id = ?
      ORDER BY id`,
    [sessaoId]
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
    variaveis: linha.variaveis === null || linha.variaveis === undefined
      ? null
      : String(linha.variaveis),
    mensagem: linha.mensagem === null || linha.mensagem === undefined
      ? null
      : String(linha.mensagem),
    em: new Date(String(linha.em)).toISOString()
  }))
}

/** Cria o schema/tabelas/procedure de trace no servidor conectado. */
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
 * restaura a definição original. Ainda não há breakpoints; é o motor do POC.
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
         (id, conexao_id, schema_name, routine_name, routine_type,
          app_version, status, started_at)
       VALUES (?, ?, ?, ?, 'PROCEDURE', ?, 'running', NOW(6))`,
      [sessaoId, conexaoId, pedido.banco, pedido.rotina, app.getVersion()]
    )
    await conexao.query(
      `INSERT INTO ${SCHEMA}.frames
         (id, session_id, parent_id, module_name, depth, created_at)
       VALUES (?, ?, NULL, ?, 0, NOW(6))`,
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
      await conexao.query(`CALL ${alvoRotina}()`)
    } catch (falha) {
      erro = falha instanceof Error ? falha.message : String(falha)
    }

    eventos = await lerEventos(conexao, sessaoId)
  } catch (falha) {
    erro = falha instanceof Error ? falha.message : String(falha)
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
      erroRestauracao = falha instanceof Error ? falha.message : String(falha)
    }

    await conexao
      .query(
        `UPDATE ${SCHEMA}.sessions
            SET status = ?, finished_at = NOW(6), error_text = ?
          WHERE id = ?`,
        [erro ? 'error' : 'done', erro ?? null, sessaoId]
      )
      .catch(() => undefined)

    await fecharConexaoAba(perfilIdDoPedido(pedido), conexaoId).catch(() => undefined)
  }

  return { sessaoId, eventos, restaurada, erro, erroRestauracao }
}

/** Mantém o tipo do pedido explícito sem depender de variável global. */
function perfilIdDoPedido(pedido: PedidoTrace): string {
  return pedido.perfilId
}
