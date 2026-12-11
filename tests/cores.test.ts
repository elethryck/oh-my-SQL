import assert from 'node:assert/strict'
import test from 'node:test'
import { ehHex, normalizarHex } from '../src/shared/cores.ts'

test('normaliza cores hexadecimais', () => {
  assert.equal(normalizarHex('#123456'), '#123456')
  assert.equal(normalizarHex('123456'), '#123456')
  assert.equal(normalizarHex('#ABC'), '#aabbcc')
  assert.equal(normalizarHex('  #AbCdEf  '), '#abcdef')
  assert.equal(normalizarHex('#12345'), null)
  assert.equal(normalizarHex('vermelho'), null)
  assert.equal(normalizarHex(''), null)
  assert.equal(ehHex('#123456'), true)
  assert.equal(ehHex('#12345'), false)
})
