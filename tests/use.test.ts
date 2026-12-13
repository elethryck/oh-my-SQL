import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bancoDoUse } from '../src/shared/sql.ts'

test('reconhece USE como primeira instrução', () => {
  assert.equal(bancoDoUse('USE backoffice181'), 'backoffice181')
  assert.equal(bancoDoUse('use cortex;'), 'cortex')
  assert.equal(bancoDoUse('  USE `backoffice181`  '), 'backoffice181')
  assert.equal(bancoDoUse('USE `base``x`;'), 'base`x')
  assert.equal(bancoDoUse('USE cortex; SELECT 1'), 'cortex')
})

test('ignora comentários iniciais', () => {
  assert.equal(bancoDoUse('-- troca de banco\nUSE cortex'), 'cortex')
  assert.equal(bancoDoUse('/* nota */\nUSE cortex;'), 'cortex')
  assert.equal(bancoDoUse('# nota\nUSE cortex'), 'cortex')
})

test('não confunde outros comandos com USE', () => {
  assert.equal(bancoDoUse('SELECT "use x"'), null)
  assert.equal(bancoDoUse('SHOW DATABASES'), null)
  assert.equal(bancoDoUse('SELECT 1; USE cortex'), null)
  assert.equal(bancoDoUse('-- USE cortex'), null)
  assert.equal(bancoDoUse('USE'), null)
  assert.equal(bancoDoUse(''), null)
  assert.equal(bancoDoUse('CREATE TABLE use (id INT)'), null)
})
