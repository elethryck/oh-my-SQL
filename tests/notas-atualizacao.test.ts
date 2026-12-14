import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  analisarNotas,
  htmlParaTexto,
  inline
} from '../src/shared/notas-atualizacao.ts'

test('markdown: títulos, bullets e parágrafos', () => {
  const blocos = analisarNotas(`## Atualizações
- Novo editor
- Favoritos com pasta
  - subitem

## Correções
Corrige o dump.`)

  assert.deepEqual(
    blocos.map((bloco) => bloco.tipo),
    ['titulo', 'item', 'item', 'item', 'titulo', 'paragrafo']
  )
  const titulo = blocos[0]
  assert.equal(titulo.tipo === 'titulo' && titulo.nivel, 2)
  const subitem = blocos[3]
  assert.equal(subitem.tipo === 'item' && subitem.nivel, 1)
})

test('html: converte h3, li, código e link', () => {
  const html = `<h3>Novidades</h3><ul><li><strong>Grid</strong> mais rápida</li>
<li>Veja <a href="https://x.test">a doc</a></li></ul>
<p>Use <code>F9</code>.</p>`

  const blocos = analisarNotas(html)
  assert.equal(blocos[0].tipo, 'titulo')
  assert.equal(blocos[1].tipo, 'item')
  const primeiro = blocos[1]
  assert.ok(primeiro.tipo === 'item')
  assert.equal(primeiro.trechos[0].texto, 'Grid')
  assert.equal(primeiro.trechos[0].forte, true)

  const segundo = blocos[2]
  assert.ok(segundo.tipo === 'item')
  const link = segundo.trechos.find((trecho) => trecho.href)
  assert.equal(link?.texto, 'a doc')
  assert.equal(link?.href, 'https://x.test')

  const paragrafo = blocos[3]
  assert.ok(paragrafo.tipo === 'paragrafo')
  assert.ok(paragrafo.trechos.some((trecho) => trecho.codigo && trecho.texto === 'F9'))
})

test('bloco de código preserva as linhas', () => {
  const blocos = analisarNotas('```\nSELECT 1;\nSELECT 2;\n```')
  assert.equal(blocos.length, 1)
  assert.equal(blocos[0].tipo === 'codigo' && blocos[0].texto, 'SELECT 1;\nSELECT 2;')
})

test('entidades e inline isolado', () => {
  assert.equal(htmlParaTexto('a &amp; b &lt;c&gt;').trim(), 'a & b <c>')
  const partes = inline('use **forte** e `código` e [link](http://a)')
  assert.deepEqual(
    partes.map((parte) => [parte.texto, Boolean(parte.forte), Boolean(parte.codigo), parte.href]),
    [
      ['use ', false, false, undefined],
      ['forte', true, false, undefined],
      [' e ', false, false, undefined],
      ['código', false, true, undefined],
      [' e ', false, false, undefined],
      ['link', false, false, 'http://a']
    ]
  )
})

test('continuação indentada pertence ao bullet anterior', () => {
  const blocos = analisarNotas(
    '- **Título** (2026-12-13): começa aqui\n  e continua aqui.\n  Ainda no mesmo item.\n- Próximo item.'
  )
  assert.equal(blocos.length, 2)
  const primeiro = blocos[0]
  assert.ok(primeiro.tipo === 'item')
  assert.equal(
    primeiro.trechos.map((trecho) => trecho.texto).join(''),
    'Título (2026-12-13): começa aqui e continua aqui. Ainda no mesmo item.'
  )
  const segundo = blocos[1]
  assert.ok(segundo.tipo === 'item')
  assert.equal(segundo.trechos[0].texto, 'Próximo item.')
})

test('linha sem indentação depois do bullet abre parágrafo', () => {
  const blocos = analisarNotas('- item\nTexto solto.')
  assert.deepEqual(blocos.map((bloco) => bloco.tipo), ['item', 'paragrafo'])
})
