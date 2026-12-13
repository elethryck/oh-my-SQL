import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createConnection, type Connection, type Pool } from 'mysql2/promise'
import { combinaCaixaPreta } from '../../shared/blackbox'
import { mascararSql } from '../../shared/sql'
import { suprimirBinlogSessao } from './binlog'
import { interpolarLogpoint } from '../../shared/logpoint'
import { coletarResultados } from './resultados'
import {
  conexaoDaAba,
  cancelarAba,
  definirLeituraNaoConfirmada,
  fecharConexaoAba,
  obter,
  obterMeta,
  opcoesDeConexao
} from './sessoes'
import {
  analisarTrigger,
  ddlPareceInstrumentada,
  eventoComoProcedimento,
  extrairProcedureDeSql,
  funcaoComoProcedimento,
  gerarNomeTemporario,
  instrumentarProcedure,
  reescreverExpressao,
  triggerComoProcedimento,
  type ChamadaProcedure,
  type ProcedureInstrumentada,
  type TipoRotina,
  type TriggerConvertida
} from '../../shared/instrumentador-procedure'
import {
  SCHEMA,
  ENGINE_VERSION,
  MAX_MODULOS,
  RETENCAO_DIAS,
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
  CRIAR_MIRROR,
  CRIAR_ENTER_FRAME,
  CRIAR_LEAVE_FRAME,
  CRIAR_ABORTAR,
  suportaGetDiagnostics,
  criarCheckpoint,
  criarBreakpointsExcecao,
  lerVariaveis
} from './debug-sql'
import type {
  AcaoDebug,
  AvaliacaoDebug,
  ResultadoDebug,
  BreakpointDebug,
  EstadoDebug,
  EstadoSessaoDebug,
  EventoTrace,
  DadoDebug,
  FrameDebug,
  LinhaTriggerDml,
  ModuloDebugAdicionado,
  ParametroDebug,
  PedidoInicioDebug,
  PedidoTrace,
  ResultadoInicioDebug,
  ResultadoTrace
} from '../../shared/tipos'

function identificador(valor: string): string {
  return `\`${valor.replace(/`/g, '``')}\``
}

function alvo(banco: string, rotina: string): string {
  return `${identificador(banco)}.${identificador(rotina)}`
}

const VERBO_ROTINA: Record<TipoRotina, string> = {
  procedimento: 'PROCEDURE',
  funcao: 'FUNCTION',
  trigger: 'TRIGGER',
  evento: 'EVENT'
}

function mensagemDe(falha: unknown): string {
  return falha instanceof Error ? falha.message : String(falha)
}

function detalhesErro(falha: unknown): {
  codigo: number | null
  sqlState: string | null
} {
  if (!falha || typeof falha !== 'object') {
    return { codigo: null, sqlState: null }
  }
  const alvo = falha as { errno?: unknown; sqlState?: unknown }
  const codigo = Number(alvo.errno)
  return {
    codigo: Number.isFinite(codigo) ? codigo : null,
    sqlState: typeof alvo.sqlState === 'string' ? alvo.sqlState : null
  }
}

function hash(texto: string): string {
  return createHash('sha256').update(texto).digest('hex')
}

/** Valor HEX de uma variável no formato name=HEX;name2=HEX; do engine. */
function extrairHexVariavel(texto: string, nome: string): string | null {
  for (const parte of texto.split(';')) {
    const separador = parte.indexOf('=')
    if (separador <= 0) continue
    if (parte.slice(0, separador) === nome) return parte.slice(separador + 1)
  }
  return null
}

/** Prefixa o nome da rotina com o schema, já que SHOW CREATE não qualifica. */
function qualificarDdl(
  ddl: string,
  banco: string,
  tipo: TipoRotina = 'procedimento'
): string {
  const verbo = VERBO_ROTINA[tipo]
  const encontrado = new RegExp(
    `(\\b${verbo}\\s+)(\`[^\`]+\`|[A-Za-z0-9_$]+)`,
    'i'
  ).exec(ddl)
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
      const original = String(rotina.original_ddl ?? '')
      // O tipo não é gravado na tabela; o DDL original identifica function,
      // trigger ou procedure. Temporária (event, function ou trigger
      // convertidos) é sempre uma PROCEDURE com nome __ohmy_dbg_* — dropar
      // pelo tipo original erra o namespace e vaza o objeto no servidor.
      const temporaria = Number(rotina.temporary) === 1
      const tipoOriginal = extrairProcedureDeSql(original)?.tipo
      const tipo = temporaria
        ? 'procedimento'
        : tipoOriginal === 'evento'
          ? 'procedimento'
          : (tipoOriginal ?? 'procedimento')
      try {
        await conexao.query(
          `DROP ${VERBO_ROTINA[tipo]} IF EXISTS ${alvo(banco, nome)}`
        )
        if (!temporaria) {
          await conexao.query(qualificarDdl(original, banco, tipo))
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
    await conexao
      .query(`DELETE FROM ${SCHEMA}.data_breakpoints WHERE session_id = ?`, [
        sessaoId
      ])
      .catch(() => undefined)
  }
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

/** Última retenção completa (caminho rápido roda no máximo de hora em hora). */
let ultimaRetencaoMs = 0

/**
 * Fila de preparo do ambiente. React em StrictMode monta o efeito duas vezes
 * (e duas janelas podem preparar juntas): duas chamadas concorrentes de
 * `garantirAmbiente` checavam `information_schema.ROUTINES`, ambas viam a
 * procedure ausente e a segunda estourava `PROCEDURE ... already exists`.
 */
let filaAmbiente: Promise<void> = Promise.resolve()

async function garantirAmbiente(conexao: Connection): Promise<void> {
  const anterior = filaAmbiente.catch(() => undefined)
  let liberar: () => void = () => undefined
  filaAmbiente = new Promise<void>((resolver) => {
    liberar = resolver
  })

  await anterior
  try {
    await garantirAmbienteInterno(conexao)
  } finally {
    // Solta o lock em qualquer caminho (erro, retorno do caminho rápido ou
    // conexão que segue viva para a sessão). RELEASE_LOCK de um lock não
    // detido é inofensivo.
    await conexao
      .query('SELECT RELEASE_LOCK(?)', [`${SCHEMA}:setup`])
      .catch(() => undefined)
    liberar()
  }
}

async function garantirAmbienteInterno(conexao: Connection): Promise<void> {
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

  // Outra instância do app no mesmo servidor pode estar criando o engine ao
  // mesmo tempo; o mutex local não a enxerga.
  await conexao
    .query('SELECT GET_LOCK(?, 30) AS obtido', [`${SCHEMA}:setup`])
    .catch(() => undefined)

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

  // Caminho rápido (estado estacionário): engine já na versão atual com as
  // procedures presentes — confere em 2 consultas em vez das ~45 do caminho
  // completo (garantirColuna/retenção). Qualquer divergência cai no completo.
  try {
    const [metaLinhas] = await conexao.query(
      `SELECT valor FROM ${SCHEMA}.meta WHERE chave = 'engine'`
    )
    const versaoAtual =
      (metaLinhas as Array<{ valor?: string }>)[0]?.valor ?? ''
    if (versaoAtual === ENGINE_VERSION) {
      const [procs] = await conexao.query(
        `SELECT ROUTINE_NAME FROM information_schema.ROUTINES
          WHERE ROUTINE_SCHEMA = ?`,
        [SCHEMA]
      )
      const presentes = new Set(
        (procs as Array<{ ROUTINE_NAME?: string }>).map((proc) =>
          String(proc.ROUTINE_NAME ?? '')
        )
      )
      const esperadas = [
        'trace',
        'mirror_vars',
        'checkpoint',
        'checkpoint_fn',
        'enter_frame',
        'leave_frame',
        'abortar'
      ]
      if (esperadas.every((nome) => presentes.has(nome))) {
        if (Date.now() - ultimaRetencaoMs > 3_600_000) {
          ultimaRetencaoMs = Date.now()
          await executarRetencao(conexao)
        }
        return
      }
    }
  } catch {
    // meta ainda não existe ou servidor sem a tabela: caminho completo abaixo.
  }

  await conexao.query(CRIAR_FRAMES)
  await conexao.query(CRIAR_EVENTS)
  await conexao.query(CRIAR_CONTROLE)
  await conexao.query(CRIAR_BREAKPOINTS)
  await conexao.query(CRIAR_DADOS)
  await conexao.query(CRIAR_META)

  // Migra tabelas criadas por versões anteriores do POC.
  await garantirColuna(conexao, 'control', 'cursor_stmt', 'INT NULL')
  await garantirColuna(conexao, 'control', 'cursor_occurrence', 'INT NULL')
  await garantirColuna(conexao, 'control', 'cursor_seen', 'INT NOT NULL DEFAULT 0')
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
  await garantirColuna(conexao, 'control', 'edit_id', 'BIGINT NOT NULL DEFAULT 0')
  await garantirColuna(conexao, 'control', 'edit_name', 'VARCHAR(64) NULL')
  await garantirColuna(conexao, 'control', 'edit_expr', 'TEXT NULL')
  await garantirColuna(conexao, 'control', 'edit_status', 'VARCHAR(16) NULL')
  await garantirColuna(conexao, 'control', 'edit_result', 'LONGTEXT NULL')
  await garantirColuna(conexao, 'control', 'edit_error', 'TEXT NULL')
  await garantirColuna(conexao, 'events', 'err_no', 'INT NULL')
  await garantirColuna(conexao, 'events', 'sql_state', 'VARCHAR(5) NULL')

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
    ['flush_events', CRIAR_FLUSH_EVENTS],
    ['buffer_evento', CRIAR_BUFFER_EVENTO],
    ['trace', CRIAR_TRACE],
    ['mirror_vars', CRIAR_MIRROR],
    ['checkpoint', criarCheckpoint(suportaGetDiagnostics(versaoServidor))],
    [
      'checkpoint_fn',
      criarCheckpoint(suportaGetDiagnostics(versaoServidor), true)
    ],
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
      try {
        await conexao.query(sql)
      } catch (falha) {
        // 1304: outra conexão criou a mesma procedure entre o DROP e o CREATE
        // (ou o GET_LOCK não pôde ser obtido). A definição é a mesma.
        if (!/already exists/i.test(mensagemDe(falha))) throw falha
      }
    }
  }

  if (precisaAtualizar) {
    await conexao.query(
      `INSERT INTO ${SCHEMA}.meta (chave, valor) VALUES ('engine', ?)
       ON DUPLICATE KEY UPDATE valor = VALUES(valor)`,
      [ENGINE_VERSION]
    )
  }

  await executarRetencao(conexao)
  // Última rede de segurança: rotinas que ficaram instrumentadas porque o app
  // caiu e a tabela `routines` foi removida.
  await recuperarSessoesLocais(conexao)
}

async function executarRetencao(conexao: Connection): Promise<void> {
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
      `DELETE FROM ${SCHEMA}.data_breakpoints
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
  depoisDe = 0,
  limite = 1000
): Promise<EventoTrace[]> {
  const [linhas] = await conexao.query(
    `SELECT id, session_id AS sessaoId, frame_id AS frameId,
            event AS evento, module_name AS modulo, stmt_id AS instrucao,
            line_no AS linha, row_count AS linhas,
            variables_json AS variaveis, message AS mensagem,
            err_no AS erroCodigo, sql_state AS stateSql,
            occurred_at AS em
       FROM ${SCHEMA}.events
      WHERE session_id = ? AND id > ?
      ORDER BY id${limite > 0 ? ' LIMIT ?' : ''}`,
    limite > 0 ? [sessaoId, depoisDe, limite] : [sessaoId, depoisDe]
  )

  return (linhas as Array<Record<string, unknown>>).map((linha) => {
    const textoVariaveis =
      linha.variaveis === null || linha.variaveis === undefined
        ? null
        : String(linha.variaveis)
    const mensagem =
      linha.mensagem === null || linha.mensagem === undefined
        ? null
        : String(linha.mensagem)
    const evento = String(linha.evento)
    return {
      id: Number(linha.id),
      sessaoId: String(linha.sessaoId),
      frameId: linha.frameId ? String(linha.frameId) : null,
      evento,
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
      variaveis: textoVariaveis,
      mensagem:
        evento === 'before' && mensagem && mensagem.includes('{')
          ? interpolarLogpoint(mensagem, lerVariaveis(textoVariaveis))
          : mensagem,
      erroCodigo:
        linha.erroCodigo === null || linha.erroCodigo === undefined
          ? null
          : Number(linha.erroCodigo),
      sqlState:
        linha.stateSql === null || linha.stateSql === undefined
          ? null
          : String(linha.stateSql),
      em: new Date(String(linha.em)).toISOString()
    }
  })
}

interface PlanoRotina {
  banco: string
  rotina: string
  tipo: TipoRotina
  modulo: string
  original: string
  /** DDL efetivamente passado ao instrumentador (corpo do event no modo procs). */
  ddlBase: string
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
  /** GET_LOCK da rotina para impedir duas instâncias ao mesmo tempo. */
  lockNome?: string
  sessaoId: string
  frameId: string
  moduloRaiz: string
  chamada: string
  /** Functions e triggers não pausam: os locks MyISAM valem até o fim do
   * statement externo, então o controle só é lido depois da execução. */
  semPausa: boolean
  /** Módulos instrumentados sob demanda ainda não entregues à janela. */
  modulosNovos: ModuloDebugAdicionado[]
  planos: PlanoRotina[]
  pontos: ProcedureInstrumentada['pontos']
  parametros: ParametroDebug[]
  variaveis: string[]
  argumentos: string[]
  valores: Array<string | null>
  parametrosFinais: Record<string, string | null> | null
  /** Rotinas que o step into deve executar como caixa-preta. */
  blackbox: string[]
  resultados: ResultadoDebug[]
  avisos: string[]
  ultimoEvalId: number
  ultimoEditId: number
  ativa: boolean
  finalizando: boolean
  cancelada: boolean
  status: EstadoSessaoDebug
  restaurada: boolean
  erro?: string
  erroCodigo?: number | null
  erroSqlState?: string | null
  erroRestauracao?: string
}

const sessoesInterativas = new Map<string, SessaoInterativa>()

async function lerDefinicaoRotina(
  conexao: Connection | Pool,
  banco: string,
  rotina: string,
  tipo: TipoRotina = 'procedimento'
): Promise<string | null> {
  try {
    const [linhas] = await conexao.query(
      `SHOW CREATE ${VERBO_ROTINA[tipo]} ${alvo(banco, rotina)}`
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    const ddl = Object.values(linha ?? {}).find(
      (valor) => typeof valor === 'string' && /^CREATE\b/i.test(valor)
    )
    return ddl ? String(ddl) : null
  } catch {
    return null
  }
}

/** Converte o trigger em procedure com parâmetros para cada NEW.col/OLD.col. */
async function converterTriggerParaProcedimento(
  conexao: Connection | Pool,
  banco: string,
  rotina: string,
  ddl: string,
  nome: string
): Promise<TriggerConvertida> {
  const analise = analisarTrigger(ddl)
  const esquema = analise.tabelaBanco ?? banco
  const [linhas] = await conexao.query(
    `SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_DEFAULT, IS_NULLABLE, EXTRA,
            DATA_TYPE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
      ORDER BY ORDINAL_POSITION`,
    [esquema, analise.tabela]
  )
  const colunasTabela = (linhas as Array<Record<string, unknown>>).map(
    (linha) => ({
      nome: String(linha.COLUMN_NAME ?? ''),
      tipo: String(linha.COLUMN_TYPE ?? 'TEXT'),
      padrao:
        linha.COLUMN_DEFAULT === null || linha.COLUMN_DEFAULT === undefined
          ? null
          : String(linha.COLUMN_DEFAULT),
      nulo: String(linha.IS_NULLABLE ?? '').toUpperCase() === 'YES',
      extra: String(linha.EXTRA ?? ''),
      dataType: String(linha.DATA_TYPE ?? '')
    })
  )
  const tipos: Record<string, string> = {}
  for (const coluna of colunasTabela) {
    if (coluna.nome) tipos[coluna.nome.toLowerCase()] = coluna.tipo
  }
  return triggerComoProcedimento(ddl, banco, nome, tipos, colunasTabela)
}

/** Lê o trigger e devolve a procedure temporária para o preparo da janela. */
export async function converterTriggerDebug(
  perfilId: string,
  banco: string,
  rotina: string
): Promise<TriggerConvertida> {
  const meta = obterMeta(perfilId)
  const ddl = await lerDefinicaoRotina(meta, banco, rotina, 'trigger')
  if (!ddl) throw new Error('Definição do trigger não encontrada.')
  return converterTriggerParaProcedimento(
    meta,
    banco,
    rotina,
    ddl,
    gerarNomeTemporario(rotina)
  )
}

function valorLinhaDml(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null
  if (Buffer.isBuffer(valor)) return valor.toString('hex')
  if (valor instanceof Date) {
    return valor.toISOString().slice(0, 19).replace('T', ' ')
  }
  return String(valor)
}

/**
 * Lê a linha atual da tabela para preencher OLD.* e avalia as expressões do
 * SET para preencher NEW.* no mock de trigger. Usa uma conexão descartável
 * com multipleStatements desligado (o WHERE vem do usuário).
 */
export async function lerLinhaTriggerDml(
  perfilId: string,
  banco: string,
  tabela: string,
  where: string,
  sets: Array<{ coluna: string; expressao: string }>
): Promise<LinhaTriggerDml> {
  const condicao = where.trim()
  if (!condicao) {
    throw new Error('Informe um WHERE para escolher a linha do mock.')
  }

  const sessao = obter(perfilId)
  const conexao = await createConnection({
    ...opcoesDeConexao(sessao.perfil, sessao.destinoLocal, sessao.charset),
    multipleStatements: false
  })

  try {
    const alvoSql = alvo(banco, tabela)
    const [linhas] = await conexao.query(
      `SELECT * FROM ${alvoSql} WHERE ${condicao} LIMIT 1`
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    if (!linha) return { linha: null, novos: {}, erros: [] }

    const antiga: Record<string, string | null> = {}
    for (const [coluna, valor] of Object.entries(linha)) {
      antiga[coluna] = valorLinhaDml(valor)
    }

    const novos: Record<string, string | null> = {}
    const erros: Array<{ coluna: string; erro: string }> = []
    for (const set of sets) {
      if (set.expressao.trim().toUpperCase() === 'DEFAULT') continue
      try {
        const [resultado] = await conexao.query(
          `SELECT (${set.expressao}) AS valor FROM ${alvoSql} WHERE ${condicao} LIMIT 1`
        )
        const novaLinha = (resultado as Array<Record<string, unknown>>)[0]
        novos[set.coluna] = novaLinha
          ? valorLinhaDml(novaLinha.valor)
          : null
      } catch (falha) {
        erros.push({ coluna: set.coluna, erro: mensagemDe(falha) })
      }
    }

    return { linha: antiga, novos, erros }
  } finally {
    await conexao.end().catch(() => undefined)
  }
}

/** Monta o plano de instrumentação, incluindo as procedures chamadas por CALL. */
async function montarPlano(
  conexao: Connection,
  pedido: PedidoInicioDebug
): Promise<PlanoRotina[]> {
  const vistos = new Set<string>()
  const planos = new Map<string, PlanoRotina>()
  const tipoRaiz = pedido.tipo ?? 'procedimento'
  // Functions podem ser convertidas em uma procedure temporária para pausar;
  // sem isso, functions/triggers usam checkpoint_fn e seguem em modo trace.
  const converterFuncao =
    tipoRaiz === 'funcao' && pedido.comoProcedimento === true
  const converterTrigger =
    tipoRaiz === 'trigger' && pedido.comoProcedimento === true
  const converter = converterFuncao || converterTrigger
  // Todo módulo da sessão usa o checkpoint sem pausa quando a raiz é function
  // ou trigger: um CALL instrumentado roda dentro do mesmo statement externo.
  const checkpointTrace =
    !converter && (tipoRaiz === 'funcao' || tipoRaiz === 'trigger')
      ? 'checkpoint_fn'
      : undefined
  const rotinaRaiz =
    tipoRaiz === 'evento' || converter
      ? gerarNomeTemporario(pedido.rotina)
      : pedido.rotina
  // Edit-and-restart: instrumenta do texto editado, mas `original` do plano
  // (o que volta no restore) continua sendo pedido.ddlOriginal do servidor.
  const ddlInstrumentar = pedido.ddlEditado ?? pedido.ddlOriginal
  const ddlBaseRaiz = converterFuncao
    ? funcaoComoProcedimento(ddlInstrumentar, pedido.banco, rotinaRaiz)
    : converterTrigger
      ? (
          await converterTriggerParaProcedimento(
            conexao,
            pedido.banco,
            pedido.rotina,
            ddlInstrumentar,
            rotinaRaiz
          )
        ).ddl
      : tipoRaiz === 'evento'
        ? eventoComoProcedimento(ddlInstrumentar, pedido.banco, rotinaRaiz)
        : ddlInstrumentar
  const tipoRaizEfetivo: TipoRotina = converter
    ? 'procedimento'
    : tipoRaiz === 'evento'
      ? 'procedimento'
      : tipoRaiz

  const fila: Array<{
    banco: string
    rotina: string
    tipo: TipoRotina
    modulo: string
    ddl: string
    ddlBase: string
    raiz: boolean
    temporaria: boolean
  }> = [
    {
      banco: pedido.banco,
      rotina: rotinaRaiz,
      tipo: tipoRaizEfetivo,
      modulo: `${pedido.banco}.${pedido.rotina}`,
      ddl: pedido.ddlOriginal,
      ddlBase: ddlBaseRaiz,
      raiz: true,
      temporaria:
        converter || tipoRaiz === 'evento'
          ? true
          : Boolean(pedido.temporaria)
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
      instrumentada = instrumentarProcedure(
        item.banco,
        item.rotina,
        item.ddlBase,
        {
          capturarExcecoes: pedido.capturarExcecoes === true,
          tipo: item.tipo,
          modulo: item.modulo,
          checkpoint: checkpointTrace,
          // Replay: só a raiz recebe os valores do snapshot histórico.
          valoresIniciais: item.raiz ? pedido.valoresIniciais : undefined
        }
      )
    } catch (falha) {
      if (item.raiz) throw falha
      continue
    }

    planos.set(chave, {
      banco: item.banco,
      rotina: item.rotina,
      tipo: item.tipo,
      modulo: item.modulo,
      original: item.ddl,
      ddlBase: item.ddlBase,
      instrumentada,
      temporaria: item.temporaria,
      aplicada: false,
      restaurada: false
    })

    // Callees não são instrumentados aqui: o F7 (step into) lê a definição e
    // instrumenta sob demanda, com frame próprio. Isso evita abrir/restaurar
    // uma cadeia inteira de rotinas que talvez nem sejam executadas.
  }

  const modulos = [...planos.values()].map((plano) => plano.modulo)
  for (const plano of planos.values()) {
    plano.instrumentada = instrumentarProcedure(
      plano.banco,
      plano.rotina,
      plano.ddlBase,
      {
        instrumentadas: modulos,
        capturarExcecoes: pedido.capturarExcecoes === true,
        tipo: plano.tipo,
        modulo: plano.modulo,
        checkpoint: checkpointTrace
      }
    )
  }

  return [...planos.values()]
}

async function aplicarPlano(
  conexao: Connection,
  plano: PlanoRotina
): Promise<void> {
  await conexao.query(
    `DROP ${VERBO_ROTINA[plano.tipo]} IF EXISTS ${alvo(plano.banco, plano.rotina)}`
  )
  // A rotina já foi removida: mesmo que o CREATE abaixo falhe, o finally
  // precisa recriar a original.
  plano.aplicada = true
  await conexao.query(
    qualificarDdl(plano.instrumentada.ddl, plano.banco, plano.tipo)
  )

  const aplicada = await lerDefinicaoRotina(
    conexao,
    plano.banco,
    plano.rotina,
    plano.tipo
  )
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
          plano.rotina,
          plano.tipo
        )
        if (atual && hash(atual) !== plano.aplicadaHash) {
          erro = `${erro ? `${erro}\n` : ''}${plano.modulo}: a rotina foi alterada durante o debug; a definição original não foi aplicada automaticamente.`
          continue
        }
      }

      await conexao.query(
        `DROP ${VERBO_ROTINA[plano.tipo]} IF EXISTS ${alvo(plano.banco, plano.rotina)}`
      )
      if (!plano.temporaria) {
        await conexao.query(
          qualificarDdl(plano.original, plano.banco, plano.tipo)
        )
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
  if (sessao.restaurada) {
    await apagarSessaoLocal(sessao.sessaoId)
  }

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
  await meta
    .query(`DELETE FROM ${SCHEMA}.data_breakpoints WHERE session_id = ?`, [
      sessao.sessaoId
    ])
    .catch(() => undefined)

  if (sessao.lockNome) {
    await sessao.conexao
      .query('SELECT RELEASE_LOCK(?)', [sessao.lockNome])
      .catch(() => undefined)
  }
  await definirLeituraNaoConfirmada(pedido.perfilId, false).catch(
    () => undefined
  )
  await fecharConexaoAba(pedido.perfilId, sessao.conexaoId).catch(
    () => undefined
  )

  const temporizador = setTimeout(() => {
    const atual = sessoesInterativas.get(sessao.sessaoId)
    if (atual && !atual.ativa) sessoesInterativas.delete(sessao.sessaoId)
  }, 5 * 60 * 1000)
  temporizador.unref?.()
}

async function inserirEventoErro(
  sessao: SessaoInterativa,
  mensagem: string,
  codigo: number | null = null,
  sqlState: string | null = null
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
          row_count, variables_json, message, err_no, sql_state, occurred_at)
       VALUES (?, ?, 'error', ?, ?, ?, NULL, NULL, ?, ?, ?, NOW())`,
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
      'SET @ohmy_dbg_session = ?, @ohmy_dbg_frame = ?, @ohmy_dbg_parar_excecao = ?',
      [sessao.sessaoId, sessao.frameId, pedido.pararEmExcecao ? 1 : 0]
    )
    // Lote de eventos na conexão do executor (procedures); functions e
    // triggers em modo trace seguem com insert imediato (sem SQL dinâmico).
    // O teto de eventos é o default da coluna max_events do control.
    await conexao.query(
      'SET @ohmy_dbg_buffer_on = ?, @ohmy_dbg_buffer_sql = NULL, @ohmy_dbg_buffer_n = 0, @ohmy_dbg_event_count = 0, @ohmy_dbg_max_events = 100000',
      [sessao.semPausa ? 0 : 1]
    )

    for (let i = 0; i < sessao.argumentos.length; i++) {
      await conexao.query(`SET @ohmy_dbg_arg${i} = ?`, [sessao.valores[i] ?? null])
    }

    if (pedido.rollback !== false) {
      await conexao.query('START TRANSACTION')
      transacao = true
    }

    sessao.resultados = []
    sessao.resultados = await coletarResultados(
      conexao,
      `/* ohmy_dbg:${sessao.sessaoId} */ ${sessao.chamada}`,
      (parciais) => {
        sessao.resultados = parciais
      }
    )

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
    const detalhes = detalhesErro(falha)
    sessao.erroCodigo = detalhes.codigo
    sessao.erroSqlState = detalhes.sqlState
    if (sessao.semPausa && sessao.cancelada) {
      sessao.erro = undefined
      sessao.erroCodigo = null
      sessao.erroSqlState = null
    } else {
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
          registro?.abort_reason === null ||
          registro?.abort_reason === undefined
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
        // A sessão continua "running" até a restauração terminar; o estado
        // final (error/cancelled) é publicado por finalizarSessao.
      }
    }
    // Despeja o lote antes do evento de erro: senão o erro (insert direto)
    // ganharia id menor que eventos anteriores ainda bufferizados.
    await conexao
      .query(`CALL ${SCHEMA}.flush_events()`)
      .catch(() => undefined)
    if (!sessao.cancelada) {
      await inserirEventoErro(
        sessao,
        sessao.erro ?? mensagemDe(falha),
        sessao.erroCodigo ?? null,
        sessao.erroSqlState ?? null
      )
    }
  } finally {
    await conexao
      .query(`CALL ${SCHEMA}.flush_events()`)
      .catch(() => undefined)
    if (transacao) await conexao.query('ROLLBACK').catch(() => undefined)
    await finalizarSessao(sessao)
  }
}

/**
 * Cópia local do DDL original de cada rotina da sessão. Serve para restaurar
 * mesmo quando a tabela `routines` do engine é apagada (ou o schema inteiro) —
 * o servidor fica com a rotina instrumentada e não há de onde ler o original.
 */
interface RotinaLocal {
  banco: string
  rotina: string
  tipo: string
  original: string
  temporaria: boolean
}

function arquivoSessaoLocal(sessaoId: string): string {
  return join(app.getPath('userData'), `debug-sessao-${sessaoId}.json`)
}

async function gravarSessaoLocal(
  sessaoId: string,
  rotinas: RotinaLocal[]
): Promise<void> {
  try {
    await writeFile(
      arquivoSessaoLocal(sessaoId),
      JSON.stringify({ sessaoId, criadoEm: new Date().toISOString(), rotinas }),
      'utf8'
    )
  } catch {
    // Disco indisponível: a tabela `routines` continua sendo o backup.
  }
}

async function apagarSessaoLocal(sessaoId: string): Promise<void> {
  await unlink(arquivoSessaoLocal(sessaoId)).catch(() => undefined)
}

/**
 * Restaura rotinas a partir dos arquivos locais quando o app morre de forma
 * abrupta e a tabela `routines` não está disponível (ou foi apagada). Só toca
 * em rotina que ainda parece instrumentada; o arquivo é removido no fim.
 */
async function recuperarSessoesLocais(conexao: Connection): Promise<void> {
  let nomes: string[] = []
  try {
    nomes = readdirSync(app.getPath('userData')).filter((nome) =>
      /^debug-sessao-.+\.json$/.test(nome)
    )
  } catch {
    return
  }

  for (const nome of nomes) {
    const caminho = join(app.getPath('userData'), nome)
    try {
      const bruto = await readFile(caminho, 'utf8')
      const dados = JSON.parse(bruto) as {
        sessaoId?: string
        rotinas?: RotinaLocal[]
      }
      // Sessão viva nesta execução: as rotinas instrumentadas são dela.
      if (dados.sessaoId && sessoesInterativas.get(dados.sessaoId)?.ativa) {
        continue
      }
      const rotinas = Array.isArray(dados.rotinas) ? dados.rotinas : []
      let todasRestauradas = true

      for (const rotina of rotinas) {
        try {
          const tipo = rotina.tipo as TipoRotina
          const verbo = VERBO_ROTINA[tipo] ?? 'PROCEDURE'
          const referencia = alvo(rotina.banco, rotina.rotina)
          const [linhas] = await conexao.query(
            `SHOW CREATE ${verbo} ${referencia}`
          )
          const atual = String(
            (linhas as Array<Record<string, unknown>>)[0]?.Create ||
              (linhas as Array<Record<string, unknown>>)[0]?.[
                `Create ${verbo.charAt(0)}${verbo.slice(1).toLowerCase()}`
              ] ||
              ''
          )
          if (!atual) {
            // Objeto sumiu: não há o que restaurar; vale soltar o arquivo.
            continue
          }
          if (!ddlPareceInstrumentada(atual)) {
            continue
          }
          await conexao.query(
            `DROP ${verbo} IF EXISTS ${referencia}`
          )
          await conexao.query(rotina.original)
        } catch {
          todasRestauradas = false
        }
      }

      if (todasRestauradas || rotinas.length === 0) {
        await unlink(caminho).catch(() => undefined)
      }
    } catch {
      // Arquivo inválido: remove para não repetir a cada arranque.
      await unlink(caminho).catch(() => undefined)
    }
  }
}

/** Falha típica de quem apagou o schema/tabelas do engine no meio da sessão. */
function ehEngineAusente(erro: unknown): boolean {
  const mensagem = mensagemDe(erro)
  return /doesn't exist|does not exist|no such table|unknown table|ER_NO_SUCH_TABLE|1146/i.test(
    mensagem
  )
}

/**
 * Recria o schema/procedures do engine sem tocar na conexão que está pausada
 * (ela está ocupada dentro do checkpoint). Usa uma conexão auxiliar.
 */
async function recuperarEngine(sessao: SessaoInterativa): Promise<boolean> {
  try {
    const conexaoId = `debug-recuperar-${randomUUID()}`
    const aux = await conexaoDaAba(
      sessao.pedido.perfilId,
      conexaoId,
      sessao.pedido.banco
    )
    try {
      await garantirAmbiente(aux)
    } finally {
      await fecharConexaoAba(sessao.pedido.perfilId, conexaoId).catch(
        () => undefined
      )
    }
    return true
  } catch {
    return false
  }
}

async function gravarBreakpoints(
  sessao: SessaoInterativa,
  breakpoints: BreakpointDebug[]
): Promise<void> {
  const meta = obterMeta(sessao.pedido.perfilId)

  // Valida e normaliza tudo antes de tocar no banco: uma condição inválida
  // não pode deixar a sessão com metade dos breakpoints apagados.
  interface LinhaBreakpoint {
    modulo: string
    linha: number
    condicao: string | null
    ignorarAte: number | null
    log: string | null
    enabled: number
    temporario: number
  }
  const linhas: LinhaBreakpoint[] = []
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

    linhas.push({
      modulo: ponto.modulo,
      linha,
      condicao,
      ignorarAte:
        ponto.ignorarAte && ponto.ignorarAte > 0
          ? Math.trunc(ponto.ignorarAte)
          : null,
      log: ponto.log?.trim() || null,
      enabled: ponto.ativo === false ? 0 : 1,
      temporario: ponto.temporario ? 1 : 0
    })
  }

  // Apaga só os breakpoints que saíram da lista; os que ficam passam por
  // upsert preservando `hits` (apagar-e-reinserir zerava a contagem de hits
  // e a cobertura no meio da execução).
  if (linhas.length === 0) {
    await meta.query(
      `DELETE FROM ${SCHEMA}.breakpoints WHERE session_id = ?`,
      [sessao.sessaoId]
    )
    return
  }
  const pares = linhas.map(() => '(?, ?)').join(', ')
  await meta.query(
    `DELETE FROM ${SCHEMA}.breakpoints
      WHERE session_id = ?
        AND (module_name, line_no) NOT IN (${pares})`,
    [
      sessao.sessaoId,
      ...linhas.flatMap((item) => [item.modulo, item.linha])
    ]
  )

  for (const item of linhas) {
    await meta.query(
      `INSERT INTO ${SCHEMA}.breakpoints
         (session_id, module_name, line_no, condicao, ignorar_ate,
          log_message, enabled, temporary, hits)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
       ON DUPLICATE KEY UPDATE
         condicao = VALUES(condicao),
         ignorar_ate = VALUES(ignorar_ate),
         log_message = VALUES(log_message),
         enabled = VALUES(enabled),
         temporary = VALUES(temporary)`,
      [
        sessao.sessaoId,
        item.modulo,
        item.linha,
        item.condicao,
        item.ignorarAte,
        item.log,
        item.enabled,
        item.temporario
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
  const tipoRotina = pedido.tipo ?? 'procedimento'

  if (tipoRotina !== 'procedimento') {
    throw new Error(
      'O trace passivo só executa procedures; use a janela de debug para functions, triggers e events.'
    )
  }

  try {
    await garantirAmbiente(conexao)

    await conexao.query(
      `INSERT INTO ${SCHEMA}.sessions
         (id, conexao_id, profile_id, thread_id, process_id, schema_name,
          routine_name, routine_type, app_version, status, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', NOW())`,
      [
        sessaoId,
        conexaoId,
        pedido.perfilId,
        conexao.threadId ?? null,
        process.pid,
        pedido.banco,
        pedido.rotina,
        VERBO_ROTINA[pedido.tipo ?? 'procedimento'],
        app.getVersion()
      ]
    )
    await conexao.query(
      `INSERT INTO ${SCHEMA}.frames
         (id, session_id, parent_id, module_name, depth, created_at)
       VALUES (?, ?, NULL, ?, 0, NOW())`,
      [frameId, sessaoId, `${pedido.banco}.${pedido.rotina}`]
    )

    await conexao.query(
      `DROP ${VERBO_ROTINA[tipoRotina]} IF EXISTS ${alvoRotina}`
    )
    objetoRemovido = true
    await conexao.query(pedido.ddlInstrumentado)

    await conexao.query(
      'SET @ohmy_dbg_session = ?, @ohmy_dbg_frame = ?',
      [sessaoId, frameId]
    )
    await conexao.query(
      'SET @ohmy_dbg_buffer_on = 1, @ohmy_dbg_buffer_sql = NULL, @ohmy_dbg_buffer_n = 0, @ohmy_dbg_event_count = 0, @ohmy_dbg_max_events = 100000'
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

    await conexao
      .query(`CALL ${SCHEMA}.flush_events()`)
      .catch(() => undefined)
    eventos = await lerEventos(conexao, sessaoId, 0, 0)
  } catch (falha) {
    erro = mensagemDe(falha)
    eventos = await lerEventos(conexao, sessaoId, 0, 0).catch(() => [])
  } finally {
    if (transacao) {
      await conexao.query('ROLLBACK').catch(() => undefined)
    }

    try {
      if (objetoRemovido) {
        await conexao.query(
          `DROP ${VERBO_ROTINA[tipoRotina]} IF EXISTS ${alvoRotina}`
        )
        await conexao.query(
          qualificarDdl(
            pedido.ddlOriginal.trim().replace(/;+$/, ''),
            pedido.banco,
            tipoRotina
          ) + ';'
        )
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

const PACOTE_DEBUG_BYTES = 64 * 1024 * 1024
const LIMITE_AJUSTE_PACOTE = 4 * 1024

interface AjustePacoteDebug {
  restaurar: () => Promise<void>
}

/**
 * Rotinas grandes geram um CREATE PROCEDURE temporário acima do
 * max_allowed_packet (o padrão do MySQL 5.1 é 1 MB). A variável global é
 * ajustada antes de abrir a conexão de debug — conexões abertas antes mantêm o
 * limite antigo — e restaurada depois de aplicar os planos. Exige SUPER.
 */
async function ajustarPacoteDebug(
  pedido: PedidoInicioDebug
): Promise<AjustePacoteDebug> {
  const semAjuste: AjustePacoteDebug = { restaurar: async () => undefined }
  if ((pedido.ddlOriginal?.length ?? 0) < LIMITE_AJUSTE_PACOTE) {
    return semAjuste
  }

  try {
    const meta = obterMeta(pedido.perfilId)
    const [linhas] = await meta.query(
      'SELECT @@GLOBAL.max_allowed_packet AS valor'
    )
    const atual = Number(
      (linhas as Array<{ valor?: unknown }>)[0]?.valor
    )
    if (!Number.isFinite(atual) || atual <= 0 || atual >= PACOTE_DEBUG_BYTES) {
      return semAjuste
    }

    await meta.query(
      `SET GLOBAL max_allowed_packet = ${PACOTE_DEBUG_BYTES}`
    )
    let restaurado = false

    return {
      restaurar: async () => {
        if (restaurado) return
        restaurado = true
        await meta
          .query(
            `SET GLOBAL max_allowed_packet = ${Math.trunc(atual)}`
          )
          .catch(() => undefined)
      }
    }
  } catch {
    // Sem SUPER ou servidor sem permissão: segue com o limite atual e deixa o
    // erro real aparecer se a rotina for grande demais.
    return semAjuste
  }
}

/** Impede que duas instâncias do app depurem a mesma rotina no servidor. */
async function adquirirLockRotina(
  conexao: Connection,
  pedido: PedidoInicioDebug
): Promise<string> {
  const nome = `ohmy_dbg:${hash(
    `${pedido.banco}.${pedido.rotina}`.toLowerCase()
  ).slice(0, 48)}`
  const [linhas] = await conexao.query('SELECT GET_LOCK(?, 0) AS ok', [nome])
  const ok = Number(
    (linhas as Array<{ ok?: unknown }>)[0]?.ok
  )
  if (ok !== 1) {
    throw new Error(
      `A rotina ${pedido.banco}.${pedido.rotina} já está em depuração em outra instância do app.`
    )
  }
  return nome
}

/**
 * Aplica o sql_mode e o conjunto de caracteres gravados na rotina à conexão
 * de debug. Em MySQL 5.1 os metadados podem estar em mysql.proc; no 8+ ficam
 * em information_schema.ROUTINES.
 */
/**
 * Aplica sql_mode/charset registrados da rotina. Só existe metadado para
 * procedures/functions (ROUTINES/mysql.proc): triggers, events e cópias de
 * rotinas ainda não salvas no servidor rodam com os defaults da sessão de
 * debug — limitação sem fonte de consulta possível.
 */
async function aplicarAmbienteRotina(
  conexao: Connection,
  pedido: PedidoInicioDebug
): Promise<void> {
  type LinhaAmbiente = {
    modo?: unknown
    charset?: unknown
    collation?: unknown
  }

  let linha: LinhaAmbiente | undefined
  try {
    const [linhas] = await conexao.query(
      `SELECT SQL_MODE AS modo, CHARACTER_SET_CLIENT AS charset,
              COLLATION_CONNECTION AS collation
         FROM information_schema.ROUTINES
        WHERE ROUTINE_SCHEMA = ? AND ROUTINE_NAME = ? LIMIT 1`,
      [pedido.banco, pedido.rotina]
    )
    linha = (linhas as LinhaAmbiente[])[0]
  } catch {
    // MySQL 5.1 pode não expor essas colunas em information_schema.
  }

  if (!linha) {
    try {
      const [linhas] = await conexao.query(
        `SELECT sql_mode AS modo, character_set_client AS charset,
                collation_connection AS collation
           FROM mysql.proc
          WHERE db = ? AND name = ? LIMIT 1`,
        [pedido.banco, pedido.rotina]
      )
      linha = (linhas as LinhaAmbiente[])[0]
    } catch {
      return
    }
  }

  if (!linha) return

  try {
    if (linha.modo !== null && linha.modo !== undefined) {
      await conexao.query('SET SESSION sql_mode = ?', [String(linha.modo)])
    }
    const charset = String(linha.charset ?? '').replace(/[^A-Za-z0-9_]/g, '')
    const collation = String(linha.collation ?? '').replace(
      /[^A-Za-z0-9_]/g,
      ''
    )
    if (charset && collation) {
      await conexao.query(`SET NAMES ${charset} COLLATE ${collation}`)
    }
  } catch {
    // A rotina temporária ou um servidor restrito pode não aceitar o ajuste.
  }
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
  const ajustePacote = await ajustarPacoteDebug(pedido)
  let conexao: Connection
  try {
    conexao = await conexaoDaAba(pedido.perfilId, conexaoId, pedido.banco)
  } catch (falha) {
    await ajustePacote.restaurar()
    throw falha
  }
  const binlog = await suprimirBinlogSessao(conexao)
  let planos: PlanoRotina[] = []
  let lockNome: string | undefined

  try {
    lockNome = await adquirirLockRotina(conexao, pedido)
    await garantirAmbiente(conexao)
    await aplicarAmbienteRotina(conexao, pedido)

    if (pedido.temporaria && !/^__ohmy_dbg_[A-Za-z0-9_$]+$/.test(pedido.rotina)) {
      throw new Error('Nome inválido para a cópia temporária de debug.')
    }

    // A definição enviada pelo renderer pode ter sido lida antes da limpeza de
    // uma sessão órfã. Relê do servidor para nunca instrumentar uma rotina que
    // já está instrumentada (o que dobraria os CALLs de trace).
    const definicaoAtual = await lerDefinicaoRotina(
      conexao,
      pedido.banco,
      pedido.rotina,
      pedido.tipo ?? 'procedimento'
    )
    if (pedido.temporaria && definicaoAtual) {
      throw new Error(
        `O nome temporário ${pedido.rotina} já existe; tente novamente.`
      )
    }
    // Editor com texto não salvo de rotina existente: rodar a definição do
    // servidor em silêncio exibiria um código e executaria outro. Formatação
    // (espaços/caixa fora de strings) não conta como divergência. Só
    // procedure/function: o SHOW CREATE de event/trigger do servidor traz
    // DEFINER e cláusulas padrão que o editor não tem, e a comparação
    // divergiria sempre (nesses casos vale a definição do servidor, como antes).
    if (
      !pedido.temporaria &&
      !pedido.ddlEditado &&
      (pedido.tipo === 'procedimento' ||
        pedido.tipo === 'funcao' ||
        pedido.tipo === undefined) &&
      definicaoAtual &&
      pedido.ddlOriginal
    ) {
      const canonico = (texto: string): string =>
        mascararSql(texto).replace(/\s+/g, ' ').trim().toUpperCase()
      if (canonico(definicaoAtual) !== canonico(pedido.ddlOriginal)) {
        throw new Error(
          'A definição no editor difere da salva no servidor. Salve a rotina antes de depurar.'
        )
      }
    }
    // Edit-and-restart: o texto editado na janela de debug é a base; o
    // restore continua usando a definição do servidor lida acima.
    const ddlBase = pedido.ddlEditado ?? definicaoAtual ?? pedido.ddlOriginal
    if (ddlPareceInstrumentada(ddlBase)) {
      throw new Error(
        `A rotina ${pedido.banco}.${pedido.rotina} já está instrumentada por outra sessão de debug. Encerre-a ou restaure a rotina antes de continuar.`
      )
    }
    pedido = {
      ...pedido,
      // Com ddlEditado, ddlOriginal segue sendo a definição do servidor:
      // é ela que o restore recria e que o hash de conflito compara.
      ddlOriginal: pedido.ddlEditado
        ? (definicaoAtual ?? pedido.ddlOriginal)
        : ddlBase
    }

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

    const tipoPedido = pedido.tipo ?? 'procedimento'
    const convertida =
      (tipoPedido === 'funcao' || tipoPedido === 'trigger') &&
      pedido.comoProcedimento === true &&
      raiz.tipo === 'procedimento'
    const semPausa =
      !convertida && (tipoPedido === 'funcao' || tipoPedido === 'trigger')
    const testeSql = (pedido.testeSql ?? '').trim()
    if (tipoPedido === 'trigger' && !convertida && !testeSql) {
      throw new Error(
        'Informe o DML que dispara o trigger antes de iniciar o debug.'
      )
    }
    const chamada = convertida
      ? `CALL ${alvo(pedido.banco, raiz.rotina)}(${argumentos.join(', ')})`
      : tipoPedido === 'funcao'
        ? `SELECT ${alvo(pedido.banco, raiz.rotina)}(${argumentos.join(
            ', '
          )}) AS resultado`
        : tipoPedido === 'trigger'
          ? testeSql
          : `CALL ${alvo(pedido.banco, raiz.rotina)}(${argumentos.join(', ')})`

    await conexao.query(
      `INSERT INTO ${SCHEMA}.sessions
         (id, conexao_id, profile_id, thread_id, process_id, schema_name,
          routine_name, routine_type, app_version, status, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', NOW())`,
      [
        sessaoId,
        conexaoId,
        pedido.perfilId,
        conexao.threadId ?? null,
        process.pid,
        pedido.banco,
        pedido.rotina,
        VERBO_ROTINA[pedido.tipo ?? 'procedimento'],
        app.getVersion()
      ]
    )
    await conexao.query(
      `INSERT INTO ${SCHEMA}.frames
         (id, session_id, parent_id, module_name, depth, created_at)
       VALUES (?, ?, NULL, ?, 0, NOW())`,
      [frameId, sessaoId, raiz.modulo]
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

    // Backup local do original: se a tabela `routines` (ou o schema) sumir,
    // ainda dá para restaurar no próximo arranque.
    await gravarSessaoLocal(
      sessaoId,
      planos.map((plano) => ({
        banco: plano.banco,
        rotina: plano.rotina,
        tipo: plano.tipo,
        original: plano.original,
        temporaria: plano.temporaria
      }))
    )

    // Os CREATEs grandes já foram enviados; a conexão de debug mantém o
    // limite alto nesta sessão mesmo após restaurar o global.
    await ajustePacote.restaurar()

    await conexao.query(
      `INSERT INTO ${SCHEMA}.control
         (session_id, action, cursor_stmt, cursor_line, cursor_module,
          breakpoints, status, start_depth, updated_at)
       VALUES (?, ?, NULL, NULL, NULL, NULL, 'running', 0, NOW())`,
      [sessaoId, semPausa ? 'continue' : 'step_in']
    )

    const sessao: SessaoInterativa = {
      pedido,
      conexaoId,
      conexao,
      lockNome,
      sessaoId,
      frameId,
      moduloRaiz: raiz.modulo,
      chamada,
      semPausa,
      modulosNovos: [],
      planos,
      pontos: planos.flatMap((plano) => plano.instrumentada.pontos),
      parametros,
      variaveis: raiz.instrumentada.variaveis,
      argumentos,
      valores,
      parametrosFinais: null,
      blackbox: pedido.blackbox ?? [],
      resultados: [],
      avisos: [],
      ultimoEvalId: Date.now(),
      ultimoEditId: Date.now(),
      ativa: true,
      finalizando: false,
      cancelada: false,
      status: 'running',
      restaurada: false
    }
    const breakpoints = pedido.pararEmExcecao
      ? criarBreakpointsExcecao(sessao.pontos, pedido.breakpoints ?? [])
      : [...(pedido.breakpoints ?? [])]
    await gravarBreakpoints(sessao, breakpoints)
    sessoesInterativas.set(sessaoId, sessao)
    lockNome = undefined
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
      modulos: planos.map((plano) => plano.modulo),
      binlog
    }
  } catch (falha) {
    await ajustePacote.restaurar()
    if (lockNome) {
      await conexao
        .query('SELECT RELEASE_LOCK(?)', [lockNome])
        .catch(() => undefined)
    }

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
    const mensagem = mensagemDe(falha)
    if (/packet bigger|max_allowed_packet|ER_NET_PACKET_TOO_LARGE/i.test(mensagem)) {
      const tamanho = Math.max(
        0,
        ...planos.map((plano) => plano.instrumentada.ddl.length)
      )
      throw new Error(
        `A instrumentação da rotina gerou um SQL de aproximadamente ${(
          tamanho /
          1024 /
          1024
        ).toFixed(1)} MB, acima do max_allowed_packet do servidor. O app tentou elevá-lo temporariamente; confirme se o usuário tem privilégio SUPER. Detalhe: ${mensagem}`
      )
    }
    throw falha
  } finally {
    await ajustePacote.restaurar()
  }
}

export async function estadoTrace(
  sessaoId: string,
  depoisDe = 0
): Promise<EstadoDebug> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')

  if (sessao.semPausa && sessao.ativa && !sessao.finalizando) {
    // Em functions/triggers os locks MyISAM do statement externo valem até o
    // fim da execução; consultar control/events agora travaria o pool.
    return {
      sessaoId,
      status: 'running',
      eventos: [],
      avaliacao: null,
      linhaAtual: null,
      instrucaoAtual: null,
      moduloAtual: null,
      frameAtual: sessao.frameId,
      frames: [
        {
          id: sessao.frameId,
          modulo: sessao.moduloRaiz,
          profundidade: 0,
          paiId: null
        }
      ],
      variaveis: null,
      variaveisPorFrame: {},
      resultados: [],
      avisos: [],
      parametrosFinais: null,
      dados: [],
      restaurada: sessao.restaurada,
      erro: sessao.erro,
      erroCodigo: sessao.erroCodigo ?? null,
      erroSqlState: sessao.erroSqlState ?? null,
      erroRestauracao: sessao.erroRestauracao,
      modulosNovos: []
    }
  }

  const meta = obterMeta(sessao.pedido.perfilId)
  // Leituras independentes entre si (só a cadeia de frames e o snapshot do
  // frame atual derivam do control): em paralelo no pool meta, o poll
  // custa ~1 RTT em vez de 6 sequenciais.
  const lerEstado = () =>
    Promise.all([
      meta.query(
        `SELECT status, action, current_stmt, current_line, current_module,
                current_frame, cursor_stmt, cursor_line, cursor_module,
                eval_id, eval_status, eval_result, eval_error
           FROM ${SCHEMA}.control
          WHERE session_id = ?`,
        [sessaoId]
      ),
      lerEventos(meta, sessaoId, depoisDe),
      meta.query(
        `SELECT id, module_name, depth, parent_id
           FROM ${SCHEMA}.frames
          WHERE session_id = ?
          ORDER BY depth, created_at`,
        [sessaoId]
      ),
      meta.query(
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
      ),
      meta.query(
        `SELECT module_name AS modulo, var_name AS variavel,
                enabled AS habilitado, hits
           FROM ${SCHEMA}.data_breakpoints
          WHERE session_id = ?
          ORDER BY module_name, var_name`,
        [sessaoId]
      )
    ])

  // Alguém pode apagar o schema/tabelas com a sessão viva. Tenta recriar uma
  // vez (sem tocar na conexão pausada) e, se não der, encerra a sessão com
  // restore e uma mensagem clara — sem repetir erro a cada poll.
  let leitura: Awaited<ReturnType<typeof lerEstado>>
  try {
    leitura = await lerEstado()
  } catch (falha) {
    if (!ehEngineAusente(falha) || sessao.semPausa) throw falha
    const recuperado = await recuperarEngine(sessao)
    if (!recuperado) {
      await encerrarTrace(sessaoId).catch(() => undefined)
      throw new Error(
        'O schema de debug foi removido ou está inacessível. A sessão foi encerrada e a rotina original será restaurada.'
      )
    }
    leitura = await lerEstado()
  }

  const [[controle], eventos, [quadros], [porFrame], [dadosBrutos]] = leitura
  const linha = (controle as Array<Record<string, unknown>>)[0]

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
  // O snapshot do frame atual é o mesmo do agrupado por frame (a consulta
  // separada de "último evento do frame" era redundante).
  const variaveis = variaveisPorFrame[frameAtual] ?? null

  const modulosNovos = sessao.modulosNovos.splice(
    0,
    sessao.modulosNovos.length
  )
  const dados: DadoDebug[] = (
    dadosBrutos as Array<Record<string, unknown>>
  ).map((linha) => ({
    modulo: String(linha.modulo),
    variavel: String(linha.variavel),
    habilitado: Number(linha.habilitado) === 1,
    hits: Number(linha.hits)
  }))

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
    dados,
    restaurada: sessao.restaurada,
    erro: sessao.erro,
    erroCodigo: sessao.erroCodigo ?? null,
    erroSqlState: sessao.erroSqlState ?? null,
    erroRestauracao: sessao.erroRestauracao,
    modulosNovos
  }
}

/** CALL sob o cursor: usado para instrumentar o callee no F7 sob demanda. */
async function localizarChamadaAtual(
  sessao: SessaoInterativa
): Promise<{ chamada: ChamadaProcedure } | null> {
  const meta = obterMeta(sessao.pedido.perfilId)
  const [linhas] = await meta.query(
    `SELECT status, current_module, current_line
       FROM ${SCHEMA}.control WHERE session_id = ?`,
    [sessao.sessaoId]
  )
  const linha = (linhas as Array<Record<string, unknown>>)[0]
  if (linha?.status !== 'paused') return null

  const modulo = linha.current_module ? String(linha.current_module) : ''
  const numero = Number(linha.current_line)
  if (!modulo || !Number.isFinite(numero)) return null

  const ponto = sessao.pontos.find(
    (item) => item.modulo === modulo && item.linha === numero
  )
  if (!ponto || ponto.tipo !== 'call') return null

  const plano = sessao.planos.find((item) => item.modulo === modulo)
  const chamada = plano?.instrumentada.chamadas.find(
    (item) => item.linha === numero
  )
  return chamada ? { chamada } : null
}

/**
 * Instrumenta o callee no momento do F7 quando ele ainda é uma caixa-preta.
 * O DDL roda em uma conexão auxiliar: a conexão de debug está parada dentro do
 * checkpoint. A rotina instrumentada abre o próprio frame (`frameProprio`),
 * já que o chamador não emitiu `enter_frame` para ela.
 */
async function instrumentarSobDemanda(
  sessao: SessaoInterativa,
  chamada: ChamadaProcedure
): Promise<void> {
  const chave = chamada.modulo.toLowerCase()
  if (sessao.planos.some((plano) => plano.modulo.toLowerCase() === chave)) {
    return
  }
  if (sessao.planos.length >= MAX_MODULOS) {
    throw new Error(
      `Limite de ${MAX_MODULOS} módulos instrumentados por sessão atingido.`
    )
  }

  const auxId = `debug-step-${randomUUID()}`
  const aux = await conexaoDaAba(sessao.pedido.perfilId, auxId, chamada.banco)
  let rotinaId: string | null = null
  let plano: PlanoRotina | null = null

  try {
    await aux.query('SET SESSION lock_wait_timeout = 5').catch(() => undefined)

    const original = await lerDefinicaoRotina(
      aux,
      chamada.banco,
      chamada.rotina,
      'procedimento'
    )
    if (!original) {
      throw new Error(
        `Não foi possível ler a definição de ${chamada.modulo} para o step into.`
      )
    }
    if (ddlPareceInstrumentada(original)) {
      throw new Error(
        `${chamada.modulo} já está instrumentada por outra sessão de debug.`
      )
    }

    const instrumentada = instrumentarProcedure(
      chamada.banco,
      chamada.rotina,
      original,
      {
        // O próprio callee não entra na lista: a recursão dele é coberta pelo
        // frameProprio (um frame por invocação), sem enter_frame duplicado.
        instrumentadas: sessao.planos.map((item) => item.modulo),
        capturarExcecoes: sessao.pedido.capturarExcecoes === true,
        tipo: 'procedimento',
        modulo: chamada.modulo,
        frameProprio: true
      }
    )

    plano = {
      banco: chamada.banco,
      rotina: chamada.rotina,
      tipo: 'procedimento',
      modulo: chamada.modulo,
      original,
      ddlBase: original,
      instrumentada,
      temporaria: false,
      aplicada: false,
      restaurada: false
    }

    rotinaId = randomUUID()
    await aux.query(
      `INSERT INTO ${SCHEMA}.routines
         (id, session_id, schema_name, routine_name, original_ddl,
          original_hash, instrumented_ddl, instrumented_hash, temporary,
          created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NOW())`,
      [
        rotinaId,
        sessao.sessaoId,
        plano.banco,
        plano.rotina,
        plano.original,
        hash(plano.original),
        plano.instrumentada.ddl,
        hash(plano.instrumentada.ddl)
      ]
    )

    try {
      await aplicarPlano(aux, plano)
    } catch (falha) {
      const restaurado = await restaurarPlanos(aux, [plano])
        .then(() => true)
        .catch(() => false)
      if (restaurado && rotinaId) {
        await aux
          .query(`DELETE FROM ${SCHEMA}.routines WHERE id = ?`, [rotinaId])
          .catch(() => undefined)
      }
      throw falha
    }

    if (plano.aplicadaDdl) {
      await aux
        .query(
          `UPDATE ${SCHEMA}.routines
              SET instrumented_ddl = ?, instrumented_hash = ?
            WHERE id = ?`,
          [plano.aplicadaDdl, plano.aplicadaHash, rotinaId]
        )
        .catch(() => undefined)
    }

    sessao.planos.push(plano)
    sessao.pontos.push(...instrumentada.pontos)
    sessao.modulosNovos.push({
      modulo: chamada.modulo,
      fonte: original,
      pontos: instrumentada.pontos
    })
  } finally {
    await fecharConexaoAba(sessao.pedido.perfilId, auxId).catch(
      () => undefined
    )
  }
}

export async function comandoTrace(
  sessaoId: string,
  acao: AcaoDebug,
  linha?: number,
  modulo?: string,
  ocorrencia?: number
): Promise<null> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')

  if (!sessao.ativa || sessao.finalizando) return null

  if (sessao.semPausa) {
    if (acao === 'stop') {
      sessao.cancelada = true
      await cancelarAba(sessao.pedido.perfilId, sessao.conexaoId).catch(
        () => undefined
      )
    }
    return null
  }

  // F7 sobre um CALL ainda não instrumentado: prepara o callee antes de
  // liberar a execução, para o primeiro checkpoint dele já abrir um frame.
  // Rotinas da lista de caixa-preta são executadas inteiras (step over).
  let pularCaixaPreta = false
  if (acao === 'step') {
    const pendente = await localizarChamadaAtual(sessao)
    if (pendente) {
      if (combinaCaixaPreta(sessao.blackbox ?? [], pendente.chamada.modulo)) {
        pularCaixaPreta = true
      } else {
        await instrumentarSobDemanda(sessao, pendente.chamada)
      }
    }
  }

  let acaoBanco: string = acao
  let cursorStmt: number | null = null
  let cursorLine: number | null = null
  let cursorModule: string | null = null
  let cursorOccurrence: number | null = null

  if (acao === 'step') acaoBanco = pularCaixaPreta ? 'step_over' : 'step_in'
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
    cursorOccurrence = ocorrencia ?? null
    cursorLine = ponto.linha
    cursorModule = moduloDestino
  }

  const meta = obterMeta(sessao.pedido.perfilId)
  // Retomar cancela eval/edição pendentes: sem época no control, um pedido
  // antigo executaria (edição aplicada!) na próxima pausa, em outro escopo.
  await meta.query(
    `UPDATE ${SCHEMA}.control
        SET action = ?, cursor_stmt = ?, cursor_line = ?, cursor_module = ?,
            cursor_occurrence = ?, cursor_seen = 0,
            status = CASE WHEN ? = 'stop' THEN status ELSE 'running' END,
            eval_status = 'done', edit_status = 'done',
            updated_at = NOW()
      WHERE session_id = ?`,
    [acaoBanco, cursorStmt, cursorLine, cursorModule, cursorOccurrence, acao, sessaoId]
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
  if (sessao.semPausa) {
    throw new Error(
      'Functions e triggers rodam em modo trace; não há pausa para avaliar expressões.'
    )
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

/**
 * Avalia uma expressão e aplica o resultado em uma variável local no próximo
 * checkpoint. O checkpoint roda como definer e faz o SELECT preparado; o valor
 * fica em @ohmy_dbg_edit_result e o código instrumentado aplica no local.
 */
export async function editarVariavel(
  sessaoId: string,
  nome: string,
  expressao: string
): Promise<AvaliacaoDebug> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')
  if (!sessao.ativa || sessao.finalizando) {
    throw new Error('A sessão de debug não está ativa.')
  }
  if (sessao.semPausa) {
    throw new Error(
      'Functions e triggers rodam em modo trace; não há pausa para editar variáveis.'
    )
  }

  const meta = obterMeta(sessao.pedido.perfilId)
  const [controle] = await meta.query(
    `SELECT status, current_frame FROM ${SCHEMA}.control WHERE session_id = ?`,
    [sessaoId]
  )
  const linhaControle = (controle as Array<Record<string, unknown>>)[0]
  if (linhaControle?.status !== 'paused') {
    throw new Error('Pause a execução antes de editar uma variável.')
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
  const alvo = nome.trim()
  const canonico = nomes.find(
    (item) => item.toLowerCase() === alvo.toLowerCase()
  )
  if (!canonico) {
    throw new Error(`A variável ${alvo} não está no escopo atual.`)
  }

  const reescrita = reescreverExpressao(expressao, nomes)
  const id = ++sessao.ultimoEditId

  await meta.query(
    `UPDATE ${SCHEMA}.control
        SET edit_id = ?, edit_name = ?, edit_expr = ?,
            edit_status = 'pending', edit_result = NULL, edit_error = NULL,
            updated_at = NOW()
      WHERE session_id = ?`,
    [id, canonico, reescrita, sessaoId]
  )

  const limite = Date.now() + 4000
  while (Date.now() < limite) {
    const [linhas] = await meta.query(
      `SELECT edit_id, edit_status, edit_result, edit_error
         FROM ${SCHEMA}.control WHERE session_id = ?`,
      [sessaoId]
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    if (linha && Number(linha.edit_id) === id) {
      const status = String(linha.edit_status ?? 'idle')
      if (status === 'done' || status === 'error') {
        return {
          id,
          status: status as AvaliacaoDebug['status'],
          resultado:
            linha.edit_result === null || linha.edit_result === undefined
              ? null
              : String(linha.edit_result),
          erro:
            linha.edit_error === null || linha.edit_error === undefined
              ? null
              : String(linha.edit_error)
        }
      }
    }
    await new Promise((resolver) => setTimeout(resolver, 50))
  }

  return {
    id,
    status: 'pending',
    resultado: null,
    erro: 'Tempo esgotado ao editar a variável.'
  }
}

/**
 * Liga/desliga um breakpoint de dados. O valor atual da variável é semeado a
 * partir do último snapshot do frame; o checkpoint pausa quando o HEX mudar.
 */
export async function observarVariavel(
  sessaoId: string,
  modulo: string,
  variavel: string,
  ativo: boolean
): Promise<null> {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')
  if (!sessao.ativa || sessao.finalizando) {
    throw new Error('A sessão de debug não está ativa.')
  }
  if (sessao.semPausa) {
    throw new Error(
      'Functions e triggers rodam em modo trace; breakpoints de dados não pausam.'
    )
  }

  const meta = obterMeta(sessao.pedido.perfilId)
  const alvo = variavel.trim()
  if (!modulo || !alvo) throw new Error('Variável inválida para observação.')

  if (!ativo) {
    await meta.query(
      `DELETE FROM ${SCHEMA}.data_breakpoints
        WHERE session_id = ? AND module_name = ? AND var_name = ?`,
      [sessaoId, modulo, alvo]
    )
    return null
  }

  const [controle] = await meta.query(
    `SELECT status, current_frame FROM ${SCHEMA}.control WHERE session_id = ?`,
    [sessaoId]
  )
  const linhaControle = (controle as Array<Record<string, unknown>>)[0]
  if (linhaControle?.status !== 'paused') {
    throw new Error('Pause a execução antes de criar um breakpoint de dados.')
  }

  const frameId = linhaControle.current_frame
    ? String(linhaControle.current_frame)
    : sessao.frameId
  const [eventos] = await meta.query(
    `SELECT variables_json
       FROM ${SCHEMA}.events
      WHERE session_id = ? AND frame_id = ? AND module_name = ?
        AND variables_json IS NOT NULL
      ORDER BY id DESC
      LIMIT 1`,
    [sessaoId, frameId, modulo]
  )
  const ultimo = (eventos as Array<Record<string, unknown>>)[0]
  const texto =
    ultimo?.variables_json === undefined || ultimo?.variables_json === null
      ? ''
      : String(ultimo.variables_json)
  const variaveis = lerVariaveis(texto)
  const nomes = variaveis ? Object.keys(variaveis) : []
  const canonico = nomes.find(
    (item) => item.toLowerCase() === alvo.toLowerCase()
  )
  if (!canonico) {
    throw new Error(`A variável ${alvo} não está no escopo atual.`)
  }

  const valorAtual = extrairHexVariavel(texto, canonico)
  await meta.query(
    `INSERT INTO ${SCHEMA}.data_breakpoints
       (session_id, module_name, var_name, enabled, ultimo_valor, hits, created_at)
     VALUES (?, ?, ?, 1, ?, 0, NOW())
     ON DUPLICATE KEY UPDATE enabled = 1,
       ultimo_valor = VALUES(ultimo_valor), hits = 0`,
    [sessaoId, modulo, canonico, valorAtual]
  )

  return null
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

/** Atualiza a lista de caixas-pretas da sessão (padrões `banco.rotina` etc.). */
export function atualizarBlackbox(
  sessaoId: string,
  padroes: string[]
): null {
  const sessao = sessoesInterativas.get(sessaoId)
  if (!sessao) throw new Error('Sessão de debug não encontrada.')

  sessao.blackbox = padroes
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 100)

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
    if (sessao.semPausa) {
      sessao.cancelada = true
      await cancelarAba(sessao.pedido.perfilId, sessao.conexaoId).catch(
        () => undefined
      )
      continue
    }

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
  rotina: string,
  tipo: TipoRotina = 'procedimento'
): Promise<{ restaurada: boolean; temporaria: boolean }> {
  const conexaoId = `debug-restore-${randomUUID()}`
  const conexao = await conexaoDaAba(perfilId, conexaoId, banco)

  try {
    await garantirAmbiente(conexao)

    // Temporárias (event/function/trigger convertidos) são gravadas com o
    // nome __ohmy_dbg_<rotina>_<sufixo>; o diálogo pede pelo nome original.
    const padraoTemporaria = `__ohmy_dbg_${rotina.replace(/([\\%_])/g, '\\$1')}\\_%`
    const [linhas] = await conexao.query(
      `SELECT routine_name, original_ddl, instrumented_hash, temporary
         FROM ${SCHEMA}.routines
        WHERE schema_name = ?
          AND (routine_name = ? OR (temporary = 1 AND routine_name LIKE ?))
        ORDER BY created_at DESC
        LIMIT 1`,
      [banco, rotina, padraoTemporaria]
    )
    const linha = (linhas as Array<Record<string, unknown>>)[0]
    if (!linha) {
      throw new Error('Não há definição original salva para esta rotina.')
    }

    const temporaria = Number(linha.temporary) === 1
    const nomeArmazenado = String(linha.routine_name ?? rotina)

    if (!temporaria && linha.instrumented_hash) {
      const atual = await lerDefinicaoRotina(conexao, banco, rotina, tipo)
      if (atual && hash(atual) !== String(linha.instrumented_hash)) {
        throw new Error(
          `${rotina}: a rotina foi alterada; a definição original não foi aplicada.`
        )
      }
    }

    await conexao.query(
      temporaria
        ? `DROP PROCEDURE IF EXISTS ${alvo(banco, nomeArmazenado)}`
        : `DROP ${VERBO_ROTINA[tipo]} IF EXISTS ${alvo(banco, rotina)}`
    )
    if (!temporaria) {
      await conexao.query(
        qualificarDdl(String(linha.original_ddl ?? ''), banco, tipo)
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
    if (sessao.semPausa) {
      sessao.cancelada = true
      await cancelarAba(sessao.pedido.perfilId, sessao.conexaoId).catch(
        () => undefined
      )
      return null
    }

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
