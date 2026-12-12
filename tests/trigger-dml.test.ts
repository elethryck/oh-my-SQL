import assert from 'node:assert/strict'
import test from 'node:test'
import { lerDmlTrigger } from '../src/shared/trigger-insert.ts'

function ok(sql: string) {
  const resultado = lerDmlTrigger(sql)
  assert.ok(resultado.ok, resultado.ok ? '' : resultado.erro)
  return resultado
}

function falha(sql: string) {
  const resultado = lerDmlTrigger(sql)
  assert.equal(resultado.ok, false)
  return resultado
}

test('lê UPDATE com SET e WHERE', () => {
  const dados = ok(
    "UPDATE produto SET preco = preco * 1.1, nome = 'x' WHERE id = 1;"
  )
  if (dados.tipo !== 'update') throw new Error('tipo inesperado')
  assert.equal(dados.tabela, 'produto')
  assert.deepEqual(dados.sets, [
    { coluna: 'preco', expressao: 'preco * 1.1' },
    { coluna: 'nome', expressao: "'x'" }
  ])
  assert.equal(dados.where, 'id = 1')
})

test('UPDATE sem WHERE, DEFAULT e ORDER/LIMIT', () => {
  const sem = ok('UPDATE t SET a = 1')
  if (sem.tipo !== 'update') throw new Error('tipo inesperado')
  assert.equal(sem.where, null)

  const com = ok(
    'UPDATE t SET a = DEFAULT WHERE id = 2 ORDER BY id LIMIT 1'
  )
  if (com.tipo !== 'update') throw new Error('tipo inesperado')
  assert.equal(com.sets[0].expressao, 'DEFAULT')
  assert.equal(com.where, 'id = 2')
})

test('lê DELETE FROM com e sem WHERE', () => {
  const com = ok('DELETE FROM produto WHERE id = 3;')
  if (com.tipo !== 'delete') throw new Error('tipo inesperado')
  assert.equal(com.tabela, 'produto')
  assert.equal(com.where, 'id = 3')

  const sem = ok('DELETE FROM produto')
  if (sem.tipo !== 'delete') throw new Error('tipo inesperado')
  assert.equal(sem.where, null)
})

test('lerDmlTrigger também reconhece INSERT', () => {
  const dados = ok('INSERT INTO produto (a) VALUES (1)')
  if (dados.tipo !== 'insert') throw new Error('tipo inesperado')
  assert.deepEqual(dados.valores, { a: '1' })
})

test('preserva strings e subqueries no SET/WHERE', () => {
  const dados = ok(
    "UPDATE t SET a = (SELECT MAX(x) FROM u WHERE y = 2), b = 'a;b' WHERE id = 1 AND nome = 'x;y'"
  )
  if (dados.tipo !== 'update') throw new Error('tipo inesperado')
  assert.equal(dados.sets[0].expressao, '(SELECT MAX(x) FROM u WHERE y = 2)')
  assert.equal(dados.sets[1].expressao, "'a;b'")
  assert.equal(dados.where, "id = 1 AND nome = 'x;y'")
})

test('recusa comando desconhecido', () => {
  assert.match(falha('SELECT 1').erro, /INSERT, UPDATE ou DELETE/)
})
