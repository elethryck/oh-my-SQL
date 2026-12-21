import test from 'node:test'
import assert from 'node:assert/strict'
import { DivisorSql } from '../src/main/importar/divisor.ts'

function comandos(sql: string): string[] {
  const divisor = new DivisorSql()
  const lista = divisor.adicionar(sql)
  const resto = divisor.finalizar()
  if (resto) lista.push({ tipo: 'sql', valor: resto })
  return lista
    .filter((comando) => comando.tipo === 'sql')
    .map((comando) => comando.valor)
}

test('mistura DELIMITER $$ com rotina sem DELIMITER e mantém BEGIN...END inteiro', () => {
  const sql = `/* cabeçalho */
DELIMITER $$

DROP TRIGGER IF EXISTS t1$$
CREATE TRIGGER t1 BEFORE INSERT ON x FOR EACH ROW
BEGIN
  IF NEW.a > 0 THEN
    SET NEW.b = 1;
  END IF;
END$$
DELIMITER ;
/* Edit: db.p */
DROP PROCEDURE IF EXISTS p;
CREATE PROCEDURE p()
BEGIN
  DECLARE v INT DEFAULT 0;
  SET v = 1;
  UPDATE x SET y = v;
END;
DELIMITER $$
DROP TRIGGER IF EXISTS t2$$
CREATE TRIGGER t2 BEFORE DELETE ON x FOR EACH ROW
BEGIN
  SET @x = 1;
END$$
DELIMITER ;
`
  const lista = comandos(sql)
  assert.equal(lista.length, 6)
  assert.match(lista[0], /^DROP TRIGGER IF EXISTS t1$/)
  assert.match(lista[1], /^CREATE TRIGGER t1/)
  assert.match(lista[1], /END IF;[\s\S]*END$/)
  assert.match(lista[2], /DROP PROCEDURE IF EXISTS p$/)
  assert.match(lista[3], /^CREATE PROCEDURE p\(\)/)
  assert.match(lista[3], /UPDATE x SET y = v;[\s\S]*END$/)
  assert.match(lista[4], /DROP TRIGGER IF EXISTS t2$/)
  assert.match(lista[5], /^CREATE TRIGGER t2/)
  assert.ok(lista.every((item) => !/^\s*DELIMITER\b/i.test(item)))
})

test('leitura incremental produz os mesmos comandos do arquivo inteiro', () => {
  const sql = `-- inicio
DELIMITER $$
CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW
BEGIN
  SET NEW.a = 1;
END$$
DELIMITER ;
CREATE PROCEDURE p()
BEGIN
  IF 1 THEN
    SET @a = 'END;';
  END IF;
END;
SELECT 1;
`
  const inteiro = comandos(sql)
  assert.equal(inteiro.length, 3)
  const divisor = new DivisorSql()
  const pedacos: string[] = []
  for (let i = 0; i < sql.length; i += 7) {
    const parte = divisor.adicionar(sql.slice(i, i + 7))
    pedacos.push(
      ...parte
        .filter((comando) => comando.tipo === 'sql')
        .map((comando) => comando.valor)
    )
  }
  const resto = divisor.finalizar()
  if (resto) pedacos.push(resto)
  assert.deepEqual(pedacos, inteiro)
})

test('preserva comentário executável /*! */ e ignora marcações dentro de string', () => {
  const lista = comandos(
    "/*!40101 SET NAMES utf8 */;\nINSERT INTO t VALUES ('DELIMITER $$; END;');\nSELECT 2;"
  )
  assert.equal(lista.length, 3)
  assert.match(lista[0], /^\/\*!40101 SET NAMES utf8 \*\/$/)
  assert.match(lista[1], /^INSERT INTO t VALUES/)
  assert.equal(lista[2], 'SELECT 2')
})
