import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  comandosRestauracao,
  identificadorDdl
} from '../src/shared/restauracao-script.ts'

test('restaura o objeto no schema do DROP, não no banco atual', () => {
  const comandos = comandosRestauracao(
    { tipo: 'procedimento', banco: 'ohmy_edit_b', nome: 'proc_teste' },
    "CREATE DEFINER=`root`@`localhost` PROCEDURE `proc_teste`() SELECT 'B'"
  )

  assert.deepEqual(comandos, [
    'DROP PROCEDURE IF EXISTS `ohmy_edit_b`.`proc_teste`',
    'USE `ohmy_edit_b`',
    "CREATE DEFINER=`root`@`localhost` PROCEDURE `proc_teste`() SELECT 'B';"
  ])
})

test('sem definição apenas remove o objeto do alvo', () => {
  assert.deepEqual(
    comandosRestauracao({ tipo: 'view', banco: 'b', nome: 'v' }),
    ['DROP VIEW IF EXISTS `b`.`v`']
  )
})

test('escapa crases nos identificadores', () => {
  assert.equal(identificadorDdl('db`x', 'nome'), '`db``x`.`nome`')
})
