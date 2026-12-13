import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatarDuracao,
  tempoRestante,
  textoLinhas
} from '../src/renderer/src/lib/estimativa-progresso.ts'
import type { ChaveI18n, ParametrosTraducao } from '../src/shared/i18n.ts'

const t = (chave: ChaveI18n, parametros?: ParametrosTraducao): string => {
  if (chave === 'dump.etaLessThanMinute') return 'menos de um minuto'
  return `${chave}:${JSON.stringify(parametros ?? {})}`
}

test('duração curta e legível', () => {
  assert.equal(formatarDuracao(45), '45s')
  assert.equal(formatarDuracao(59), '59s')
  assert.equal(formatarDuracao(60), '1 min')
  assert.equal(formatarDuracao(90), '1 min') // minutos truncados
  assert.equal(formatarDuracao(3600), '1 h')
  assert.equal(formatarDuracao(4800), '1 h 20 min')
  assert.equal(formatarDuracao(-5), '0s')
})

test('ETA por linhas usa a estimativa e o tempo decorrido', () => {
  const iniciadoEm = Date.now() - 10_000
  const estimativa = tempoRestante(
    iniciadoEm,
    { etapa: 'linhas', linhas: 1000, linhasTotal: 2000 },
    t
  )
  assert.equal(estimativa, 'menos de um minuto')

  const longo = tempoRestante(
    iniciadoEm,
    { etapa: 'linhas', linhas: 10, linhasTotal: 1000 },
    t
  )
  assert.match(String(longo), /dump\.eta/)
  assert.match(String(longo), /16 min/)
})

test('ETA cai para objetos quando não há linhas (só estrutura)', () => {
  // 1 de 3 objetos em 2 min: restam ~4 min.
  const iniciadoEm = Date.now() - 120_000
  const texto = tempoRestante(
    iniciadoEm,
    { etapa: 'objeto', indice: 1, total: 3 },
    t
  )
  assert.match(String(texto), /dump\.eta/)
  assert.match(String(texto), /4 min/)
})

test('ETA não aparece antes da primeira amostra', () => {
  assert.equal(tempoRestante(null, { etapa: 'linhas', linhas: 10, linhasTotal: 100 }, t), null)
  assert.equal(
    tempoRestante(Date.now(), { etapa: 'linhas', linhas: 10, linhasTotal: 100 }, t),
    null
  )
  // Estimativa já alcançada: nada a estimar.
  assert.equal(
    tempoRestante(Date.now() - 5000, { etapa: 'linhas', linhas: 100, linhasTotal: 100 }, t),
    null
  )
})

test('texto de linhas mostra “de ~total” só enquanto a estimativa é maior', () => {
  assert.equal(textoLinhas(0, 500, t), null)
  assert.equal(
    textoLinhas(120, 500, t),
    'dump.rowsOf:{"n":"120","total":"500"}'
  )
  // InnoDB subestimou: passou do total, mostra só o número.
  assert.equal(textoLinhas(600, 500, t), 'dump.rowsProgress:{"n":"600"}')
})
