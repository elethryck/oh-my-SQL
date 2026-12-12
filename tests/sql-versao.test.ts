import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ehConexaoFechada, suportaSignal } from '../src/shared/sql-versao.ts'
import { instrucaoDestrutiva, instrucoesDestrutivas } from '../src/shared/sql.ts'

test('detecta suporte a SIGNAL/RESIGNAL', () => {
  assert.equal(suportaSignal('5.1.73'), false)
  assert.equal(suportaSignal('5.5.62'), false)
  assert.equal(suportaSignal('5.5.5-10.11.14-MariaDB'), true)
  assert.equal(suportaSignal('5.6.51'), true)
  assert.equal(suportaSignal('5.7.44'), true)
  assert.equal(suportaSignal('8.0.46'), true)
  assert.equal(suportaSignal('10.11.8-MariaDB'), true)
  assert.equal(suportaSignal(''), false)
})

test('detecta instrução destrutiva para confirmação em produção', () => {
  assert.equal(instrucaoDestrutiva('TRUNCATE TABLE pedidos;'), true)
  assert.equal(instrucaoDestrutiva('DROP TABLE pedidos;'), true)
  assert.equal(instrucaoDestrutiva('DROP DATABASE cliente; SELECT 1;'), true)
  assert.equal(instrucaoDestrutiva('DELETE FROM pedidos WHERE id = 1;'), true)
  assert.equal(instrucaoDestrutiva('UPDATE pedidos SET total = 0;'), true)
  assert.equal(instrucaoDestrutiva('UPDATE pedidos SET total = 0 WHERE id = 1;'), false)
  assert.equal(instrucaoDestrutiva('ALTER TABLE pedidos DROP COLUMN obs;'), true)
  assert.equal(instrucaoDestrutiva('ALTER TABLE pedidos ADD COLUMN obs VARCHAR(9);'), false)
  assert.equal(instrucaoDestrutiva('SELECT * FROM pedidos;'), false)
  assert.equal(instrucaoDestrutiva("SELECT 'TRUNCATE TABLE x' AS aviso;"), false)
  assert.equal(instrucaoDestrutiva('-- TRUNCATE TABLE x\nSELECT 1;'), false)
  assert.equal(instrucaoDestrutiva('SELECT 1; DELETE FROM t;'), true)
})

test('lista as destrutivas do lote em ordem (script inteiro = uma confirmação)', () => {
  const script = [
    'CREATE TEMPORARY TABLE tmp_calc (id INT PRIMARY KEY);',
    'INSERT INTO tmp_calc SELECT id FROM pedidos;',
    'UPDATE pedidos SET total = 0 WHERE id IN (SELECT id FROM tmp_calc);',
    'TRUNCATE TABLE resumo;',
    'DELETE FROM resumo_antigo;',
    'UPDATE resumo SET x = 1;'
  ].join('\n')

  assert.deepEqual(instrucoesDestrutivas(script), [
    'TRUNCATE TABLE resumo;',
    'DELETE FROM resumo_antigo;',
    'UPDATE resumo SET x = 1;'
  ])
  assert.deepEqual(instrucoesDestrutivas('SELECT 1;'), [])
})

test('detecta o erro de enfileiramento em conexão fechada do mysql2', () => {
  assert.equal(
    ehConexaoFechada(
      new Error("Can't add new command when connection is in closed state")
    ),
    true
  )
  assert.equal(ehConexaoFechada(new Error('You have an error in your SQL syntax')), false)
  assert.equal(ehConexaoFechada(new Error('ECONNRESET')), false)
  assert.equal(ehConexaoFechada(null), false)
  assert.equal(ehConexaoFechada(undefined), false)
})
