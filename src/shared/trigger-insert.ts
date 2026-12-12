import type { ColunaTabelaTrigger } from './instrumentador-procedure'

/**
 * Leitor de INSERT para o mock de triggers.
 *
 * Extrai a tabela e os valores literais de um `INSERT` de uma linha, sem
 * executar nada. Valores que não são literais (funções, expressões, DEFAULT)
 * são devolvidos em `ignorados` para o usuário preencher manualmente.
 */

export interface ResultadoInsertTrigger {
  ok: true
  tipo: 'insert'
  tabelaBanco: string | null
  tabela: string
  colunas: string[]
  valores: Record<string, string>
  ignorados: string[]
}

export interface ErroInsertTrigger {
  ok: false
  erro: string
}

type Token =
  | { tipo: 'palavra'; valor: string; palavra: string; inicio: number; fim: number }
  | { tipo: 'numero'; valor: string; inicio: number; fim: number }
  | { tipo: 'string'; valor: string; inicio: number; fim: number }
  | { tipo: 'identificador'; valor: string; inicio: number; fim: number }
  | { tipo: 'simbolo'; valor: string; inicio: number; fim: number }

function tokenizar(sql: string): Token[] {
  const tokens: Token[] = []
  let i = 0

  while (i < sql.length) {
    const atual = sql[i]

    if (/\s/.test(atual)) {
      i++
      continue
    }

    if (atual === '-' && sql[i + 1] === '-') {
      const quebra = sql.indexOf('\n', i)
      i = quebra === -1 ? sql.length : quebra + 1
      continue
    }
    if (atual === '#') {
      const quebra = sql.indexOf('\n', i)
      i = quebra === -1 ? sql.length : quebra + 1
      continue
    }
    if (atual === '/' && sql[i + 1] === '*') {
      const fim = sql.indexOf('*/', i + 2)
      i = fim === -1 ? sql.length : fim + 2
      continue
    }

    if (atual === "'" || atual === '"') {
      const inicio = i
      i++
      while (i < sql.length) {
        if (sql[i] === '\\') {
          i += 2
          continue
        }
        if (sql[i] === atual) {
          if (sql[i + 1] === atual) {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      tokens.push({ tipo: 'string', valor: sql.slice(inicio, i), inicio, fim: i })
      continue
    }

    if (atual === '`') {
      const inicio = i
      i++
      while (i < sql.length) {
        if (sql[i] === '`') {
          if (sql[i + 1] === '`') {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      tokens.push({ tipo: 'identificador', valor: sql.slice(inicio, i), inicio, fim: i })
      continue
    }

    if (/[A-Za-z_]/.test(atual)) {
      const inicio = i
      while (i < sql.length && /[A-Za-z0-9_$]/.test(sql[i])) i++
      const valor = sql.slice(inicio, i)
      tokens.push({ tipo: 'palavra', valor, palavra: valor.toUpperCase(), inicio, fim: i })
      continue
    }

    if (/[0-9]/.test(atual)) {
      const inicio = i
      while (i < sql.length && /[0-9]/.test(sql[i])) i++
      if (sql[i] === '.') {
        i++
        while (i < sql.length && /[0-9]/.test(sql[i])) i++
      }
      if (sql[i] === 'e' || sql[i] === 'E') {
        const salvo = i
        i++
        if (sql[i] === '+' || sql[i] === '-') i++
        if (/[0-9]/.test(sql[i] ?? '')) {
          while (i < sql.length && /[0-9]/.test(sql[i])) i++
        } else {
          i = salvo
        }
      }
      tokens.push({ tipo: 'numero', valor: sql.slice(inicio, i), inicio, fim: i })
      continue
    }

    tokens.push({ tipo: 'simbolo', valor: atual, inicio: i, fim: i + 1 })
    i++
  }

  return tokens
}

function nomeToken(token: Token | undefined): string | null {
  if (!token) return null
  if (token.tipo === 'identificador') {
    return token.valor.slice(1, -1).replace(/``/g, '`')
  }
  if (token.tipo === 'palavra') return token.valor
  return null
}

const ESCAPES: Record<string, string> = {
  '0': '\0',
  "'": "'",
  '"': '"',
  b: '\b',
  n: '\n',
  r: '\r',
  t: '\t',
  Z: '\x1a',
  '\\': '\\'
}

function desfazerLiteral(bruto: string): string {
  const aspa = bruto[0]
  let conteudo = bruto.slice(1, -1)
  conteudo = conteudo.split(aspa + aspa).join(aspa)
  conteudo = conteudo.replace(/\\(.)/g, (original, caractere: string) => {
    return ESCAPES[caractere] ?? caractere ?? original
  })
  return conteudo
}

function valorString(token: Token): string {
  return desfazerLiteral(token.valor)
}

function lerLiteral(tokens: Token[]): string | null {
  const limpos = tokens.filter(
    (token) => !(token.tipo === 'simbolo' && token.valor === ';')
  )
  if (limpos.length === 1) {
    const token = limpos[0]
    if (token.tipo === 'string') return valorString(token)
    if (token.tipo === 'numero') return token.valor
    if (token.tipo === 'palavra') {
      if (token.palavra === 'NULL') return ''
      if (token.palavra === 'TRUE') return '1'
      if (token.palavra === 'FALSE') return '0'
    }
    return null
  }
  if (
    limpos.length === 2 &&
    limpos[0].tipo === 'simbolo' &&
    (limpos[0].valor === '-' || limpos[0].valor === '+') &&
    limpos[1].tipo === 'numero'
  ) {
    return `${limpos[0].valor}${limpos[1].valor}`
  }
  return null
}

function erro(mensagem: string): ErroInsertTrigger {
  return { ok: false, erro: mensagem }
}

export function lerInsertTrigger(
  sql: string
): ResultadoInsertTrigger | ErroInsertTrigger {
  const tokens = tokenizar(sql)
  let i = 0

  while (
    tokens[i]?.tipo === 'simbolo' &&
    (tokens[i] as { valor: string }).valor === ';'
  ) {
    i++
  }

  const palavra = (indice: number): string =>
    tokens[indice]?.tipo === 'palavra'
      ? (tokens[indice] as { palavra: string }).palavra
      : ''

  if (palavra(i) === 'REPLACE') {
    return erro('Use INSERT; REPLACE não é suportado.')
  }
  if (palavra(i) !== 'INSERT') {
    return erro('O texto precisa começar com INSERT.')
  }
  i++

  while (i < tokens.length) {
    const atual = palavra(i)
    if (
      atual === 'LOW_PRIORITY' ||
      atual === 'DELAYED' ||
      atual === 'HIGH_PRIORITY' ||
      atual === 'IGNORE'
    ) {
      i++
      continue
    }
    if (atual === 'INTO') {
      i++
    }
    break
  }

  const primeiro = nomeToken(tokens[i])
  if (!primeiro) return erro('Tabela do INSERT não encontrada.')
  i++

  let tabelaBanco: string | null = null
  let tabela = primeiro
  if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === '.') {
    i++
    const segundo = nomeToken(tokens[i])
    if (!segundo) return erro('Tabela do INSERT não encontrada.')
    tabelaBanco = primeiro
    tabela = segundo
    i++
  }

  const colunas: string[] = []
  const valoresBrutos: Token[][] = []

  if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === '(') {
    i++
    while (i < tokens.length) {
      if (tokens[i].tipo === 'simbolo' && tokens[i].valor === ')') break
      const nome = nomeToken(tokens[i])
      if (!nome) return erro('Lista de colunas inválida.')
      colunas.push(nome)
      i++
      if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === ',') {
        i++
        continue
      }
      break
    }
    if (!(tokens[i]?.tipo === 'simbolo' && tokens[i].valor === ')')) {
      return erro('Lista de colunas não fechada.')
    }
    i++

    if (palavra(i) !== 'VALUES' && palavra(i) !== 'VALUE') {
      return erro('Use VALUES (...) após a lista de colunas.')
    }
    i++
    if (!(tokens[i]?.tipo === 'simbolo' && tokens[i].valor === '(')) {
      return erro('Valores do INSERT não encontrados.')
    }
    i++

    let atual: Token[] = []
    let profundidade = 0
    let fechou = false
    while (i < tokens.length) {
      const token = tokens[i]
      if (token.tipo === 'simbolo' && token.valor === '(') {
        profundidade++
        atual.push(token)
        i++
        continue
      }
      if (token.tipo === 'simbolo' && token.valor === ')') {
        if (profundidade === 0) {
          i++
          fechou = true
          break
        }
        profundidade--
        atual.push(token)
        i++
        continue
      }
      if (
        token.tipo === 'simbolo' &&
        token.valor === ',' &&
        profundidade === 0
      ) {
        valoresBrutos.push(atual)
        atual = []
        i++
        continue
      }
      atual.push(token)
      i++
    }
    if (!fechou) return erro('Valores do INSERT não fechados.')
    valoresBrutos.push(atual)

    if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === ',') {
      return erro('Use apenas uma linha no INSERT.')
    }
    if (valoresBrutos.length !== colunas.length) {
      return erro('A quantidade de valores não confere com as colunas.')
    }
  } else if (palavra(i) === 'SET') {
    i++
    while (i < tokens.length) {
      const nome = nomeToken(tokens[i])
      if (!nome) return erro('Atribuição SET inválida.')
      i++
      if (!(tokens[i]?.tipo === 'simbolo' && tokens[i].valor === '=')) {
        return erro('Atribuição SET inválida.')
      }
      i++
      const inicio = i
      let profundidade = 0
      while (i < tokens.length) {
        const token = tokens[i]
        if (token.tipo === 'simbolo' && token.valor === '(') profundidade++
        else if (token.tipo === 'simbolo' && token.valor === ')') {
          profundidade--
        }
        if (
          profundidade === 0 &&
          token.tipo === 'simbolo' &&
          (token.valor === ',' || token.valor === ';')
        ) {
          break
        }
        if (
          profundidade === 0 &&
          token.tipo === 'palavra' &&
          (token.palavra === 'ON' || token.palavra === 'RETURNING')
        ) {
          break
        }
        i++
      }
      valoresBrutos.push(tokens.slice(inicio, i))
      colunas.push(nome)
      if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === ',') {
        i++
        continue
      }
      break
    }
  } else {
    return erro(
      'Informe a lista de colunas: INSERT INTO tabela (colunas) VALUES (...) ou use SET.'
    )
  }

  const valores: Record<string, string> = {}
  const ignorados: string[] = []
  for (let c = 0; c < colunas.length; c++) {
    const literal = lerLiteral(valoresBrutos[c] ?? [])
    if (literal === null) ignorados.push(colunas[c])
    else valores[colunas[c]] = literal
  }

  return {
    ok: true,
    tipo: 'insert',
    tabelaBanco,
    tabela,
    colunas,
    valores,
    ignorados
  }
}


export interface DefaultColunaTrigger {
  aplicado: boolean
  valor: string
}

function agora(): { data: string; hora: string; dataHora: string } {
  const data = new Date()
  const dois = (valor: number): string => String(valor).padStart(2, '0')
  const dia = `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(
    data.getDate()
  )}`
  const hora = `${dois(data.getHours())}:${dois(data.getMinutes())}:${dois(
    data.getSeconds()
  )}`
  return { data: dia, hora, dataHora: `${dia} ${hora}` }
}

/**
 * Calcula o valor que o mock deve usar para uma coluna ausente no INSERT.
 * `aplicado: false` significa que o default é uma expressão/gerado e precisa
 * ser preenchido manualmente.
 */
export function valorDefaultColuna(
  coluna: ColunaTabelaTrigger
): DefaultColunaTrigger {
  const extra = coluna.extra.toLowerCase()
  if (extra.includes('auto_increment')) {
    // Em BEFORE INSERT o NEW da coluna AUTO_INCREMENT vale 0 quando não veio
    // no INSERT (MySQL/MariaDB).
    return { aplicado: true, valor: '0' }
  }
  if (
    extra.includes('stored generated') ||
    extra.includes('virtual generated')
  ) {
    return { aplicado: false, valor: '' }
  }

  const padrao = coluna.padrao
  if (padrao === null) {
    return coluna.nulo
      ? { aplicado: true, valor: '' }
      : { aplicado: false, valor: '' }
  }

  const texto = padrao.trim()
  if (texto === '' || /^null$/i.test(texto)) {
    return { aplicado: true, valor: '' }
  }

  if (texto.startsWith("'") || texto.startsWith('"')) {
    return { aplicado: true, valor: desfazerLiteral(texto) }
  }

  const minusculo = texto.toLowerCase()
  const agoraValores = agora()

  if (
    /^(current_timestamp|now|localtime|localtimestamp)(\(\d*\))?$/.test(
      minusculo
    )
  ) {
    return { aplicado: true, valor: agoraValores.dataHora }
  }
  if (/^(current_date|curdate)(\(\))?$/.test(minusculo)) {
    return { aplicado: true, valor: agoraValores.data }
  }
  if (/^(current_time|curtime)(\(\))?$/.test(minusculo)) {
    return { aplicado: true, valor: agoraValores.hora }
  }

  const bit = texto.match(/^b'([01]+)'$/i)
  if (bit) {
    return { aplicado: true, valor: String(parseInt(bit[1], 2)) }
  }

  if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(texto)) {
    return { aplicado: true, valor: texto }
  }

  if (
    coluna.dataType === 'date' &&
    /^\d{4}-\d{2}-\d{2}$/.test(texto)
  ) {
    return { aplicado: true, valor: texto }
  }
  if (
    coluna.dataType === 'time' &&
    /^\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(texto)
  ) {
    return { aplicado: true, valor: texto }
  }
  if (
    (coluna.dataType === 'datetime' || coluna.dataType === 'timestamp') &&
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(texto)
  ) {
    return { aplicado: true, valor: texto }
  }

  // MySQL 8 pode devolver defaults de texto sem aspas. Se não for uma
  // expressão (DEFAULT_GENERATED), o texto é o valor literal.
  if (
    !extra.includes('default_generated') &&
    ['char', 'varchar', 'tinytext', 'text', 'mediumtext', 'longtext', 'enum', 'set', 'json'].includes(
      coluna.dataType
    )
  ) {
    return { aplicado: true, valor: texto }
  }

  return { aplicado: false, valor: '' }
}

export interface ResultadoUpdateTrigger {
  ok: true
  tipo: 'update'
  tabelaBanco: string | null
  tabela: string
  sets: Array<{ coluna: string; expressao: string }>
  where: string | null
}

export interface ResultadoDeleteTrigger {
  ok: true
  tipo: 'delete'
  tabelaBanco: string | null
  tabela: string
  where: string | null
}

export type ResultadoDmlTrigger =
  | ResultadoInsertTrigger
  | ResultadoUpdateTrigger
  | ResultadoDeleteTrigger
  | ErroInsertTrigger

function palavraEm(tokens: Token[], indice: number): string {
  return tokens[indice]?.tipo === 'palavra'
    ? (tokens[indice] as { palavra: string }).palavra
    : ''
}

function lerTabelaDml(
  tokens: Token[],
  indice: number
): { tabelaBanco: string | null; tabela: string; proximo: number } | null {
  let i = indice
  const primeiro = nomeToken(tokens[i])
  if (!primeiro) return null
  i++
  let tabelaBanco: string | null = null
  let tabela = primeiro
  if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === '.') {
    i++
    const segundo = nomeToken(tokens[i])
    if (!segundo) return null
    tabelaBanco = primeiro
    tabela = segundo
    i++
  }
  return { tabelaBanco, tabela, proximo: i }
}

function lerWhereDml(
  sql: string,
  tokens: Token[],
  indice: number
): { where: string | null; proximo: number } {
  if (palavraEm(tokens, indice) !== 'WHERE') {
    return { where: null, proximo: indice }
  }
  const i = indice + 1
  const comeco = tokens[i]?.inicio
  let profundidade = 0
  let fim = sql.length
  let j = i
  for (; j < tokens.length; j++) {
    const token = tokens[j]
    if (token.tipo === 'simbolo' && token.valor === '(') profundidade++
    else if (token.tipo === 'simbolo' && token.valor === ')') profundidade--
    if (
      profundidade === 0 &&
      token.tipo === 'palavra' &&
      (token.palavra === 'ORDER' || token.palavra === 'LIMIT')
    ) {
      fim = token.inicio
      break
    }
  }
  if (comeco === undefined) return { where: null, proximo: i }
  const where = sql
    .slice(comeco, fim)
    .trim()
    .replace(/;+\s*$/, '')
    .trim()
  return { where: where || null, proximo: j }
}

function lerUpdateTrigger(sql: string, tokens: Token[]): ResultadoDmlTrigger {
  let i = 0
  if (palavraEm(tokens, i) !== 'UPDATE') {
    return erro('O texto precisa começar com UPDATE.')
  }
  i++
  while (['LOW_PRIORITY', 'IGNORE'].includes(palavraEm(tokens, i))) i++

  const tabela = lerTabelaDml(tokens, i)
  if (!tabela) return erro('Tabela do UPDATE não encontrada.')
  i = tabela.proximo
  if (palavraEm(tokens, i) !== 'SET') return erro('Use SET no UPDATE.')
  i++

  const sets: Array<{ coluna: string; expressao: string }> = []
  while (i < tokens.length) {
    const coluna = nomeToken(tokens[i])
    if (!coluna) return erro('Atribuição SET inválida.')
    i++
    if (!(tokens[i]?.tipo === 'simbolo' && tokens[i].valor === '=')) {
      return erro('Atribuição SET inválida.')
    }
    i++

    const inicio = i
    let profundidade = 0
    while (i < tokens.length) {
      const token = tokens[i]
      if (token.tipo === 'simbolo' && token.valor === '(') profundidade++
      else if (token.tipo === 'simbolo' && token.valor === ')') profundidade--
      if (profundidade === 0 && token.tipo === 'simbolo' && token.valor === ',') {
        break
      }
      if (
        profundidade === 0 &&
        token.tipo === 'palavra' &&
        (token.palavra === 'WHERE' ||
          token.palavra === 'ORDER' ||
          token.palavra === 'LIMIT')
      ) {
        break
      }
      i++
    }

    const comeco = tokens[inicio]?.inicio
    const fim = tokens[i]?.inicio ?? sql.length
    if (comeco === undefined || fim <= comeco) {
      return erro('Valor do SET inválido.')
    }
    const expressao = sql
      .slice(comeco, fim)
      .trim()
      .replace(/;+\s*$/, '')
      .trim()
    if (!expressao) return erro('Valor do SET inválido.')
    sets.push({ coluna, expressao })

    if (tokens[i]?.tipo === 'simbolo' && tokens[i].valor === ',') {
      i++
      continue
    }
    break
  }

  if (sets.length === 0) return erro('Nenhuma atribuição SET encontrada.')
  const { where } = lerWhereDml(sql, tokens, i)
  return {
    ok: true,
    tipo: 'update',
    tabelaBanco: tabela.tabelaBanco,
    tabela: tabela.tabela,
    sets,
    where
  }
}

function lerDeleteTrigger(sql: string, tokens: Token[]): ResultadoDmlTrigger {
  let i = 0
  if (palavraEm(tokens, i) !== 'DELETE') {
    return erro('O texto precisa começar com DELETE.')
  }
  i++
  while (['LOW_PRIORITY', 'QUICK', 'IGNORE'].includes(palavraEm(tokens, i))) i++
  if (palavraEm(tokens, i) === 'FROM') i++

  const tabela = lerTabelaDml(tokens, i)
  if (!tabela) return erro('Tabela do DELETE não encontrada.')
  i = tabela.proximo
  const { where } = lerWhereDml(sql, tokens, i)
  return {
    ok: true,
    tipo: 'delete',
    tabelaBanco: tabela.tabelaBanco,
    tabela: tabela.tabela,
    where
  }
}

/** Lê INSERT, UPDATE ou DELETE para preencher os parâmetros do mock. */
export function lerDmlTrigger(sql: string): ResultadoDmlTrigger {
  const tokens = tokenizar(sql)
  let i = 0
  while (
    tokens[i]?.tipo === 'simbolo' &&
    (tokens[i] as { valor: string }).valor === ';'
  ) {
    i++
  }
  const comando = palavraEm(tokens, i)
  if (comando === 'INSERT') return lerInsertTrigger(sql)
  if (comando === 'UPDATE') return lerUpdateTrigger(sql, tokens)
  if (comando === 'DELETE') return lerDeleteTrigger(sql, tokens)
  return erro('O texto precisa começar com INSERT, UPDATE ou DELETE.')
}
