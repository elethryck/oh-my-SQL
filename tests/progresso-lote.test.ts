import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aplicarEventoProgressoLote,
  formatarDuracaoLote,
  tempoTotalAtualProgressoLote
} from '../src/shared/progresso-lote.ts'
import type { ProgressoLoteConsulta } from '../src/shared/tipos.ts'

function evento(
  extra: Partial<ProgressoLoteConsulta>
): ProgressoLoteConsulta {
  return {
    perfilId: 'c1',
    abaId: 'a1',
    execucaoId: '1',
    total: 3,
    indice: 0,
    declaracao: 'SELECT 1',
    etapa: 'inicio',
    tempoTotalMs: 0,
    executadas: 0,
    sucessos: 0,
    falhas: 0,
    ...extra
  }
}

test('progresso do lote acompanha início/fim, contagens e tempos por instrução', () => {
  let estado = aplicarEventoProgressoLote(
    undefined,
    evento({ indice: 0, declaracao: 'SELECT 1', tempoTotalMs: 0 }),
    100
  )
  assert.equal(estado.total, 3)
  assert.equal(estado.executadas, 0)
  assert.equal(estado.atual?.indice, 0)
  assert.equal(estado.atual?.declaracao, 'SELECT 1')
  assert.equal(estado.itens.length, 0)
  assert.equal(tempoTotalAtualProgressoLote(estado, 600), 500)

  estado = aplicarEventoProgressoLote(
    estado,
    evento({
      indice: 0,
      etapa: 'fim',
      sucesso: true,
      duracaoMs: 420,
      tempoTotalMs: 420,
      executadas: 1,
      sucessos: 1
    }),
    700
  )
  assert.equal(estado.atual, undefined)
  assert.equal(estado.executadas, 1)
  assert.equal(estado.sucessos, 1)
  assert.equal(estado.falhas, 0)
  assert.deepEqual(estado.itens, [
    {
      indice: 0,
      declaracao: 'SELECT 1',
      sucesso: true,
      duracaoMs: 420
    }
  ])
  assert.equal(tempoTotalAtualProgressoLote(estado, 1000), 720)

  estado = aplicarEventoProgressoLote(
    estado,
    evento({
      indice: 1,
      declaracao: 'SELECT 2',
      tempoTotalMs: 420,
      executadas: 1,
      sucessos: 1
    }),
    800
  )
  assert.equal(estado.atual?.indice, 1)
  assert.equal(estado.itens.length, 1)

  estado = aplicarEventoProgressoLote(
    estado,
    evento({
      indice: 1,
      declaracao: 'SELECT 2',
      etapa: 'fim',
      sucesso: false,
      duracaoMs: 80,
      tempoTotalMs: 500,
      executadas: 2,
      sucessos: 1,
      falhas: 1
    }),
    900
  )
  assert.equal(estado.executadas, 2)
  assert.equal(estado.sucessos, 1)
  assert.equal(estado.falhas, 1)
  assert.equal(estado.itens[1]?.sucesso, false)
  assert.equal(estado.itens[1]?.duracaoMs, 80)
})

test('novo execucaoId reinicia o histórico e duração tem fallback local', () => {
  const anterior = {
    execucaoId: '1',
    total: 2,
    executadas: 2,
    sucessos: 2,
    falhas: 0,
    itens: [
      {
        indice: 0,
        declaracao: 'SELECT 1',
        sucesso: true,
        duracaoMs: 10
      }
    ],
    itensOcultos: 0,
    tempoTotalBaseMs: 10,
    tempoTotalMedidoEm: 100
  }
  const inicio = aplicarEventoProgressoLote(
    anterior,
    evento({
      execucaoId: '2',
      total: 2,
      indice: 0,
      declaracao: 'SELECT 9',
      tempoTotalMs: 0
    }),
    200
  )
  assert.equal(inicio.execucaoId, '2')
  assert.equal(inicio.itens.length, 0)
  assert.equal(inicio.atual?.declaracao, 'SELECT 9')

  const fim = aplicarEventoProgressoLote(
    inicio,
    evento({
      execucaoId: '2',
      total: 2,
      indice: 0,
      declaracao: 'SELECT 9',
      etapa: 'fim',
      sucesso: true,
      tempoTotalMs: 25,
      executadas: 1,
      sucessos: 1
    }),
    450
  )
  assert.equal(fim.itens[0]?.duracaoMs, 250)
  assert.equal(fim.atual, undefined)
})

test('formata durações do lote', () => {
  assert.equal(formatarDuracaoLote(0), '0,0 s')
  assert.equal(formatarDuracaoLote(1250), '1,3 s')
  assert.equal(formatarDuracaoLote(59_900), '59,9 s')
  assert.equal(formatarDuracaoLote(60_000), '1:00')
  assert.equal(formatarDuracaoLote(125_000), '2:05')
  assert.equal(formatarDuracaoLote(3_725_000), '1:02:05')
  assert.equal(formatarDuracaoLote(-50), '0,0 s')
})
