import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scriptSomenteLeitura } from '../src/shared/sql.ts'

test('reconhece vários SELECTs como somente leitura', () => {
  assert.equal(
    scriptSomenteLeitura('SELECT 1 AS a;\nSELECT 2 AS b;\nSELECT 3 AS c;'),
    true
  )
})

test('aceita SHOW, DESCRIBE, EXPLAIN, WITH e TABLE', () => {
  assert.equal(scriptSomenteLeitura('SHOW TABLES; DESCRIBE t;'), true)
  assert.equal(scriptSomenteLeitura('EXPLAIN SELECT 1; TABLE t;'), true)
  assert.equal(scriptSomenteLeitura('WITH x AS (SELECT 1) SELECT * FROM x;'), true)
})

test('recusa scripts com DML, DDL, CALL, USE ou INTO', () => {
  assert.equal(scriptSomenteLeitura('SELECT 1; UPDATE t SET x = 1;'), false)
  assert.equal(scriptSomenteLeitura('CREATE TABLE t (id INT); SELECT 1;'), false)
  assert.equal(scriptSomenteLeitura('CALL p(); SELECT 1;'), false)
  assert.equal(scriptSomenteLeitura('USE outro; SELECT 1;'), false)
  assert.equal(
    scriptSomenteLeitura("SELECT 1 INTO OUTFILE '/tmp/x'; SELECT 2;"),
    false
  )
})

test('ignora comentários e strings ao classificar', () => {
  assert.equal(
    scriptSomenteLeitura("-- UPDATE t SET x=1\nSELECT 'UPDATE' AS texto;"),
    true
  )
})
