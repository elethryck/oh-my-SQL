import assert from 'node:assert/strict'
import test from 'node:test'
import {
  lerInsertTrigger,
  valorDefaultColuna
} from '../src/shared/trigger-insert.ts'
import type { ColunaTabelaTrigger } from '../src/shared/instrumentador-procedure.ts'

function ok(sql: string) {
  const resultado = lerInsertTrigger(sql)
  assert.ok(resultado.ok, resultado.ok ? '' : resultado.erro)
  return resultado
}

function falha(sql: string) {
  const resultado = lerInsertTrigger(sql)
  assert.equal(resultado.ok, false)
  return resultado
}

test('lê INSERT com lista de colunas e literais', () => {
  const dados = ok(
    "INSERT INTO produto (preco, nome) VALUES (150.00, 'Teclado');"
  )
  assert.equal(dados.tabela, 'produto')
  assert.equal(dados.tabelaBanco, null)
  assert.deepEqual(dados.colunas, ['preco', 'nome'])
  assert.deepEqual(dados.valores, { preco: '150.00', nome: 'Teclado' })
  assert.deepEqual(dados.ignorados, [])
})

test('lê tabela/colunas com backtick e número negativo', () => {
  const dados = ok(
    'INSERT INTO `db`.`produto` (`preco`) VALUES (-10.5);'
  )
  assert.equal(dados.tabelaBanco, 'db')
  assert.equal(dados.tabela, 'produto')
  assert.deepEqual(dados.valores, { preco: '-10.5' })
})

test('lê INSERT ... SET', () => {
  const dados = ok("INSERT INTO produto SET preco = 150, nome = 'Teclado';")
  assert.deepEqual(dados.valores, { preco: '150', nome: 'Teclado' })
})

test('lê NULL, TRUE e FALSE', () => {
  const dados = ok(
    'INSERT INTO produto (a, b, c) VALUES (NULL, TRUE, FALSE);'
  )
  assert.deepEqual(dados.valores, { a: '', b: '1', c: '0' })
})

test('desfaz aspas duplicadas e escapes de string', () => {
  const dados = ok(
    "INSERT INTO produto (a, b) VALUES ('O''Reilly', 'a\\'b');"
  )
  assert.deepEqual(dados.valores, { a: "O'Reilly", b: "a'b" })
})

test('ignora expressões e DEFAULT', () => {
  const dados = ok(
    'INSERT INTO produto (a, b, c) VALUES (NOW(), 1 + 1, DEFAULT);'
  )
  assert.deepEqual(dados.valores, {})
  assert.deepEqual(dados.ignorados, ['a', 'b', 'c'])
})

test('ignora ON DUPLICATE KEY UPDATE e RETURNING', () => {
  assert.deepEqual(
    ok('INSERT INTO produto (a) VALUES (1) ON DUPLICATE KEY UPDATE a = 2;')
      .valores,
    { a: '1' }
  )
  assert.deepEqual(
    ok('INSERT INTO produto (a) VALUES (1) RETURNING a;').valores,
    { a: '1' }
  )
})

test('aceita comentários e modificadores', () => {
  const dados = ok(
    "/* teste */ INSERT IGNORE INTO produto (a) VALUES (1); -- fim"
  )
  assert.deepEqual(dados.valores, { a: '1' })
})

test('recusa múltiplas linhas', () => {
  assert.match(falha('INSERT INTO produto (a) VALUES (1), (2);').erro, /uma linha/)
})

test('recusa contagem de valores diferente das colunas', () => {
  assert.match(
    falha('INSERT INTO produto (a, b) VALUES (1);').erro,
    /quantidade de valores/
  )
  assert.match(
    falha('INSERT INTO produto (a) VALUES (1, 2);').erro,
    /quantidade de valores/
  )
})

test('exige lista de colunas ou SET', () => {
  assert.match(falha('INSERT INTO produto VALUES (1);').erro, /lista de colunas/)
})

test('recusa REPLACE e texto que não é INSERT', () => {
  assert.match(falha("REPLACE INTO produto (a) VALUES (1);").erro, /REPLACE/)
  assert.match(falha('UPDATE produto SET a = 1;').erro, /INSERT/)
})


function coluna(
  dados: Partial<ColunaTabelaTrigger> = {}
): ColunaTabelaTrigger {
  return {
    nome: 'x',
    tipo: 'varchar(10)',
    padrao: null,
    nulo: true,
    extra: '',
    dataType: 'varchar',
    ...dados
  }
}

test('defaults de coluna: strings, números e NULL', () => {
  assert.deepEqual(valorDefaultColuna(coluna({ padrao: "'sem nome'" })), {
    aplicado: true,
    valor: 'sem nome'
  })
  assert.deepEqual(
    valorDefaultColuna(coluna({ padrao: '1.50', dataType: 'decimal' })),
    { aplicado: true, valor: '1.50' }
  )
  assert.deepEqual(valorDefaultColuna(coluna({ padrao: 'NULL' })), {
    aplicado: true,
    valor: ''
  })
  assert.deepEqual(valorDefaultColuna(coluna({ padrao: null, nulo: true })), {
    aplicado: true,
    valor: ''
  })
  assert.deepEqual(valorDefaultColuna(coluna({ padrao: null, nulo: false })), {
    aplicado: false,
    valor: ''
  })
})

test('defaults de coluna: auto_increment e generated', () => {
  assert.deepEqual(
    valorDefaultColuna(
      coluna({ extra: 'auto_increment', dataType: 'int', nulo: false })
    ),
    { aplicado: true, valor: '0' }
  )
  assert.deepEqual(
    valorDefaultColuna(coluna({ extra: 'STORED GENERATED' })),
    { aplicado: false, valor: '' }
  )
})

test('defaults de coluna: data/hora atual', () => {
  const dataHora = valorDefaultColuna(
    coluna({ padrao: 'current_timestamp()', dataType: 'datetime' })
  )
  assert.equal(dataHora.aplicado, true)
  assert.match(dataHora.valor, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)

  const data = valorDefaultColuna(
    coluna({ padrao: 'curdate()', dataType: 'date' })
  )
  assert.equal(data.aplicado, true)
  assert.match(data.valor, /^\d{4}-\d{2}-\d{2}$/)

  const hora = valorDefaultColuna(
    coluna({ padrao: 'curtime()', dataType: 'time' })
  )
  assert.equal(hora.aplicado, true)
  assert.match(hora.valor, /^\d{2}:\d{2}:\d{2}$/)
})

test('defaults de coluna: texto sem aspas e DEFAULT_GENERATED', () => {
  assert.deepEqual(
    valorDefaultColuna(coluna({ padrao: 'sem nome', dataType: 'varchar' })),
    { aplicado: true, valor: 'sem nome' }
  )
  assert.deepEqual(
    valorDefaultColuna(
      coluna({
        padrao: 'uuid()',
        dataType: 'varchar',
        extra: 'DEFAULT_GENERATED'
      })
    ),
    { aplicado: false, valor: '' }
  )
})

test('defaults de coluna: bit e expressões', () => {
  assert.deepEqual(
    valorDefaultColuna(coluna({ padrao: "b'101'", dataType: 'bit' })),
    { aplicado: true, valor: '5' }
  )
  assert.deepEqual(
    valorDefaultColuna(
      coluna({ padrao: 'uuid()', extra: 'DEFAULT_GENERATED' })
    ),
    { aplicado: false, valor: '' }
  )
  assert.equal(
    valorDefaultColuna(
      coluna({
        extra: 'DEFAULT_GENERATED',
        padrao: 'current_timestamp()',
        dataType: 'timestamp'
      })
    ).aplicado,
    true
  )
})
