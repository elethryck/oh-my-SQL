import type { TipoObjeto } from './tipos'

function referencia(banco: string, nome: string): string {
  return `\`${banco}\`.\`${nome}\``
}

function corpoTrigger(banco: string, nome: string, tabela: string): string {
  return `CREATE
    /*[DEFINER = { user | CURRENT_USER }]*/
    TRIGGER ${banco}.${nome} BEFORE/AFTER INSERT/UPDATE/DELETE
    ON ${tabela}
    FOR EACH ROW BEGIN

    END;`
}

/**
 * Modelos de DDL usados pelo menu de contexto da árvore. Os identificadores
 * ficam em inglês porque SQL é escrito assim; o usuário ajusta antes de rodar.
 */
export function modeloCriacao(
  tipo: TipoObjeto,
  banco: string,
  charset = 'utf8mb4'
): string {
  const ref = (nome: string): string => referencia(banco, nome)

  switch (tipo) {
    case 'tabela':
      return `CREATE TABLE ${ref('new_table')} (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = ${charset};`

    case 'view':
      return `CREATE OR REPLACE VIEW ${ref('new_view')} AS
SELECT 1 AS value;`

    case 'procedimento':
      return `CREATE PROCEDURE ${ref('new_procedure')}(IN param INT)
BEGIN
  SELECT param AS value;
END;`

    case 'funcao':
      return `CREATE FUNCTION ${ref('new_function')}(param INT)
RETURNS INT
DETERMINISTIC
BEGIN
  RETURN param;
END;`

    case 'trigger':
      return corpoTrigger(
        banco,
        '<TABLE_NAME>_EVENT_ACTION',
        `${banco}.<TABLE_NAME>`
      )

    case 'evento':
      return `CREATE EVENT ${ref('new_event')}
ON SCHEDULE EVERY 1 DAY
DO
BEGIN
  -- body
END;`
  }
}

/** Scaffold de trigger já vinculado à tabela escolhida na árvore. */
export function modeloTriggerTabela(banco: string, tabela: string): string {
  return corpoTrigger(banco, `${tabela}_EVENT_ACTION`, `${banco}.${tabela}`)
}
