import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  intervaloKeepAliveMs,
  iniciarKeepAlive,
  INTERVALO_KEEPALIVE_MAX_MS,
  INTERVALO_KEEPALIVE_MIN_MS
} from '../src/main/db/keepalive.ts'

test('calcula o intervalo de keepalive pela metade do wait_timeout', () => {
  assert.equal(intervaloKeepAliveMs(10), 5_000)
  assert.equal(intervaloKeepAliveMs(30), 15_000)
  assert.equal(intervaloKeepAliveMs(60), 30_000)
  assert.equal(intervaloKeepAliveMs(120), INTERVALO_KEEPALIVE_MAX_MS)
  assert.equal(intervaloKeepAliveMs(28800), INTERVALO_KEEPALIVE_MAX_MS)
  assert.equal(intervaloKeepAliveMs(1), 500)
  assert.equal(intervaloKeepAliveMs(0), INTERVALO_KEEPALIVE_MAX_MS)
  assert.equal(intervaloKeepAliveMs(null), INTERVALO_KEEPALIVE_MAX_MS)
  assert.equal(intervaloKeepAliveMs(Number.NaN), INTERVALO_KEEPALIVE_MAX_MS)
  assert.ok(INTERVALO_KEEPALIVE_MIN_MS <= 500)
})

test('keepalive pinga periodicamente e para ao fechar a conexão', async () => {
  const conexao = new EventEmitter() as EventEmitter & {
    ping: () => Promise<void>
  }
  let pings = 0
  conexao.ping = async () => {
    pings += 1
  }
  // Intervalo mínimo de 250 ms: espera o bastante para alguns pings.
  let parado = false
  const parar = iniciarKeepAlive(
    conexao as unknown as Parameters<typeof iniciarKeepAlive>[0],
    1,
    () => {
      parado = true
    }
  )
  await new Promise((resolve) => setTimeout(resolve, 650))
  assert.ok(pings >= 1, `esperava ping, houve ${pings}`)
  const antes = pings
  parar()
  assert.equal(parado, true)
  await new Promise((resolve) => setTimeout(resolve, 350))
  assert.equal(pings, antes)
})

test('erro/fim da conexão encerra o keepalive sozinho', () => {
  const conexao = new EventEmitter() as EventEmitter & {
    ping: () => Promise<void>
  }
  conexao.ping = async () => undefined
  let pararam = 0
  iniciarKeepAlive(
    conexao as unknown as Parameters<typeof iniciarKeepAlive>[0],
    30,
    () => {
      pararam += 1
    }
  )
  conexao.emit('end')
  conexao.emit('end')
  assert.equal(pararam, 1)
})
