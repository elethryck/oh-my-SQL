import assert from 'node:assert/strict'
import test from 'node:test'
import {
  acaoAtalhoDebug,
  atalhosDebug
} from '../src/shared/atalhos-debug.ts'

const tecla = (key: string, extras: Partial<{ shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) => ({
  key,
  shiftKey: extras.shiftKey === true,
  ctrlKey: extras.ctrlKey === true,
  metaKey: extras.metaKey === true
})

test('atalhos clássicos e VS-like', () => {
  assert.equal(acaoAtalhoDebug(tecla('F7'), 'classico'), 'step')
  assert.equal(acaoAtalhoDebug(tecla('F8'), 'classico'), 'step_over')
  assert.equal(acaoAtalhoDebug(tecla('F8', { shiftKey: true }), 'classico'), 'step_out')
  assert.equal(acaoAtalhoDebug(tecla('F9'), 'classico'), 'continue')
  assert.equal(acaoAtalhoDebug(tecla('F10'), 'classico'), 'run_cursor')

  assert.equal(acaoAtalhoDebug(tecla('F11'), 'vs'), 'step')
  assert.equal(acaoAtalhoDebug(tecla('F10'), 'vs'), 'step_over')
  assert.equal(acaoAtalhoDebug(tecla('F11', { shiftKey: true }), 'vs'), 'step_out')
  assert.equal(acaoAtalhoDebug(tecla('F5'), 'vs'), 'continue')
  assert.equal(acaoAtalhoDebug(tecla('F10', { ctrlKey: true }), 'vs'), 'run_cursor')
  assert.equal(acaoAtalhoDebug(tecla('F5', { shiftKey: true }), 'vs'), 'stop')
})

test('não converte teclas fora do modo', () => {
  assert.equal(acaoAtalhoDebug(tecla('F11'), 'classico'), null)
  assert.equal(acaoAtalhoDebug(tecla('F7'), 'vs'), null)
  assert.equal(acaoAtalhoDebug(tecla('F10', { ctrlKey: true }), 'classico'), null)
  assert.deepEqual(atalhosDebug('vs').continue, 'F5')
})
