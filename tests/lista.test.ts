import assert from 'node:assert/strict'
import test from 'node:test'
import { moverItem } from '../src/shared/lista.ts'

test('move um item para frente e para trás', () => {
  assert.deepEqual(moverItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moverItem(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c'])
})

test('mantém a lista quando origem e destino não mudam ou são inválidos', () => {
  const lista = ['a', 'b', 'c']
  assert.equal(moverItem(lista, 1, 1), lista)
  assert.equal(moverItem(lista, -1, 1), lista)
  assert.equal(moverItem(lista, 0, 9), lista)
  assert.equal(moverItem(lista, 9, 0), lista)
})
