import assert from 'node:assert/strict'
import test from 'node:test'
import {
  adicionarCorNaLista,
  ehHex,
  hexParaHsv,
  hsvParaHex,
  normalizarHex,
  normalizarListaCores,
  removerCorDaLista,
  corDeContraste,
  substituirCorNaLista
} from '../src/shared/cores.ts'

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

test('converte entre hex e HSV', () => {
  assert.deepEqual(hexParaHsv('#ff0000'), { h: 0, s: 1, v: 1 })
  assert.equal(hsvParaHex(0, 1, 1), '#ff0000')
  assert.equal(hsvParaHex(120, 1, 1), '#00ff00')
  assert.equal(hsvParaHex(240, 1, 1), '#0000ff')
  assert.equal(hsvParaHex(360, 1, 1), '#ff0000')
  assert.equal(hsvParaHex(-60, 1, 1), '#ff00ff')
  assert.equal(hsvParaHex(0, 0, 0), '#000000')
  assert.equal(hsvParaHex(0, 0, 1), '#ffffff')

  for (const cor of ['#61afef', '#c678dd', '#98c379', '#e5c07b', '#e06c75', '#56b6c2', '#123456', '#808080']) {
    const hsv = hexParaHsv(cor)
    assert.ok(hsv)
    assert.equal(hsvParaHex(hsv.h, hsv.s, hsv.v), cor)
  }
})

test('gerencia a lista de cores personalizadas', () => {
  assert.deepEqual(normalizarListaCores(['#ABC', '#aabbcc', 'x', '#123456']), [
    '#aabbcc',
    '#123456'
  ])
  assert.deepEqual(normalizarListaCores('nada'), [])
  assert.deepEqual(adicionarCorNaLista(['#123456'], '#ABCDEF'), ['#abcdef', '#123456'])
  assert.deepEqual(adicionarCorNaLista(['#123456'], '#123456'), ['#123456'])
  assert.deepEqual(removerCorDaLista(['#123456', '#abcdef'], '#123456'), ['#abcdef'])
  assert.deepEqual(
    substituirCorNaLista(['#123456', '#abcdef'], '#123456', '#00ff00'),
    ['#00ff00', '#abcdef']
  )
  assert.deepEqual(
    substituirCorNaLista(['#123456', '#abcdef'], '#123456', '#abcdef'),
    ['#abcdef']
  )
})

test('corDeContraste escolhe texto legivel sobre o fundo', () => {
  assert.equal(corDeContraste('#ffffff'), '#1f2430')
  assert.equal(corDeContraste('#98c379'), '#1f2430')
  assert.equal(corDeContraste('#20242e'), '#f5f7fa')
  assert.equal(corDeContraste('#000000'), '#f5f7fa')
  assert.equal(corDeContraste('invalida'), '#f5f7fa')
})
