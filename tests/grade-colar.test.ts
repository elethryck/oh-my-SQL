import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dividirColar } from '../src/shared/grade-colar.ts'

test('divide texto colado em linhas e colunas', () => {
  assert.deepEqual(dividirColar('a\tb\r\nc\td\r\n'), [
    ['a', 'b'],
    ['c', 'd']
  ])
})

test('aceita uma célula e preserva vazios internos', () => {
  assert.deepEqual(dividirColar('700'), [['700']])
  assert.deepEqual(dividirColar('a\t\tc'), [['a', '', 'c']])
})

test('ignora quebras de linha no fim e texto vazio', () => {
  assert.deepEqual(dividirColar('linha\n'), [['linha']])
  assert.deepEqual(dividirColar(''), [])
  assert.deepEqual(dividirColar('\n\n'), [])
})
