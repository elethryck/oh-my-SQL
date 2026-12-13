import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  declaracoes,
  identificadorEm,
  nomeValido,
  ocorrencias
} from '../src/renderer/src/editor-renomear.ts'

const PROCEDURE = `CREATE PROCEDURE p(IN pPagamentoID INT, OUT retorno INT)
BEGIN
  DECLARE mValor DECIMAL(21,2) DEFAULT 0;
  DECLARE mParcelas, mParcela INT DEFAULT 0;
  -- mValor no comentário não conta
  SET mValor = pPagamentoID * 2;
  SET @log = 'mValor em string não conta';
  SET mParcela = mParcela + 1;
END`

test('declarações reúne DECLARE e parâmetros', () => {
  const nomes = declaracoes(PROCEDURE)
  for (const nome of ['mvalor', 'mparcelas', 'mparcela', 'ppagamentoid', 'retorno']) {
    assert.ok(nomes.has(nome), `faltou ${nome}`)
  }
})

test('identificador sob o cursor dentro da declaração', () => {
  const pos = PROCEDURE.indexOf('mValor') + 2
  const achado = identificadorEm(PROCEDURE, pos)
  assert.equal(achado?.nome, 'mValor')
  assert.equal(PROCEDURE.slice(achado!.inicio, achado!.fim), 'mValor')
})

test('não renomeia dentro de string nem de comentário', () => {
  const emString = PROCEDURE.indexOf('mValor em string') + 3
  assert.equal(identificadorEm(PROCEDURE, emString), null)
  const emComentario = PROCEDURE.indexOf('mValor no comentário') + 3
  assert.equal(identificadorEm(PROCEDURE, emComentario), null)
})

test('ocorrências ignoram string, comentário e o prefixo @', () => {
  const lista = ocorrencias(PROCEDURE, 'mValor')
  // DECLARE (1) + SET com atribuição (1). String, comentário e @log ficam fora.
  assert.equal(lista.length, 2)
})

test('nome válido exige identificador simples', () => {
  assert.equal(nomeValido('mValorTotal'), true)
  assert.equal(nomeValido('m_1'), true)
  assert.equal(nomeValido('1valor'), false)
  assert.equal(nomeValido('valor com espaço'), false)
  assert.equal(nomeValido('mValor;'), false)
})

test('várias variáveis no mesmo DECLARE são reconhecidas', () => {
  const nomes = declaracoes(
    'CREATE PROCEDURE q()\nBEGIN\n  DECLARE a, b INT DEFAULT 0;\nEND'
  )
  assert.ok(nomes.has('a') && nomes.has('b'))
})
