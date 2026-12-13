import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatarSql, separadorEntreInstrucoes, separadorLinhasIniciais } from '../src/shared/formatador-sql.ts'
import { intervaloDaDeclaracao } from '../src/shared/sql.ts'

test('preserva uma linha em branco inicial', () => {
  assert.equal(separadorLinhasIniciais('\n\nSELECT 2;'), '\n\n')
  assert.equal(separadorLinhasIniciais('\nSELECT 2;'), '\n')
  assert.equal(separadorLinhasIniciais('  SELECT 2;'), '')
  assert.equal(separadorLinhasIniciais('\n  \n\tSELECT 2;'), '\n\n')
})

test('formatar a segunda instrução não cola na primeira', () => {
  const doc = 'SELECT 1;\n\nSELECT 2;'
  const intervalo = intervaloDaDeclaracao(doc, doc.indexOf('SELECT 2'))
  assert.ok(intervalo)
  const trecho = doc.slice(intervalo.inicio, intervalo.fim)
  const formatado =
    separadorLinhasIniciais(trecho) + formatarSql(trecho)
  assert.equal(`SELECT 1;${formatado}`, doc)
})

test('adiciona quebra entre instruções na mesma linha', () => {
  assert.equal(
    separadorEntreInstrucoes(' SELECT 2;', 'SELECT 1;'),
    '\n'
  )
  assert.equal(
    separadorEntreInstrucoes('\n\n SELECT 2;', 'SELECT 1;'),
    '\n\n'
  )
  assert.equal(separadorEntreInstrucoes('SELECT 1;', ''), '')
})

test('não sintetiza quebra quando a seleção já está em outra linha', () => {
  const doc = 'SELECT 1;\nSELECT 2;'
  const inicio = doc.indexOf('SELECT 2')
  assert.equal(
    separadorEntreInstrucoes(doc.slice(inicio), doc.slice(0, inicio)),
    ''
  )

  const comBranco = 'SELECT 1;\n\nSELECT 2;'
  const inicioBranco = comBranco.indexOf('SELECT 2')
  assert.equal(
    separadorEntreInstrucoes(
      comBranco.slice(inicioBranco),
      comBranco.slice(0, inicioBranco)
    ),
    ''
  )
})

test('formatar a segunda instrução na mesma linha quebra entre elas', () => {
  const doc = 'SELECT 1; SELECT 2;'
  const intervalo = intervaloDaDeclaracao(doc, doc.indexOf('SELECT 2'))
  assert.ok(intervalo)
  const trecho = doc.slice(intervalo.inicio, intervalo.fim)
  const formatado = separadorEntreInstrucoes(
    trecho,
    doc.slice(0, intervalo.inicio)
  ) + formatarSql(trecho)
  assert.equal(`SELECT 1;${formatado}`, 'SELECT 1;\nSELECT 2;')
})
