import type { TipoObjeto } from './tipos'

/**
 * Modelos de DDL usados pelo menu de contexto da árvore. Os identificadores
 * ficam em inglês porque SQL é escrito assim; o usuário ajusta antes de rodar.
 */
export function modeloCriacao(tipo: TipoObjeto, banco: string): string {
  const ref = (nome: string): string => `\`${banco}\`.\`${nome}\``

  switch (tipo) {
    case 'tabela':
      return `CREATE TABLE ${ref('new_table')} (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;`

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
      return `CREATE TRIGGER ${ref('new_trigger')}
BEFORE INSERT ON ${ref('table_name')}
FOR EACH ROW
BEGIN
  -- body
END;`

    case 'evento':
      return `CREATE EVENT ${ref('new_event')}
ON SCHEDULE EVERY 1 DAY
DO
BEGIN
  -- body
END;`
  }
}
