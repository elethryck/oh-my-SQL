import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ehErroZlibSsh2 } from '../src/shared/erros-ssh.ts'

test('reconhece o Invalid Zlib instance do ssh2', () => {
  const erro = new Error('Invalid Zlib instance')
  erro.stack = 'Error: Invalid Zlib instance\n    at Zlib.writeSync (ssh2/lib/protocol/zlib.js:73:13)'
  assert.equal(ehErroZlibSsh2(erro), true)
})

test('não confunde com outros erros', () => {
  assert.equal(ehErroZlibSsh2(new Error('Invalid Zlib instance')), false)
  assert.equal(ehErroZlibSsh2(new Error('ECONNRESET')), false)
  assert.equal(ehErroZlibSsh2('Invalid Zlib instance'), false)
  assert.equal(ehErroZlibSsh2(null), false)
})
