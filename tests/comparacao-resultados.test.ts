import assert from 'node:assert/strict'
import test from 'node:test'
import { compararResultados } from '../src/shared/comparacao-resultados.ts'
import type { ResultadoDebug } from '../src/shared/tipos.ts'

function resultado(
  colunas: string[],
  linhas: string[][]
): ResultadoDebug {
  return { colunas, linhas, truncado: false }
}

test('compara por chave e destaca alteradas/adicionadas/removidas', () => {
  const a = resultado(
    ['id', 'preco'],
    [
      ['1', '10.00'],
      ['2', '20.00'],
      ['3', '30.00']
    ]
  )
  const b = resultado(
    ['id', 'preco'],
    [
      ['1', '11.00'],
      ['2', '20.00'],
      ['4', '40.00']
    ]
  )

  const comparacao = compararResultados(a, b, 'id')
  assert.equal(comparacao.chave, 'id')
  assert.equal(comparacao.chaveUnica, true)
  assert.deepEqual(comparacao.linhas, [
    { chave: '1', status: 'alterada', valoresA: ['1', '10.00'], valoresB: ['1', '11.00'] },
    { chave: '2', status: 'igual', valoresA: ['2', '20.00'], valoresB: ['2', '20.00'] },
    { chave: '3', status: 'removida', valoresA: ['3', '30.00'], valoresB: [] },
    { chave: '4', status: 'adicionada', valoresA: [], valoresB: ['4', '40.00'] }
  ])
  assert.equal(comparacao.alteradas, 1)
  assert.equal(comparacao.iguais, 1)
  assert.equal(comparacao.removidas, 1)
  assert.equal(comparacao.adicionadas, 1)
})

test('sem chave compara pela ordem das linhas', () => {
  const a = resultado(['id', 'valor'], [['1', 'a'], ['2', 'b']])
  const b = resultado(['id', 'valor'], [['1', 'a'], ['2', 'c'], ['3', 'd']])
  const comparacao = compararResultados(a, b, null)
  assert.equal(comparacao.chave, null)
  assert.deepEqual(
    comparacao.linhas.map((linha) => [linha.chave, linha.status]),
    [
      ['1', 'igual'],
      ['2', 'alterada'],
      ['3', 'adicionada']
    ]
  )
})

test('alinha colunas por nome e aponta colunas exclusivas', () => {
  const a = resultado(
    ['preco', 'id', 'extra_a'],
    [['10.00', '1', 'x']]
  )
  const b = resultado(
    ['id', 'preco', 'extra_b'],
    [['1', '11.00', 'y']]
  )
  const comparacao = compararResultados(a, b, 'id')
  assert.deepEqual(comparacao.colunas, ['preco', 'id'])
  assert.deepEqual(comparacao.colunasSoA, ['extra_a'])
  assert.deepEqual(comparacao.colunasSoB, ['extra_b'])
  assert.deepEqual(comparacao.linhas[0].valoresA, ['10.00', '1'])
  assert.deepEqual(comparacao.linhas[0].valoresB, ['11.00', '1'])
  assert.equal(comparacao.linhas[0].status, 'alterada')
})

test('chaves duplicadas são pareadas por ocorrência', () => {
  const a = resultado(['id', 'v'], [['1', 'a'], ['1', 'b']])
  const b = resultado(['id', 'v'], [['1', 'a']])
  const comparacao = compararResultados(a, b, 'id')
  assert.equal(comparacao.chaveUnica, false)
  assert.equal(comparacao.linhas.length, 2)
  assert.equal(comparacao.linhas[0].status, 'igual')
  assert.equal(comparacao.linhas[1].status, 'removida')
})

test('sem colunas em comum não compara linhas', () => {
  const a = resultado(['a'], [['1']])
  const b = resultado(['b'], [['1']])
  const comparacao = compararResultados(a, b, null)
  assert.deepEqual(comparacao.colunas, [])
  assert.deepEqual(comparacao.linhas, [])
})
