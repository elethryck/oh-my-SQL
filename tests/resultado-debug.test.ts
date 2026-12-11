import assert from 'node:assert/strict'
import test from 'node:test'
import {
  resultadoParaCsv,
  resultadoParaJson,
  resultadoParaTsv
} from '../src/shared/resultado-debug.ts'
import type { ResultadoDebug } from '../src/shared/tipos.ts'

const resultado: ResultadoDebug = {
  colunas: ['a', 'b'],
  linhas: [
    ['1', 'x;y'],
    ['2', '"quoted"'],
    ['3', 'linha\nquebrada']
  ],
  truncado: false
}

test('exporta result set como TSV', () => {
  assert.equal(
    resultadoParaTsv(resultado),
    'a\tb\r\n1\tx;y\r\n2\t"quoted"\r\n3\tlinha\nquebrada'
  )
})

test('exporta result set como CSV com BOM e aspas', () => {
  assert.equal(
    resultadoParaCsv(resultado),
    '\uFEFFa;b\r\n1;"x;y"\r\n2;"""quoted"""\r\n3;"linha\nquebrada"'
  )
})

test('exporta result set como JSON', () => {
  assert.deepEqual(JSON.parse(resultadoParaJson(resultado)), resultado)
})
