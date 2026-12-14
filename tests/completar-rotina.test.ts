import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  assinaturaRotina,
  insercaoRotina
} from '../src/shared/completar-rotina.ts'

test('insere nome com parâmetros e seleciona o primeiro', () => {
  const insercao = insercaoRotina('sp_ola', ['p_nome'], false)
  assert.equal(insercao.texto, 'sp_ola(p_nome)')
  assert.equal(insercao.texto.slice(insercao.selecaoInicio, insercao.selecaoFim), 'p_nome')
})

test('vários parâmetros: seleção cai no primeiro', () => {
  const insercao = insercaoRotina('move_valor', ['p_id', 'p_qtd', 'p_destino'], false)
  assert.equal(insercao.texto, 'move_valor(p_id, p_qtd, p_destino)')
  assert.equal(insercao.texto.slice(insercao.selecaoInicio, insercao.selecaoFim), 'p_id')
})

test('parâmetro sem nome ganha apelido paramN', () => {
  const insercao = insercaoRotina('fn_x', ['', 'b'], false)
  assert.equal(insercao.texto, 'fn_x(param1, b)')
})

test('com parênteses já digitado, completa só o nome', () => {
  const insercao = insercaoRotina('fn_dobra', ['x'], true)
  assert.deepEqual(insercao, { texto: 'fn_dobra', selecaoInicio: 8, selecaoFim: 8 })
})

test('sem parâmetros conhecidos, completa só o nome', () => {
  assert.equal(insercaoRotina('sp_sem_params', undefined, false).texto, 'sp_sem_params')
  assert.equal(insercaoRotina('sp_sem_params', [], false).texto, 'sp_sem_params')
})

test('assinatura para o detalhe da lista', () => {
  assert.equal(assinaturaRotina('sp_ola', ['p_nome']), 'sp_ola(p_nome)')
  assert.equal(assinaturaRotina('sp_ola', []), 'sp_ola')
  assert.equal(assinaturaRotina('sp_ola', undefined), 'sp_ola')
})
