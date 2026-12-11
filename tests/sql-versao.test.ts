import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suportaSignal } from '../src/shared/sql-versao.ts'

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
