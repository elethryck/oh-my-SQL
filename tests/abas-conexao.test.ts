import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  montarAbasSalvas,
  sanearAbasConexao,
  sanearSnapshot
} from '../src/shared/abas-conexao.ts'

const consulta = (id: string, sql: string, extra: object = {}) => ({
  id,
  tipo: 'consulta',
  titulo: `Query ${id}`,
  sql,
  ...extra
})

test('montarAbasSalvas ignora o histórico e guarda título, sql e banco', () => {
  const snapshot = montarAbasSalvas(
    [
      consulta('a', 'SELECT 1'),
      { id: 'h', tipo: 'historico', titulo: 'Histórico', sql: '' },
      consulta('b', 'SELECT 2', { banco: 'cortex', favoritoId: 'fav-1' })
    ],
    'cortex',
    'b'
  )

  assert.equal(snapshot?.bancoSelecionado, 'cortex')
  assert.equal(snapshot?.abas.length, 2)
  // A ativa é a segunda entre as aproveitáveis (o histórico não conta).
  assert.equal(snapshot?.abaAtiva, 1)
  assert.deepEqual(snapshot?.abas[1], {
    tipo: 'consulta',
    titulo: 'Query b',
    sql: 'SELECT 2',
    banco: 'cortex',
    bancoFixo: undefined,
    tabela: undefined,
    arquivo: undefined,
    favoritoId: 'fav-1'
  })
})

test('montarAbasSalvas sem abas aproveitáveis devolve null', () => {
  assert.equal(montarAbasSalvas([], null, null), null)
  assert.equal(
    montarAbasSalvas(
      [{ id: 'h', tipo: 'historico', titulo: 'Histórico', sql: '' }],
      null,
      'h'
    ),
    null
  )
})

test('montarAbasSalvas com a aba ativa no histórico cai na primeira aproveitável', () => {
  const snapshot = montarAbasSalvas(
    [{ id: 'h', tipo: 'historico', titulo: 'Histórico', sql: '' }, consulta('a', 'SELECT 1')],
    null,
    'h'
  )
  assert.equal(snapshot?.abaAtiva, 0)
})

test('sanearAbasConexao aceita o arquivo inteiro e descarta entradas inválidas', () => {
  const bruto = {
    versao: 1,
    porPerfil: {
      'perfil-1': {
        bancoSelecionado: 'cortex',
        abaAtiva: 99,
        salvoEm: '2026-01-01T00:00:00.000Z',
        abas: [
          { tipo: 'consulta', titulo: 'Q1', sql: 'SELECT 1', favoritoId: 'f1' },
          { tipo: 'historico', titulo: 'H', sql: '' },
          { tipo: 'consulta', titulo: 'sem sql' },
          'lixo'
        ]
      },
      'perfil-2': { abas: [] },
      'perfil-3': 'não é objeto'
    }
  }

  const saneado = sanearAbasConexao(bruto)

  assert.deepEqual(Object.keys(saneado), ['perfil-1'])
  assert.equal(saneado['perfil-1'].abas.length, 1)
  // Índice fora do intervalo é limitado à última aba válida.
  assert.equal(saneado['perfil-1'].abaAtiva, 0)
  assert.equal(saneado['perfil-1'].salvoEm, '2026-01-01T00:00:00.000Z')
})

test('sanearAbasConexao com lixo devolve mapa vazio', () => {
  assert.deepEqual(sanearAbasConexao(null), {})
  assert.deepEqual(sanearAbasConexao('texto'), {})
  assert.deepEqual(sanearAbasConexao({ versao: 1 }), {})
})

test('bancoFixo atravessa montar e sanear; lixo vira undefined', () => {
  const snapshot = montarAbasSalvas(
    [consulta('a', 'SELECT 1', { banco: 'cortex', bancoFixo: true })],
    'cortex',
    'a'
  )
  assert.equal(snapshot?.abas[0].bancoFixo, true)

  const saneado = sanearSnapshot({
    bancoSelecionado: 'cortex',
    abaAtiva: 0,
    abas: [
      { tipo: 'consulta', titulo: 'Q', sql: 'SELECT 1', bancoFixo: true },
      { tipo: 'consulta', titulo: 'Q2', sql: 'SELECT 2', bancoFixo: 'sim' }
    ]
  })
  assert.equal(saneado?.abas[0].bancoFixo, true)
  assert.equal(saneado?.abas[1].bancoFixo, undefined)
})

test('sanearSnapshot remove salvoEm e rejeita snapshot sem abas', () => {
  const snapshot = sanearSnapshot({
    bancoSelecionado: null,
    abaAtiva: 0,
    salvoEm: '2026-01-01T00:00:00.000Z',
    abas: [{ tipo: 'dados', titulo: 'Tabela', sql: '', tabela: 'itens' }]
  })

  assert.deepEqual(snapshot, {
    bancoSelecionado: null,
    abaAtiva: 0,
    abas: [
      {
        tipo: 'dados',
        titulo: 'Tabela',
        sql: '',
        banco: undefined,
        bancoFixo: undefined,
        tabela: 'itens',
        arquivo: undefined,
        favoritoId: undefined
      }
    ]
  })
  assert.equal(sanearSnapshot({ abas: [] }), null)
  assert.equal(sanearSnapshot(null), null)
})
