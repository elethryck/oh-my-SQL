import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { instrumentarProcedure } from '../src/shared/instrumentador-procedure.ts'
import {
  CRIAR_CONTROLE,
  criarCheckpoint,
  suportaGetDiagnostics
} from '../src/main/db/debug-sql.ts'

const ENGINE = readFileSync(
  new URL('../src/main/db/debug.ts', import.meta.url),
  'utf8'
)
const ENGINE_SQL = readFileSync(
  new URL('../src/main/db/debug-sql.ts', import.meta.url),
  'utf8'
)

test('engine evita sintaxe que não existe no MySQL 5.1', () => {
  // DATETIME(6), NOW(6), SIGNAL e GET DIAGNOSTICS são 5.5+/5.6+.
  assert.doesNotMatch(ENGINE_SQL, /DATETIME\(\d+\)/)
  assert.doesNotMatch(ENGINE_SQL, /NOW\(\d+\)/)
  assert.doesNotMatch(ENGINE_SQL, /SIGNAL\s+SQLSTATE/i)

  // O aborto usa um procedure auxiliar e o GET DIAGNOSTICS só é escolhido
  // depois de consultar a versão do servidor.
  assert.match(ENGINE_SQL, /CREATE PROCEDURE \$\{SCHEMA\}\.abortar/i)
  assert.match(ENGINE_SQL, /suportaGetDiagnostics/)
})

test('instrumentador não depende de JSON_OBJECT', () => {
  const resultado = instrumentarProcedure(
    'db',
    'p',
    `CREATE PROCEDURE db.p(IN x INT)
BEGIN
  SET x = x + 1;
END`
  )

  assert.doesNotMatch(resultado.ddl, /JSON_OBJECT/i)
  assert.match(resultado.ddl, /CONCAT\('x=', IFNULL\(HEX\(/)
})

test('escolhe GET DIAGNOSTICS apenas em versões que o suportam', () => {
  assert.equal(suportaGetDiagnostics('5.1.37-community'), false)
  assert.equal(suportaGetDiagnostics('5.5.62'), false)
  assert.equal(suportaGetDiagnostics('5.5.5-10.6.12-MariaDB'), true)
  assert.equal(suportaGetDiagnostics('5.6.0'), true)
  assert.equal(suportaGetDiagnostics('8.0.46'), true)
  assert.equal(suportaGetDiagnostics('10.11.8-MariaDB'), true)
})

test('checkpoint_fn fica sem buffer/flush e sem SQL dinâmico', () => {
  const fn = criarCheckpoint(true, true)
  assert.doesNotMatch(fn, /buffer_evento|flush_events/)
  assert.doesNotMatch(fn, /\bPREPARE\b|\bEXECUTE\b|\bDEALLOCATE\b/)
  const detalhado = criarCheckpoint(true)
  assert.match(detalhado, /CALL ohmy_dbg\.buffer_evento\(/)
  assert.match(detalhado, /CALL ohmy_dbg\.flush_events\(/)
})

test('checkpoint usa mensagem genérica quando não há GET DIAGNOSTICS', () => {
  const simples = criarCheckpoint(false)
  const detalhado = criarCheckpoint(true)
  assert.match(simples, /SET v_msg = 'Expressao invalida'/)
  assert.doesNotMatch(simples, /GET DIAGNOSTICS/)
  assert.match(detalhado, /GET DIAGNOSTICS CONDITION 1 v_msg = MESSAGE_TEXT/)
})

test('tabela control já nasce com abort_reason', () => {
  assert.match(CRIAR_CONTROLE, /abort_reason\s+VARCHAR\(64\)/)
})
