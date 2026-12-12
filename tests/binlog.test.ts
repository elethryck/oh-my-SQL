import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suprimirBinlogSessao } from '../src/main/db/binlog.ts'

function conexaoFalsa(opcoes: {
  logBin: unknown
  falhaSet?: Error
  falhaSelect?: Error
}): Parameters<typeof suprimirBinlogSessao>[0] {
  const chamadas: string[] = []
  return {
    query: async (sql: string) => {
      chamadas.push(sql)
      if (sql.includes('@@global.log_bin')) {
        if (opcoes.falhaSelect) throw opcoes.falhaSelect
        return [[{ ligado: opcoes.logBin }], []]
      }
      if (opcoes.falhaSet) throw opcoes.falhaSet
      return [{}, []]
    }
  } as unknown as Parameters<typeof suprimirBinlogSessao>[0]
}

test('não tenta desligar quando o binlog está off', async () => {
  const estado = await suprimirBinlogSessao(conexaoFalsa({ logBin: 0 }))
  assert.deepEqual(estado, { ligado: false, suprimido: false })
})

test('desliga o binlog na sessão quando permitido', async () => {
  const estado = await suprimirBinlogSessao(conexaoFalsa({ logBin: 1 }))
  assert.deepEqual(estado, { ligado: true, suprimido: true })
})

test('reporta falta de privilégio sem derrubar o debug', async () => {
  const estado = await suprimirBinlogSessao(
    conexaoFalsa({
      logBin: 'ON',
      falhaSet: new Error('Access denied; SUPER required')
    })
  )
  assert.equal(estado.ligado, true)
  assert.equal(estado.suprimido, false)
  assert.match(estado.erro ?? '', /Access denied/)
})
