import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ehDefinicao } from '../src/shared/sql.ts'

test('reconhece SHOW CREATE como definição', () => {
  assert.equal(ehDefinicao('SHOW CREATE VIEW `e2e_debug`.`v_teste`;'), true)
  assert.equal(ehDefinicao('  show create procedure `p`'), true)
  assert.equal(ehDefinicao('SHOW FULL CREATE TABLE t'), true)
})

test('não confunde resultado comum com definição', () => {
  assert.equal(ehDefinicao('SELECT * FROM t'), false)
  assert.equal(ehDefinicao('SHOW TABLES'), false)
  assert.equal(ehDefinicao('SHOW CREATE TABLE t; SELECT 1'), false)
  assert.equal(ehDefinicao(''), false)
})
