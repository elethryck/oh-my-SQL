import { test } from 'node:test'
import assert from 'node:assert/strict'
import { numeroDeCelula } from '../src/shared/sql.ts'

// Códigos de tipo do mysql_com.h: DECIMAL=0, TINY=1, LONG=3, DOUBLE=5,
// BIGINT=8, NEWDECIMAL=246, VARCHAR=253.
test('DECIMAL que veio como texto vira número', () => {
  assert.equal(numeroDeCelula('123.45', 246), 123.45)
  assert.equal(numeroDeCelula('-0.0012300', 0), -0.00123)
  assert.equal(typeof numeroDeCelula('10.00', 246), 'number')
})

test('inteiros viram número dentro do inteiro seguro', () => {
  assert.equal(numeroDeCelula('42', 3), 42)
  assert.equal(numeroDeCelula('42', 8), 42)
  assert.equal(numeroDeCelula('-7', 1), -7)
})

test('BIGINT grande demais fica como texto exato', () => {
  assert.equal(numeroDeCelula('9223372036854775807', 8), '9223372036854775807')
})

test('DECIMAL com dígitos demais não arredonda', () => {
  const grande = '123456789012345678.90'
  assert.equal(numeroDeCelula(grande, 246), grande)
})

test('texto com cara de número não é tocado', () => {
  assert.equal(numeroDeCelula('00123', 253), '00123')
  assert.equal(numeroDeCelula('abc', 246), 'abc')
  assert.equal(numeroDeCelula('1.2.3', 246), '1.2.3')
})

test('null e número passam direto', () => {
  assert.equal(numeroDeCelula(null, 246), null)
  assert.equal(numeroDeCelula(7, 253), 7)
})
