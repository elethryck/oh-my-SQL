import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  inserirHistorico,
  sanearHistorico,
  sanearHistoricoItem
} from '../src/shared/historico.ts'
import type { HistoricoOperacao } from '../src/shared/tipos.ts'

const agora = Date.now()

function item(id: string, em: string, extra: object = {}): HistoricoOperacao {
  return {
    id,
    em,
    origem: 'editor',
    sql: 'SELECT 1',
    sucesso: true,
    ...extra
  } as HistoricoOperacao
}

test('sanear descarta lixo e mantém o válido', () => {
  assert.equal(sanearHistoricoItem(null), null)
  assert.equal(sanearHistoricoItem({ id: '', em: 'x', origem: 'editor', sql: 's', sucesso: true }), null)
  assert.equal(sanearHistoricoItem(item('a', 'não-é-data')), null)
  assert.equal(
    sanearHistoricoItem({ ...item('a', new Date(agora).toISOString()), origem: 'outro' }),
    null
  )
  const ok = sanearHistoricoItem({
    ...item('a', new Date(agora).toISOString()),
    banco: 42,
    tempoMs: 'rapido',
    linhas: '3'
  })
  assert.ok(ok)
  assert.equal(ok.banco, undefined)
  assert.equal(ok.tempoMs, undefined)
  assert.equal(ok.linhas, null)
})

test('sanear trunca textos longos', () => {
  const longo = 'x'.repeat(25_000)
  const ok = sanearHistoricoItem(item('a', new Date(agora).toISOString(), { sql: longo }))
  assert.ok(ok)
  assert.ok(ok.sql.length < longo.length)
  assert.ok(ok.sql.endsWith('…'))
})

test('retenção de 7 dias ao carregar', () => {
  const recente = item('recente', new Date(agora - 6 * 86400e3).toISOString())
  const velha = item('velha', new Date(agora - 8 * 86400e3).toISOString())
  const mapa = sanearHistorico({ porPerfil: { p1: [recente, velha] } })
  assert.deepEqual(mapa.p1.map((i) => i.id), ['recente'])
})

test('teto de 500 por perfil ao carregar e ao inserir', () => {
  const itens = Array.from({ length: 600 }, (_, i) =>
    item(`i${i}`, new Date(agora - i * 1000).toISOString())
  )
  const mapa = sanearHistorico({ porPerfil: { p1: itens } })
  assert.equal(mapa.p1.length, 500)

  const inserida = inserirHistorico(
    mapa.p1,
    item('novo', new Date(agora).toISOString()),
    agora
  )
  assert.equal(inserida.length, 500)
  assert.equal(inserida[0].id, 'novo')
})

test('inserir poda entradas além da retenção', () => {
  const velha = item('velha', new Date(agora - 8 * 86400e3).toISOString())
  const resultado = inserirHistorico(
    [velha],
    item('nova', new Date(agora).toISOString()),
    agora
  )
  assert.deepEqual(resultado.map((i) => i.id), ['nova'])
})

test('formato inválido devolve mapa vazio', () => {
  assert.deepEqual(sanearHistorico(null), {})
  assert.deepEqual(sanearHistorico('texto'), {})
  assert.deepEqual(sanearHistorico({ porPerfil: 'não' }), {})
})
