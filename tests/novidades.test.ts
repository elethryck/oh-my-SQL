import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extrairNotasVersao } from '../src/shared/novidades.ts'

const CHANGELOG = `# Changelog

## 0.80.0 — 2026-12-20

### Novidades

- **Recurso novo** (2026-12-20): fez algo. \`arquivo.ts\`.

## 0.79.0 — 2026-12-13

### Novidades

- **Grade em tela cheia** (2026-12-13): expande. \`GradeResultado.tsx\`.

### Correções

- **Alinhamento** (2026-12-13): alinhou. \`DialogoDesignerTabela.tsx\`.

## 0.78.0 — 2026-12-11

- Versão anterior.
`

test('extrai a seção da versão com data e corpo', () => {
  const notas = extrairNotasVersao(CHANGELOG, '0.79.0')
  assert.ok(notas)
  assert.equal(notas.versao, '0.79.0')
  assert.equal(notas.data, '2026-12-13')
  assert.match(notas.notas, /Grade em tela cheia/)
  assert.match(notas.notas, /### Correções/)
  // Para no próximo título de versão.
  assert.doesNotMatch(notas.notas, /0\.78\.0/)
  assert.doesNotMatch(notas.notas, /# Changelog/)
})

test('aceita prefixo v no argumento e no título', () => {
  const comV = CHANGELOG.replace('## 0.79.0', '## v0.79.0')
  const notas = extrairNotasVersao(comV, 'v0.79.0')
  assert.ok(notas)
  assert.equal(notas.versao, '0.79.0')
})

test('não confunde versões com prefixo comum', () => {
  assert.equal(extrairNotasVersao(CHANGELOG, '0.7'), null)
  assert.equal(extrairNotasVersao(CHANGELOG, '0.79'), null)
})

test('retorna null quando a versão não existe', () => {
  assert.equal(extrairNotasVersao(CHANGELOG, '0.99.0'), null)
  assert.equal(extrairNotasVersao(CHANGELOG, 'Não lançado'), null)
  assert.equal(extrairNotasVersao('', '0.79.0'), null)
})

test('preserva CRLF e seção sem data', () => {
  const crlf = '## 1.0.0\r\n\r\n- Item A.\r\n- Item B.\r\n\r\n## 0.9.0\r\n- antes\r\n'
  const notas = extrairNotasVersao(crlf, '1.0.0')
  assert.ok(notas)
  assert.equal(notas.data, undefined)
  assert.match(notas.notas, /Item A\./)
  assert.match(notas.notas, /Item B\./)
  assert.doesNotMatch(notas.notas, /antes/)
})

test('seção vazia devolve notas vazias, sem quebrar', () => {
  const notas = extrairNotasVersao('## 1.0.0\n\n## 0.9.0\n- antes\n', '1.0.0')
  assert.ok(notas)
  assert.equal(notas.notas, '')
})
