import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dividirDeclaracoes } from '../src/shared/sql.ts'

function textos(sql: string): string[] {
  return dividirDeclaracoes(sql).map((d) => sql.slice(d.inicio, d.fim).trim())
}

test('não fatia rotina com IF como primeira instrução do REPEAT', () => {
  const sql = [
    'DROP PROCEDURE IF EXISTS p;',
    `CREATE PROCEDURE p()
BEGIN
  DECLARE v INT DEFAULT 0;
  local: BEGIN
    REPEAT
      IF v > 0 THEN
        SET v = v + 1;
      END IF;
      SET v = v + 1;
    UNTIL v >= 10
    END REPEAT;
  END local;
END;`
  ].join('\n')
  const partes = textos(sql)
  assert.equal(partes.length, 2)
  assert.match(partes[1], /END local;[\s\S]*END;$/)
})

test('IF (cond) THEN é bloco; IF(...) em expressão é função', () => {
  const sql = [
    'SET x = IF(a > 0, 1, 2);',
    'IF (a > 0) THEN',
    '  SET x = IF(a > 9, 3, 4);',
    'END IF;',
    'SELECT 1;'
  ].join('\n')
  const partes = textos(sql)
  assert.equal(partes.length, 3)
  assert.match(partes[1], /END IF;$/)
})

test('bloco comentado sem END IF não afeta a profundidade', () => {
  const sql = [
    '/*',
    'IF x THEN',
    '  SET y = 1;',
    '*/',
    'SELECT 1;',
    '-- IF x THEN',
    '--   SET y = 2;',
    'SELECT 2;'
  ].join('\n')
  assert.equal(textos(sql).length, 2)
})

test('END IF comentado dentro de IF real não fecha o bloco', () => {
  const sql = [
    'CREATE PROCEDURE p()',
    'BEGIN',
    '  IF x THEN',
    '    -- END IF;',
    '    SET y = 1;',
    '  END IF;',
    'END;'
  ].join('\n')
  const partes = textos(sql)
  assert.equal(partes.length, 1)
})

test('END com comentário antes do qualificador fecha o bloco', () => {
  const sql = [
    'CREATE PROCEDURE p()',
    'BEGIN',
    '  IF x THEN',
    '    SET y = 1;',
    '  END /* confere */ IF;',
    'END;',
    'SELECT 1;'
  ].join('\n')
  const partes = textos(sql)
  assert.equal(partes.length, 2)
  assert.match(partes[0], /END;$/)
})

test('palavras de bloco dentro de string e comentário são ignoradas', () => {
  const sql = [
    "SET s = 'END IF; BEGIN'; -- END REPEAT",
    'SELECT 1;'
  ].join('\n')
  assert.equal(textos(sql).length, 2)
})
