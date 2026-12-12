import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ddlPareceInstrumentada,
  eventoComoProcedimento,
  extrairProcedureDeSql,
  gerarNomeTemporario,
  instrumentarProcedure,
  reescreverExpressao,
  renomearProcedure
} from '../src/shared/instrumentador-procedure.ts'
import {
  CRIAR_CHECKPOINT,
  CRIAR_ENTER_FRAME,
  CRIAR_LEAVE_FRAME,
  CRIAR_TRACE
} from '../src/main/db/debug-sql.ts'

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

test('valoresIniciais injeta SET após o DECLARE (replay)', () => {
  const resultado = instrumentarProcedure('db', 'p', PROCEDURE, {
    valoresIniciais: { v: '42', ausente: '1' }
  })
  assert.match(resultado.ddl, /DECLARE v INT DEFAULT 0;\n\s*SET `v` = '42';/)
  // Variável não declarada não gera SET solto.
  assert.doesNotMatch(resultado.ddl, /SET `ausente`/)
  // Sem a opção, nada muda.
  const normal = instrumentarProcedure('db', 'p', PROCEDURE)
  assert.doesNotMatch(normal.ddl, /SET `v` = '42'/)
})

test('instrumenta parâmetros, controle de fluxo e CALL', () => {
  const resultado = instrumentarProcedure('db', 'p', PROCEDURE)

  assert.match(resultado.ddl, /CALL ohmy_dbg\.trace\('enter'/)
  assert.match(resultado.ddl, /CALL ohmy_dbg\.checkpoint\('before'/)
  assert.doesNotMatch(resultado.ddl, /SET @ohmy_dbg_v_x = `x`/)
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

test('aceita precisão com espaço e comandos DDL/administrativos', () => {
  const ddl = `CREATE PROCEDURE db.p()
BEGIN
  DECLARE a, b DECIMAL(12, 2) DEFAULT 0;
  CREATE TEMPORARY TABLE tmp_t (v DOUBLE(10, 2));
  ALTER TABLE tmp_t ADD c INT;
  TRUNCATE tmp_t;
  DROP TEMPORARY TABLE IF EXISTS tmp_t;
  KILL 1;
  START TRANSACTION;
  COMMIT;
END`
  const resultado = instrumentarProcedure('db', 'p', ddl)
  assert.ok(resultado.variaveis.includes('a'))
  assert.ok(resultado.variaveis.includes('b'))
  assert.match(resultado.ddl, /CREATE TEMPORARY TABLE tmp_t/)
  assert.match(resultado.ddl, /ALTER TABLE tmp_t/)
  assert.match(resultado.ddl, /TRUNCATE tmp_t/)
  assert.match(resultado.ddl, /DROP TEMPORARY TABLE/)
  assert.match(resultado.ddl, /KILL 1/)
  assert.match(resultado.ddl, /START TRANSACTION/)
  assert.match(resultado.ddl, /COMMIT/)
})

test('preserva o rótulo de WHILE e LEAVE/ITERATE', () => {
  const ddl = `CREATE PROCEDURE db.p(INOUT x INT)
BEGIN
  laco: WHILE x < 10 DO
    SET x = x + 1;
    IF x = 3 THEN ITERATE laco; END IF;
    IF x = 8 THEN LEAVE laco; END IF;
  END WHILE laco;
END`
  const resultado = instrumentarProcedure('db', 'p', ddl)
  assert.match(resultado.ddl, /laco: WHILE .* DO/)
  assert.match(resultado.ddl, /END WHILE laco;/)
  assert.match(resultado.ddl, /ITERATE laco;/)
  assert.match(resultado.ddl, /LEAVE laco;/)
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

test('aceita cursores, condições, handlers e SQL dinâmico como caixa-preta', () => {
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

  const resultadoDinamico = instrumentarProcedure('db', 'p', dinamico)
  assert.ok(resultadoDinamico.pontos.some((ponto) => ponto.texto.startsWith('PREPARE')))
  assert.ok(resultadoDinamico.pontos.some((ponto) => ponto.texto.startsWith('EXECUTE')))
  assert.match(resultadoDinamico.ddl, /PREPARE s FROM 'SELECT 1';/)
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

test('instrumenta functions, triggers e events', () => {
  const funcao = `CREATE FUNCTION db.f(IN x INT) RETURNS INT DETERMINISTIC
BEGIN
  RETURN x + 1;
END`
  const resultadoFuncao = instrumentarProcedure('db', 'f', funcao, {
    tipo: 'funcao'
  })
  assert.equal(resultadoFuncao.parametros[0]?.nome, 'x')
  assert.ok(resultadoFuncao.pontos.some((ponto) => ponto.texto.startsWith('RETURN')))
  assert.match(resultadoFuncao.ddl, /RETURNS INT/)

  const trigger = `CREATE TRIGGER db.tr BEFORE INSERT ON db.t FOR EACH ROW
BEGIN
  SET NEW.id = 1;
END`
  const resultadoTrigger = instrumentarProcedure('db', 'tr', trigger, {
    tipo: 'trigger'
  })
  assert.deepEqual(resultadoTrigger.parametros, [])
  assert.ok(resultadoTrigger.pontos.some((ponto) => ponto.texto.startsWith('SET')))

  const evento = `CREATE EVENT db.e ON SCHEDULE EVERY 1 DAY DO
BEGIN
  SET @x = 1;
END`
  const resultadoEvento = instrumentarProcedure('db', 'e', evento, {
    tipo: 'evento'
  })
  assert.deepEqual(resultadoEvento.parametros, [])
  assert.ok(resultadoEvento.pontos.some((ponto) => ponto.texto.startsWith('SET')))
})

test('extrai e renomeia function, trigger e event', () => {
  const funcao = `CREATE FUNCTION db.f(IN x INT) RETURNS INT DETERMINISTIC
BEGIN
  RETURN x + 1;
END`
  const extraida = extrairProcedureDeSql(funcao)
  assert.equal(extraida?.tipo, 'funcao')
  const renomeada = renomearProcedure(extraida!.ddl, 'f_temp', 'funcao')
  assert.match(renomeada, /FUNCTION db\.`f_temp`/)

  const trigger = `CREATE TRIGGER db.tr BEFORE INSERT ON db.t FOR EACH ROW
BEGIN
  SET NEW.id = 1;
END`
  assert.equal(extrairProcedureDeSql(trigger)?.tipo, 'trigger')
  assert.match(renomearProcedure(trigger, 'tr_temp', 'trigger'), /TRIGGER db\.`tr_temp`/)

  const evento = `CREATE EVENT db.e ON SCHEDULE EVERY 1 DAY DO
BEGIN
  SET @x = 1;
END`
  assert.equal(extrairProcedureDeSql(evento)?.tipo, 'evento')
  assert.match(renomearProcedure(evento, 'e_temp', 'evento'), /EVENT db\.`e_temp`/)
})

test('converte event em procedure preservando as linhas', () => {
  const ddl = `CREATE DEFINER=\`root\`@\`localhost\` EVENT \`e\` ON SCHEDULE EVERY 1 DAY
DO BEGIN
  SET @x = 1;
  IF @x = 1 THEN
    SET @x = 2;
  END IF;
END`
  const convertido = eventoComoProcedimento(ddl, 'db', '__ohmy_dbg_e_t')
  assert.match(convertido, /^CREATE PROCEDURE `db`\.`__ohmy_dbg_e_t`\(\)/)
  const linhasOriginais = ddl.split('\n')
  const linhasConvertidas = convertido.split('\n')
  assert.equal(linhasConvertidas.length, linhasOriginais.length)
  assert.equal(linhasConvertidas[2], linhasOriginais[2])
  assert.equal(linhasConvertidas[4], linhasOriginais[4])

  const instrumentado = instrumentarProcedure(
    'db',
    '__ohmy_dbg_e_t',
    convertido,
    { modulo: 'db.e' }
  )
  assert.ok(
    instrumentado.pontos.every((ponto) => ponto.modulo === 'db.e')
  )
  assert.ok(instrumentado.pontos.some((ponto) => ponto.linha === 3))
})

test('frameProprio abre e fecha o frame dentro da rotina', () => {
  const ddl = `CREATE PROCEDURE db.p(IN x INT)
BEGIN
  SET @y = x;
END`
  const resultado = instrumentarProcedure('db', 'p', ddl, {
    frameProprio: true
  })
  const entrada = resultado.ddl.indexOf('ohmy_dbg.enter_frame')
  const traceEntrada = resultado.ddl.indexOf("trace('enter'")
  const traceSaida = resultado.ddl.indexOf("trace('exit'")
  const saida = resultado.ddl.lastIndexOf('ohmy_dbg.leave_frame')
  assert.ok(entrada > -1)
  assert.ok(entrada < traceEntrada)
  assert.ok(traceSaida < saida)
  // Bloco com handler desempilha o frame se exceção atravessar o callee.
  assert.match(
    resultado.ddl,
    /DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN CALL ohmy_dbg\.leave_frame\(\); RESIGNAL; END;/
  )
  assert.ok(resultado.ddl.indexOf('ohmy_dbg.leave_frame') < entrada)
})

test('DECLARE com NATIONAL/CHARACTER VARYING/LONG VARCHAR e SERIAL gera variáveis certas', () => {
  const ddl = `CREATE PROCEDURE db.p()
BEGIN
  DECLARE a, b NATIONAL VARCHAR(10);
  DECLARE c CHARACTER VARYING(20);
  DECLARE d LONG VARCHAR;
  DECLARE s SERIAL;
  SET a = 'x';
END`
  const resultado = instrumentarProcedure('db', 'p', ddl)

  assert.ok(resultado.variaveis.includes('a'))
  assert.ok(resultado.variaveis.includes('b'))
  assert.ok(resultado.variaveis.includes('c'))
  assert.ok(resultado.variaveis.includes('d'))
  assert.ok(resultado.variaveis.includes('s'))
  assert.doesNotMatch(resultado.ddl, /NATIONAL'/)
  assert.doesNotMatch(resultado.ddl, /CHARACTER'/)
  assert.doesNotMatch(resultado.ddl, /LONG'/)
})

test('gera o bloco que aplica a edição de variável no próximo checkpoint', () => {
  const ddl = `CREATE PROCEDURE db.p(INOUT v INT, IN x VARCHAR(20))
BEGIN
  SET v = v + 1;
END`
  const normal = instrumentarProcedure('db', 'p', ddl)
  assert.match(normal.ddl, /@ohmy_dbg_edit_aplicar = 1/)
  assert.match(normal.ddl, /IF @ohmy_dbg_edit_nome = 'v' THEN SET `v` = @ohmy_dbg_edit_result/)
  assert.match(normal.ddl, /SET @ohmy_dbg_edit_aplicar = 0/)

  const trace = instrumentarProcedure('db', 'p', ddl, {
    checkpoint: 'checkpoint_fn'
  })
  assert.doesNotMatch(trace.ddl, /@ohmy_dbg_edit_aplicar/)
})

test('chamadas ao engine têm a aridade das definições, inclusive em bloco aninhado', () => {
  // Regressão: o `enter` de BEGIN aninhado emitia 7 argumentos para o trace
  // de 9 parâmetros e o servidor respondia 1318 (Incorrect number of
  // arguments for PROCEDURE ohmy_dbg.trace). A contagem esperada é derivada
  // das definições reais em debug-sql.ts — mudar a assinatura do engine
  // passa a exigir atualizar todos os pontos de emissão.
  const contarAteFechar = (texto: string, inicioParenteses: number): number => {
    let i = inicioParenteses + 1
    let profundidade = 1
    let argumentos = 1
    let literal: string | null = null
    while (i < texto.length && profundidade > 0) {
      const caractere = texto[i]
      if (literal) {
        if (caractere === literal) {
          if (texto[i + 1] === literal) {
            i += 2
            continue
          }
          literal = null
        }
      } else if (caractere === "'") {
        literal = caractere
      } else if (caractere === '(') {
        profundidade++
      } else if (caractere === ')') {
        profundidade--
      } else if (caractere === ',' && profundidade === 1) {
        argumentos++
      }
      i++
    }
    return argumentos
  }

  const parametrosDe = (definicao: string, nome: string): number => {
    const abertura = definicao.indexOf(`${nome}(`)
    assert.ok(abertura > -1, `${nome} não encontrado na definição do engine`)
    return contarAteFechar(definicao, definicao.indexOf('(', abertura))
  }

  const contagensDeChamadas = (gerado: string, procedimento: string): number[] => {
    const marca = `CALL ohmy_dbg.${procedimento}(`
    const contagens: number[] = []
    let posicao = 0
    for (;;) {
      const inicio = gerado.indexOf(marca, posicao)
      if (inicio < 0) break
      contagens.push(contarAteFechar(gerado, inicio + marca.length - 1))
      posicao = inicio + marca.length
    }
    return contagens
  }

  const ddl = `CREATE PROCEDURE db.p(IN x INT)
BEGIN
  DECLARE v INT DEFAULT 0;
  BEGIN
    DECLARE w INT DEFAULT 1;
    SET v = w + 1;
  END;
  IF v > 0 THEN
    BEGIN
      DECLARE z INT DEFAULT 2;
      SET v = v + z;
    END;
  END IF;
  SET x = v;
END`

  const gerado = instrumentarProcedure('db', 'p', ddl).ddl
  const traces = contagensDeChamadas(gerado, 'trace')
  assert.ok(traces.length >= 4, 'esperava vários traces (raiz, aninhados, saída)')
  assert.deepEqual(new Set(traces), new Set([parametrosDe(CRIAR_TRACE, 'trace')]))

  const checkpoints = contagensDeChamadas(gerado, 'checkpoint')
  assert.ok(checkpoints.length >= 1, 'esperava checkpoints')
  assert.deepEqual(
    new Set(checkpoints),
    new Set([parametrosDe(CRIAR_CHECKPOINT, 'checkpoint')])
  )

  // Frame próprio (callee sob demanda) e exceção capturada emitem outras
  // procedures do engine: a guarda precisa cobri-las também.
  const comFrame = instrumentarProcedure('db', 'p', ddl, {
    frameProprio: true,
    capturarExcecoes: true
  }).ddl
  assert.deepEqual(
    new Set(contagensDeChamadas(comFrame, 'enter_frame')),
    new Set([parametrosDe(CRIAR_ENTER_FRAME, 'enter_frame')])
  )
  assert.deepEqual(
    new Set(contagensDeChamadas(comFrame, 'leave_frame')),
    new Set([parametrosDe(CRIAR_LEAVE_FRAME, 'leave_frame')])
  )
  assert.deepEqual(
    new Set(contagensDeChamadas(comFrame, 'trace')),
    new Set([parametrosDe(CRIAR_TRACE, 'trace')])
  )

  // checkpoint_fn (function/trigger) tem a mesma aridade da checkpoint.
  const fn = instrumentarProcedure('db', 'p', ddl, {
    checkpoint: 'checkpoint_fn'
  }).ddl
  assert.deepEqual(
    new Set(contagensDeChamadas(fn, 'checkpoint_fn')),
    new Set([parametrosDe(CRIAR_CHECKPOINT, 'checkpoint')])
  )
})
