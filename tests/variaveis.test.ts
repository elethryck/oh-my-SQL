import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lerVariaveis } from '../src/main/db/debug-sql.ts'
import { lerVariaveis as lerVariaveisCompartilhado } from '../src/shared/variaveis.ts'

const hex = (valor: string): string =>
  Buffer.from(valor, 'utf8').toString('hex')

test('lê o formato HEX atual, com NULL e UTF-8', () => {
  const texto = [
    `x=${hex('10')}`,
    `y=~`,
    `nome=${hex('José')}`,
    `vazio=${hex('')}`
  ].join(';')

  assert.deepEqual(lerVariaveis(texto), {
    x: '10',
    y: null,
    nome: 'José',
    vazio: ''
  })
})

test('lê o JSON das sessões antigas', () => {
  assert.deepEqual(lerVariaveis('{"x":"1","y":null,"z":2}'), {
    x: '1',
    y: null,
    z: '2'
  })
})

test('ignora entradas inválidas e texto vazio', () => {
  assert.equal(lerVariaveis(''), null)
  assert.equal(lerVariaveis(null), null)
  assert.deepEqual(lerVariaveis('sem-separador;;=x;x='), { x: '' })
  assert.equal(lerVariaveis('{invalido'), null)
})

test('parser compartilhado da timeline concorda com o do main', () => {
  const texto = `x=${hex('10')};y=~;nome=${hex('José')}`
  assert.deepEqual(
    lerVariaveisCompartilhado(texto),
    lerVariaveis(texto)
  )
})
