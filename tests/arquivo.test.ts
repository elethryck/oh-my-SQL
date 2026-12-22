import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatarTamanhoArquivo,
  LIMITE_ARQUIVO_EDITOR_BYTES,
  LIMITE_ARQUIVO_EDITOR_MB
} from '../src/shared/arquivo.ts'

test('formata tamanho de arquivo', () => {
  assert.equal(formatarTamanhoArquivo(512), '512 B')
  assert.equal(formatarTamanhoArquivo(2048), '2.0 KB')
  assert.equal(formatarTamanhoArquivo(5 * 1024 * 1024), '5.0 MB')
})

test('limite do editor é em MB', () => {
  assert.equal(
    LIMITE_ARQUIVO_EDITOR_BYTES,
    LIMITE_ARQUIVO_EDITOR_MB * 1024 * 1024
  )
})
