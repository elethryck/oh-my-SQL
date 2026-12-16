import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  montarTipo,
  separarInfoColuna,
  separarTipo,
  tiposDisponiveis,
  validarTipo
} from '../src/shared/designer-tipo.ts'

test('separa tipo base, parâmetro e modificador', () => {
  assert.deepEqual(separarTipo('varchar(120)'), {
    base: 'varchar',
    parametro: '120',
    modificador: ''
  })
  assert.deepEqual(separarTipo('decimal(10,2)'), {
    base: 'decimal',
    parametro: '10,2',
    modificador: ''
  })
  assert.deepEqual(separarTipo('int(10) unsigned'), {
    base: 'int',
    parametro: '10',
    modificador: 'unsigned'
  })
  assert.deepEqual(separarTipo('bigint unsigned'), {
    base: 'bigint',
    parametro: '',
    modificador: 'unsigned'
  })
  assert.deepEqual(separarTipo('text'), {
    base: 'text',
    parametro: '',
    modificador: ''
  })
})

test('monta de volta o tipo', () => {
  assert.equal(montarTipo('varchar', '120'), 'varchar(120)')
  assert.equal(montarTipo('decimal', '10,2'), 'decimal(10,2)')
  assert.equal(montarTipo('int', '', 'unsigned'), 'int unsigned')
  assert.equal(montarTipo('', '10'), '')
})

test('valida tamanho e precisão', () => {
  assert.equal(validarTipo('varchar', '120'), null)
  assert.match(validarTipo('varchar', '') ?? '', /tamanho inteiro/)
  assert.match(validarTipo('varchar', 'abc') ?? '', /tamanho inteiro/)
  assert.equal(validarTipo('decimal', '10,2'), null)
  assert.equal(validarTipo('decimal', '10'), null)
  assert.match(validarTipo('decimal', '10,2,3') ?? '', /10 ou 10,2/)
  assert.match(validarTipo('decimal', '2,10') ?? '', /escala/)
  assert.equal(validarTipo('date', ''), null)
  assert.match(validarTipo('date', '10') ?? '', /não aceita parâmetro/)
})

test('valida enum/set e tipo desconhecido', () => {
  assert.equal(validarTipo('enum', "'a','b'"), null)
  assert.match(validarTipo('enum', 'a,b') ?? '', /entre aspas/)
  assert.match(validarTipo('qualquer', '') ?? '', /não suportado/)
})

test('json só aparece quando o servidor suporta', () => {
  assert.ok(tiposDisponiveis('5.5.62').includes('json') === false)
  assert.ok(tiposDisponiveis('5.7.44').includes('json'))
  assert.ok(tiposDisponiveis('8.0.36').includes('json'))
  assert.ok(tiposDisponiveis('10.1.48-MariaDB').includes('json') === false)
  assert.ok(tiposDisponiveis('10.11.8-MariaDB').includes('json'))
  assert.ok(tiposDisponiveis(null).includes('json'))
})

test('usa information_schema.COLUMNS como fonte estruturada', () => {
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'varchar',
      columnType: 'varchar(80)',
      tamanho: 80
    }),
    { base: 'varchar', parametro: '80', modificador: '' }
  )
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'decimal',
      columnType: 'decimal(12,2)',
      precisao: 12,
      escala: 2
    }),
    { base: 'decimal', parametro: '12,2', modificador: '' }
  )
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'int',
      columnType: 'int(11) unsigned',
      precisao: 10
    }),
    { base: 'int', parametro: '', modificador: 'unsigned' }
  )
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'enum',
      columnType: "enum('a','b')"
    }),
    { base: 'enum', parametro: "'a','b'", modificador: '' }
  )
  assert.deepEqual(
    separarInfoColuna({ dataType: 'date', columnType: 'date' }),
    { base: 'date', parametro: '', modificador: '' }
  )
  // Largura de exibição legada de INT (MySQL ≤5.7/MariaDB) não bloqueia.
  assert.equal(validarTipo('int', '11'), null)
  assert.equal(validarTipo('bigint', '20'), null)
  assert.equal(validarTipo('int', 'abc'), 'int só aceita largura de exibição numérica (ex.: 11).')

  // Precisão E escala em FLOAT/DOUBLE (o campo de precisão perdia a escala).
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'double',
      columnType: 'double(12,2)',
      precisao: 12,
      escala: 2
    }),
    { base: 'double', parametro: '12,2', modificador: '' }
  )
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'float',
      columnType: 'float(8,3)',
      precisao: 8,
      escala: 3
    }),
    { base: 'float', parametro: '8,3', modificador: '' }
  )
  assert.deepEqual(
    separarInfoColuna({
      dataType: 'double',
      columnType: 'double',
      precisao: 22,
      escala: null
    }),
    { base: 'double', parametro: '22', modificador: '' }
  )
})

import { montarParametroEnum, separarValoresEnum } from '../src/shared/designer-tipo.ts'

test('valores de enum: separa, desescapa e recompõe', () => {
  assert.deepEqual(separarValoresEnum("'a','b','c'"), ['a', 'b', 'c'])
  assert.deepEqual(separarValoresEnum(" 'a' , 'b, com virgula' "), ['a', 'b, com virgula'])
  assert.deepEqual(separarValoresEnum("'d''agua','c\\\\d'"), ["d'agua", 'c\\d'])
  assert.deepEqual(separarValoresEnum(''), [])
  assert.equal(montarParametroEnum(['a', 'b']), "'a','b'")
  assert.equal(
    montarParametroEnum(["d'agua", 'c\\d']),
    "'d''agua','c\\\\d'"
  )
  assert.deepEqual(
    separarValoresEnum(montarParametroEnum(["d'agua", 'x,y', ''])),
    ["d'agua", 'x,y', '']
  )
})

test('enum aceita um único valor e datetime aceita segundos fracionários', () => {
  assert.equal(validarTipo('enum', "'a'"), null)
  assert.equal(validarTipo('set', "'a','b'"), null)
  assert.notEqual(validarTipo('enum', ''), null)
  assert.equal(validarTipo('datetime', '6'), null)
  assert.equal(validarTipo('time', ''), null)
  assert.notEqual(validarTipo('datetime', '7'), null)
  assert.notEqual(validarTipo('date', '3'), null)
  assert.equal(validarTipo('bit', '64'), null)
  assert.notEqual(validarTipo('bit', '65'), null)
  assert.deepEqual(
    separarInfoColuna({ dataType: 'datetime', columnType: 'datetime(6)' }),
    { base: 'datetime', parametro: '6', modificador: '' }
  )
  assert.deepEqual(
    separarInfoColuna({ dataType: 'datetime', columnType: 'datetime' }),
    { base: 'datetime', parametro: '', modificador: '' }
  )
})
