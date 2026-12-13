import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mysql, { type Connection } from 'mysql2/promise'
import {
  SCHEMA,
  CRIAR_SESSOES,
  CRIAR_FRAMES,
  CRIAR_EVENTS,
  CRIAR_CONTROLE,
  CRIAR_BREAKPOINTS,
  CRIAR_DADOS,
  CRIAR_ROTINAS,
  CRIAR_META,
  CRIAR_TRACE,
  CRIAR_BUFFER_EVENTO,
  CRIAR_FLUSH_EVENTS,
  lerVariaveis,
  CRIAR_MIRROR,
  CRIAR_ENTER_FRAME,
  CRIAR_LEAVE_FRAME,
  CRIAR_ABORTAR,
  criarCheckpoint,
  criarBreakpointsExcecao,
  suportaGetDiagnostics
} from '../src/main/db/debug-sql.ts'
import {
  eventoComoProcedimento,
  funcaoComoProcedimento,
  instrumentarProcedure,
  PARAMETRO_RETORNO_FUNCAO,
  reescreverExpressao
} from '../src/shared/instrumentador-procedure.ts'
import { coletarResultados } from '../src/main/db/resultados.ts'
import type { ResultadoDebug } from '../src/shared/tipos.ts'
import { suportaSignal } from '../src/shared/sql-versao.ts'

/**
 * Teste de integração do engine real. Só roda quando um servidor descartável
 * é apontado explicitamente; ele apaga e recria o schema ohmy_dbg.
 *
 *   OHMY_DEBUG_TEST_PORT=3306 \
 *   OHMY_DEBUG_TEST_HOST=127.0.0.1 \
 *   OHMY_DEBUG_TEST_USER=root \
 *   OHMY_DEBUG_TEST_PASSWORD= \
 *   npm test
 *
 * Não use um servidor de produção: o banco ohmy_dbg é removido no final.
 */
const PORTA = Number(process.env.OHMY_DEBUG_TEST_PORT ?? '')
const HOST = process.env.OHMY_DEBUG_TEST_HOST ?? '127.0.0.1'
const USUARIO = process.env.OHMY_DEBUG_TEST_USER ?? 'root'
const SENHA = process.env.OHMY_DEBUG_TEST_PASSWORD ?? ''
const pular = !Number.isFinite(PORTA) || PORTA <= 0

const ESPERA = 12_000

interface Sessao {
  id: string
  frame: string
  executor: Connection
  promessa: Promise<string>
  concluida: boolean
  finalizar: (motivo: string) => void
}

const dormir = (ms: number): Promise<void> =>
  new Promise((resolver) => setTimeout(resolver, ms))

async function abrirExecutor(): Promise<Connection> {
  return mysql.createConnection({
    host: HOST,
    port: PORTA,
    user: USUARIO,
    password: SENHA,
    charset: 'utf8',
    multipleStatements: false
  })
}

async function prepararEngine(conexao: Connection): Promise<void> {
  await conexao.query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
  await conexao.query(`CREATE DATABASE ${SCHEMA}`)

  for (const ddl of [
    CRIAR_SESSOES,
    CRIAR_ROTINAS,
    CRIAR_FRAMES,
    CRIAR_EVENTS,
    CRIAR_CONTROLE,
    CRIAR_BREAKPOINTS,
    CRIAR_DADOS,
    CRIAR_META
  ]) {
    await conexao.query(ddl)
  }

  const [linhas] = await conexao.query('SELECT VERSION() AS versao')
  const versao = String((linhas as Array<{ versao?: string }>)[0]?.versao ?? '')

  for (const ddl of [
    CRIAR_FLUSH_EVENTS,
    CRIAR_BUFFER_EVENTO,
    CRIAR_TRACE,
    CRIAR_MIRROR,
    criarCheckpoint(suportaGetDiagnostics(versao)),
    criarCheckpoint(suportaGetDiagnostics(versao), true),
    CRIAR_ENTER_FRAME,
    CRIAR_LEAVE_FRAME,
    CRIAR_ABORTAR
  ]) {
    await conexao.query(ddl)
  }
}

async function criarSessao(
  conexao: Connection,
  lista: Sessao[],
  acao: string,
  opcoes: {
    cursorStmt?: number
    cursorModule?: string
    cursorOccurrence?: number
    maxEvents?: number
    rotina?: string
    chamada?: string
    pararEmExcecao?: boolean
    buffer?: boolean
    routineType?: string
    breakpoints?: Array<{ modulo: string; linha: number; log?: string }>
  } = {}
): Promise<Sessao> {
  const id = randomUUID()
  const frame = randomUUID()
  const rotina = opcoes.rotina ?? 'probe'

  await conexao.query(
    `INSERT INTO ${SCHEMA}.sessions
       (id, conexao_id, profile_id, thread_id, process_id, schema_name,
        routine_name, routine_type, app_version, status, started_at)
     VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, 'test', 'running', NOW())`,
    [id, id, 'test', SCHEMA, rotina, opcoes.routineType ?? 'PROCEDURE']
  )
  await conexao.query(
    `INSERT INTO ${SCHEMA}.frames
       (id, session_id, parent_id, module_name, depth, created_at)
     VALUES (?, ?, NULL, ?, 0, NOW())`,
    [frame, id, `${SCHEMA}.${rotina}`]
  )
  await conexao.query(
    `INSERT INTO ${SCHEMA}.control
       (session_id, action, cursor_stmt, cursor_module, cursor_occurrence,
        status, start_depth, event_count, max_events, updated_at)
     VALUES (?, ?, ?, ?, ?, 'running', 0, 0, ?, NOW())`,
    [
      id,
      acao,
      opcoes.cursorStmt ?? null,
      opcoes.cursorModule ?? null,
      opcoes.cursorOccurrence ?? null,
      opcoes.maxEvents ?? 100000
    ]
  )

  for (const ponto of opcoes.breakpoints ?? []) {
    await conexao.query(
      `INSERT INTO ${SCHEMA}.breakpoints
         (session_id, module_name, line_no, condicao, ignorar_ate,
          log_message, enabled, temporary, hits)
       VALUES (?, ?, ?, NULL, NULL, ?, 1, 0, 0)`,
      [id, ponto.modulo, ponto.linha, ponto.log ?? null]
    )
  }

  const executor = await abrirExecutor()
  await executor.query('SET @ohmy_dbg_session = ?, @ohmy_dbg_frame = ?', [
    id,
    frame
  ])
  await executor.query('SET @ohmy_dbg_parar_excecao = ?', [
    opcoes.pararEmExcecao ? 1 : 0
  ])
  if (opcoes.buffer) {
    await executor.query(
      'SET @ohmy_dbg_buffer_on = 1, @ohmy_dbg_buffer_sql = NULL, @ohmy_dbg_buffer_n = 0, @ohmy_dbg_event_count = 0, @ohmy_dbg_max_events = 100000'
    )
  }

  let finalizar: (motivo: string) => void = () => undefined
  const promessa = new Promise<string>((resolver) => {
    finalizar = resolver
  })
  const sessao: Sessao = {
    id,
    frame,
    executor,
    promessa,
    concluida: false,
    finalizar
  }
  executor.query(opcoes.chamada ?? `CALL ${SCHEMA}.probe(10, @y)`).then(
    () => {
      sessao.concluida = true
      finalizar('ok')
    },
    (falha) => {
      sessao.concluida = true
      finalizar(
        `erro:${falha instanceof Error ? falha.message : String(falha)}`
      )
    }
  )
  lista.push(sessao)
  return sessao
}

async function esperarPausa(
  conexao: Connection,
  sessao: Sessao,
  linha?: number
): Promise<Record<string, unknown>> {
  const limite = Date.now() + ESPERA
  while (Date.now() < limite) {
    const [linhas] = await conexao.query(
      `SELECT status, current_line, current_stmt, current_module
         FROM ${SCHEMA}.control WHERE session_id = ?`,
      [sessao.id]
    )
    const atual = (linhas as Array<Record<string, unknown>>)[0]
    if (atual?.status === 'paused') {
      if (linha === undefined || Number(atual.current_line) === linha) return atual
    }
    if (sessao.concluida) {
      throw new Error('A rotina terminou antes de pausar.')
    }
    await dormir(50)
  }
  throw new Error('Tempo esgotado esperando a pausa.')
}

async function esperarConclusao(sessao: Sessao): Promise<string> {
  let prazo: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<string>((resolver) => {
    prazo = setTimeout(() => resolver('timeout'), ESPERA)
  })
  try {
    const resultado = await Promise.race([sessao.promessa, limite])
    if (resultado === 'timeout') {
      throw new Error('Tempo esgotado esperando a rotina concluir.')
    }
    return resultado
  } finally {
    if (prazo) clearTimeout(prazo)
  }
}

async function avaliarNoFrame(
  conexao: Connection,
  sessao: Sessao,
  expressao: string,
  nomes: string[]
): Promise<{ status: string; resultado: string | null; erro: string | null }> {
  const id = Date.now()
  await conexao.query(
    `UPDATE ${SCHEMA}.control
        SET eval_id = ?, eval_expr = ?, eval_status = 'pending',
            eval_result = NULL, eval_error = NULL, updated_at = NOW()
      WHERE session_id = ?`,
    [id, reescreverExpressao(expressao, nomes), sessao.id]
  )

  const limite = Date.now() + ESPERA
  while (Date.now() < limite) {
    const [linhas] = await conexao.query(
      `SELECT eval_id, eval_status, eval_result, eval_error
         FROM ${SCHEMA}.control WHERE session_id = ?`,
      [sessao.id]
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    if (linha && Number(linha.eval_id) === id) {
      const status = String(linha.eval_status ?? '')
      if (status === 'done' || status === 'error') {
        return {
          status,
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
    await dormir(50)
  }

  throw new Error('Tempo esgotado esperando a avaliação.')
}

async function criarBreakpoint(
  conexao: Connection,
  sessao: Sessao,
  modulo: string,
  linha: number,
  campos: {
    condicao?: string
    ignorarAte?: number
    log?: string
    enabled?: boolean
    temporary?: boolean
  } = {}
): Promise<void> {
  await conexao.query(
    `INSERT INTO ${SCHEMA}.breakpoints
       (session_id, module_name, line_no, condicao, ignorar_ate,
        log_message, enabled, temporary, hits)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      sessao.id,
      modulo,
      linha,
      campos.condicao ?? null,
      campos.ignorarAte ?? null,
      campos.log ?? null,
      campos.enabled === false ? 0 : 1,
      campos.temporary ? 1 : 0
    ]
  )
}

async function pararTudo(
  conexao: Connection,
  sessoes: Sessao[]
): Promise<void> {
  for (const sessao of sessoes) {
    await conexao
      .query(`UPDATE ${SCHEMA}.control SET action = 'stop' WHERE session_id = ?`, [
        sessao.id
      ])
      .catch(() => undefined)
  }
  await dormir(300)
  for (const sessao of sessoes) {
    const threadId = sessao.executor?.threadId
    if (threadId) {
      await conexao.query(`KILL ${Number(threadId)}`).catch(() => undefined)
      await dormir(100)
    }
    if (sessao.executor) {
      await Promise.race([
        sessao.executor.end().catch(() => undefined),
        dormir(500)
      ])
      sessao.executor.destroy()
    }
    sessao.finalizar('encerrada')
  }
}

test(
  'engine pausa, passos, breakpoints, timeout e limite de eventos',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const probe = `CREATE PROCEDURE ${SCHEMA}.probe(IN x INT, OUT y INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  SET v = x + 1;
  IF v > 5 THEN
    SET y = v * 2;
  ELSE
    SET y = v;
  END IF;
  WHILE v < 15 DO
    SET v = v + 2;
  END WHILE;
  SET y = y + v;
END`
      const instrumentada = instrumentarProcedure(SCHEMA, 'probe', probe)
      await conexao.query(instrumentada.ddl)

      const modulo = `${SCHEMA}.probe`
      const pontoLinha = (texto: string) => {
        const ponto = instrumentada.pontos.find((item) =>
          item.texto.trim().startsWith(texto)
        )
        assert.ok(ponto, `ponto ${texto} não encontrado`)
        return ponto
      }
      const entrada = instrumentada.pontos[0]
      const ifLinha = instrumentada.pontos.find((item) => item.tipo === 'if')
      assert.ok(ifLinha, 'ponto IF não encontrado')
      const loopLinha = pontoLinha('SET v = v + 2')

      // Pausa inicial (step_in) e step para a linha seguinte.
      const primeira = await criarSessao(conexao, sessoes, 'step_in')
      let estado = await esperarPausa(conexao, primeira, entrada.linha)
      assert.equal(Number(estado.current_line), entrada.linha)
      const [evento] = await conexao.query(
        `SELECT variables_json FROM ${SCHEMA}.events
          WHERE session_id = ? ORDER BY id LIMIT 1`,
        [primeira.id]
      )
      assert.match(
        String((evento as Array<{ variables_json?: string }>)[0]?.variables_json),
        /x=/
      )

      // O espelho em user variables é montado no checkpoint ao pausar.
      const avaliado = await avaliarNoFrame(
        conexao,
        primeira,
        'x + v',
        instrumentada.variaveis
      )
      assert.equal(avaliado.status, 'done')
      assert.equal(avaliado.resultado, '10')

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'step' WHERE session_id = ?`,
        [primeira.id]
      )
      estado = await esperarPausa(conexao, primeira, ifLinha.linha)
      assert.equal(Number(estado.current_line), ifLinha.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [primeira.id]
      )
      assert.equal(await esperarConclusao(primeira), 'ok')

      // Condição verdadeira na linha do IF.
      const verdadeira = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, verdadeira, entrada.linha)
      await criarBreakpoint(conexao, verdadeira, modulo, ifLinha.linha, {
        condicao: reescreverExpressao('v = 11', instrumentada.variaveis)
      })
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [verdadeira.id]
      )
      estado = await esperarPausa(conexao, verdadeira, ifLinha.linha)
      assert.equal(Number(estado.current_line), ifLinha.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [verdadeira.id]
      )
      assert.equal(await esperarConclusao(verdadeira), 'ok')

      // Condição falsa: conclui sem pausar.
      const falsa = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, falsa, entrada.linha)
      await criarBreakpoint(conexao, falsa, modulo, ifLinha.linha, {
        condicao: reescreverExpressao('v = 99', instrumentada.variaveis)
      })
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [falsa.id]
      )
      assert.equal(await esperarConclusao(falsa), 'ok')

      // Temporário: some após a primeira pausa.
      const temporaria = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, temporaria, entrada.linha)
      await criarBreakpoint(conexao, temporaria, modulo, ifLinha.linha, {
        temporary: true
      })
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [temporaria.id]
      )
      await esperarPausa(conexao, temporaria, ifLinha.linha)
      const [restantes] = await conexao.query(
        `SELECT COUNT(*) AS n FROM ${SCHEMA}.breakpoints WHERE session_id = ?`,
        [temporaria.id]
      )
      assert.equal(Number((restantes as Array<{ n: number }>)[0]?.n), 0)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [temporaria.id]
      )
      assert.equal(await esperarConclusao(temporaria), 'ok')

      // Desativado: não pausa.
      const desativado = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, desativado, entrada.linha)
      await criarBreakpoint(conexao, desativado, modulo, ifLinha.linha, {
        enabled: false
      })
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [desativado.id]
      )
      assert.equal(await esperarConclusao(desativado), 'ok')

      // Hit count: a segunda passagem pela linha do loop pausa.
      const hit = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, hit, entrada.linha)
      await criarBreakpoint(conexao, hit, modulo, loopLinha.linha, {
        ignorarAte: 2
      })
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [hit.id]
      )
      estado = await esperarPausa(conexao, hit, loopLinha.linha)
      assert.equal(Number(estado.current_line), loopLinha.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [hit.id]
      )
      assert.equal(await esperarConclusao(hit), 'ok')

      // Logpoint: não pausa e grava a mensagem.
      const logpoint = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, logpoint, entrada.linha)
      await criarBreakpoint(conexao, logpoint, modulo, loopLinha.linha, {
        log: 'loop'
      })
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [logpoint.id]
      )
      assert.equal(await esperarConclusao(logpoint), 'ok')
      const [logs] = await conexao.query(
        `SELECT COUNT(*) AS n FROM ${SCHEMA}.events
          WHERE session_id = ? AND message = 'loop'`,
        [logpoint.id]
      )
      assert.ok(Number((logs as Array<{ n: number }>)[0]?.n) >= 2)

      // Run to cursor.
      const cursor = await criarSessao(conexao, sessoes, 'run_cursor', {
        cursorStmt: loopLinha.id,
        cursorModule: modulo
      })
      estado = await esperarPausa(conexao, cursor, loopLinha.linha)
      assert.equal(Number(estado.current_line), loopLinha.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [cursor.id]
      )
      assert.equal(await esperarConclusao(cursor), 'ok')

      // Timeout.
      const timeout = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, timeout, entrada.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET pause_timeout_ms = 100 WHERE session_id = ?`,
        [timeout.id]
      )
      const resultadoTimeout = await esperarConclusao(timeout)
      assert.match(resultadoTimeout, /^erro:/)
      const [controleTimeout] = await conexao.query(
        `SELECT status, abort_reason FROM ${SCHEMA}.control WHERE session_id = ?`,
        [timeout.id]
      )
      assert.equal(String((controleTimeout as Array<Record<string, unknown>>)[0]?.status), 'cancelled')
      assert.equal(String((controleTimeout as Array<Record<string, unknown>>)[0]?.abort_reason), 'Debug timeout')

      // Stop.
      const stop = await criarSessao(conexao, sessoes, 'step_in')
      await esperarPausa(conexao, stop, entrada.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'stop' WHERE session_id = ?`,
        [stop.id]
      )
      const resultadoStop = await esperarConclusao(stop)
      assert.match(resultadoStop, /^erro:/)
      const [controleStop] = await conexao.query(
        `SELECT abort_reason FROM ${SCHEMA}.control WHERE session_id = ?`,
        [stop.id]
      )
      assert.equal(String((controleStop as Array<Record<string, unknown>>)[0]?.abort_reason), 'Debug stopped')

      // Limite de eventos: 1 evento no máximo.
      const limite = await criarSessao(conexao, sessoes, 'run', {
        maxEvents: 1
      })
      assert.equal(await esperarConclusao(limite), 'ok')
      const [contagem] = await conexao.query(
        `SELECT event_count FROM ${SCHEMA}.control WHERE session_id = ?`,
        [limite.id]
      )
      assert.ok(Number((contagem as Array<Record<string, unknown>>)[0]?.event_count) <= 1)
      const [eventosLimite] = await conexao.query(
        `SELECT COUNT(*) AS n FROM ${SCHEMA}.events WHERE session_id = ?`,
        [limite.id]
      )
      assert.ok(Number((eventosLimite as Array<{ n: number }>)[0]?.n) <= 1)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'instrumenta e executa procedure com cursor e handler NOT FOUND',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)
      await conexao.query(
        `CREATE TABLE ${SCHEMA}.cursor_itens (id INT PRIMARY KEY, nome VARCHAR(20))`
      )
      await conexao.query(
        `INSERT INTO ${SCHEMA}.cursor_itens (id, nome)
         VALUES (1, 'a'), (2, 'b'), (3, 'c')`
      )

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_cursor()
BEGIN
  DECLARE done INT DEFAULT 0;
  DECLARE v INT DEFAULT 0;
  DECLARE c CURSOR FOR SELECT id FROM ${SCHEMA}.cursor_itens ORDER BY id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;
  SET @total = 0;
  OPEN c;
  read_loop: LOOP
    FETCH c INTO v;
    IF done = 1 THEN LEAVE read_loop; END IF;
    SET @total = @total + v;
  END LOOP;
  CLOSE c;
END`

      const instrumentada = instrumentarProcedure(SCHEMA, 'probe_cursor', ddl)
      assert.ok(instrumentada.pontos.some((ponto) => ponto.texto.startsWith('OPEN')))
      assert.ok(instrumentada.pontos.some((ponto) => ponto.texto.startsWith('FETCH')))
      assert.ok(instrumentada.pontos.some((ponto) => ponto.texto.startsWith('CLOSE')))
      assert.ok(instrumentada.variaveis.includes('done'))
      assert.ok(!instrumentada.variaveis.includes('c'))
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_cursor',
        chamada: `CALL ${SCHEMA}.probe_cursor()`
      })
      const entrada = instrumentada.pontos[0]
      await esperarPausa(conexao, sessao, entrada.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')

      const [total] = await sessao.executor.query('SELECT @total AS total')
      assert.equal(Number((total as Array<{ total: number }>)[0]?.total), 6)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)


test(
  'pausa em exceção de runtime e reemite o erro',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)
      const [versao] = await conexao.query('SELECT VERSION() AS versao')
      const textoVersao = String(
        (versao as Array<{ versao?: string }>)[0]?.versao ?? ''
      )
      if (!suportaSignal(textoVersao)) return

      await conexao.query(
        `CREATE TABLE ${SCHEMA}.exc_itens (id INT PRIMARY KEY)`
      )
      await conexao.query(`INSERT INTO ${SCHEMA}.exc_itens VALUES (1)`)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_exc()
BEGIN
  INSERT INTO ${SCHEMA}.exc_itens VALUES (1);
END`
      const instrumentada = instrumentarProcedure(SCHEMA, 'probe_exc', ddl, {
        capturarExcecoes: true
      })
      assert.match(instrumentada.ddl, /RESIGNAL;/)
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_exc',
        chamada: `CALL ${SCHEMA}.probe_exc()`,
        pararEmExcecao: true
      })
      const entrada = instrumentada.pontos[0]
      await esperarPausa(conexao, sessao, entrada.linha)

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )

      const limite = Date.now() + ESPERA
      let excecao: Record<string, unknown> | undefined
      while (Date.now() < limite) {
        const [linhas] = await conexao.query(
          `SELECT e.message, e.err_no, e.sql_state, c.status
             FROM ${SCHEMA}.events e
             JOIN ${SCHEMA}.control c ON c.session_id = e.session_id
            WHERE e.session_id = ? AND e.event = 'exception'
            ORDER BY e.id DESC LIMIT 1`,
          [sessao.id]
        )
        const linha = (linhas as Array<Record<string, unknown>>)[0]
        if (linha && linha.status === 'paused') {
          excecao = linha
          break
        }
        await dormir(50)
      }

      assert.ok(excecao, 'pausa em exceção não apareceu')
      assert.match(String(excecao?.message), /Duplicate|duplicad/i)
      assert.equal(Number(excecao?.err_no), 1062)
      assert.equal(String(excecao?.sql_state), '23000')

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.match(await esperarConclusao(sessao), /^erro:/)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)


test(
  'instrumenta function e trigger em modo trace (sem pausa)',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const [infoVersao] = await conexao.query('SELECT VERSION() AS versao')
      const versaoServidor = String(
        (infoVersao as Array<{ versao?: string }>)[0]?.versao ?? ''
      )
      const capturar = suportaGetDiagnostics(versaoServidor)

      // Function: o checkpoint_fn registra o evento e segue; nao pausa.
      const ddlFuncao = `CREATE FUNCTION ${SCHEMA}.probe_fn(x INT)
RETURNS INT DETERMINISTIC
BEGIN
  RETURN x * 2;
END`
      const funcao = instrumentarProcedure(SCHEMA, 'probe_fn', ddlFuncao, {
        tipo: 'funcao',
        capturarExcecoes: capturar
      })
      assert.match(funcao.ddl, /CALL ohmy_dbg\.checkpoint_fn\(/)
      assert.doesNotMatch(funcao.ddl, /CALL ohmy_dbg\.checkpoint\(/)
      await conexao.query(funcao.ddl)

      const sessaoFuncao = await criarSessao(conexao, sessoes, 'continue', {
        rotina: 'probe_fn',
        chamada: `SELECT ${SCHEMA}.probe_fn(10) AS resultado`,
        routineType: 'FUNCTION',
        breakpoints: [
          {
            modulo: `${SCHEMA}.probe_fn`,
            linha: funcao.pontos[0]!.linha,
            log: 'log da function'
          }
        ]
      })
      assert.equal(await esperarConclusao(sessaoFuncao), 'ok')

      const [eventosFuncao] = await conexao.query(
        `SELECT event, line_no, variables_json, message
           FROM ${SCHEMA}.events
          WHERE session_id = ? AND event = 'before'
          ORDER BY id`,
        [sessaoFuncao.id]
      )
      const entradaFuncao = (eventosFuncao as Array<Record<string, unknown>>)[0]
      assert.ok(entradaFuncao, 'a function nao registrou checkpoint')
      assert.equal(Number(entradaFuncao.line_no), funcao.pontos[0]?.linha)
      assert.match(String(entradaFuncao.variables_json), /x=/)
      assert.equal(String(entradaFuncao.message), 'log da function')

      const [hitsFuncao] = await conexao.query(
        `SELECT hits FROM ${SCHEMA}.breakpoints
          WHERE session_id = ? AND module_name = ? AND line_no = ?`,
        [sessaoFuncao.id, `${SCHEMA}.probe_fn`, funcao.pontos[0]!.linha]
      )
      assert.equal(Number((hitsFuncao as Array<{ hits: number }>)[0]?.hits), 1)

      // Trigger: mesmo modo, disparado por um DML de teste.
      await conexao.query(
        `CREATE TABLE ${SCHEMA}.trg_t (id INT PRIMARY KEY, v INT)`
      )
      const ddlTrigger = `CREATE TRIGGER ${SCHEMA}.probe_trg
BEFORE INSERT ON ${SCHEMA}.trg_t FOR EACH ROW
BEGIN
  SET NEW.v = NEW.v + 1;
END`
      const trigger = instrumentarProcedure(SCHEMA, 'probe_trg', ddlTrigger, {
        tipo: 'trigger',
        capturarExcecoes: capturar
      })
      assert.match(trigger.ddl, /checkpoint_fn/)
      await conexao.query(trigger.ddl)

      const sessaoTrigger = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_trg',
        chamada: `INSERT INTO ${SCHEMA}.trg_t (id, v) VALUES (1, 1)`,
        routineType: 'TRIGGER'
      })
      assert.equal(await esperarConclusao(sessaoTrigger), 'ok')

      const [eventosTrigger] = await conexao.query(
        `SELECT line_no FROM ${SCHEMA}.events
          WHERE session_id = ? AND event = 'before'`,
        [sessaoTrigger.id]
      )
      assert.equal(
        Number((eventosTrigger as Array<{ line_no: number }>)[0]?.line_no),
        trigger.pontos[0]?.linha
      )

      const [linha] = await conexao.query(
        `SELECT v FROM ${SCHEMA}.trg_t WHERE id = 1`
      )
      assert.equal(Number((linha as Array<{ v: number }>)[0]?.v), 2)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'executa procedure com BEGIN aninhado sem erro de aridade do trace',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_bloco(IN x INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  BEGIN
    DECLARE w INT DEFAULT 1;
    SET v = w + 1;
  END;
  IF v > 0 THEN
    BEGIN
      DECLARE z INT DEFAULT 2;
      SET v = v + z;
    END;
  END IF;
  SET @ohmy_dbg_bloco_result = v + x;
END`
      const instrumentada = instrumentarProcedure(SCHEMA, 'probe_bloco', ddl)
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'continue', {
        rotina: 'probe_bloco',
        chamada: `CALL ${SCHEMA}.probe_bloco(1)`
      })
      assert.equal(await esperarConclusao(sessao), 'ok')

      const [eventos] = await conexao.query(
        `SELECT event FROM ${SCHEMA}.events WHERE session_id = ? ORDER BY id`,
        [sessao.id]
      )
      const entradas = (eventos as Array<{ event: string }>).filter(
        (evento) => evento.event === 'enter'
      )
      assert.ok(
        entradas.length >= 3,
        'esperava enter da raiz e dos dois blocos aninhados'
      )

      const [resultado] = await sessao.executor.query(
        'SELECT @ohmy_dbg_bloco_result AS resultado'
      )
      assert.equal(
        Number((resultado as Array<{ resultado?: unknown }>)[0]?.resultado),
        5
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'executa o corpo de um event como procedure (pausa e continua)',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddlEvento = `CREATE EVENT ${SCHEMA}.probe_ev
ON SCHEDULE EVERY 1 DAY
DO BEGIN
  SET @ohmy_dbg_ev_x = 1;
END`
      const ddlProcedimento = eventoComoProcedimento(
        ddlEvento,
        SCHEMA,
        '__ohmy_dbg_probe_ev_t'
      )
      const evento = instrumentarProcedure(
        SCHEMA,
        '__ohmy_dbg_probe_ev_t',
        ddlProcedimento,
        {
          tipo: 'procedimento',
          modulo: `${SCHEMA}.probe_ev`
        }
      )
      assert.equal(evento.pontos[0]?.modulo, `${SCHEMA}.probe_ev`)
      assert.equal(evento.pontos[0]?.linha, 4)
      await conexao.query(evento.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: '__ohmy_dbg_probe_ev_t',
        chamada: `CALL ${SCHEMA}.__ohmy_dbg_probe_ev_t()`,
        routineType: 'EVENT'
      })
      const entrada = evento.pontos[0]
      await esperarPausa(conexao, sessao, entrada.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')

      const [variavel] = await sessao.executor.query(
        'SELECT @ohmy_dbg_ev_x AS x'
      )
      assert.equal(
        Number((variavel as Array<{ x: number }>)[0]?.x),
        1
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'step into sob demanda usa frame proprio no callee',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddlCallee = `CREATE PROCEDURE ${SCHEMA}.probe_callee(IN x INT)
BEGIN
  SET @ohmy_dbg_callee = x + 1;
END`
      // O callee começa como caixa-preta; só é instrumentado depois da pausa,
      // simulando o F7 sob demanda na conexão auxiliar.
      await conexao.query(ddlCallee)
      const callee = instrumentarProcedure(
        SCHEMA,
        'probe_callee',
        ddlCallee,
        {
          modulo: `${SCHEMA}.probe_callee`,
          frameProprio: true
        }
      )
      assert.match(callee.ddl, /ohmy_dbg\.enter_frame/)

      const ddlCaller = `CREATE PROCEDURE ${SCHEMA}.probe_caller()
BEGIN
  CALL ${SCHEMA}.probe_callee(1);
  SET @ohmy_dbg_caller = 2;
END`
      const caller = instrumentarProcedure(SCHEMA, 'probe_caller', ddlCaller, {
        instrumentadas: []
      })
      assert.doesNotMatch(caller.ddl, /enter_frame/)
      await conexao.query(caller.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_caller',
        chamada: `CALL ${SCHEMA}.probe_caller()`
      })
      await esperarPausa(conexao, sessao, caller.pontos[0]?.linha)

      // Substitui a definição enquanto o chamador está pausado antes do CALL.
      await conexao.query(`DROP PROCEDURE ${SCHEMA}.probe_callee`)
      await conexao.query(callee.ddl)

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'step' WHERE session_id = ?`,
        [sessao.id]
      )

      const limiteCallee = Date.now() + ESPERA
      let moduloCallee = ''
      while (Date.now() < limiteCallee) {
        const [modulo] = await conexao.query(
          `SELECT status, current_module FROM ${SCHEMA}.control
            WHERE session_id = ?`,
          [sessao.id]
        )
        const atual = (
          modulo as Array<{ status?: string; current_module?: string }>
        )[0]
        if (atual?.status === 'paused' && atual.current_module) {
          moduloCallee = String(atual.current_module)
          if (moduloCallee === `${SCHEMA}.probe_callee`) break
        }
        if (sessao.concluida) break
        await dormir(50)
      }
      assert.equal(moduloCallee, `${SCHEMA}.probe_callee`)
      assert.equal(callee.pontos[0]?.modulo, `${SCHEMA}.probe_callee`)

      const [frames] = await conexao.query(
        `SELECT module_name, depth FROM ${SCHEMA}.frames
          WHERE session_id = ? ORDER BY depth`,
        [sessao.id]
      )
      assert.deepEqual(
        (frames as Array<{ module_name: string; depth: number }>).map(
          (frame) => [frame.module_name, Number(frame.depth)]
        ),
        [
          [`${SCHEMA}.probe_caller`, 0],
          [`${SCHEMA}.probe_callee`, 1]
        ]
      )

      const [chamada] = await conexao.query(
        `SELECT event FROM ${SCHEMA}.events
          WHERE session_id = ? AND module_name = ? AND event = 'call'`,
        [sessao.id, `${SCHEMA}.probe_callee`]
      )
      assert.equal((chamada as unknown[]).length, 1)

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')

      // leave_frame devolve o frame do chamador depois do retorno do callee.
      const [saida] = await conexao.query(
        `SELECT f.depth FROM ${SCHEMA}.events e
           JOIN ${SCHEMA}.frames f ON f.id = e.frame_id
          WHERE e.session_id = ? AND e.module_name = ? AND e.event = 'exit'`,
        [sessao.id, `${SCHEMA}.probe_caller`]
      )
      assert.equal(Number((saida as Array<{ depth: number }>)[0]?.depth), 0)

      const [valores] = await sessao.executor.query(
        'SELECT @ohmy_dbg_callee AS callee, @ohmy_dbg_caller AS caller'
      )
      assert.equal(
        Number((valores as Array<{ callee: number }>)[0]?.callee),
        2
      )
      assert.equal(
        Number((valores as Array<{ caller: number }>)[0]?.caller),
        2
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'edita uma variavel local no checkpoint pausado',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_edit(INOUT v INT)
BEGIN
  SET @ohmy_dbg_edit_antes = v;
  SET v = v + 1;
  SET @ohmy_dbg_edit_depois = v;
END`
      const instrumentada = instrumentarProcedure(SCHEMA, 'probe_edit', ddl)
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_edit',
        chamada: `CALL ${SCHEMA}.probe_edit(@ohmy_dbg_edit_entrada)`
      })
      await esperarPausa(conexao, sessao, instrumentada.pontos[0]?.linha)

      await conexao.query(
        `UPDATE ${SCHEMA}.control
            SET edit_id = 1, edit_name = 'v', edit_expr = '10',
                edit_status = 'pending', edit_result = NULL,
                updated_at = NOW()
          WHERE session_id = ?`,
        [sessao.id]
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )

      assert.equal(await esperarConclusao(sessao), 'ok')

      const [controle] = await conexao.query(
        `SELECT edit_status, edit_result FROM ${SCHEMA}.control
          WHERE session_id = ?`,
        [sessao.id]
      )
      const linha = (
        controle as Array<{ edit_status: string; edit_result: string }>
      )[0]
      assert.equal(linha?.edit_status, 'done')
      assert.equal(String(linha?.edit_result), '10')

      const [valores] = await sessao.executor.query(
        `SELECT @ohmy_dbg_edit_antes AS antes,
                @ohmy_dbg_edit_depois AS depois`
      )
      const valor = (
        valores as Array<{ antes: number; depois: number }>
      )[0]
      assert.equal(Number(valor?.antes), 10)
      assert.equal(Number(valor?.depois), 11)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'pausa quando uma variavel observada muda (data breakpoint)',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_dado(INOUT v INT)
BEGIN
  SET v = 1;
  SET v = 2;
  SET v = 3;
END`
      const instrumentada = instrumentarProcedure(SCHEMA, 'probe_dado', ddl)
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_dado',
        chamada: `CALL ${SCHEMA}.probe_dado(@ohmy_dbg_dado_entrada)`
      })
      await esperarPausa(conexao, sessao, instrumentada.pontos[0]?.linha)

      await conexao.query(
        `INSERT INTO ${SCHEMA}.data_breakpoints
           (session_id, module_name, var_name, enabled, ultimo_valor, hits, created_at)
         VALUES (?, ?, 'v', 1, '~', 0, NOW())`,
        [sessao.id, `${SCHEMA}.probe_dado`]
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )

      const pausa = await esperarPausa(
        conexao,
        sessao,
        instrumentada.pontos[1]?.linha
      )
      assert.equal(Number(pausa.current_line), instrumentada.pontos[1]?.linha)

      const [dado] = await conexao.query(
        `SELECT hits, ultimo_valor FROM ${SCHEMA}.data_breakpoints
          WHERE session_id = ?`,
        [sessao.id]
      )
      const registro = (
        dado as Array<{ hits: number; ultimo_valor: string }>
      )[0]
      assert.equal(Number(registro?.hits), 1)
      assert.equal(String(registro?.ultimo_valor), '31')

      const [mensagem] = await conexao.query(
        `SELECT message FROM ${SCHEMA}.events
          WHERE session_id = ? AND event = 'before'
            AND message LIKE 'data breakpoint:%'
          ORDER BY id DESC LIMIT 1`,
        [sessao.id]
      )
      assert.equal((mensagem as unknown[]).length, 1)

      await conexao.query(
        `UPDATE ${SCHEMA}.data_breakpoints SET enabled = 0 WHERE session_id = ?`,
        [sessao.id]
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'executa PREPARE/EXECUTE como caixa-preta',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_dinamico()
BEGIN
  SET @probe_sql = 'SET @probe_dinamico = 7';
  PREPARE probe_stmt FROM @probe_sql;
  EXECUTE probe_stmt;
  DEALLOCATE PREPARE probe_stmt;
  SET @probe_depois = 1;
END`
      const [infoVersao] = await conexao.query('SELECT VERSION() AS versao')
      const versaoServidor = String(
        (infoVersao as Array<{ versao?: string }>)[0]?.versao ?? ''
      )
      const capturar = suportaGetDiagnostics(versaoServidor)
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_dinamico',
        ddl,
        { capturarExcecoes: capturar }
      )
      for (const comando of ['PREPARE', 'EXECUTE', 'DEALLOCATE']) {
        assert.ok(
          instrumentada.pontos.some((ponto) =>
            ponto.texto.startsWith(comando)
          ),
          `${comando} não virou ponto`
        )
      }
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_dinamico',
        chamada: `CALL ${SCHEMA}.probe_dinamico()`
      })
      await esperarPausa(conexao, sessao, instrumentada.pontos[0]?.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')

      const [valores] = await sessao.executor.query(
        'SELECT @probe_dinamico AS dinamico, @probe_depois AS depois'
      )
      const valor = (
        valores as Array<{ dinamico: number; depois: number }>
      )[0]
      assert.equal(Number(valor?.dinamico), 7)
      assert.equal(Number(valor?.depois), 1)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'function convertida em procedure pausa e devolve o retorno',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const [infoVersao] = await conexao.query('SELECT VERSION() AS versao')
      const versaoServidor = String(
        (infoVersao as Array<{ versao?: string }>)[0]?.versao ?? ''
      )
      const capturar = suportaGetDiagnostics(versaoServidor)

      const ddlFuncao = `CREATE FUNCTION ${SCHEMA}.probe_fn_proc(x INT)
RETURNS INT DETERMINISTIC
BEGIN
  DECLARE r INT;
  IF x > 0 THEN
    RETURN x * 2;
  END IF;
  SET r = x + 1;
  RETURN r;
END`
      const convertida = funcaoComoProcedimento(
        ddlFuncao,
        SCHEMA,
        'probe_fn_proc_copy'
      )
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_fn_proc',
        convertida,
        {
          tipo: 'procedimento',
          modulo: `${SCHEMA}.probe_fn_proc`,
          capturarExcecoes: capturar
        }
      )
      assert.ok(
        instrumentada.parametros.some(
          (parametro) => parametro.nome === PARAMETRO_RETORNO_FUNCAO
        )
      )
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_fn_proc',
        chamada: `CALL ${SCHEMA}.probe_fn_proc_copy(10, @ohmy_ret)`,
        routineType: 'PROCEDURE'
      })
      await esperarPausa(conexao, sessao, instrumentada.pontos[0]?.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')

      const [retorno] = await sessao.executor.query('SELECT @ohmy_ret AS ret')
      assert.equal(
        Number((retorno as Array<{ ret: number }>)[0]?.ret),
        20
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)


test(
  'step_over não entra no callee e step_out sai do callee',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const moduloCaller = `${SCHEMA}.probe_caller_depth`
      const moduloCallee = `${SCHEMA}.probe_callee_depth`

      const ddlCallee = `CREATE PROCEDURE ${SCHEMA}.probe_callee_depth(IN x INT)
BEGIN
  SET @ohmy_dbg_step_callee = x + 1;
  SET @ohmy_dbg_step_callee = @ohmy_dbg_step_callee + 10;
END`
      // O callee começa como caixa-preta; só é instrumentado depois da pausa,
      // simulando o F7 sob demanda na conexão auxiliar.
      await conexao.query(ddlCallee)
      const callee = instrumentarProcedure(
        SCHEMA,
        'probe_callee_depth',
        ddlCallee,
        { modulo: moduloCallee, frameProprio: true }
      )

      const ddlCaller = `CREATE PROCEDURE ${SCHEMA}.probe_caller_depth()
BEGIN
  CALL ${SCHEMA}.probe_callee_depth(1);
  SET @ohmy_dbg_step_caller = 2;
END`
      const caller = instrumentarProcedure(
        SCHEMA,
        'probe_caller_depth',
        ddlCaller,
        { instrumentadas: [] }
      )
      await conexao.query(caller.ddl)

      const pontoChamada = caller.pontos.find((ponto) =>
        ponto.texto.startsWith('CALL')
      )
      const pontoApos = caller.pontos.find((ponto) =>
        ponto.texto.startsWith('SET @ohmy_dbg_step_caller')
      )
      const pontoCallee1 = callee.pontos.find((ponto) =>
        ponto.texto.startsWith('SET @ohmy_dbg_step_callee = x')
      )
      const pontoCallee2 = callee.pontos.find((ponto) =>
        ponto.texto.startsWith('SET @ohmy_dbg_step_callee = @ohmy_dbg_step_callee')
      )
      assert.ok(pontoChamada && pontoApos && pontoCallee1 && pontoCallee2)

      // Espera pausa num módulo+linha específicos: a pausa anterior pode
      // ainda estar gravada no control quando a ação é trocada.
      const esperarPausaModulo = async (
        sessao: Sessao,
        modulo: string,
        linha: number
      ): Promise<Record<string, unknown>> => {
        const limite = Date.now() + ESPERA
        while (Date.now() < limite) {
          const [linhas] = await conexao.query(
            `SELECT status, current_line, current_module
               FROM ${SCHEMA}.control WHERE session_id = ?`,
            [sessao.id]
          )
          const atual = (linhas as Array<Record<string, unknown>>)[0]
          if (
            atual?.status === 'paused' &&
            String(atual.current_module) === modulo &&
            Number(atual.current_line) === linha
          ) {
            return atual
          }
          if (sessao.concluida) {
            throw new Error('A rotina terminou antes de pausar.')
          }
          await dormir(50)
        }
        throw new Error('Tempo esgotado esperando a pausa.')
      }

      const acao = async (sessao: Sessao, valor: string) => {
        await conexao.query(
          `UPDATE ${SCHEMA}.control SET action = ? WHERE session_id = ?`,
          [valor, sessao.id]
        )
      }

      // --- step_over a partir da linha do CALL: o callee executa inteiro
      // (frame depth 1 é criado) mas a pausa volta ao chamador, na linha
      // seguinte ao CALL, sem parar dentro do callee.
      const sobre = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_caller_depth',
        chamada: `CALL ${SCHEMA}.probe_caller_depth()`
      })
      await esperarPausa(conexao, sobre, pontoChamada.linha)

      await conexao.query(`DROP PROCEDURE ${SCHEMA}.probe_callee_depth`)
      await conexao.query(callee.ddl)

      await acao(sobre, 'step_over')
      const pausaSobre = await esperarPausa(conexao, sobre, pontoApos.linha)
      assert.equal(String(pausaSobre.current_module), moduloCaller)
      assert.equal(Number(pausaSobre.current_line), pontoApos.linha)

      const [framesSobre] = await conexao.query(
        `SELECT depth FROM ${SCHEMA}.frames
          WHERE session_id = ? AND module_name = ?`,
        [sobre.id, moduloCallee]
      )
      assert.equal((framesSobre as unknown[]).length, 1)

      await acao(sobre, 'continue')
      assert.equal(await esperarConclusao(sobre), 'ok')

      // --- step_out de dentro do callee: pula o restante do callee e para
      // na linha seguinte ao CALL, já no frame do chamador (depth 0).
      const fora = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_caller_depth',
        chamada: `CALL ${SCHEMA}.probe_caller_depth()`
      })
      await esperarPausa(conexao, fora, pontoChamada.linha)
      await acao(fora, 'step')
      const pausaCallee = await esperarPausaModulo(
        fora,
        moduloCallee,
        pontoCallee1.linha
      )
      assert.equal(String(pausaCallee.current_module), moduloCallee)

      await acao(fora, 'step_out')
      const pausaFora = await esperarPausaModulo(
        fora,
        moduloCaller,
        pontoApos.linha
      )
      assert.equal(String(pausaFora.current_module), moduloCaller)
      assert.equal(Number(pausaFora.current_line), pontoApos.linha)

      await acao(fora, 'continue')
      assert.equal(await esperarConclusao(fora), 'ok')

      // --- step_over dentro do callee (depth 1): para na instrução
      // seguinte do próprio callee (depth <= start_depth).
      const dentro = await criarSessao(conexao, sessoes, 'step', {
        rotina: 'probe_caller_depth',
        chamada: `CALL ${SCHEMA}.probe_caller_depth()`
      })
      await esperarPausa(conexao, dentro, pontoChamada.linha)
      await acao(dentro, 'step')
      await esperarPausaModulo(dentro, moduloCallee, pontoCallee1.linha)
      await acao(dentro, 'step_over')
      const pausaDentro = await esperarPausaModulo(
        dentro,
        moduloCallee,
        pontoCallee2.linha
      )
      assert.equal(String(pausaDentro.current_module), moduloCallee)
      assert.equal(Number(pausaDentro.current_line), pontoCallee2.linha)

      await acao(dentro, 'continue')
      assert.equal(await esperarConclusao(dentro), 'ok')

      const [valores] = await dentro.executor.query(
        'SELECT @ohmy_dbg_step_callee AS callee, @ohmy_dbg_step_caller AS caller'
      )
      const valor = (
        valores as Array<{ callee: number; caller: number }>
      )[0]
      assert.equal(Number(valor?.callee), 12)
      assert.equal(Number(valor?.caller), 2)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'executa REPEAT/ELSEIF/ITERATE e pausa em SIGNAL do usuário',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      // REPEAT rotulado com ITERATE (pula o somando v=2) + ELSEIF:
      // s = 1 + 3 + 4 + 5 = 13, logo y = 2.
      const ddlLoops = `CREATE PROCEDURE ${SCHEMA}.probe_loops(OUT y INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  DECLARE s INT DEFAULT 0;
  calc: REPEAT
    SET v = v + 1;
    IF v = 2 THEN ITERATE calc; END IF;
    SET s = s + v;
  UNTIL v >= 5 END REPEAT;
  IF s < 10 THEN
    SET y = 1;
  ELSEIF s < 20 THEN
    SET y = 2;
  ELSE
    SET y = 3;
  END IF;
  SET @ohmy_dbg_probe_s = s;
END`
      const loops = instrumentarProcedure(SCHEMA, 'probe_loops', ddlLoops)
      assert.ok(
        loops.pontos.some((ponto) => ponto.texto.startsWith('ITERATE')),
        'ITERATE não virou ponto'
      )
      await conexao.query(loops.ddl)

      const sessaoLoops = await criarSessao(conexao, sessoes, 'continue', {
        rotina: 'probe_loops',
        chamada: `CALL ${SCHEMA}.probe_loops(@ohmy_dbg_probe_y)`
      })
      assert.equal(await esperarConclusao(sessaoLoops), 'ok')
      const [valoresLoops] = await sessaoLoops.executor.query(
        'SELECT @ohmy_dbg_probe_s AS s, @ohmy_dbg_probe_y AS y'
      )
      const soma = (
        valoresLoops as Array<{ s: number; y: number }>
      )[0]
      assert.equal(Number(soma?.s), 13)
      assert.equal(Number(soma?.y), 2)

      // SIGNAL do usuário: ponto tipo 'signal', breakpoint automático de
      // exceção o inclui e o checkpoint antes do SIGNAL pausa; ao continuar,
      // o erro sobe e a instrução seguinte não executa.
      const ddlSignal = `CREATE PROCEDURE ${SCHEMA}.probe_signal()
BEGIN
  DECLARE v INT DEFAULT 0;
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'probe signal';
  SET @ohmy_dbg_probe_depois = 1;
END`
      const sinal = instrumentarProcedure(SCHEMA, 'probe_signal', ddlSignal)
      const pontoSignal = sinal.pontos.find(
        (ponto) => ponto.tipo === 'signal'
      )
      assert.ok(pontoSignal, 'SIGNAL não virou ponto signal')
      const automaticos = criarBreakpointsExcecao(sinal.pontos, [])
      assert.ok(
        automaticos.some(
          (ponto) =>
            ponto.modulo === `${SCHEMA}.probe_signal` &&
            ponto.linha === pontoSignal.linha
        ),
        'breakpoint automático não inclui a linha do SIGNAL'
      )
      await conexao.query(sinal.ddl)

      const sessaoSignal = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_signal',
        chamada: `CALL ${SCHEMA}.probe_signal()`,
        breakpoints: [
          { modulo: `${SCHEMA}.probe_signal`, linha: pontoSignal.linha }
        ]
      })
      await esperarPausa(conexao, sessaoSignal, sinal.pontos[0]?.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessaoSignal.id]
      )
      const pausaSignal = await esperarPausa(
        conexao,
        sessaoSignal,
        pontoSignal.linha
      )
      assert.equal(
        String(pausaSignal.current_module),
        `${SCHEMA}.probe_signal`
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessaoSignal.id]
      )
      const resultadoSignal = await esperarConclusao(sessaoSignal)
      assert.match(resultadoSignal, /^erro:/)
      assert.match(resultadoSignal, /probe signal/)

      const [depois] = await sessaoSignal.executor.query(
        'SELECT @ohmy_dbg_probe_depois AS depois'
      )
      assert.equal(
        (depois as Array<{ depois: unknown }>)[0]?.depois,
        null
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'cursor com capturarExcecoes pausa no erro e aborta a cópia',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)
      const [versao] = await conexao.query('SELECT VERSION() AS versao')
      const textoVersao = String(
        (versao as Array<{ versao?: string }>)[0]?.versao ?? ''
      )
      if (!suportaGetDiagnostics(textoVersao)) return

      await conexao.query(
        `CREATE TABLE ${SCHEMA}.cursor_exc_itens (id INT PRIMARY KEY)`
      )
      await conexao.query(
        `CREATE TABLE ${SCHEMA}.cursor_exc_copia (id INT PRIMARY KEY)`
      )
      await conexao.query(
        `INSERT INTO ${SCHEMA}.cursor_exc_itens VALUES (1), (2), (3)`
      )
      // O id 2 já existe na cópia: a segunda iteração do cursor falha.
      await conexao.query(
        `INSERT INTO ${SCHEMA}.cursor_exc_copia VALUES (2)`
      )

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_cursor_exc()
BEGIN
  DECLARE done INT DEFAULT 0;
  DECLARE v INT DEFAULT 0;
  DECLARE c CURSOR FOR SELECT id FROM ${SCHEMA}.cursor_exc_itens ORDER BY id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;
  OPEN c;
  read_loop: LOOP
    FETCH c INTO v;
    IF done = 1 THEN LEAVE read_loop; END IF;
    INSERT INTO ${SCHEMA}.cursor_exc_copia VALUES (v);
  END LOOP;
  CLOSE c;
END`
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_cursor_exc',
        ddl,
        { capturarExcecoes: true }
      )
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_cursor_exc',
        chamada: `CALL ${SCHEMA}.probe_cursor_exc()`,
        pararEmExcecao: true
      })
      await esperarPausa(conexao, sessao, instrumentada.pontos[0]?.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )

      const limite = Date.now() + ESPERA
      let excecao: Record<string, unknown> | undefined
      while (Date.now() < limite) {
        const [linhas] = await conexao.query(
          `SELECT e.message, e.err_no, e.sql_state, e.variables_json, c.status
             FROM ${SCHEMA}.events e
             JOIN ${SCHEMA}.control c ON c.session_id = e.session_id
            WHERE e.session_id = ? AND e.event = 'exception'
            ORDER BY e.id DESC LIMIT 1`,
          [sessao.id]
        )
        const linha = (linhas as Array<Record<string, unknown>>)[0]
        if (linha && linha.status === 'paused') {
          excecao = linha
          break
        }
        await dormir(50)
      }
      assert.ok(excecao, 'pausa em exceção dentro do cursor não apareceu')
      assert.equal(Number(excecao?.err_no), 1062)
      assert.equal(String(excecao?.sql_state), '23000')
      assert.match(String(excecao?.variables_json), /v=/)

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.match(await esperarConclusao(sessao), /^erro:/)

      // A cópia parou na falha: o id 3 nunca foi inserido pelo cursor.
      const [naoCopiado] = await conexao.query(
        `SELECT COUNT(*) AS n FROM ${SCHEMA}.cursor_exc_copia WHERE id = 3`
      )
      assert.equal(Number((naoCopiado as Array<{ n: number }>)[0]?.n), 0)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'batch: pausa, teto de buffer e saída despejam os eventos',
  { skip: pular, timeout: 120_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_batch()
BEGIN
  DECLARE v INT DEFAULT 0;
  DECLARE s VARCHAR(600) DEFAULT REPEAT('x', 500);
  WHILE v < 2000 DO
    SET v = v + 1;
  END WHILE;
  SET @ohmy_dbg_batch_v = v;
END`
      const instrumentada = instrumentarProcedure(SCHEMA, 'probe_batch', ddl)
      await conexao.query(instrumentada.ddl)
      const corpo = instrumentada.pontos.find((ponto) =>
        ponto.texto.startsWith('SET v = v + 1')
      )
      assert.ok(corpo, 'ponto do corpo do loop não encontrado')

      const contarEventos = async (sessao: Sessao): Promise<number> => {
        const [linhas] = await conexao.query(
          `SELECT COUNT(*) AS n FROM ${SCHEMA}.events WHERE session_id = ?`,
          [sessao.id]
        )
        return Number((linhas as Array<{ n: number }>)[0]?.n)
      }

      // Sessão que pausa na entrada: o lote (enter + before) já está na
      // tabela enquanto pausada — é de lá que a janela lê o snapshot.
      const pausa = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_batch',
        chamada: `CALL ${SCHEMA}.probe_batch()`,
        buffer: true
      })
      await esperarPausa(conexao, pausa, instrumentada.pontos[0]?.linha)
      assert.ok(
        (await contarEventos(pausa)) >= 2,
        'pausa sem despejar o lote na tabela de eventos'
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'stop' WHERE session_id = ?`,
        [pausa.id]
      )
      await esperarConclusao(pausa).catch(() => undefined)

      // Execução livre longa: o teto de ~60 KB despeja no meio (a tabela
      // ganha linhas antes do fim) e a saída do frame raiz despeja o resto.
      const livre = await criarSessao(conexao, sessoes, 'continue', {
        rotina: 'probe_batch',
        chamada: `CALL ${SCHEMA}.probe_batch()`,
        buffer: true
      })
      let despejouNoMeio = false
      const limite = Date.now() + ESPERA
      while (!livre.concluida && Date.now() < limite) {
        if ((await contarEventos(livre)) > 0) {
          despejouNoMeio = true
          break
        }
        await dormir(25)
      }
      assert.equal(await esperarConclusao(livre), 'ok')
      assert.ok(despejouNoMeio, 'nada foi despejado antes do fim da execução')

      const [controle] = await conexao.query(
        `SELECT event_count FROM ${SCHEMA}.control WHERE session_id = ?`,
        [livre.id]
      )
      const [ultimo] = await conexao.query(
        `SELECT event, variables_json FROM ${SCHEMA}.events
          WHERE session_id = ? ORDER BY id DESC LIMIT 1`,
        [livre.id]
      )
      const total = await contarEventos(livre)
      assert.ok(total > 4000, `esperava milhares de eventos, veio ${total}`)
      assert.equal(
        Number(
          (controle as Array<{ event_count: number }>)[0]?.event_count
        ),
        total
      )
      assert.equal(
        String((ultimo as Array<{ event: string }>)[0]?.event),
        'exit'
      )

      const [ultimoCorpo] = await conexao.query(
        `SELECT variables_json FROM ${SCHEMA}.events
          WHERE session_id = ? AND event = 'before' AND line_no = ?
          ORDER BY id DESC LIMIT 1`,
        [livre.id, corpo.linha]
      )
      const vars = lerVariaveis(
        String(
          (ultimoCorpo as Array<{ variables_json: string }>)[0]
            ?.variables_json
        )
      )
      // O snapshot 'before' é anterior à instrução: na última passagem, 1999.
      assert.equal(vars?.v, '1999')

      const [valor] = await livre.executor.query(
        'SELECT @ohmy_dbg_batch_v AS v'
      )
      assert.equal(
        Number((valor as Array<{ v: number }>)[0]?.v),
        2000
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'batch: logpoint e data breakpoint gravam a mensagem no lote',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_batch_msg()
BEGIN
  DECLARE v INT DEFAULT 0;
  WHILE v < 10 DO
    SET v = v + 1;
  END WHILE;
  SET @ohmy_dbg_batch_msg = v;
END`
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_batch_msg',
        ddl
      )
      await conexao.query(instrumentada.ddl)
      const corpo = instrumentada.pontos.find((ponto) =>
        ponto.texto.startsWith('SET v = v + 1')
      )
      assert.ok(corpo)
      const modulo = `${SCHEMA}.probe_batch_msg`

      // Logpoint no modo bufferizado: despausa, mas despeja e carimba a
      // mensagem no evento certo a cada passagem.
      const logpoint = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_batch_msg',
        chamada: `CALL ${SCHEMA}.probe_batch_msg()`,
        buffer: true,
        breakpoints: [{ modulo, linha: corpo.linha, log: 'batchloop' }]
      })
      await esperarPausa(conexao, logpoint, instrumentada.pontos[0]?.linha)
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [logpoint.id]
      )
      assert.equal(await esperarConclusao(logpoint), 'ok')
      const [logs] = await conexao.query(
        `SELECT COUNT(*) AS n FROM ${SCHEMA}.events
          WHERE session_id = ? AND message = 'batchloop'`,
        [logpoint.id]
      )
      assert.equal(Number((logs as Array<{ n: number }>)[0]?.n), 10)

      // Data breakpoint: pausa e a mensagem vai para o evento do lote
      // despejado na pausa.
      const dado = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_batch_msg',
        chamada: `CALL ${SCHEMA}.probe_batch_msg()`,
        buffer: true
      })
      await esperarPausa(conexao, dado, instrumentada.pontos[0]?.linha)
      await conexao.query(
        `INSERT INTO ${SCHEMA}.data_breakpoints
           (session_id, module_name, var_name, enabled, ultimo_valor, hits, created_at)
         VALUES (?, ?, 'v', 1, '~', 0, NOW())`,
        [dado.id, modulo]
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [dado.id]
      )
      const pausaDado = await esperarPausa(
        conexao,
        dado,
        instrumentada.pontos[1]?.linha
      )
      assert.equal(Number(pausaDado.current_line), instrumentada.pontos[1]?.linha)
      const [mensagem] = await conexao.query(
        `SELECT message FROM ${SCHEMA}.events
          WHERE session_id = ? AND event = 'before'
            AND message LIKE 'data breakpoint:%'
          ORDER BY id DESC LIMIT 1`,
        [dado.id]
      )
      assert.equal((mensagem as unknown[]).length, 1)
      await conexao.query(
        `UPDATE ${SCHEMA}.data_breakpoints SET enabled = 0 WHERE session_id = ?`,
        [dado.id]
      )
      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [dado.id]
      )
      assert.equal(await esperarConclusao(dado), 'ok')
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'batch: erro sem exit só grava após flush_events',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)
      await conexao.query(
        `CREATE TABLE ${SCHEMA}.batch_itens (id INT PRIMARY KEY)`
      )
      await conexao.query(`INSERT INTO ${SCHEMA}.batch_itens VALUES (1)`)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_batch_erro()
BEGIN
  SET @ohmy_dbg_batch_antes = 1;
  INSERT INTO ${SCHEMA}.batch_itens VALUES (1);
  SET @ohmy_dbg_batch_depois = 1;
END`
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_batch_erro',
        ddl
      )
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'continue', {
        rotina: 'probe_batch_erro',
        chamada: `CALL ${SCHEMA}.probe_batch_erro()`,
        buffer: true
      })
      assert.match(await esperarConclusao(sessao), /^erro:/)

      // Sem pausa, sem exit e bem abaixo do teto de 60 KB: nada na tabela
      // até alguém despejar o lote (é o que a camada Node faz no finally).
      const [antes] = await conexao.query(
        `SELECT COUNT(*) AS n FROM ${SCHEMA}.events WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(Number((antes as Array<{ n: number }>)[0]?.n), 0)

      await sessao.executor.query(
        `CALL ${SCHEMA}.flush_events()`
      )
      const [eventos] = await conexao.query(
        `SELECT event FROM ${SCHEMA}.events
          WHERE session_id = ? ORDER BY id`,
        [sessao.id]
      )
      const tipos = (eventos as Array<{ event: string }>).map(
        (evento) => evento.event
      )
      assert.ok(tipos.length >= 3, `lote incompleto: ${tipos.join(',')}`)
      assert.ok(!tipos.includes('exit'))
      assert.equal(tipos[tipos.length - 1], 'before')
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)


test(
  'run_cursor por ocorrência pausa na N-ésima passagem da instrução',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)

      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_ocorrencia()
BEGIN
  DECLARE v INT DEFAULT 0;
  WHILE v < 10 DO
    SET v = v + 1;
  END WHILE;
  SET @ohmy_dbg_ocorrencia_fim = v;
END`
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_ocorrencia',
        ddl
      )
      await conexao.query(instrumentada.ddl)
      const corpo = instrumentada.pontos.find((ponto) =>
        ponto.texto.startsWith('SET v = v + 1')
      )
      assert.ok(corpo)

      const sessao = await criarSessao(conexao, sessoes, 'run_cursor', {
        rotina: 'probe_ocorrencia',
        chamada: `CALL ${SCHEMA}.probe_ocorrencia()`,
        cursorStmt: corpo.id,
        cursorModule: `${SCHEMA}.probe_ocorrencia`,
        cursorOccurrence: 3
      })
      const pausa = await esperarPausa(conexao, sessao, corpo.linha)
      assert.equal(Number(pausa.current_line), corpo.linha)

      // Snapshot do evento pausado: antes da 3ª incrementação, v = 2.
      const [ultimo] = await conexao.query(
        `SELECT variables_json FROM ${SCHEMA}.events
          WHERE session_id = ? AND event = 'before' AND line_no = ?
          ORDER BY id DESC LIMIT 1`,
        [sessao.id, corpo.linha]
      )
      const vars = lerVariaveis(
        String(
          (ultimo as Array<{ variables_json: string }>)[0]?.variables_json
        )
      )
      assert.equal(vars?.v, '2')

      await conexao.query(
        `UPDATE ${SCHEMA}.control SET action = 'continue' WHERE session_id = ?`,
        [sessao.id]
      )
      assert.equal(await esperarConclusao(sessao), 'ok')
      const [fim] = await sessao.executor.query(
        'SELECT @ohmy_dbg_ocorrencia_fim AS fim'
      )
      assert.equal(Number((fim as Array<{ fim: number }>)[0]?.fim), 10)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)


test(
  'apagar a tabela de eventos não derruba a rotina em execução',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)
      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_sem_events()
BEGIN
  DECLARE v INT DEFAULT 0;
  SET v = 1;
  SET @ohmy_dbg_sem_events = v;
END`
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_sem_events',
        ddl
      )
      await conexao.query(instrumentada.ddl)

      // Alguém apagou a tabela de eventos enquanto o debug estava aberto.
      await conexao.query(`DROP TABLE ${SCHEMA}.events`)

      const sessao = await criarSessao(conexao, sessoes, 'continue', {
        rotina: 'probe_sem_events',
        chamada: `CALL ${SCHEMA}.probe_sem_events()`
      })
      assert.equal(await esperarConclusao(sessao), 'ok')

      const [valor] = await sessao.executor.query(
        'SELECT @ohmy_dbg_sem_events AS v'
      )
      assert.equal(Number((valor as Array<{ v: number }>)[0]?.v), 1)
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test(
  'apagar control durante a pausa aborta rápido em vez do timeout',
  { skip: pular, timeout: 60_000 },
  async () => {
    const conexao = await abrirExecutor()
    const sessoes: Sessao[] = []

    try {
      await prepararEngine(conexao)
      const ddl = `CREATE PROCEDURE ${SCHEMA}.probe_sem_control()
BEGIN
  DECLARE v INT DEFAULT 0;
  SET v = 1;
  SET @ohmy_dbg_sem_control = v;
END`
      const instrumentada = instrumentarProcedure(
        SCHEMA,
        'probe_sem_control',
        ddl
      )
      await conexao.query(instrumentada.ddl)

      const sessao = await criarSessao(conexao, sessoes, 'step_in', {
        rotina: 'probe_sem_control',
        chamada: `CALL ${SCHEMA}.probe_sem_control()`
      })
      await esperarPausa(conexao, sessao, instrumentada.pontos[0]?.linha)

      // Sem control, o laço de pausa não tem como ler ação: deve abortar.
      await conexao.query(`DROP TABLE ${SCHEMA}.control`)

      const inicio = Date.now()
      const resultado = await esperarConclusao(sessao)
      const decorrido = Date.now() - inicio
      assert.match(resultado, /^erro:/)
      assert.ok(
        decorrido < 25_000,
        `abortou só depois de ${decorrido}ms (pause_timeout é 5 min)`
      )
    } finally {
      try {
        await pararTudo(conexao, sessoes)
      } finally {
        await conexao
          .query(`DROP DATABASE IF EXISTS ${SCHEMA}`)
          .catch(() => undefined)
        await conexao.end().catch(() => undefined)
      }
    }
  }
)

test('result sets são publicados antes do fim do CALL', async () => {
  if (pular) return

  const conexao = await abrirExecutor()
  try {
    await conexao.query(`CREATE DATABASE IF NOT EXISTS ${SCHEMA}`)
    await conexao.query(`DROP PROCEDURE IF EXISTS ${SCHEMA}.stream_resultados`)
    await conexao.query(`CREATE PROCEDURE ${SCHEMA}.stream_resultados()
      BEGIN
        SELECT 1 AS a;
        DO SLEEP(2);
        SELECT 2 AS b;
      END`)

    const inicio = Date.now()
    const instantaneos: Array<{ tempo: number; resultados: ResultadoDebug[] }> = []
    const promessa = coletarResultados(
      conexao,
      `CALL ${SCHEMA}.stream_resultados()`,
      (resultados) => {
        instantaneos.push({
          tempo: Date.now() - inicio,
          resultados: resultados.map((resultado) => ({
            ...resultado,
            linhas: resultado.linhas.map((linha) => [...linha])
          }))
        })
      }
    )

    await dormir(600)
    assert.ok(
      instantaneos.some(
        (item) =>
          item.resultados.length >= 1 &&
          item.resultados[0].linhas.length > 0 &&
          item.resultados[0].linhas[0][0] === '1'
      ),
      'primeiro result set deve chegar antes do CALL terminar'
    )

    const final = await promessa
    assert.equal(final.length, 2)
    assert.deepEqual(final[0].colunas, ['a'])
    assert.deepEqual(final[0].linhas, [['1']])
    assert.deepEqual(final[1].colunas, ['b'])
    assert.deepEqual(final[1].linhas, [['2']])
  } finally {
    await conexao
      .query(`DROP PROCEDURE IF EXISTS ${SCHEMA}.stream_resultados`)
      .catch(() => undefined)
    await conexao.end()
  }
})
