/**
 * Formatador de SQL (MySQL) usado pelo atalho F12.
 *
 * Regras:
 * - uma cláusula por linha (SELECT, FROM, WHERE, GROUP BY…);
 * - campos e listas um por linha, com recuo de 2 espaços;
 * - nada de quebra dentro de parênteses: parâmetros de função e listas
 *   `IN (...)` continuam inteiros (as listas de colunas do `INSERT` e do
 *   `CREATE TABLE` são as exceções, uma por linha);
 * - `AND` e `OR` sempre no início da linha, recuados;
 * - `AND` de `BETWEEN … AND …` não quebra;
 * - palavras-chave e funções conhecidas em maiúsculas.
 */

const PALAVRAS = new Set(
  (
    'SELECT FROM WHERE GROUP BY ORDER HAVING LIMIT OFFSET UNION ALL DISTINCT AS AND OR NOT ' +
    'NULL IS IN LIKE BETWEEN EXISTS CASE WHEN THEN ELSE END JOIN INNER LEFT RIGHT FULL OUTER ' +
    'CROSS ON USING INSERT INTO VALUES UPDATE SET DELETE CREATE ALTER DROP TABLE VIEW INDEX ' +
    'PRIMARY KEY FOREIGN UNIQUE REFERENCES DEFAULT AUTO_INCREMENT ENGINE CHARSET COLLATE TRUNCATE ' +
    'ADD COLUMN MODIFY CHANGE RENAME TO AFTER FIRST CONSTRAINT CHECK CASCADE RESTRICT ACTION ' +
    'TEMPORARY DEFINER INVOKER SECURITY DETERMINISTIC CONTAINS LANGUAGE SQL READS WRITES ' +
    'MODIFIES COMMENT ALGORITHM DEFINITION HANDLER CONDITION SIGNAL RESIGNAL GET DIAGNOSTICS ' +
    'CURSOR FETCH OPEN CLOSE ITERATE LEAVE REPEAT UNTIL WHILE LOOP ' +
    'GRANT REVOKE UNLOCK START COMMIT ROLLBACK TRANSACTION SAVEPOINT RELEASE ANALYZE OPTIMIZE ' +
    'SHOW USE DATABASE PROCEDURE FUNCTION TRIGGER EVENT BEGIN DECLARE RETURN CALL DESCRIBE ' +
    'EXPLAIN ASC DESC TRUE FALSE REPLACE IGNORE DUPLICATE STRAIGHT_JOIN NATURAL LOCK SHARE ' +
    'MODE FOR OF WITH RECURSIVE OVER PARTITION WINDOW INTERVAL DIV MOD REGEXP RLIKE UNSIGNED ' +
    'SIGNED INT INTEGER BIGINT SMALLINT MEDIUMINT TINYINT DECIMAL NUMERIC FLOAT DOUBLE CHAR VARCHAR ' +
    'TEXT TINYTEXT MEDIUMTEXT LONGTEXT BLOB TINYBLOB MEDIUMBLOB LONGBLOB DATE DATETIME TIMESTAMP TIME YEAR BOOLEAN BOOL JSON ENUM BINARY BIT SERIAL ' +
    'CURRENT_TIMESTAMP CURRENT_DATE CURRENT_TIME LOCAL GLOBAL SESSION'
  ).split(/\s+/)
)

/** Devolve a palavra em maiúsculas quando é uma palavra-chave/função SQL. */
export function maiusculaPalavraSql(palavra: string): string | null {
  const maiuscula = palavra.toUpperCase()
  return PALAVRAS.has(maiuscula) || FUNCOES.has(maiuscula) ? maiuscula : null
}

const FUNCOES = new Set(
  (
    'COUNT SUM AVG MIN MAX COALESCE IFNULL NULLIF NOW CURDATE CURTIME DATE_FORMAT STR_TO_DATE ' +
    'CONCAT CONCAT_WS LENGTH CHAR_LENGTH SUBSTRING SUBSTR TRIM LTRIM RTRIM UPPER LOWER ROUND ' +
    'FLOOR CEIL CEILING ABS CAST CONVERT IF GROUP_CONCAT JSON_EXTRACT JSON_UNQUOTE JSON_OBJECT ' +
    'JSON_ARRAY ROW_NUMBER RANK DENSE_RANK LAG LEAD FIRST_VALUE LAST_VALUE NTILE DATE_ADD ' +
    'DATE_SUB DATEDIFF TIMESTAMPDIFF UNIX_TIMESTAMP FROM_UNIXTIME LAST_INSERT_ID FOUND_ROWS ' +
    'UUID REPLACE LOCATE INSTR LPAD RPAD REVERSE FORMAT ' +
    'CURRENT_TIMESTAMP CURRENT_DATE CURRENT_TIME CURRENT_USER LOCALTIME LOCALTIMESTAMP ' +
    'UTC_TIMESTAMP UTC_DATE UTC_TIME SESSION_USER SYSTEM_USER DATE TIME TIMESTAMP YEAR ' +
    'CHAR BINARY TRUNCATE INSERT LEFT RIGHT DATABASE SCHEMA'
  ).split(/\s+/)
)

/** Cláusulas que sempre começam uma nova linha. */
const CLAUSULAS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'GROUP BY',
  'ORDER BY',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'UNION',
  'UNION ALL',
  'UNION DISTINCT',
  'INSERT INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE FROM',
  'JOIN',
  'INNER JOIN',
  'LEFT JOIN',
  'LEFT OUTER JOIN',
  'RIGHT JOIN',
  'RIGHT OUTER JOIN',
  'CROSS JOIN',
  'STRAIGHT_JOIN',
  'WINDOW',
  'WITH',
  'RETURNING'
])

/**
 * Recuo de cada cláusula no estilo Oracle: `FROM`/`WHERE` recuados para
 * terminar na mesma coluna de `SELECT`, `JOIN` alinhado sob a primeira tabela,
 * `AND`/`OR` sob o `WHERE`.
 */
const INDENTE_CLAUSULA: Record<string, number> = {
  SELECT: 0,
  FROM: 2,
  WHERE: 1,
  HAVING: 0,
  'GROUP BY': 1,
  'ORDER BY': 1,
  LIMIT: 1,
  OFFSET: 1,
  UNION: 0,
  'UNION ALL': 0,
  'UNION DISTINCT': 0,
  'INSERT INTO': 0,
  VALUES: 0,
  UPDATE: 0,
  SET: 3,
  'DELETE FROM': 0,
  JOIN: 7,
  'INNER JOIN': 7,
  'LEFT JOIN': 7,
  'LEFT OUTER JOIN': 7,
  'RIGHT JOIN': 7,
  'RIGHT OUTER JOIN': 7,
  'CROSS JOIN': 7,
  STRAIGHT_JOIN: 7,
  WINDOW: 1,
  WITH: 0,
  RETURNING: 1
}

/**
 * Coluna de alinhamento das listas: os campos seguintes ficam sob o primeiro
 * item (depois de `SELECT `, `  FROM `, ` GROUP BY `…).
 */
const COLUNA_LISTA: Record<string, number> = {
  SELECT: 7,
  FROM: 7,
  'GROUP BY': 10,
  'ORDER BY': 11,
  SET: 7,
  VALUES: 7,
  UPDATE: 7
}

interface Token {
  tipo: 'palavra' | 'numero' | 'texto' | 'identificador' | 'simbolo' | 'comentario'
  valor: string
  inicio: number
  fim: number
}

const OPERADORES = [
  '<=>',
  '->>',
  '>=',
  '<=',
  '<>',
  '!=',
  '||',
  '&&',
  ':=',
  '->',
  '=',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%'
]

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = []
  let i = 0

  while (i < texto.length) {
    const atual = texto[i]

    if (/\s/.test(atual)) {
      i++
      continue
    }

    if ((atual === '-' && texto[i + 1] === '-') || atual === '#') {
      const fim = texto.indexOf('\n', i)
      const limite = fim === -1 ? texto.length : fim
      tokens.push({
        tipo: 'comentario',
        valor: texto.slice(i, limite).trimEnd(),
        inicio: i,
        fim: limite
      })
      i = limite
      continue
    }

    if (atual === '/' && texto[i + 1] === '*') {
      const fim = texto.indexOf('*/', i + 2)
      const limite = fim === -1 ? texto.length : fim + 2
      tokens.push({
        tipo: 'comentario',
        // CRLF (arquivo Windows) vira LF dentro do comentário, como no resto
        // da saída — senão cada linha do bloco termina com \r.
        valor: texto.slice(i, limite).replace(/\r\n?/g, '\n'),
        inicio: i,
        fim: limite
      })
      i = limite
      continue
    }

    if (atual === "'" || atual === '"' || atual === '`') {
      let fim = i + 1

      while (fim < texto.length) {
        if (texto[fim] === '\\') {
          fim += 2
          continue
        }
        if (texto[fim] === atual) {
          if (atual !== '`' && texto[fim + 1] === atual) {
            fim += 2
            continue
          }
          fim++
          break
        }
        fim++
      }

      tokens.push({
        tipo: atual === '`' ? 'identificador' : 'texto',
        valor: texto.slice(i, fim),
        inicio: i,
        fim
      })
      i = fim
      continue
    }

    if (/[0-9]/.test(atual)) {
      let fim = i
      while (fim < texto.length && /[0-9.eE]/.test(texto[fim])) {
        if (/[eE]/.test(texto[fim]) && /[+-]/.test(texto[fim + 1] ?? '')) fim++
        fim++
      }
      tokens.push({ tipo: 'numero', valor: texto.slice(i, fim), inicio: i, fim })
      i = fim
      continue
    }

    if (atual === '@') {
      // Variável de sessão/global (`@var`, `@@sql_mode`): um token só, para o
      // formatador não espaçar `@ @ sql_mode`. Sem nome logo depois (o `@` do
      // DEFINER=`usuario`@`host`), é símbolo colado dos dois lados.
      let fim = i + 1
      if (texto[fim] === '@') fim++
      const inicioNome = fim
      while (fim < texto.length && /[A-Za-z0-9_$]/.test(texto[fim])) fim++
      if (fim > inicioNome) {
        tokens.push({ tipo: 'palavra', valor: texto.slice(i, fim), inicio: i, fim })
      } else {
        tokens.push({ tipo: 'simbolo', valor: '@', inicio: i, fim: i + 1 })
        fim = i + 1
      }
      i = fim
      continue
    }

    if (/[A-Za-z_$]/.test(atual)) {
      let fim = i
      while (fim < texto.length && /[A-Za-z0-9_$]/.test(texto[fim])) fim++
      tokens.push({ tipo: 'palavra', valor: texto.slice(i, fim), inicio: i, fim })
      i = fim
      continue
    }

    const operador = OPERADORES.find((op) => texto.startsWith(op, i))
    if (operador) {
      tokens.push({
        tipo: 'simbolo',
        valor: operador,
        inicio: i,
        fim: i + operador.length
      })
      i += operador.length
      continue
    }

    tokens.push({ tipo: 'simbolo', valor: atual, inicio: i, fim: i + 1 })
    i++
  }

  return tokens
}

function clausulaComposta(
  tokens: Token[],
  indice: number
): { texto: string; consumidos: number } | null {
  const palavra = tokens[indice]?.tipo === 'palavra' ? tokens[indice].valor.toUpperCase() : ''
  const proxima =
    tokens[indice + 1]?.tipo === 'palavra' ? tokens[indice + 1].valor.toUpperCase() : ''
  const terceira =
    tokens[indice + 2]?.tipo === 'palavra' ? tokens[indice + 2].valor.toUpperCase() : ''

  if (palavra === 'GROUP' && proxima === 'BY') return { texto: 'GROUP BY', consumidos: 2 }
  if (palavra === 'ORDER' && proxima === 'BY') return { texto: 'ORDER BY', consumidos: 2 }

  if (palavra === 'UNION' && (proxima === 'ALL' || proxima === 'DISTINCT')) {
    return { texto: `UNION ${proxima}`, consumidos: 2 }
  }

  if (palavra === 'INSERT' && proxima === 'INTO') return { texto: 'INSERT INTO', consumidos: 2 }
  if (palavra === 'DELETE' && proxima === 'FROM') return { texto: 'DELETE FROM', consumidos: 2 }

  if (['INNER', 'LEFT', 'RIGHT', 'CROSS'].includes(palavra)) {
    if (proxima === 'JOIN') return { texto: `${palavra} JOIN`, consumidos: 2 }
    if (palavra !== 'CROSS' && proxima === 'OUTER' && terceira === 'JOIN') {
      return { texto: `${palavra} OUTER JOIN`, consumidos: 3 }
    }
  }

  return null
}

/**
 * Divide uma lista já formatada por vírgulas de nível zero. Usado para colocar
 * cada coluna do INSERT em uma linha sem quebrar parâmetros de funções.
 */
function dividirItens(texto: string): string[] {
  const tokens = tokenizar(texto)
  const partes: string[] = []
  let profundidade = 0
  let inicio = 0

  for (const token of tokens) {
    if (token.tipo !== 'simbolo') continue

    if (token.valor === '(') {
      profundidade++
      continue
    }

    if (token.valor === ')') {
      profundidade = Math.max(0, profundidade - 1)
      continue
    }

    if (token.valor === ',' && profundidade === 0) {
      const parte = texto.slice(inicio, token.inicio).trim()
      if (parte) partes.push(parte)
      inicio = token.fim
    }
  }

  const resto = texto.slice(inicio).trim()
  if (resto) partes.push(resto)
  return partes
}

/**
 * INSERT [IGNORE] INTO tabela (a, b, c): o formatador genérico mantém a lista
 * de colunas inteira na mesma linha. Aqui ela vira uma coluna por linha,
 * mantendo parâmetros de funções e listas `IN (...)` intactos.
 */
function quebrarColunasInsert(texto: string): string {
  const linhas = texto.split('\n')
  const posicao = linhas.findIndex((linha) => /^INSERT\b/i.test(linha))
  if (posicao < 0) return texto

  const primeira = linhas[posicao]
  const abre = primeira.indexOf('(')
  const fecha = primeira.lastIndexOf(')')
  if (abre < 0 || fecha <= abre) return texto

  const dentro = primeira.slice(abre + 1, fecha)
  const colunas = dividirItens(dentro)
  if (colunas.length < 2) return texto

  const prefixo = primeira.slice(0, abre).trimEnd()
  const sufixo = primeira.slice(fecha + 1).trim()
  const novas = [`${prefixo} (`]

  colunas.forEach((coluna, indice) => {
    novas.push(`  ${coluna}${indice < colunas.length - 1 ? ',' : ''}`)
  })

  novas.push(`)${sufixo ? ` ${sufixo}` : ''}`)
  return [
    ...linhas.slice(0, posicao),
    ...novas,
    ...linhas.slice(posicao + 1)
  ].join('\n')
}

/** Tipos cujo `(...)` de parâmetros cola no nome (`INT(8)`, `DOUBLE(10,2)`). */
const TIPOS_COM_PARAMETROS = new Set([
  'INT',
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'MEDIUMINT',
  'TINYINT',
  'DECIMAL',
  'NUMERIC',
  'FLOAT',
  'DOUBLE',
  'REAL',
  'BIT',
  'CHAR',
  'VARCHAR',
  'BINARY',
  'VARBINARY',
  'ENUM',
  'SET',
  'YEAR'
])

/**
 * Normaliza um item da lista do CREATE TABLE remontando dos tokens: cola os
 * parâmetros de tipo (`INT (8)` → `INT(8)`, `DOUBLE (10, 2)` →
 * `DOUBLE(10,2)`) sem tocar em strings/comentários, ao contrário de regex.
 */
function normalizarDefinicaoColuna(texto: string): string {
  const tokens = tokenizar(texto)
  let saida = ''
  let profundidade = 0
  let semEspaco = false

  function anexar(valor: string, colado = false): void {
    if (!saida) {
      saida = valor
      semEspaco = false
      return
    }
    if (semEspaco) {
      saida += valor
      semEspaco = false
      return
    }
    if (/\s$/.test(saida)) {
      saida += valor
      return
    }
    const ultimo = saida[saida.length - 1]
    const colar = colado || ultimo === '(' || ultimo === '.' || ultimo === '@' || /^[,;.)]/.test(valor)
    saida += colar ? valor : ` ${valor}`
  }

  tokens.forEach((token, indice) => {
    if (token.tipo === 'simbolo' && token.valor === '(') {
      const anterior = tokens[indice - 1]
      const nome = anterior?.valor.toUpperCase() ?? ''
      const colar =
        anterior !== undefined &&
        (anterior.tipo === 'identificador' ||
          (anterior.tipo === 'palavra' &&
            (TIPOS_COM_PARAMETROS.has(nome) ||
              FUNCOES.has(nome) ||
              !PALAVRAS.has(nome))))
      profundidade++
      anexar('(', colar)
      return
    }
    if (token.tipo === 'simbolo' && token.valor === ')') {
      profundidade = Math.max(0, profundidade - 1)
      anexar(')', true)
      return
    }
    if (token.tipo === 'simbolo' && token.valor === ',') {
      anexar(',', true)
      if (profundidade > 0) semEspaco = true
      return
    }
    if (token.tipo === 'palavra') {
      const maiuscula = token.valor.toUpperCase()
      anexar(PALAVRAS.has(maiuscula) || FUNCOES.has(maiuscula) ? maiuscula : token.valor)
      return
    }
    anexar(token.valor)
  })

  return saida
}

/**
 * CREATE TABLE t (coluna, coluna, PRIMARY KEY (...), KEY ...): a lista de
 * colunas é a exceção à regra de não quebrar dentro de parênteses — uma por
 * linha, como no INSERT — com as opções de tabela na linha do `)` de fecha.
 * Sem lista entre parênteses (AS SELECT/LIKE), não mexe.
 */
function quebrarColunasCreateTable(texto: string): string {
  const linhas = texto.split('\n')
  const saida: string[] = []

  for (const linha of linhas) {
    if (!/^CREATE\s+(?:TEMPORARY\s+)?TABLE\b/i.test(linha)) {
      saida.push(linha)
      continue
    }

    const tokens = tokenizar(linha)
    const indiceAbre = tokens.findIndex(
      (token) => token.tipo === 'simbolo' && token.valor === '('
    )
    if (indiceAbre < 0) {
      saida.push(linha)
      continue
    }

    let profundidade = 0
    let fecha: (typeof tokens)[number] | undefined
    for (let i = indiceAbre; i < tokens.length; i++) {
      const token = tokens[i]
      if (token.valor === '(') profundidade++
      else if (token.valor === ')') {
        profundidade--
        if (profundidade === 0) {
          fecha = token
          break
        }
      }
    }
    const abre = tokens[indiceAbre]
    if (!fecha) {
      saida.push(linha)
      continue
    }

    const itens = dividirItens(linha.slice(abre.fim, fecha.inicio))
    if (itens.length < 2) {
      saida.push(linha)
      continue
    }

    const prefixo = linha.slice(0, abre.inicio).trimEnd()
    const sufixo = linha.slice(fecha.fim).trim()
    saida.push(`${prefixo} (`)
    itens.forEach((item, indice) => {
      saida.push(
        `  ${normalizarDefinicaoColuna(item)}${indice < itens.length - 1 ? ',' : ''}`
      )
    })
    saida.push(
      sufixo ? (sufixo.startsWith(';') ? `)${sufixo}` : `) ${sufixo}`) : ')'
    )
  }

  return saida.join('\n')
}

function formatarConsulta(texto: string): string {
  const tokens = tokenizar(texto)
  const linhas: string[] = []
  let linha = ''
  let recuo = 0
  const base = 0
  let profundidade = 0
  let colunaLista: number | null = null
  let dentroDeBetween = false

  function finalizarLinha(): void {
    const conteudo = linha.trim()
    if (conteudo) linhas.push(' '.repeat(recuo) + conteudo)
    linha = ''
  }

  function anexar(valor: string, colado = false): void {
    if (!linha) {
      linha = valor
      return
    }

    if (/\s$/.test(linha)) {
      linha += valor
      return
    }

    const ultimo = linha[linha.length - 1]
    const colar = colado || ultimo === '(' || ultimo === '.' || ultimo === '@' || /^[,;.)]/.test(valor)
    linha += colar ? valor : ` ${valor}`
  }

  function quebrarLinha(novoRecuo: number): void {
    finalizarLinha()
    recuo = novoRecuo
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]

    if (token.tipo === 'comentario') {
      quebrarLinha(base)
      anexar(token.valor)
      finalizarLinha()
      recuo = base
      continue
    }

    if (token.tipo === 'palavra') {
      const composta = clausulaComposta(tokens, i)
      const palavra = composta?.texto ?? token.valor.toUpperCase()

      if (composta) i += composta.consumidos - 1

      if (profundidade === 0 && palavra === 'BETWEEN') {
        dentroDeBetween = true
      }

      const ehClausula = profundidade === 0 && CLAUSULAS.has(palavra)

      // Dentro de parênteses não quebramos a linha, mas a cláusula composta
      // precisa ser preservada inteira (GROUP BY, ORDER BY, UNION ALL...).
      if (composta && !ehClausula) {
        anexar(composta.texto)
        continue
      }

      if (ehClausula) {
        // Estilo Oracle: FROM/WHERE recuados, JOIN sob a tabela, AND/OR sob WHERE.
        // No início da instrução (ex.: SET @x = 1 isolado) não há cláusula
        // anterior para alinhar: recuo zero.
        const noInicio = linhas.length === 0 && !linha.trim()
        quebrarLinha(noInicio ? 0 : (INDENTE_CLAUSULA[palavra] ?? 0))
        anexar(palavra)
        colunaLista = COLUNA_LISTA[palavra] ?? null
        continue
      }

      if (profundidade === 0 && (palavra === 'AND' || palavra === 'OR')) {
        // O AND de BETWEEN x AND y não é uma condição nova.
        if (dentroDeBetween && palavra === 'AND') {
          dentroDeBetween = false
          anexar(palavra)
          continue
        }

        // Alinhamento pela direita: AND e OR terminam na coluna do WHERE.
        quebrarLinha(palavra === 'AND' ? 3 : 4)
        anexar(palavra)
        continue
      }

      const maiuscula = PALAVRAS.has(palavra) || FUNCOES.has(palavra)
      anexar(maiuscula ? palavra : token.valor)
      continue
    }

    if (token.tipo === 'simbolo') {
      const valor = token.valor

      if (valor === '(') {
        // Funções conhecidas e desconhecidas ficam coladas no parêntese. Palavras
        // reservadas (`IN`, `VALUES`, `EXISTS`, `ON` etc.) mantêm o espaço.
        const anterior = tokens[i - 1]
        const nome = anterior?.valor.toUpperCase() ?? ''
        const chamada =
          anterior?.tipo === 'identificador' ||
          (anterior?.tipo === 'palavra' &&
            (FUNCOES.has(nome) || TIPOS_COM_PARAMETROS.has(nome) || !PALAVRAS.has(nome)))

        anexar('(', chamada)
        profundidade++
        continue
      }

      if (valor === ')') {
        profundidade = Math.max(0, profundidade - 1)
        anexar(')', true)
        continue
      }

      if (valor === ',') {
        anexar(',', true)
        if (profundidade === 0 && colunaLista !== null) quebrarLinha(colunaLista)
        continue
      }

      if (valor === ';') {
        anexar(';', true)
        profundidade = 0
        colunaLista = null
        dentroDeBetween = false
        finalizarLinha()
        linhas.push('')
        recuo = base
        continue
      }

      if (valor === '.' || valor === ':' || valor === '@') {
        anexar(valor, true)
        continue
      }

      if (OPERADORES.includes(valor)) {
        const anterior = tokens[i - 1]
        const proximo = tokens[i + 1]

        // Sinal negativo/positivo de literal não vira operador binário.
        const unario =
          (valor === '-' || valor === '+') &&
          (!anterior || (anterior.tipo === 'simbolo' && anterior.valor !== ')'))

        // `*` de COUNT(*), SELECT * e tabela.* não é multiplicação.
        const curinga =
          valor === '*' &&
          (!anterior ||
            anterior.valor === '(' ||
            anterior.valor === '.' ||
            anterior.valor === ',' ||
            proximo?.valor === ')')

        if (unario || curinga) {
          anexar(valor, true)
          continue
        }

        linha = `${linha.trimEnd()} ${valor} `
        continue
      }

      anexar(valor)
      continue
    }

    anexar(token.valor)
  }

  finalizarLinha()

  // Remove linhas vazias duplicadas e as do começo/fim.
  const limpas: string[] = []
  for (const atual of linhas) {
    if (atual === '' && (limpas.length === 0 || limpas[limpas.length - 1] === '')) continue
    limpas.push(atual)
  }
  while (limpas[limpas.length - 1] === '') limpas.pop()

  return limpas.join('\n')
}


const QUALIFICADORES_END = new Set(['IF', 'LOOP', 'WHILE', 'REPEAT', 'CASE'])

/** Separa scripts de topo respeitando BEGIN/END, IF/END IF e similares. */
function dividirScripts(texto: string): string[] {
  const tokens = tokenizar(texto)
  const partes: string[] = []
  const pilha: string[] = []
  let inicio = 0
  const primeiro = tokens.find((token) => token.tipo !== 'comentario')
  const primeiraPalavra =
    primeiro?.tipo === 'palavra' ? primeiro.valor.toUpperCase() : ''
  let emRotina =
    ['BEGIN', 'IF', 'WHILE', 'LOOP', 'REPEAT', 'CASE'].includes(primeiraPalavra)
  let inicioInstrucao = true

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]

    if (token.tipo === 'comentario') continue

    if (token.tipo === 'simbolo') {
      if (token.valor === ';') {
        if (pilha.length === 0) {
          const parte = texto.slice(inicio, token.fim)
          if (parte.trim()) partes.push(parte)
          inicio = token.fim
        }
        inicioInstrucao = true
      } else {
        inicioInstrucao = false
      }
      continue
    }

    if (token.tipo !== 'palavra') {
      inicioInstrucao = false
      continue
    }

    const palavra = token.valor.toUpperCase()

    if (pilha.length === 0 && palavra === 'CREATE') {
      const proximas = tokens
        .slice(i + 1, i + 12)
        .map((item) => (item.tipo === 'palavra' ? item.valor.toUpperCase() : ''))
      emRotina = proximas.some((item) =>
        ['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT'].includes(item)
      )
      inicioInstrucao = false
      continue
    }

    if (!emRotina && pilha.length === 0) {
      inicioInstrucao = false
      continue
    }

    if (palavra === 'BEGIN') {
      const proximo = tokens[i + 1]
      const transacao =
        proximo?.tipo === 'simbolo' && proximo.valor === ';'
      if (!transacao) pilha.push('begin')
      inicioInstrucao = true
      continue
    }

    if (palavra === 'IF' && inicioInstrucao) {
      pilha.push('if')
      inicioInstrucao = false
      continue
    }

    const anterior = tokens[i - 1]
    const rotulo = anterior?.tipo === 'simbolo' && anterior.valor === ':'

    if (palavra === 'WHILE' && (inicioInstrucao || rotulo)) {
      pilha.push('while')
      inicioInstrucao = false
      continue
    }

    if (palavra === 'LOOP' && (inicioInstrucao || rotulo)) {
      pilha.push('loop')
      inicioInstrucao = false
      continue
    }

    if (palavra === 'REPEAT' && (inicioInstrucao || rotulo)) {
      pilha.push('repeat')
      inicioInstrucao = false
      continue
    }

    if (palavra === 'CASE' && inicioInstrucao) {
      pilha.push('case')
      inicioInstrucao = false
      continue
    }

    if (palavra === 'END') {
      let qualificador = ''
      const proximo = tokens[i + 1]
      if (
        proximo?.tipo === 'palavra' &&
        QUALIFICADORES_END.has(proximo.valor.toUpperCase())
      ) {
        qualificador = proximo.valor.toUpperCase()
        i++
      }

      if (pilha.length > 0) {
        if (qualificador) {
          const tipo = qualificador.toLowerCase()
          const indice = pilha.lastIndexOf(tipo)
          if (indice >= 0) pilha.splice(indice, 1)
          else pilha.pop()
        } else {
          pilha.pop()
        }
      }

      if (pilha.length === 0) emRotina = false
      inicioInstrucao = true
      continue
    }

    if (
      palavra === 'ELSE' ||
      palavra === 'ELSEIF' ||
      palavra === 'THEN' ||
      palavra === 'DO'
    ) {
      inicioInstrucao = true
      continue
    }

    inicioInstrucao = false
  }

  const resto = texto.slice(inicio)
  if (resto.trim()) partes.push(resto)
  return partes
}

/** Formata uma rotina: BEGIN/IF/LOOP/WHILE/REPEAT com 4 espaços por nível. */
function formatarRotina(texto: string): string {
  const tokens = tokenizar(texto)
  const linhas: string[] = []
  let linha = ''
  let inicioInstrucao = true
  let esperandoThen = false
  let esperandoDo = false
  let caseDepth = 0

  function anexar(valor: string, colado = false): void {
    if (!linha) {
      linha = valor
      return
    }

    if (/\s$/.test(linha)) {
      linha += valor
      return
    }

    const ultimo = linha[linha.length - 1]
    const colar = colado || ultimo === '(' || ultimo === '.' || ultimo === '@' || /^[,;.)]/.test(valor)
    linha += colar ? valor : ` ${valor}`
  }

  function fecharLinha(): void {
    const conteudo = linha.trim()
    if (conteudo) linhas.push(conteudo)
    linha = ''
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]

    if (token.tipo === 'comentario') {
      fecharLinha()
      linhas.push(token.valor)
      inicioInstrucao = true
      continue
    }

    if (token.tipo === 'palavra') {
      const palavra = token.valor.toUpperCase()
      const anterior = tokens[i - 1]
      const rotulo = anterior?.tipo === 'simbolo' && anterior.valor === ':'

      if (palavra === 'BEGIN') {
        if (rotulo) {
          anexar('BEGIN')
        } else {
          fecharLinha()
          linhas.push('BEGIN')
        }
        fecharLinha()
        inicioInstrucao = true
        continue
      }

      if (palavra === 'IF' && inicioInstrucao) {
        fecharLinha()
        anexar('IF')
        esperandoThen = true
        inicioInstrucao = false
        continue
      }

      if (palavra === 'ELSEIF') {
        fecharLinha()
        anexar('ELSEIF')
        esperandoThen = true
        inicioInstrucao = false
        continue
      }

      if (palavra === 'ELSE' && (inicioInstrucao || caseDepth > 0)) {
        fecharLinha()
        linhas.push('ELSE')
        inicioInstrucao = true
        continue
      }

      if (palavra === 'WHILE' && (inicioInstrucao || rotulo)) {
        if (!rotulo) fecharLinha()
        anexar('WHILE')
        esperandoDo = true
        inicioInstrucao = false
        continue
      }

      if (palavra === 'LOOP' && (inicioInstrucao || rotulo)) {
        if (!rotulo) fecharLinha()
        anexar('LOOP')
        fecharLinha()
        inicioInstrucao = true
        continue
      }

      if (palavra === 'REPEAT' && (inicioInstrucao || rotulo)) {
        if (!rotulo) fecharLinha()
        anexar('REPEAT')
        fecharLinha()
        inicioInstrucao = true
        continue
      }

      if (palavra === 'CASE' && inicioInstrucao) {
        fecharLinha()
        anexar('CASE')
        caseDepth += 1
        inicioInstrucao = false
        continue
      }

      if (palavra === 'WHEN' && caseDepth > 0) {
        fecharLinha()
        anexar('WHEN')
        esperandoThen = true
        inicioInstrucao = false
        continue
      }

      if (palavra === 'THEN' && esperandoThen) {
        anexar('THEN')
        fecharLinha()
        esperandoThen = false
        inicioInstrucao = true
        continue
      }

      if (palavra === 'DO' && esperandoDo) {
        anexar('DO')
        fecharLinha()
        esperandoDo = false
        inicioInstrucao = true
        continue
      }

      if (palavra === 'END') {
        // END de CASE em expressão (ex.: SELECT CASE ... END) fica inline;
        // só fecha bloco no início de instrução ou dentro de um CASE-bloco.
        if (!inicioInstrucao && caseDepth === 0) {
          anexar('END')
          continue
        }
        fecharLinha()
        let qualificador = ''
        const proximo = tokens[i + 1]
        if (
          proximo?.tipo === 'palavra' &&
          QUALIFICADORES_END.has(proximo.valor.toUpperCase())
        ) {
          qualificador = proximo.valor.toUpperCase()
          i++
          if (qualificador === 'CASE') caseDepth = Math.max(0, caseDepth - 1)
        }

        anexar(`END${qualificador ? ` ${qualificador}` : ''}`)
        inicioInstrucao = true
        continue
      }

      if (palavra === 'UNTIL') {
        fecharLinha()
        anexar('UNTIL')
        inicioInstrucao = false
        continue
      }

      const maiuscula = PALAVRAS.has(palavra) || FUNCOES.has(palavra)
      anexar(maiuscula ? palavra : token.valor)
      inicioInstrucao = false
      continue
    }

    if (token.tipo === 'simbolo') {
      const valor = token.valor

      if (valor === '(') {
        const anterior = tokens[i - 1]
        const palavraAnterior =
          anterior?.tipo === 'palavra' ? anterior.valor.toUpperCase() : ''
        const semEspaco =
          anterior?.tipo === 'palavra' &&
          !['IF', 'WHILE', 'CASE', 'WHEN', 'UNTIL'].includes(palavraAnterior)
        anexar('(', semEspaco)
        continue
      }

      if (valor === ')') {
        anexar(')', true)
        continue
      }

      if (valor === ',') {
        anexar(',', true)
        continue
      }

      if (valor === '.' || valor === ':' || valor === '@') {
        anexar(valor, true)
        continue
      }

      if (valor === ';') {
        anexar(';', true)
        fecharLinha()
        inicioInstrucao = true
        continue
      }

      if (OPERADORES.includes(valor)) {
        const anterior = tokens[i - 1]
        const proximo = tokens[i + 1]
        const unario =
          (valor === '-' || valor === '+') &&
          (!anterior || (anterior.tipo === 'simbolo' && anterior.valor !== ')'))
        const curinga =
          valor === '*' &&
          (!anterior ||
            anterior.valor === '(' ||
            anterior.valor === '.' ||
            anterior.valor === ',' ||
            proximo?.valor === ')')

        if (unario || curinga) {
          anexar(valor, true)
          continue
        }

        linha = `${linha.trimEnd()} ${valor} `
        continue
      }

      anexar(valor)
      continue
    }

    anexar(token.valor)
  }

  fecharLinha()

  // Cada instrução do corpo ganha o layout de cláusulas (FROM/WHERE/AND,
  // lista do INSERT...), em vez de virar uma linha só até o `;`. Linhas de
  // bloco (BEGIN/IF/END...) seguem como estão.
  const expandidas: string[] = []
  for (const linha of linhas) {
    const conteudo = linha.trim()
    const ehBloco = /^(BEGIN|END|ELSE|IF\b|ELSEIF\b|WHILE\b|LOOP\b|REPEAT\b|CASE\b|WHEN\b|UNTIL\b)/i.test(
      conteudo
    )
    if (/;$/.test(conteudo) && !ehBloco) {
      const formatada = quebrarColunasInsert(formatarConsulta(conteudo)).split('\n')
      // A primeira linha é o início da instrução: o recuo de cláusula que ela
      // carrega (ex.: SET isolado com 7 espaços) não é relativo a nada.
      if (formatada.length > 0) formatada[0] = formatada[0].trimStart()
      expandidas.push(...formatada)
    } else {
      expandidas.push(linha)
    }
  }

  let nivel = 0
  const saida: string[] = []

  for (const original of expandidas) {
    const conteudo = original.trim()
    if (!conteudo) continue

    const upper = conteudo.toUpperCase()
    const fecha = /^(END|ELSE(?:IF)?|WHEN)\b/.test(upper)
    const nivelLinha = fecha ? Math.max(0, nivel - 1) : nivel

    // `original` (exceto as linhas de bloco) pode vir com o recuo relativo do
    // layout de cláusulas (`  FROM ...`); ele compõe com o recuo do bloco.
    saida.push(`${'    '.repeat(nivelLinha)}${original.replace(/^\s+$/, '')}`)

    if (/^END\b/.test(upper)) {
      nivel = Math.max(0, nivel - 1)
    } else if (/^ELSEIF\b/.test(upper)) {
      // Exibido em nivel - 1 (como ELSE), mas abre o próximo ramo: o nível
      // dos filhos continua o mesmo (sem isto tudo deriva +1 após o ELSEIF).
    } else if (
      /^(BEGIN|IF\b.*\bTHEN|ELSEIF\b.*\bTHEN|WHILE\b.*\bDO|LOOP\b|REPEAT\b|CASE\b)/.test(
        upper
      ) ||
      /^[A-Za-z0-9_$]+\s*:\s*(BEGIN|LOOP|REPEAT|WHILE)\b/.test(upper)
    ) {
      nivel += 1
    }
  }

  return saida.join('\n')
}

/**
 * Quebras de linha iniciais a preservar ao formatar um trecho. O formatter
 * remove o espaço em branco das pontas; sem devolvê-lo, formatar a segunda
 * instrução a cola na anterior.
 */
export function separadorLinhasIniciais(trecho: string): string {
  const prefixo = /^\s*/.exec(trecho)?.[0] ?? ''
  const quebras = prefixo.split('\n').length - 1
  return quebras > 0 ? '\n'.repeat(quebras) : ''
}

/**
 * Separador antes de uma instrução: preserva as linhas em branco existentes e,
 * quando a instrução vem logo depois de um `;` na mesma linha, acrescenta uma
 * quebra para ela não ficar colada na anterior.
 */
export function separadorEntreInstrucoes(
  trecho: string,
  anterior: string
): string {
  const separador = separadorLinhasIniciais(trecho)
  if (separador) return separador
  // Só sintetiza a quebra quando o `;` está imediatamente antes (mesma linha).
  // Se já há uma quebra entre eles, o espaço em branco pertence ao documento e
  // não deve ganhar outra linha (caso típico de formatar uma seleção).
  return /[;][ \t]*$/.test(anterior) ? '\n' : ''
}

/**
 * Separa scripts de topo, formata rotinas com indentação de blocos e garante
 * exatamente uma linha em branco entre scripts.
 */
export function formatarSql(texto: string): string {
  const partes = dividirScripts(texto)

  return partes
    .map((parte) => {
      const limpo = parte.trim()
      if (!limpo) return ''

      const cabecalho = limpo.slice(0, 300)
      const rotina =
        /\bCREATE\b[\s\S]*\b(PROCEDURE|FUNCTION|TRIGGER|EVENT)\b/i.test(cabecalho) ||
        /^(BEGIN|IF\b[\s\S]*?\bTHEN|WHILE\b[\s\S]*?\bDO|LOOP\b|REPEAT\b|CASE\b)/i.test(
          limpo
        )

      return rotina
        ? formatarRotina(limpo)
        : quebrarColunasCreateTable(quebrarColunasInsert(formatarConsulta(limpo)))
    })
    .filter(Boolean)
    .join('\n\n')
}
