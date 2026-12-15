import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizarEncaminhamentos,
  resolverEncaminhamentos
} from '../src/shared/tunel.ts'

const banco = { host: 'db.exemplo.com', porta: 3306 }

test('legado sem lista sintetiza um -L para o banco', () => {
  const lista = resolverEncaminhamentos(
    { exporAoConectar: true, exposicaoHost: '0.0.0.0', exposicaoPorta: 13306 },
    banco
  )
  assert.deepEqual(lista, [
    {
      id: '__exposicao__',
      tipo: 'L',
      escutaHost: '0.0.0.0',
      escutaPorta: 13306,
      destinoHost: 'db.exemplo.com',
      destinoPorta: 3306
    }
  ])
})

test('sem lista e sem legado: nada sobe', () => {
  assert.deepEqual(resolverEncaminhamentos({}, banco), [])
  assert.deepEqual(resolverEncaminhamentos(undefined, banco), [])
})

test('lista cadastrada vence o legado (mesmo vazia)', () => {
  assert.deepEqual(
    resolverEncaminhamentos({ exporAoConectar: true, encaminhamentos: [] }, banco),
    []
  )
  const lista = resolverEncaminhamentos(
    {
      exporAoConectar: true,
      encaminhamentos: [
        {
          id: 'r1',
          tipo: 'R',
          escutaHost: '127.0.0.1',
          escutaPorta: 0,
          destinoHost: 'localhost',
          destinoPorta: 8080
        }
      ]
    },
    banco
  )
  assert.equal(lista.length, 1)
  assert.equal(lista[0].tipo, 'R')
})

test('normalizar descarta lixo e aceita porta 0 só no -R', () => {
  const lista = normalizarEncaminhamentos([
    { tipo: 'L', escutaHost: '127.0.0.1', escutaPorta: 0, destinoHost: 'x', destinoPorta: 3306 },
    { tipo: 'R', escutaHost: '127.0.0.1', escutaPorta: 0, destinoHost: 'y', destinoPorta: 9000 },
    { tipo: 'L', escutaHost: ' ', escutaPorta: 8080, destinoHost: 'z', destinoPorta: 70000 },
    'lixo',
    null
  ])
  assert.equal(lista.length, 1)
  assert.equal(lista[0].tipo, 'R')
  assert.equal(lista[0].escutaHost, '127.0.0.1')
})
