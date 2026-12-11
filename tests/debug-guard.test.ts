import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hostLocal, hostsRemotosDebug } from '../src/shared/debug-guard.ts'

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
