import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ddlPareceInstrumentada,
  extrairProcedureDeSql,
  gerarNomeTemporario,
  instrumentarProcedure,
  reescreverExpressao,
  renomearProcedure
} from '../src/shared/instrumentador-procedure.ts'

const PROCEDURE = `CREATE PROCEDURE db.p(IN x INT, OUT y INT, INOUT z INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  SET v = x + 1;
  IF v > 5 THEN
    SET y = v;
  ELSE
    SET y = 0;
  END IF;
  WHILE v < 10 DO
    SET v = v + 1;
  END WHILE;
  CASE v
    WHEN 10 THEN SET z = 1;
    ELSE SET z = 2;
  END CASE;
  CALL helper(v, y);
END`

test('instrumenta parâmetros, controle de fluxo e CALL', () => {
  const resultado = instrumentarProcedure('db', 'p', PROCEDURE)

  assert.match(resultado.ddl, /CALL ohmy_dbg\.trace\('enter'/)
  assert.match(resultado.ddl, /CALL ohmy_dbg\.checkpoint\('before'/)
  assert.match(resultado.ddl, /SET @ohmy_dbg_v_x = `x`/)
  assert.match(resultado.ddl, /CONCAT\('x=', IFNULL\(HEX\(/)
  assert.doesNotMatch(resultado.ddl, /JSON_OBJECT/)
  assert.doesNotMatch(
    resultado.ddl,
    /DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;/
  )

  assert.deepEqual(
    resultado.parametros.map((parametro) => [
      parametro.nome,
      parametro.modo,
      parametro.tipo
    ]),
    [
      ['x', 'IN', 'INT'],
      ['y', 'OUT', 'INT'],
      ['z', 'INOUT', 'INT']
    ]
  )
  assert.ok(resultado.variaveis.includes('v'))
  assert.ok(resultado.pontos.length >= 6)
  assert.ok(resultado.pontos.every((ponto) => ponto.variaveis.includes('v')))
  assert.deepEqual(resultado.chamadas.map((chamada) => chamada.modulo), [
    'db.helper'
  ])
})

test('cerca CALL quando o callee também será instrumentado', () => {
  const resultado = instrumentarProcedure('db', 'p', PROCEDURE, {
    instrumentadas: ['db.p', 'db.helper']
  })

  assert.match(resultado.ddl, /CALL ohmy_dbg\.enter_frame\('db\.helper'/)
  assert.match(resultado.ddl, /CALL ohmy_dbg\.leave_frame\(\)/)
})

test('marca SIGNAL e RESIGNAL como pontos de exceção', () => {
  const resultado = instrumentarProcedure(
    'db',
    'p',
    `CREATE PROCEDURE db.p(IN x INT)
BEGIN
  IF x > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'falha';
  ELSE
    RESIGNAL;
  END IF;
END`
  )

  const sinais = resultado.pontos.filter((ponto) => ponto.tipo === 'signal')
  assert.equal(sinais.length, 2)
  assert.ok(sinais.every((ponto) => ponto.texto.toUpperCase().includes('SIGNAL')))
})

test('aceita várias variáveis na mesma linha e tipos com precisão', () => {
  const resultado = instrumentarProcedure(
    'db',
    'p',
    `CREATE PROCEDURE db.p()
BEGIN
  DECLARE chave, chavetmp VARCHAR(44) DEFAULT '';
  DECLARE total DECIMAL(10,2) DEFAULT 0;
  SET chave = 'a';
  SET chavetmp = chave;
  SET total = 1.5;
END`
  )

  assert.ok(resultado.variaveis.includes('chave'))
  assert.ok(resultado.variaveis.includes('chavetmp'))
  assert.ok(resultado.variaveis.includes('total'))
  assert.match(resultado.ddl, /DECLARE chave, chavetmp VARCHAR\(44\)/)
})

test('aceita cursores, condições e handlers; recusa SQL dinâmico', () => {
  const cursor = `CREATE PROCEDURE db.p()
BEGIN
  DECLARE v INT DEFAULT 0;
  DECLARE done INT DEFAULT 0;
  DECLARE c CURSOR FOR SELECT id FROM t;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;
  OPEN c;
  read_loop: LOOP
    FETCH c INTO v;
    IF done = 1 THEN LEAVE read_loop; END IF;
  END LOOP;
  CLOSE c;
END`
  const resultado = instrumentarProcedure('db', 'p', cursor)

  assert.match(resultado.ddl, /DECLARE c CURSOR FOR SELECT id FROM t;/)
  assert.match(
    resultado.ddl,
    /DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = 1;/
  )
  assert.ok(resultado.variaveis.includes('done'))
  assert.ok(!resultado.variaveis.includes('c'))
  assert.ok(resultado.pontos.some((ponto) => ponto.texto.startsWith('OPEN')))
  assert.ok(resultado.pontos.some((ponto) => ponto.texto.startsWith('FETCH')))
  assert.ok(resultado.pontos.some((ponto) => ponto.texto.startsWith('CLOSE')))
  assert.match(
    resultado.ddl,
    /DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;/
  )

  const handlerBloco = `CREATE PROCEDURE db.p()
BEGIN
  DECLARE done INT DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
  BEGIN
    SET done = 1;
    SET @x = 2;
  END;
  SET done = done + 1;
END`
  const comBloco = instrumentarProcedure('db', 'p', handlerBloco)
  assert.match(comBloco.ddl, /DECLARE CONTINUE HANDLER FOR SQLEXCEPTION/)
  assert.match(comBloco.ddl, /SET done = 1;/)
  assert.match(comBloco.ddl, /SET @x = 2;/)

  const condicao = `CREATE PROCEDURE db.p()
BEGIN
  DECLARE erro CONDITION FOR SQLSTATE '45000';
  DECLARE EXIT HANDLER FOR erro SET @x = 1;
  SET @x = 0;
END`
  assert.match(
    instrumentarProcedure('db', 'p', condicao).ddl,
    /DECLARE erro CONDITION FOR SQLSTATE '45000';/
  )

  const dinamico = `CREATE PROCEDURE p()
BEGIN
  PREPARE s FROM 'SELECT 1';
  EXECUTE s;
END`

  assert.throws(() => instrumentarProcedure('db', 'p', dinamico), /escopo/i)
})

test('captura exceções de runtime com handler e RESIGNAL', () => {
  const ddl = `CREATE PROCEDURE db.p()
BEGIN
  INSERT INTO t VALUES (1);
END`

  const comCaptura = instrumentarProcedure('db', 'p', ddl, {
    capturarExcecoes: true
  })
  assert.match(comCaptura.ddl, /DECLARE EXIT HANDLER FOR SQLEXCEPTION/)
  assert.match(comCaptura.ddl, /GET DIAGNOSTICS CONDITION 1/)
  assert.match(comCaptura.ddl, /CALL ohmy_dbg\.trace\('exception'/)
  assert.match(comCaptura.ddl, /RESIGNAL;/)

  const semCaptura = instrumentarProcedure('db', 'p', ddl)
  assert.doesNotMatch(semCaptura.ddl, /RESIGNAL;/)
})

test('extrai e renomeia CREATE PROCEDURE de um script de edição', () => {
  const script = `-- Editar: db.p
DROP PROCEDURE IF EXISTS \`db\`.\`p\`;

CREATE DEFINER=\`root\`@\`localhost\` PROCEDURE \`db\`.\`p\`(IN x INT)
BEGIN
  SET @x = x;
END;`

  const extraida = extrairProcedureDeSql(script)
  assert.ok(extraida)
  assert.equal(extraida.nome, 'p')
  assert.equal(extraida.banco, 'db')
  assert.equal(extraida.inicioLinha, 4)
  assert.match(extraida.ddl, /^CREATE DEFINER=/)
  assert.doesNotMatch(extraida.ddl, /DROP PROCEDURE/)

  const temporaria = gerarNomeTemporario(extraida.nome)
  assert.match(temporaria, /^__ohmy_dbg_p_/)
  assert.ok(temporaria.length <= 64)

  const renomeada = renomearProcedure(extraida.ddl, temporaria)
  assert.match(renomeada, new RegExp(`PROCEDURE \`db\`.\`${temporaria}\``))
  assert.doesNotMatch(renomeada, /PROCEDURE `db`\.`p`/)
})

test('reescreve variáveis preservando strings e recusando injeção', () => {
  assert.equal(
    reescreverExpressao('v + x', ['v', 'x']),
    '@ohmy_dbg_v_v + @ohmy_dbg_v_x'
  )
  assert.equal(
    reescreverExpressao("CONCAT('v=', v)", ['v']),
    "CONCAT('v=', @ohmy_dbg_v_v)"
  )
  assert.equal(
    reescreverExpressao('desconhecida + 1', ['v']),
    'desconhecida + 1'
  )
  assert.throws(() => reescreverExpressao('v; DROP TABLE t', ['v']), /SQL/i)
})

test('detecta DDL já instrumentado e nome temporário não colide com o original', () => {
  const original = instrumentarProcedure('db', 'p', PROCEDURE)
  assert.equal(ddlPareceInstrumentada(PROCEDURE), false)
  assert.equal(ddlPareceInstrumentada(original.ddl), true)

  const primeiro = gerarNomeTemporario('p')
  const segundo = gerarNomeTemporario('p')
  assert.notEqual(primeiro, segundo)
})
