import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  escolherMonitor,
  monitorSalvoDe,
  sanearMonitorSalvo,
  type MonitorLike
} from '../src/shared/monitor.ts'

const um: MonitorLike = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  scaleFactor: 1
}
const dois: MonitorLike = {
  id: 2,
  bounds: { x: 1920, y: 0, width: 2560, height: 1440 },
  scaleFactor: 1.5
}
const tres: MonitorLike = {
  id: 3,
  bounds: { x: -1280, y: 0, width: 1280, height: 1024 },
  scaleFactor: 1
}

test('reabre no monitor salvo pelo id', () => {
  const salvo = monitorSalvoDe(dois)
  assert.equal(escolherMonitor(salvo, [um, dois, tres], um).id, 2)
})

test('se o id mudou, casa pela geometria exata', () => {
  const salvo = monitorSalvoDe(dois)
  const renumerado = { ...dois, id: 99 }
  assert.equal(escolherMonitor(salvo, [um, renumerado, tres], um).id, 99)
})

test('se a geometria mudou, casa pelo centro dentro de algum monitor', () => {
  const salvo = { x: 2000, y: 100, width: 1920, height: 1080 }
  const redimensionado = {
    id: 2,
    bounds: { x: 1920, y: 0, width: 2560, height: 1440 }
  }
  assert.equal(escolherMonitor(salvo, [um, redimensionado], um).id, 2)
})

test('monitor desconectado cai na tela principal', () => {
  const salvo = monitorSalvoDe(dois)
  assert.equal(escolherMonitor(salvo, [um, tres], um).id, 1)
})

test('sem monitor salvo (primeira abertura) usa a principal', () => {
  assert.equal(escolherMonitor(undefined, [um, dois], dois).id, 2)
  assert.equal(escolherMonitor(undefined, [], um).id, 1)
})

test('sanearMonitorSalvo rejeita lixo e normaliza números', () => {
  assert.equal(sanearMonitorSalvo(null), undefined)
  assert.equal(sanearMonitorSalvo({ x: 0, y: 0, width: 0, height: 100 }), undefined)
  assert.equal(sanearMonitorSalvo({ x: 'a', y: 0, width: 10, height: 10 }), undefined)
  assert.deepEqual(
    sanearMonitorSalvo({ id: 2, x: 10.6, y: -4, width: 1920, height: 1080, scaleFactor: 1.25 }),
    { id: 2, x: 11, y: -4, width: 1920, height: 1080, scaleFactor: 1.25 }
  )
  assert.deepEqual(sanearMonitorSalvo({ x: 0, y: 0, width: 800, height: 600 }), {
    x: 0,
    y: 0,
    width: 800,
    height: 600
  })
})
