import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TUNEL_HOST_PADRAO,
  TUNEL_PORTA_PADRAO,
  opcoesTunel
} from '../src/shared/tunel.ts'

test('usa 0.0.0.0:13306 quando o perfil não configurou a exposição', () => {
  assert.deepEqual(opcoesTunel(), { host: TUNEL_HOST_PADRAO, porta: TUNEL_PORTA_PADRAO })
  assert.deepEqual(opcoesTunel({}), { host: '0.0.0.0', porta: 13306 })
})

test('respeita host e porta configurados', () => {
  assert.deepEqual(opcoesTunel({ exposicaoHost: '192.168.167.1', exposicaoPorta: 13400 }), {
    host: '192.168.167.1',
    porta: 13400
  })
})

test('cai no padrão quando a porta é inválida e limpa o host', () => {
  assert.deepEqual(opcoesTunel({ exposicaoHost: '   ', exposicaoPorta: 70000 }), {
    host: '0.0.0.0',
    porta: 13306
  })
  assert.deepEqual(opcoesTunel({ exposicaoHost: ' 127.0.0.1 ', exposicaoPorta: 0 }), {
    host: '127.0.0.1',
    porta: 13306
  })
})
