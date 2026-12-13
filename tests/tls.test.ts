import { test } from 'node:test'
import assert from 'node:assert/strict'
import { opcoesTlsPerfil } from '../src/shared/tls.ts'

const perfil = (extra: Record<string, unknown>): Parameters<typeof opcoesTlsPerfil>[0] =>
  ({ ssl: false, host: '127.0.0.1', ...extra }) as Parameters<typeof opcoesTlsPerfil>[0]

test('desligado e perfil antigo sem ssl', () => {
  assert.equal(opcoesTlsPerfil(perfil({})), undefined)
  assert.equal(opcoesTlsPerfil(perfil({ tls: { modo: 'desligado' } })), undefined)
})

test('ssl: true (legado) equivale a exigir sem verificação', () => {
  assert.deepEqual(opcoesTlsPerfil(perfil({ ssl: true })), {
    rejectUnauthorized: false
  })
})

test('exigir e preferir criptografam sem validar', () => {
  assert.deepEqual(
    opcoesTlsPerfil(perfil({ tls: { modo: 'exigir' } })),
    { rejectUnauthorized: false }
  )
  assert.deepEqual(
    opcoesTlsPerfil(perfil({ tls: { modo: 'preferir' } })),
    { rejectUnauthorized: false }
  )
})

test('verificar_ca usa a CA e valida a cadeia', () => {
  assert.deepEqual(
    opcoesTlsPerfil(
      perfil({ tls: { modo: 'verificar_ca', ca: '-----BEGIN CERTIFICATE-----' } })
    ),
    { ca: '-----BEGIN CERTIFICATE-----', rejectUnauthorized: true }
  )
  // Sem CA explícita, o Node usa as CAs do sistema.
  assert.deepEqual(
    opcoesTlsPerfil(perfil({ tls: { modo: 'verificar_ca' } })),
    { rejectUnauthorized: true }
  )
})

test('verificar_identidade não injeta servername (feito no main)', () => {
  const opcoes = opcoesTlsPerfil(
    perfil({
      tls: { modo: 'verificar_identidade', ca: 'CA', nomeServidor: 'db.local' }
    })
  )
  assert.deepEqual(opcoes, { ca: 'CA', rejectUnauthorized: true })
})

test('certificado, chave e passphrase entram no objeto ssl', () => {
  const opcoes = opcoesTlsPerfil(
    perfil({
      tls: {
        modo: 'verificar_ca',
        ca: 'CA',
        certificado: 'CERT',
        chave: 'KEY',
        senhaChave: 'segredo'
      }
    })
  )
  assert.deepEqual(opcoes, {
    cert: 'CERT',
    key: 'KEY',
    passphrase: 'segredo',
    ca: 'CA',
    rejectUnauthorized: true
  })
})

test('mTLS também funciona no modo exigir (sem validar o servidor)', () => {
  const opcoes = opcoesTlsPerfil(
    perfil({
      tls: { modo: 'exigir', certificado: 'CERT', chave: 'KEY' }
    })
  )
  assert.deepEqual(opcoes, {
    cert: 'CERT',
    key: 'KEY',
    rejectUnauthorized: false
  })
})
