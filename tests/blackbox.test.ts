import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combinaCaixaPreta, padroesCaixaPreta } from '../src/shared/blackbox.ts'

test('casa rotina exata, schema inteiro e nome sem schema', () => {
  assert.equal(combinaCaixaPreta(['cortex.calcula'], 'cortex.calcula'), true)
  assert.equal(combinaCaixaPreta(['CORTEX.*'], 'cortex.outra'), true)
  assert.equal(combinaCaixaPreta(['valida'], 'fornecedor.valida'), true)
  assert.equal(combinaCaixaPreta(['cortex.calcula'], 'cortex.outra'), false)
  assert.equal(combinaCaixaPreta(['*'], 'mysql.proc'), true)
})

test('normaliza linhas, comentários e duplicatas', () => {
  assert.deepEqual(
    padroesCaixaPreta(' cortex.a \n# comentário\n\nfornecedor.*\ncortex.a'),
    ['cortex.a', 'fornecedor.*']
  )
})
