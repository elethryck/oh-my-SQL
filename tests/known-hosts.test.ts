import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  alvoKnownHosts,
  entradaAplica,
  fingerprintSha256,
  linhaKnownHosts,
  padraoCombina,
  parsearKnownHosts,
  tipoDaChave,
  verificarChaveHost
} from '../src/shared/known-hosts.ts'

/** Blob SSH mínimo: uint32 com o tamanho + tipo + bytes da "chave". */
function chave(tipo: string, semente: string): Buffer {
  const tipoBuf = Buffer.from(tipo)
  const cabecalho = Buffer.alloc(4)
  cabecalho.writeUInt32BE(tipoBuf.length)
  return Buffer.concat([cabecalho, tipoBuf, Buffer.from(semente)])
}

const ED25519 = chave('ssh-ed25519', 'chave-ed25519')
const RSA = chave('ssh-rsa', 'chave-rsa')
const OUTRA = chave('ssh-ed25519', 'outra-chave')

test('tipo e fingerprint da chave', () => {
  assert.equal(tipoDaChave(ED25519), 'ssh-ed25519')
  assert.equal(tipoDaChave(RSA), 'ssh-rsa')
  assert.match(fingerprintSha256(ED25519), /^SHA256:[A-Za-z0-9+/]+$/)
  assert.notEqual(fingerprintSha256(ED25519), fingerprintSha256(RSA))
  assert.equal(tipoDaChave(Buffer.alloc(2)), '')
})

test('alvo do known_hosts segue a porta', () => {
  assert.equal(alvoKnownHosts('Servidor.Exemplo', 22), 'servidor.exemplo')
  assert.equal(alvoKnownHosts('servidor.exemplo', 2222), '[servidor.exemplo]:2222')
})

test('parse ignora comentários e lê marcadores', () => {
  const entrada = parsearKnownHosts(
    [
      '# comentário',
      '',
      `servidor.exemplo ${tipoDaChave(ED25519)} ${ED25519.toString('base64')}`,
      `@revoked outro.exemplo ${tipoDaChave(RSA)} ${RSA.toString('base64')}`
    ].join('\n')
  )
  assert.equal(entrada.length, 2)
  assert.deepEqual(entrada[0].padroes, ['servidor.exemplo'])
  assert.equal(entrada[0].marcador, null)
  assert.equal(entrada[1].marcador, 'revoked')
  assert.equal(entrada[0].chave.toString('base64'), ED25519.toString('base64'))
})

test('casa host, porta, curinga e negação', () => {
  const entradas = parsearKnownHosts(
    `*.exemplo,servidor.exemplo,!proibido.exemplo ${tipoDaChave(
      ED25519
    )} ${ED25519.toString('base64')}`
  )
  assert.equal(entradaAplica(entradas[0], 'servidor.exemplo', 22), true)
  assert.equal(entradaAplica(entradas[0], 'proibido.exemplo', 22), false)
  assert.equal(entradaAplica(entradas[0], 'outro.exemplo', 22), true)
  assert.equal(entradaAplica(entradas[0], 'servidor.exemplo', 2222), false)
})

test('entrada com host hasheado', () => {
  const salt = Buffer.from('sal-salt-1234567')
  const alvo = alvoKnownHosts('servidor.exemplo', 2222)
  const hash = createHmac('sha1', salt).update(alvo).digest('base64')
  const padrao = `|1|${salt.toString('base64')}|${hash}`
  assert.equal(padraoCombina(padrao, 'servidor.exemplo', 2222), true)
  assert.equal(padraoCombina(padrao, 'servidor.exemplo', 22), false)
})

test('verificação: match, mismatch e unknown', () => {
  const entradas = parsearKnownHosts(
    `servidor.exemplo ${tipoDaChave(ED25519)} ${ED25519.toString('base64')}`
  )
  assert.equal(
    verificarChaveHost(entradas, 'servidor.exemplo', 22, ED25519),
    'match'
  )
  assert.equal(
    verificarChaveHost(entradas, 'servidor.exemplo', 22, OUTRA),
    'mismatch'
  )
  assert.equal(
    verificarChaveHost(entradas, 'desconhecido.exemplo', 22, ED25519),
    'unknown'
  )
  // Porta diferente é outro alvo.
  assert.equal(
    verificarChaveHost(entradas, 'servidor.exemplo', 2222, ED25519),
    'unknown'
  )
})

test('chave revogada é recusada e cert-authority é ignorado', () => {
  const revogada = parsearKnownHosts(
    `@revoked servidor.exemplo ${tipoDaChave(ED25519)} ${ED25519.toString('base64')}`
  )
  assert.equal(
    verificarChaveHost(revogada, 'servidor.exemplo', 22, ED25519),
    'mismatch'
  )

  const ca = parsearKnownHosts(
    `@cert-authority *.exemplo ${tipoDaChave(RSA)} ${RSA.toString('base64')}`
  )
  assert.equal(verificarChaveHost(ca, 'servidor.exemplo', 22, ED25519), 'unknown')
})

test('linha para salvar no known_hosts', () => {
  assert.equal(
    linhaKnownHosts('servidor.exemplo', 22, ED25519),
    `servidor.exemplo ssh-ed25519 ${ED25519.toString('base64')}`
  )
  assert.match(
    linhaKnownHosts('servidor.exemplo', 2222, RSA),
    /^\[servidor\.exemplo\]:2222 ssh-rsa /
  )
})
