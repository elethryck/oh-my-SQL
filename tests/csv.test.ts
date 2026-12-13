import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ParserCsv,
  detectarDelimitador,
  inferirTipo,
  nomeColunaCsv,
  normalizarValor,
  pareceCabecalho
} from '../src/shared/csv.ts'

test('CSV simples com vírgula', () => {
  const parser = new ParserCsv({ delimitador: ',' })
  const linhas = [...parser.alimentar('a,b,c\n1,2,3\n'), ...parser.finalizar()]
  assert.deepEqual(linhas, [
    ['a', 'b', 'c'],
    ['1', '2', '3']
  ])
})

test('aspas, delimitador e quebra de linha dentro do campo', () => {
  const parser = new ParserCsv({ delimitador: ',' })
  const texto = 'id,nome\n1,"Silva, João"\n2,"linha 1\nlinha 2"\n'
  const linhas = [...parser.alimentar(texto), ...parser.finalizar()]
  assert.deepEqual(linhas, [
    ['id', 'nome'],
    ['1', 'Silva, João'],
    ['2', 'linha 1\nlinha 2']
  ])
})

test('aspas duplicadas viram uma aspa', () => {
  const parser = new ParserCsv({ delimitador: ';' })
  const linhas = [
    ...parser.alimentar('nome\n"diz ""oi"""\n'),
    ...parser.finalizar()
  ]
  assert.deepEqual(linhas, [['nome'], ['diz "oi"']])
})

test('CRLF e arquivo sem quebra no fim', () => {
  const parser = new ParserCsv({ delimitador: ';' })
  const linhas = [
    ...parser.alimentar('a;b\r\n1;2\r\n3;4'),
    ...parser.finalizar()
  ]
  assert.deepEqual(linhas, [
    ['a', 'b'],
    ['1', '2'],
    ['3', '4']
  ])
})

test('campos vazios e tab como separador', () => {
  const parser = new ParserCsv({ delimitador: '\t' })
  assert.deepEqual(
    [...parser.alimentar('a\t\tc\n\t\t\n'), ...parser.finalizar()],
    [
      ['a', '', 'c'],
      ['', '', '']
    ]
  )
})

test('parser aceita o arquivo em pedaços (streaming)', () => {
  const parser = new ParserCsv({ delimitador: ',' })
  const pedacos = ['id,nom', 'e\n1,"Sil', 'va"\n2,beta\n']
  const linhas = pedacos.flatMap((pedaco) => parser.alimentar(pedaco))
  linhas.push(...parser.finalizar())
  assert.deepEqual(linhas, [
    ['id', 'nome'],
    ['1', 'Silva'],
    ['2', 'beta']
  ])
})

test('detecta o separador da primeira linha', () => {
  assert.equal(detectarDelimitador('a,b,c\n1,2,3'), ',')
  assert.equal(detectarDelimitador('a;b;c\n1;2;3'), ';')
  assert.equal(detectarDelimitador('a\tb\tc'), '\t')
  assert.equal(detectarDelimitador('a|b|c'), '|')
  // Vírgula dentro de aspas não conta.
  assert.equal(detectarDelimitador('"a,b";c;d'), ';')
  assert.equal(detectarDelimitador('coluna unica'), ',')
})

test('heurística de cabeçalho', () => {
  assert.equal(pareceCabecalho(['id', 'nome']), true)
  assert.equal(pareceCabecalho(['1', 'alpha']), false)
  assert.equal(pareceCabecalho(['2024-01-02', 'nome', '']), false)
  assert.equal(pareceCabecalho([]), false)
})

test('nome de coluna saneado', () => {
  assert.equal(nomeColunaCsv('ID Venda', 0), 'id_venda')
  assert.equal(nomeColunaCsv('  Nome (completo) ', 1), 'nome_completo')
  assert.equal(nomeColunaCsv('2coluna', 2), 'c_2coluna')
  assert.equal(nomeColunaCsv('', 4), 'coluna_5')
})

test('inferência de tipos da amostra', () => {
  assert.equal(inferirTipo(['1', '2', '']), 'BIGINT')
  assert.equal(inferirTipo(['1,5', '2.25']), 'DOUBLE')
  assert.equal(inferirTipo(['2024-01-02', '2024-12-31']), 'DATE')
  // Formato brasileiro (e misturado com ISO) também vira DATE.
  assert.equal(inferirTipo(['31/12/2024', '01/01/2024']), 'DATE')
  assert.equal(inferirTipo(['31/12/2024', '2024-01-15']), 'DATE')
  assert.equal(inferirTipo(['31/12/2024 10:00:00']), 'DATETIME')
  assert.equal(inferirTipo(['2024-01-02 10:00:00']), 'DATETIME')
  assert.equal(inferirTipo(['alpha', 'beta']), 'VARCHAR(5)')
  assert.equal(inferirTipo(['', '']), 'TEXT')
  assert.equal(inferirTipo(['x'.repeat(300)]), 'TEXT')
})

test('normaliza números e datas para o MySQL', () => {
  assert.equal(normalizarValor('1.234,56', 'decimal'), '1234.56')
  assert.equal(normalizarValor('1,5', 'double'), '1.5')
  assert.equal(normalizarValor('R$ 2.500,00', 'decimal'), '2500.00')
  assert.equal(normalizarValor('31/12/2024', 'date'), '2024-12-31')
  assert.equal(normalizarValor('31/12/2024 23:59:59', 'datetime'), '2024-12-31 23:59:59')
  assert.equal(normalizarValor('texto, normal', 'varchar'), 'texto, normal')
  assert.equal(normalizarValor('  ', 'varchar'), '')
})
