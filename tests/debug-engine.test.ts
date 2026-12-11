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
  CRIAR_ROTINAS,
  CRIAR_META,
  CRIAR_TRACE,
  CRIAR_ENTER_FRAME,
  CRIAR_LEAVE_FRAME,
  CRIAR_ABORTAR,
  criarCheckpoint,
  suportaGetDiagnostics
} from '../src/main/db/debug-sql.ts'
import {
  instrumentarProcedure,
  reescreverExpressao
} from '../src/shared/instrumentador-procedure.ts'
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
    CRIAR_META
  ]) {
    await conexao.query(ddl)
  }

  const [linhas] = await conexao.query('SELECT VERSION() AS versao')
  const versao = String((linhas as Array<{ versao?: string }>)[0]?.versao ?? '')

  for (const ddl of [
    CRIAR_TRACE,
    criarCheckpoint(suportaGetDiagnostics(versao)),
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
    maxEvents?: number
    rotina?: string
    chamada?: string
    pararEmExcecao?: boolean
  } = {}
): Promise<Sessao> {
  const id = randomUUID()
  const frame = randomUUID()
  const rotina = opcoes.rotina ?? 'probe'

  await conexao.query(
    `INSERT INTO ${SCHEMA}.sessions
       (id, conexao_id, profile_id, thread_id, process_id, schema_name,
        routine_name, routine_type, app_version, status, started_at)
     VALUES (?, ?, ?, NULL, NULL, ?, ?, 'PROCEDURE', 'test', 'running', NOW())`,
    [id, id, 'test', SCHEMA, rotina]
  )
  await conexao.query(
    `INSERT INTO ${SCHEMA}.frames
       (id, session_id, parent_id, module_name, depth, created_at)
     VALUES (?, ?, NULL, ?, 0, NOW())`,
    [frame, id, `${SCHEMA}.${rotina}`]
  )
  await conexao.query(
    `INSERT INTO ${SCHEMA}.control
       (session_id, action, cursor_stmt, cursor_module, status, start_depth,
        event_count, max_events, updated_at)
     VALUES (?, ?, ?, ?, 'running', 0, 0, ?, NOW())`,
    [
      id,
      acao,
      opcoes.cursorStmt ?? null,
      opcoes.cursorModule ?? null,
      opcoes.maxEvents ?? 100000
    ]
  )

  const executor = await abrirExecutor()
  await executor.query('SET @ohmy_dbg_session = ?, @ohmy_dbg_frame = ?', [
    id,
    frame
  ])
  await executor.query('SET @ohmy_dbg_parar_excecao = ?', [
    opcoes.pararEmExcecao ? 1 : 0
  ])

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
      `SELECT status, current_line, current_stmt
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
          `SELECT e.message, c.status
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
