import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dividirExpressoes } from '../src/shared/sql.ts'

const textos = (sql: string): string[] =>
  dividirExpressoes(sql).map((item) => item.texto)

test('separa por linha e por ponto e vírgula', () => {
  assert.deepEqual(textos('v\nv + 1\nv * 2'), ['v', 'v + 1', 'v * 2'])
  assert.deepEqual(textos('v; v + 1; v * 2'), ['v', 'v + 1', 'v * 2'])
})

test('não separa dentro de strings, parênteses ou comentários de bloco', () => {
  assert.deepEqual(textos("CONCAT('a;b', 'c\\nd')"), ["CONCAT('a;b', 'c\\nd')"])
  assert.deepEqual(textos('CONCAT(\n  v,\n  v + 1\n)'), ['CONCAT(\n  v,\n  v + 1\n)'])
  assert.deepEqual(textos('v /* a;b */ + 1'), ['v /* a;b */ + 1'])
})

test('ignora linhas vazias e só de comentário', () => {
  assert.deepEqual(textos('-- nada\n\nv\n# outro\nv + 1'), ['v', 'v + 1'])
})

test('remove comentário de linha no fim da expressão', () => {
  assert.deepEqual(textos('v + 1 -- soma\nv * 2'), ['v + 1', 'v * 2'])
})
