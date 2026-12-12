import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ehConexaoFechada, suportaSignal } from '../src/shared/sql-versao.ts'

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
