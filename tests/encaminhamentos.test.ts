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

import { montarComandoSshTerminal } from '../src/shared/tunel.ts'

test('comando do terminal: direto com chave e forwards', () => {
  const cmd = montarComandoSshTerminal(
    { host: 'db.exemplo.com', porta: 2222, usuario: 'ana' },
    [
      { id: 'l', tipo: 'L', escutaHost: '127.0.0.1', escutaPorta: 13306, portaEscuta: 13306, destinoHost: 'db.exemplo.com', destinoPorta: 3306 },
      { id: 'r', tipo: 'R', escutaHost: '0.0.0.0', escutaPorta: 9000, portaEscuta: 9001, destinoHost: 'localhost', destinoPorta: 8080 }
    ],
    { principal: '/tmp/chave.key' }
  )
  assert.deepEqual(cmd.argv, [
    'ssh', '-i', '/tmp/chave.key', '-o', 'IdentitiesOnly=yes',
    '-p', '2222', '-o', 'ExitOnForwardFailure=yes',
    '-L', '13306:db.exemplo.com:3306',
    '-R', '0.0.0.0:9001:localhost:8080',
    'ana@db.exemplo.com'
  ])
  assert.ok(cmd.exibicao.startsWith('ssh -i /tmp/chave.key'))
})

test('comando do terminal: jump via -J e porta 22 omitida', () => {
  const cmd = montarComandoSshTerminal(
    {
      host: 'alvo.interno',
      porta: 22,
      usuario: 'bob',
      jump: { host: 'salto.exemplo.com', porta: 2223, usuario: 'ops' }
    },
    [],
    { salto: '/tmp/k-salto', principal: '/tmp/k-alvo' }
  )
  const j = cmd.argv.indexOf('-J')
  assert.ok(j > 0)
  assert.equal(cmd.argv[j + 1], 'ops@salto.exemplo.com:2223')
  assert.ok(!cmd.argv.includes('-p'))
  assert.equal(cmd.argv[cmd.argv.length - 1], 'bob@alvo.interno')
})

test('exibicao cita argumento com espaço', () => {
  const cmd = montarComandoSshTerminal(
    { host: 'host com espaco', porta: 22, usuario: 'ana' },
    []
  )
  assert.ok(cmd.exibicao.endsWith("'ana@host com espaco'"))
})
