import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatarSql, separadorLinhasIniciais } from '../src/shared/formatador-sql.ts'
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
