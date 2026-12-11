import assert from 'node:assert/strict'
import test from 'node:test'
import {
  funcaoComoProcedimento,
  instrumentarProcedure,
  PARAMETRO_RETORNO_FUNCAO
} from '../src/shared/instrumentador-procedure.ts'

const FUNCAO = `CREATE DEFINER=\`root\`@\`localhost\` FUNCTION \`retguarda\`.\`soma_segura\`(a INT, b INT)
RETURNS INT
    DETERMINISTIC
    SQL SECURITY INVOKER
BEGIN
  DECLARE total INT;
  IF a > 0 THEN
    RETURN a + b;
  END IF;
  SET total = b;
  RETURN total;
END`

test('converte function em procedure preservando as linhas', () => {
  const convertida = funcaoComoProcedimento(
    FUNCAO,
    'retguarda',
    '__ohmy_dbg_soma_segura_teste'
  )

  assert.match(convertida, /CREATE DEFINER=.* PROCEDURE `retguarda`\.`__ohmy_dbg_soma_segura_teste`\(a INT, b INT, OUT `__ohmy_dbg_retorno` INT\)/)
  assert.doesNotMatch(convertida, /\bRETURNS\b/)
  assert.match(convertida, /SQL SECURITY INVOKER/)
  assert.match(convertida, /__ohmy_dbg_retorno_label: BEGIN/)
  assert.match(
    convertida,
    /SET `__ohmy_dbg_retorno` = a \+ b; LEAVE __ohmy_dbg_retorno_label;/
  )
  assert.match(
    convertida,
    /SET `__ohmy_dbg_retorno` = total; LEAVE __ohmy_dbg_retorno_label;/
  )
  assert.equal(convertida.split('\n').length, FUNCAO.split('\n').length)

  const instrumentada = instrumentarProcedure(
    'retguarda',
    'soma_segura',
    convertida,
    { tipo: 'procedimento', modulo: 'retguarda.soma_segura' }
  )
  assert.ok(
    instrumentada.pontos.some((ponto) => ponto.modulo === 'retguarda.soma_segura')
  )
  assert.ok(
    instrumentada.parametros.some(
      (parametro) => parametro.nome === PARAMETRO_RETORNO_FUNCAO
    )
  )
})

test('recusa function sem RETURN ou sem BEGIN', () => {
  assert.throws(
    () =>
      funcaoComoProcedimento(
        'CREATE FUNCTION f() RETURNS INT RETURN 1',
        'db',
        'tmp'
      ),
    /BEGIN\.\.\.END/i
  )

  assert.throws(
    () =>
      funcaoComoProcedimento(
        'CREATE FUNCTION f() RETURNS INT BEGIN SET @x = 1; END',
        'db',
        'tmp'
      ),
    /RETURN/i
  )
})
