import assert from 'node:assert/strict'
import test from 'node:test'
import {
  analisarTrigger,
  triggerComoProcedimento
} from '../src/shared/instrumentador-procedure.ts'

test('analisa trigger UPDATE e extrai NEW/OLD', () => {
  const ddl = `CREATE TRIGGER \`db\`.\`trg\`
AFTER UPDATE ON \`db\`.\`t\`
FOR EACH ROW
BEGIN
  IF NEW.a <> OLD.a THEN
    SET NEW.b = CONCAT(OLD.b, NEW.a);
  END IF;
  SET NEW.c = 'NEW.a';
  -- NEW.d
END`

  const analise = analisarTrigger(ddl)
  assert.equal(analise.evento, 'UPDATE')
  assert.equal(analise.tabelaBanco, 'db')
  assert.equal(analise.tabela, 't')
  assert.deepEqual(analise.colunas, [
    { origem: 'NEW', coluna: 'a' },
    { origem: 'OLD', coluna: 'a' },
    { origem: 'NEW', coluna: 'b' },
    { origem: 'OLD', coluna: 'b' },
    { origem: 'NEW', coluna: 'c' }
  ])
})

test('converte trigger em procedure com parâmetros NEW/OLD', () => {
  const ddl = `CREATE TRIGGER trg
BEFORE INSERT ON t
FOR EACH ROW
BEGIN
  SET NEW.total = NEW.qtd * NEW.preco;
  IF NEW.total > 100 THEN
    SET NEW.status = 'ALTO';
  END IF;
END`

  const convertida = triggerComoProcedimento(ddl, 'db', '__ohmy_dbg_trg', {
    qtd: 'int(11)',
    preco: 'decimal(10,2)',
    total: 'decimal(10,2)',
    status: 'varchar(20)'
  })

  assert.equal(convertida.evento, 'INSERT')
  assert.equal(convertida.tabela, 't')
  assert.deepEqual(
    convertida.parametros.map(
      (parametro) =>
        `${parametro.origem}.${parametro.coluna}:${parametro.nome}:${parametro.tipo}`
    ),
    [
      'NEW.total:__od_n_1:decimal(10,2)',
      'NEW.qtd:__od_n_2:int(11)',
      'NEW.preco:__od_n_3:decimal(10,2)',
      'NEW.status:__od_n_4:varchar(20)'
    ]
  )
  assert.match(convertida.ddl, /CREATE PROCEDURE `db`\.`__ohmy_dbg_trg`\(/)
  assert.match(convertida.ddl, /IN `__od_n_1` decimal\(10,2\)/)
  assert.match(
    convertida.ddl,
    /SET `__od_n_1` = `__od_n_2` \* `__od_n_3`;/
  )
  assert.match(convertida.ddl, /IF `__od_n_1` > 100 THEN/)
  assert.match(convertida.ddl, /SET `__od_n_4` = 'ALTO';/)
  // A linha do SET continua na mesma linha do trigger original.
  assert.equal(
    convertida.ddl.split('\n')[4].trim(),
    'SET `__od_n_1` = `__od_n_2` * `__od_n_3`;'
  )
})

test('converte trigger DELETE usando OLD', () => {
  const ddl =
    'CREATE TRIGGER trg AFTER DELETE ON t FOR EACH ROW BEGIN INSERT INTO log VALUES (OLD.id); END'

  const convertida = triggerComoProcedimento(ddl, 'db', 'p', { id: 'int' })
  assert.equal(convertida.evento, 'DELETE')
  assert.equal(convertida.parametros[0].origem, 'OLD')
  assert.match(convertida.ddl, /INSERT INTO log VALUES \(`__od_o_1`\)/)
})

test('exige BEGIN...END no trigger', () => {
  assert.throws(
    () =>
      analisarTrigger(
        'CREATE TRIGGER trg BEFORE INSERT ON t FOR EACH ROW SET NEW.a = 1'
      ),
    /BEGIN\.\.\.END/
  )
})
