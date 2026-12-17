import test from 'node:test'
import assert from 'node:assert/strict'
import {
  alternarOpcaoSet,
  analisarTipoOpcoes,
  valorSetParaLista
} from '../src/shared/opcoes-enum.ts'

test('extrai opções de ENUM/SET do COLUMN_TYPE', () => {
  assert.deepEqual(analisarTipoOpcoes("enum('ativo','inativo')"), {
    tipo: 'enum',
    opcoes: ['ativo', 'inativo']
  })
  assert.deepEqual(analisarTipoOpcoes("SET('x','y','z')"), {
    tipo: 'set',
    opcoes: ['x', 'y', 'z']
  })
  assert.equal(analisarTipoOpcoes('varchar(20)'), null)
  assert.equal(analisarTipoOpcoes('int(11)'), null)
  assert.equal(analisarTipoOpcoes(''), null)
  assert.equal(analisarTipoOpcoes("enum('a','b'"), null)
})

test('preserva vírgula, parêntese, aspas e barra em valores ENUM/SET', () => {
  assert.deepEqual(
    analisarTipoOpcoes(
      "enum('em análise','a,b','tom''s','c\\\\d','fecha ) aqui','(inicio)')"
    ),
    {
      tipo: 'enum',
      opcoes: [
        'em análise',
        'a,b',
        "tom's",
        'c\\d',
        'fecha ) aqui',
        '(inicio)'
      ]
    }
  )
  assert.deepEqual(analisarTipoOpcoes("set('com espaço','com ''aspas''')"), {
    tipo: 'set',
    opcoes: ['com espaço', "com 'aspas'"]
  })
})

test('converte SET entre valor e membros e alterna na ordem da definição', () => {
  assert.deepEqual(valorSetParaLista(null), [])
  assert.deepEqual(valorSetParaLista(''), [])
  assert.deepEqual(valorSetParaLista('x,y'), ['x', 'y'])
  assert.deepEqual(valorSetParaLista(3), ['3'])

  const opcoes = ['x', 'y', 'z']
  assert.equal(alternarOpcaoSet('x', 'y', opcoes), 'x,y')
  assert.equal(alternarOpcaoSet('x,y', 'x', opcoes), 'y')
  assert.equal(alternarOpcaoSet('y', 'x', opcoes), 'x,y')
  assert.equal(alternarOpcaoSet('x', 'x', opcoes), '')
  assert.equal(alternarOpcaoSet('', 'z', opcoes), 'z')
  // membros desconhecidos do valor atual não são perdidos
  assert.equal(alternarOpcaoSet('x,k', 'y', opcoes), 'x,y,k')
})
