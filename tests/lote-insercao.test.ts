import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  limiteDoLote,
  loteEstourou,
  tamanhoAproximado,
  tamanhoLinha
} from '../src/shared/lote-insercao.ts'

test('tamanho aproximado dos valores do INSERT', () => {
  assert.ok(tamanhoAproximado(null) >= 3)
  // Buffer vai em hex no protocolo: ~2× o tamanho + cabeçalho.
  assert.equal(tamanhoAproximado(Buffer.alloc(1000)), 2024)
  assert.equal(tamanhoAproximado('abc'), 28) // 3 chars * 4 + 16
  assert.ok(tamanhoAproximado('á'.repeat(1000)) >= 4000)
  assert.equal(tamanhoAproximado(42), 12)
  assert.equal(tamanhoAproximado(true), 5)
  assert.ok(tamanhoAproximado(new Date()) >= 20)
})

test('tamanho da linha soma os valores', () => {
  const linha = tamanhoLinha([1, 'texto', null])
  assert.equal(linha, 12 + 36 + 4 + 2 + 2 * 3) // + parênteses e vírgulas
})

test('limite do lote respeita o max_allowed_packet com margem', () => {
  // 1 MB no servidor: 70% = ~716 KB.
  const umMb = limiteDoLote(1024 * 1024)
  assert.ok(umMb > 700 * 1024 && umMb < 1024 * 1024)
  // Servidor com 1 GB não gera lotes gigantes.
  assert.equal(limiteDoLote(1024 * 1024 * 1024), 16 * 1024 * 1024)
  // Valor inválido cai num padrão seguro.
  assert.equal(limiteDoLote(Number.NaN), 4 * 1024 * 1024)
  assert.ok(limiteDoLote(1024) >= 64 * 1024)
})

test('lote estoura antes de passar do limite', () => {
  assert.equal(loteEstourou(0, 10, 100), false) // primeira linha sempre entra
  assert.equal(loteEstourou(90, 10, 100), false) // exatamente no limite
  assert.equal(loteEstourou(95, 10, 100), true)
  // Linha sozinha acima do teto é tratada antes pelo chamador (que aborta com
  // mensagem); o lote vazio nunca "estoura" por si.
  assert.equal(loteEstourou(0, 200, 100), false)
})
