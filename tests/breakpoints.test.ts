import { test } from 'node:test'
import assert from 'node:assert/strict'
import { criarBreakpointsExcecao } from '../src/main/db/debug-sql.ts'
import type { BreakpointDebug } from '../src/shared/tipos.ts'

test('break on exception cria pontos signal sem duplicar nem perder condições', () => {
  const pontos = [
    { modulo: 'db.p', linha: 4, tipo: 'simple' },
    { modulo: 'db.p', linha: 6, tipo: 'signal' },
    { modulo: 'db.q', linha: 2, tipo: 'signal' },
    { modulo: 'db.q', linha: 3, tipo: 'if' }
  ]
  const atuais: BreakpointDebug[] = [
    { modulo: 'db.p', linha: 4, ativo: true, temporario: false },
    {
      modulo: 'db.p',
      linha: 6,
      condicao: 'x = 1',
      ativo: true,
      temporario: false
    }
  ]

  const resultado = criarBreakpointsExcecao(pontos, atuais)

  assert.equal(resultado.length, 3)
  assert.deepEqual(resultado[0], atuais[0])
  assert.deepEqual(resultado[1], atuais[1])
  assert.deepEqual(resultado[2], {
    modulo: 'db.q',
    linha: 2,
    ativo: true,
    temporario: false
  })
  assert.equal(atuais.length, 2)
})

test('sem pontos signal, mantém a lista original', () => {
  const atuais: BreakpointDebug[] = [{ modulo: 'db.p', linha: 4 }]
  assert.deepEqual(
    criarBreakpointsExcecao([{ modulo: 'db.p', linha: 4, tipo: 'simple' }], atuais),
    atuais
  )
})
