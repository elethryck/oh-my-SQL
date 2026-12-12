import { test } from 'node:test'
import assert from 'node:assert/strict'
import { interpolarLogpoint } from '../src/shared/logpoint.ts'

test('substitui placeholders pelo valor do snapshot', () => {
  const texto = interpolarLogpoint('antes v={v}, nome={nome}', {
    v: '10',
    nome: 'José'
  })
  assert.equal(texto, 'antes v=10, nome=José')
})

test('NULL vira o texto NULL e ausente mantém o placeholder', () => {
  const texto = interpolarLogpoint('{v} {desconhecida}', { v: null })
  assert.equal(texto, 'NULL {desconhecida}')
})

test('aceita espaços e protege valores com cifrão/contrabarra', () => {
  const texto = interpolarLogpoint('{ v }|{nome}', {
    v: 'a$&b',
    nome: 'c\\d'
  })
  assert.equal(texto, 'a$&b|c\\d')
})

test('sem variáveis ou sem chaves devolve a mensagem original', () => {
  assert.equal(interpolarLogpoint('loop {v}', null), 'loop {v}')
  assert.equal(interpolarLogpoint('loop', { v: '1' }), 'loop')
})
