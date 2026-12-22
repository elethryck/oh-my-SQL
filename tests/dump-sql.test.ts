import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  dropIfExists,
  removerDefiner,
  removerQualificadorBanco
} from '../src/main/dump/sql.ts'

test('remove DEFINER e SQL SECURITY DEFINER das views e rotinas', () => {
  const view =
    'CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `v` AS select 1'
  assert.equal(
    removerDefiner(view),
    'CREATE ALGORITHM=UNDEFINED VIEW `v` AS select 1'
  )

  const rotina = 'CREATE DEFINER=`app`@`%` PROCEDURE `p`() BEGIN SELECT 1; END'
  assert.equal(removerDefiner(rotina), 'CREATE PROCEDURE `p`() BEGIN SELECT 1; END')

  const trigger =
    'CREATE DEFINER=`root`@`localhost` TRIGGER tr BEFORE INSERT ON t FOR EACH ROW SET NEW.v=1'
  assert.equal(
    removerDefiner(trigger),
    'CREATE TRIGGER tr BEFORE INSERT ON t FOR EACH ROW SET NEW.v=1'
  )
})

test('DEFINER com aspas, sem aspas ou CURRENT_USER', () => {
  assert.equal(
    removerDefiner("CREATE DEFINER='root'@'localhost' FUNCTION f() RETURNS int RETURN 1"),
    'CREATE FUNCTION f() RETURNS int RETURN 1'
  )
  assert.equal(
    removerDefiner('CREATE DEFINER=root@localhost FUNCTION f() RETURNS int RETURN 1'),
    'CREATE FUNCTION f() RETURNS int RETURN 1'
  )
  assert.equal(
    removerDefiner('CREATE DEFINER=CURRENT_USER VIEW v AS SELECT 1'),
    'CREATE VIEW v AS SELECT 1'
  )
})

test('não mexe no corpo da rotina ao remover DEFINER', () => {
  const proc =
    "CREATE DEFINER=`root`@`localhost` PROCEDURE p() BEGIN SELECT 'DEFINER=x@y SQL SECURITY DEFINER'; END"
  assert.equal(
    removerDefiner(proc),
    "CREATE PROCEDURE p() BEGIN SELECT 'DEFINER=x@y SQL SECURITY DEFINER'; END"
  )
})

test('remove o qualificador do próprio banco da definição', () => {
  assert.equal(
    removerQualificadorBanco(
      'CREATE ALGORITHM=UNDEFINED VIEW `dump_probe`.`v` AS select `dump_probe`.`t`.`id` from `dump_probe`.`t`',
      'dump_probe'
    ),
    'CREATE ALGORITHM=UNDEFINED VIEW `v` AS select `t`.`id` from `t`'
  )
  assert.equal(
    removerQualificadorBanco(
      'CREATE TRIGGER tr BEFORE INSERT ON dump_probe.t FOR EACH ROW SET NEW.v=1',
      'dump_probe'
    ),
    'CREATE TRIGGER tr BEFORE INSERT ON t FOR EACH ROW SET NEW.v=1'
  )
})

test('não toca strings, comentários nem outros bancos', () => {
  assert.equal(
    removerQualificadorBanco(
      "INSERT INTO dump_probe.t VALUES ('dump_probe.t'); -- dump_probe.t\nSELECT * FROM outro.t",
      'dump_probe'
    ),
    "INSERT INTO t VALUES ('dump_probe.t'); -- dump_probe.t\nSELECT * FROM outro.t"
  )
})

test('DROP sem banco não qualifica o objeto', () => {
  assert.equal(dropIfExists('tabela', null, 't'), 'DROP TABLE IF EXISTS `t`;\n')
  assert.equal(
    dropIfExists('view', 'origem', 'v'),
    'DROP VIEW IF EXISTS `origem`.`v`;\n'
  )
})
