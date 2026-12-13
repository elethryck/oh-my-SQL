import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adicionarPaginacao, paginavel } from '../src/shared/sql.ts'

test('adiciona LIMIT/OFFSET em SELECT simples', () => {
  assert.equal(
    adicionarPaginacao('SELECT * FROM t', 50, 100),
    'SELECT * FROM t LIMIT 50 OFFSET 100'
  )
  assert.equal(
    adicionarPaginacao('select 1;', 10, 0),
    'select 1 LIMIT 10 OFFSET 0;'
  )
})

test('respeita comentários e o fim da instrução', () => {
  assert.equal(
    adicionarPaginacao('SELECT * FROM t -- nota\n', 20, 40),
    'SELECT * FROM t LIMIT 20 OFFSET 40 -- nota\n'
  )
})

test('recusa instruções que não são SELECT simples', () => {
  assert.equal(adicionarPaginacao('SELECT * FROM a; SELECT * FROM b', 10, 0), null)
  assert.equal(adicionarPaginacao('SELECT * INTO copia FROM t', 10, 0), null)
  assert.equal(adicionarPaginacao('SELECT * FROM t FOR UPDATE', 10, 0), null)
  assert.equal(adicionarPaginacao('SELECT * FROM t LIMIT 5', 10, 0), null)
  assert.equal(adicionarPaginacao('SHOW TABLES', 10, 0), null)
  assert.equal(adicionarPaginacao('DELETE FROM t', 10, 0), null)
})

test('paginavel espelha a decisão', () => {
  assert.equal(paginavel('SELECT * FROM t'), true)
  assert.equal(paginavel('SELECT * FROM t LIMIT 5'), false)
  assert.equal(paginavel('SELECT 1; SELECT 2'), false)
})
