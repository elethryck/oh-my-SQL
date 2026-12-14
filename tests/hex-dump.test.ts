import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatarHexDump } from '../src/shared/hex-dump.ts'

test('dump: uma linha por 16 bytes com offset e ASCII', () => {
  const saida = formatarHexDump('48656c6c6f')
  assert.match(saida, /^00000000 {2}48 65 6C 6C 6F/)
  assert.ok(saida.includes('|Hello'))
})

test('dump: quebra a cada 16 bytes e marca não-imprimível', () => {
  const hex = '00'.repeat(16) + 'deadbeef'
  const linhas = formatarHexDump(hex).split('\n')
  assert.equal(linhas.length, 2)
  assert.match(linhas[1], /^00000010/)
  assert.match(linhas[1], /DE AD BE EF/)
  assert.match(linhas[0], /\|·{16}\|/)
})

test('dump: hex vazio ou inválido gera saída vazia', () => {
  assert.equal(formatarHexDump(''), '')
  assert.equal(formatarHexDump('zz'), '')
})
