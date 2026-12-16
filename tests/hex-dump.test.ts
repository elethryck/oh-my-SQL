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

import { tamanhoDoPreviewBinario } from '../src/shared/hex-dump.ts'

test('tamanhoDoPreviewBinario: marcador de total e contagem direta', () => {
  assert.equal(tamanhoDoPreviewBinario('0xdeadbeef…[64170]'), 64170)
  assert.equal(tamanhoDoPreviewBinario('0xdeadbeef'), 4)
  assert.equal(tamanhoDoPreviewBinario('0x' + 'ab'.repeat(24) + '…'), null)
  assert.equal(tamanhoDoPreviewBinario('texto comum'), null)
  assert.equal(tamanhoDoPreviewBinario('0xzz'), null)
})

import { hexParaTextoLegivel } from '../src/shared/hex-dump.ts'

test('hexParaTextoLegivel decodifica texto UTF-8 (inclusive acentos)', () => {
  const hexDe = (t: string) =>
    [...new TextEncoder().encode(t)].map((b) => b.toString(16).padStart(2, '0')).join('')
  assert.equal(hexParaTextoLegivel(hexDe('ola mundo blob')), 'ola mundo blob')
  assert.equal(hexParaTextoLegivel(hexDe('coração\nlinha2\tfim')), 'coração\nlinha2\tfim')
  assert.equal(hexParaTextoLegivel(''), '')
})

test('hexParaTextoLegivel rejeita binário e controle', () => {
  assert.equal(hexParaTextoLegivel('89504e47'), null) // PNG
  assert.equal(hexParaTextoLegivel('fffe00'), null)
  assert.equal(hexParaTextoLegivel('610162'), null) // a \x01 b
  assert.equal(hexParaTextoLegivel('abc'), null) // ímpar
})
