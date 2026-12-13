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
