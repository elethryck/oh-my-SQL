import assert from 'node:assert/strict'
import test from 'node:test'
import {
  comandoExclusao,
  schemaDoSistema
} from '../src/shared/exclusao-arvore.ts'

test('gera DROP por tipo de objeto', () => {
  const casos = [
    ['tabela', 'DROP TABLE'],
    ['view', 'DROP VIEW'],
    ['procedimento', 'DROP PROCEDURE'],
    ['funcao', 'DROP FUNCTION'],
    ['trigger', 'DROP TRIGGER'],
    ['evento', 'DROP EVENT']
  ] as const

  for (const [tipo, comando] of casos) {
    assert.equal(
      comandoExclusao({ tipo, banco: 'cortex', nome: 'objeto' }),
      `${comando} \`cortex\`.\`objeto\`;`
    )
  }
})

test('gera DROP DATABASE', () => {
  assert.equal(
    comandoExclusao({ tipo: 'banco', banco: 'cortex', nome: 'cortex' }),
    'DROP DATABASE `cortex`;'
  )
  assert.equal(
    comandoExclusao({ tipo: 'banco', banco: 'db`x', nome: 'db`x' }),
    'DROP DATABASE `db``x`;'
  )
})

test('gera DROP INDEX e DROP PRIMARY KEY', () => {
  assert.equal(
    comandoExclusao({
      tipo: 'indice',
      banco: 'cortex',
      tabela: 'clientes',
      nome: 'idx_nome',
      primario: false
    }),
    'ALTER TABLE `cortex`.`clientes` DROP INDEX `idx_nome`;'
  )

  assert.equal(
    comandoExclusao({
      tipo: 'indice',
      banco: 'cortex',
      tabela: 'clientes',
      nome: 'PRIMARY',
      primario: true
    }),
    'ALTER TABLE `cortex`.`clientes` DROP PRIMARY KEY;'
  )
})

test('escapa crases nos identificadores', () => {
  assert.equal(
    comandoExclusao({ tipo: 'tabela', banco: 'db', nome: 'a`b' }),
    'DROP TABLE `db`.`a``b`;'
  )
})

test('identifica schemas de sistema', () => {
  for (const banco of ['mysql', 'sys', 'information_schema', 'performance_schema', 'MySQL']) {
    assert.equal(schemaDoSistema(banco), true)
  }
  assert.equal(schemaDoSistema('cortex'), false)
})
