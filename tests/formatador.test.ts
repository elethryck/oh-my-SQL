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
