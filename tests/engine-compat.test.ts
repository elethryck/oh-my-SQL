import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { instrumentarProcedure } from '../src/shared/instrumentador-procedure.ts'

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
