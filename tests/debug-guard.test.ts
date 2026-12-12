import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  avaliarGuardaDebug,
  hostLocal,
  hostsRemotosDebug
} from '../src/shared/debug-guard.ts'

test('considera loopback e socket como locais', () => {
  assert.equal(hostLocal('127.0.0.1'), true)
  assert.equal(hostLocal('localhost'), true)
  assert.equal(hostLocal('::1'), true)
  assert.equal(hostLocal('/var/run/mysqld/mysqld.sock'), true)
  assert.equal(hostLocal('10.0.0.5'), false)
  assert.deepEqual(hostsRemotosDebug({ host: '127.0.0.1', porta: 3306 }), [])
})

test('inclui banco remoto, SSH e jump', () => {
  assert.deepEqual(
    hostsRemotosDebug({
      host: '10.0.0.5',
      porta: 3306,
      ssh: {
        host: 'bastion.example.com',
        porta: 22,
        jump: { host: 'jump.example.com', porta: 2222 }
      }
    }),
    ['10.0.0.5:3306', 'bastion.example.com:22', 'jump.example.com:2222']
  )
})

test('guarda dispara para remoto ou produção, uma vez por chave na sessão', () => {
  const confirmados = new Set<string>()

  // Local sem marca: sem aviso.
  assert.equal(
    avaliarGuardaDebug({ id: 'dev', host: '127.0.0.1', porta: 3306 }, confirmados)
      .precisa,
    false
  )
  // Local marcado como produção: avisa, com chave por perfil.
  const prod = avaliarGuardaDebug(
    { id: 'cli', host: '127.0.0.1', porta: 3306, producao: true },
    confirmados
  )
  assert.equal(prod.precisa, true)
  assert.equal(prod.producao, true)
  assert.equal(prod.chave, 'producao:cli')
  assert.deepEqual(prod.remotos, [])
  // Remoto sem marca: continua avisando (rede de segurança p/ produção não marcada).
  const remoto = avaliarGuardaDebug({ host: 'db.example.com', porta: 3306 }, confirmados)
  assert.equal(remoto.precisa, true)
  assert.equal(remoto.chave, 'db.example.com:3306')
  // Já confirmado nesta sessão: não repete.
  confirmados.add(prod.chave)
  confirmados.add(remoto.chave)
  assert.equal(
    avaliarGuardaDebug(
      { id: 'cli', host: '127.0.0.1', porta: 3306, producao: true },
      confirmados
    ).precisa,
    false
  )
  assert.equal(
    avaliarGuardaDebug({ host: 'db.example.com', porta: 3306 }, confirmados).precisa,
    false
  )
})

test('não duplica endpoints remotos', () => {
  assert.deepEqual(
    hostsRemotosDebug({
      host: 'db.example.com',
      porta: 3306,
      ssh: { host: 'db.example.com', porta: 3306 }
    }),
    ['db.example.com:3306']
  )
})
