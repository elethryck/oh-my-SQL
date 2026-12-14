import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatarSql } from '../src/shared/formatador-sql.ts'

test('preserva GROUP BY/ORDER BY/UNION ALL dentro de subconsultas', () => {
  const sql =
    'SELECT * FROM (SELECT id_prod, SUM(quant) AS q FROM itens WHERE id_compra IN (1, 2) GROUP BY id_prod ORDER BY id_prod) x ' +
    'UNION ALL SELECT * FROM (SELECT id_prod, 0 AS q FROM itens GROUP BY id_prod) y;'

  const formatado = formatarSql(sql)

  assert.match(formatado, /GROUP BY id_prod/)
  assert.doesNotMatch(formatado, /GROUP id_prod/)
  assert.match(formatado, /ORDER BY id_prod/)
  assert.doesNotMatch(formatado, /ORDER id_prod/)
  assert.match(formatado, /UNION ALL/)
})

test('não perde o BY na consulta de compra com subconsulta agregada', () => {
  const sql =
    "SELECT NULL AS id, nota.codigo, SUM(nota.quant) AS nf_quant, qt_pedido_compra(compra_itens.id_compra, compra_itens.id_prod, 114457, 0) AS ja_entregue " +
    'FROM produtos nota, (SELECT id_prod, id_compra, SUM(compra_itens.embalagem * compra_itens.quant) AS quant, unitario ' +
    'FROM compra_itens WHERE id_compra IN (1182, 1302) GROUP BY id_prod) compra_itens ' +
    'WHERE nota.codigo = compra_itens.id_prod GROUP BY compra_itens.id_prod;'

  const formatado = formatarSql(sql)
  const grupos = formatado.match(/GROUP BY/g) ?? []

  assert.equal(grupos.length, 2)
  assert.doesNotMatch(formatado, /GROUP(?!\s+BY)/)
})


test('não deixa espaço entre funções desconhecidas e parênteses', () => {
  const formatado = formatarSql(
    'SELECT minha_funcao (a, b), outra (c), COUNT(*) FROM t WHERE id IN (1, 2) AND nome VALUES (3);'
  )

  assert.match(formatado, /minha_funcao\(a, b\)/)
  assert.match(formatado, /outra\(c\)/)
  assert.match(formatado, /COUNT\(\*\)/)
  assert.match(formatado, /IN \(1, 2\)/)
  assert.match(formatado, /VALUES \(3\)/)

  const reservadas = formatarSql(
    'SELECT CURRENT_TIMESTAMP (6), LEFT (nome, 1), DATE (criado_em) FROM t;'
  )
  assert.match(reservadas, /CURRENT_TIMESTAMP\(6\)/)
  assert.match(reservadas, /LEFT\(nome, 1\)/)
  assert.match(reservadas, /DATE\(criado_em\)/)

  assert.match(formatarSql('SELECT DATABASE ();'), /DATABASE\(\)/)
})

test('CREATE TABLE quebra colunas uma por linha e cola parâmetros de tipo', () => {
  const ddl =
    "CREATE TABLE `cadmer`(`Codigo` INT (8) NOT NULL AUTO_INCREMENT, `DESCRICAO` VARCHAR (40) DEFAULT NULL, " +
    "`CUSTO` DOUBLE (10, 2) DEFAULT 0.00, `ULTSAIDA` DATE DEFAULT NULL, " +
    "`origem_mercadoria` INT (1) UNSIGNED DEFAULT 0 COMMENT '0-Nacional, 1-Estrangeira (importacao)', " +
    'PRIMARY KEY (`Codigo`), KEY `DESCRICAO`(`DESCRICAO`)) ENGINE = InnoDB AUTO_INCREMENT = 41608 DEFAULT CHARSET = latin1 COLLATE = latin1_swedish_ci;'

  const formatado = formatarSql(ddl)
  const linhas = formatado.split('\n')

  assert.equal(linhas[0], 'CREATE TABLE `cadmer` (')
  assert.match(formatado, /^  `Codigo` INT\(8\) NOT NULL AUTO_INCREMENT,$/m)
  assert.match(formatado, /^  `DESCRICAO` VARCHAR\(40\) DEFAULT NULL,$/m)
  assert.match(formatado, /^  `CUSTO` DOUBLE\(10,2\) DEFAULT 0\.00,$/m)
  assert.match(formatado, /^  `ULTSAIDA` DATE DEFAULT NULL,$/m)
  // String de COMMENT fica intacta (vírgula/espaço/parêntese internos).
  assert.match(
    formatado,
    /^  `origem_mercadoria` INT\(1\) UNSIGNED DEFAULT 0 COMMENT '0-Nacional, 1-Estrangeira \(importacao\)',$/m
  )
  assert.match(formatado, /^  PRIMARY KEY \(`Codigo`\),$/m)
  assert.match(formatado, /^  KEY `DESCRICAO`\(`DESCRICAO`\)$/m)
  assert.equal(
    linhas[linhas.length - 1],
    ') ENGINE = InnoDB AUTO_INCREMENT = 41608 DEFAULT CHARSET = latin1 COLLATE = latin1_swedish_ci;'
  )
})

test('CREATE TABLE TEMPORARY/IF NOT EXISTS e chave estrangeira', () => {
  const formatado = formatarSql(
    'CREATE TEMPORARY TABLE IF NOT EXISTS t2 (a INT(11) PRIMARY KEY, b DECIMAL(12, 4) NOT NULL DEFAULT 0.0000, FOREIGN KEY (b) REFERENCES t1 (id) ON DELETE CASCADE);'
  )

  assert.match(formatado, /^CREATE TEMPORARY TABLE IF NOT EXISTS t2 \($/m)
  assert.match(formatado, /^  a INT\(11\) PRIMARY KEY,$/m)
  assert.match(formatado, /^  b DECIMAL\(12,4\) NOT NULL DEFAULT 0\.0000,$/m)
  assert.match(formatado, /FOREIGN KEY \(b\) REFERENCES t1\(id\) ON DELETE CASCADE/)
  assert.match(formatado, /^\)\;$/m)
})

test('CREATE TABLE IF NOT EXISTS quebra igual', () => {
  const formatado = formatarSql(
    'CREATE TABLE IF NOT EXISTS x (a INT (1) PRIMARY KEY, b VARCHAR (9) DEFAULT NULL);'
  )

  assert.match(formatado, /^CREATE TABLE IF NOT EXISTS x \($/m)
  assert.match(formatado, /^  a INT\(1\) PRIMARY KEY,$/m)
  assert.match(formatado, /^  b VARCHAR\(9\) DEFAULT NULL$/m)
  assert.match(formatado, /^\)\;$/m)
})

test('CREATE TABLE sem lista de colunas não é quebrada à força', () => {
  const comoSelect = formatarSql(
    'CREATE TABLE t3 AS SELECT id, COUNT(*) AS q FROM t GROUP BY id;'
  )
  assert.match(comoSelect, /^CREATE TABLE t3 AS$/m)
  assert.match(comoSelect, /^SELECT id,$/m)

  assert.equal(
    formatarSql('CREATE TABLE solo (id INT PRIMARY KEY);'),
    'CREATE TABLE solo(id INT PRIMARY KEY);'
  )
})

test('maiúsculas ao digitar: ADD COLUMN e afins do ALTER', async () => {
  const { maiusculaPalavraSql } = await import('../src/shared/formatador-sql.ts')
  assert.equal(maiusculaPalavraSql('add'), 'ADD')
  assert.equal(maiusculaPalavraSql('column'), 'COLUMN')
  assert.equal(maiusculaPalavraSql('Add'), 'ADD')
  assert.equal(maiusculaPalavraSql('modify'), 'MODIFY')
  assert.equal(maiusculaPalavraSql('change'), 'CHANGE')
  assert.equal(maiusculaPalavraSql('rename'), 'RENAME')
  assert.equal(maiusculaPalavraSql('cascade'), 'CASCADE')
  assert.equal(maiusculaPalavraSql('signal'), 'SIGNAL')
  assert.equal(maiusculaPalavraSql('mediumtext'), 'MEDIUMTEXT')
})

test('identificadores comuns não são maiusculizados', async () => {
  const { maiusculaPalavraSql } = await import('../src/shared/formatador-sql.ts')
  assert.equal(maiusculaPalavraSql('produtos_appshop'), null)
  assert.equal(maiusculaPalavraSql('hashcode'), null)
  assert.equal(maiusculaPalavraSql('clientes'), null)
  assert.equal(maiusculaPalavraSql('customer'), null)
})

test('formatador maiuscula ADD COLUMN no ALTER TABLE', async () => {
  const { formatarSql } = await import('../src/shared/formatador-sql.ts')
  const saida = formatarSql(
    'alter table produtos_appshop add column hashcode varchar(32) default null;'
  )
  assert.match(saida, /ALTER TABLE produtos_appshop ADD COLUMN hashcode VARCHAR\(32\) DEFAULT NULL;/)
})

test('variáveis @@ e @ não são espaçadas pelo formatador', () => {
  assert.equal(
    formatarSql('SET @@sql_mode = "";').trim(),
    'SET @@sql_mode = "";'
  )
  assert.equal(formatarSql('SELECT @total := @total + 1;'), 'SELECT @total := @total + 1;')
  const definer = formatarSql(
    'CREATE DEFINER=`root`@`%` PROCEDURE p() BEGIN SELECT 1; END;'
  )
  assert.match(definer, /`root`@`%`/)
  assert.doesNotMatch(definer, /@ @/)
})

test('rotina: instruções do corpo ganham layout de cláusulas', () => {
  const sql = `CREATE PROCEDURE p()
BEGIN
    SET @@sql_mode = "";
    DELETE a.* FROM t1 a, t2 c WHERE a.id = c.id AND a.x <> c.x;
    INSERT INTO t1 (id, nome) SELECT id, nome FROM t2 WHERE id > 0 GROUP BY id, nome;
END;`
  const formatado = formatarSql(sql)
  const linhas = formatado.split('\n')
  assert.ok(linhas.length > 10, `esperava várias linhas, veio ${linhas.length}`)
  assert.match(formatado, /SET @@sql_mode = "";/)
  assert.match(formatado, /\n {6}FROM t1 a,/)
  assert.match(formatado, /\n {5}WHERE a\.id = c\.id/)
  assert.match(formatado, /\n {7}AND a\.x <> c\.x;/)
  assert.match(formatado, /\n {4}INSERT INTO t1 \(/)
  assert.match(formatado, /\n {6}id,/)
  assert.match(formatado, /\n {5}WHERE id > 0/)
  assert.match(formatado, /\n {5}GROUP BY ce\.id|GROUP BY id,/)
  // Formatar de novo não muda nada (segundo F12 era relatado como inútil).
  assert.equal(formatarSql(formatado), formatado)
})
