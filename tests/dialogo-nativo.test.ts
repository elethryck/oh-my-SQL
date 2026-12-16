import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dialogoNativoUnico } from '../src/main/dialogo-nativo.ts'

test('ignora um segundo diálogo enquanto o primeiro está aberto', async () => {
  let liberar: (valor: string) => void = () => undefined
  const primeiro = dialogoNativoUnico(
    () =>
      new Promise<string>((resolver) => {
        liberar = resolver
      }),
    'cancelado'
  )

  const segundo = await dialogoNativoUnico(async () => 'segundo', 'cancelado')
  assert.equal(segundo, 'cancelado')

  liberar('primeiro')
  assert.equal(await primeiro, 'primeiro')
  assert.equal(
    await dialogoNativoUnico(async () => 'terceiro', 'cancelado'),
    'terceiro'
  )
})

test('libera a trava quando o diálogo lança erro', async () => {
  await assert.rejects(
    dialogoNativoUnico(
      async () => {
        throw new Error('falhou')
      },
      'cancelado'
    ),
    /falhou/
  )
  assert.equal(
    await dialogoNativoUnico(async () => 'depois', 'cancelado'),
    'depois'
  )
})

import { garantirExtensaoPadrao } from '../src/main/dialogo-nativo.ts'

test('anexa a extensão do padrão quando o caminho digitado não tem nenhuma', () => {
  assert.equal(
    garantirExtensaoPadrao('/home/u/relatorio', '/home/u/relatorio.xlsx'),
    '/home/u/relatorio.xlsx'
  )
  assert.equal(
    garantirExtensaoPadrao('/home/u/minha.pasta/consulta', '/x/consulta.sql'),
    '/home/u/minha.pasta/consulta.sql'
  )
})

test('extensão digitada pelo usuário é respeitada', () => {
  assert.equal(
    garantirExtensaoPadrao('/home/u/relatorio.csv', '/home/u/relatorio.xlsx'),
    '/home/u/relatorio.csv'
  )
  assert.equal(
    garantirExtensaoPadrao('/home/u/relatorio.XLSX', '/home/u/relatorio.xlsx'),
    '/home/u/relatorio.XLSX'
  )
})

test('sem padrão com extensão, nada muda', () => {
  assert.equal(garantirExtensaoPadrao('/home/u/relatorio', '/home/u'), '/home/u/relatorio')
  assert.equal(garantirExtensaoPadrao('/home/u/relatorio', undefined), '/home/u/relatorio')
  assert.equal(garantirExtensaoPadrao('', '/home/u/relatorio.xlsx'), '')
})
