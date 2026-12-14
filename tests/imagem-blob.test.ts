import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  detectarImagem,
  hexParaDataUrl
} from '../src/shared/imagem-blob.ts'

test('detecta formatos comuns pelos magic bytes', () => {
  assert.equal(detectarImagem('89504E470D0A1A0A')?.mime, 'image/png')
  assert.equal(detectarImagem('FFD8FFE000104A464946')?.mime, 'image/jpeg')
  assert.equal(detectarImagem('474946383961')?.mime, 'image/gif')
  assert.equal(detectarImagem('424D6E670000')?.mime, 'image/bmp')
  assert.equal(detectarImagem('524946462400000057454250')?.mime, 'image/webp')
})

test('não-imagem devolve null', () => {
  assert.equal(detectarImagem('DEADBEEF00112233'), null)
  assert.equal(detectarImagem(''), null)
  assert.equal(detectarImagem('89'), null)
})

test('data URL round-trip do hex', () => {
  const url = hexParaDataUrl('89504E47', 'image/png')
  assert.equal(url, 'data:image/png;base64,iVBORw==')
})

test('data URL de bytes > 0x7f não quebra', () => {
  const url = hexParaDataUrl('FFFE00FF', 'image/png')
  const base64 = url.split(',')[1]
  assert.equal(Buffer.from(base64, 'base64').toString('hex').toUpperCase(), 'FFFE00FF')
})
