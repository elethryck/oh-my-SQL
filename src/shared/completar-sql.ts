import type { EsquemaCompletacao } from './tipos'
import { intervaloDaDeclaracao, mascararSql } from './sql.ts'

export interface OpcaoCompletacaoSql {
  label: string
  detail?: string
  type: 'property' | 'type' | 'variable'
  boost?: number
  /** Texto substituído quando o identificador exige crases. */
  apply?: string
}

export interface ResultadoCompletacaoSql {
  from: number
  opcoes: OpcaoCompletacaoSql[]
}

export interface TabelaIndice {
  nome: string
  colunas: string[]
}

export interface IndiceEsquema {
  banco: string
  /** Chave: nome da tabela em minúsculas. */
  tabelas: Map<string, TabelaIndice>
}

export function prepararIndiceEsquema(
  banco: string,
  esquema: EsquemaCompletacao
): IndiceEsquema {
  const tabelas = new Map<string, TabelaIndice>()
  for (const [nome, colunas] of Object.entries(esquema)) {
    tabelas.set(nome.toLowerCase(), {
      nome,
      colunas: Array.isArray(colunas) ? colunas.map(String) : []
    })
  }
  return { banco, tabelas }
}

interface Fonte {
  banco: string | null
  tabela: string
  alias?: string
}

interface Token {
  valor: string
  citado: boolean
  /** Profundidade dos parênteses: tokens dentro de `(...)` têm 1. */
  profundidade: number
  inicio: number
  fim: number
}

const PALAVRAS_PARADA_ALIAS = new Set([
  'WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'INTERSECT',
  'EXCEPT', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'NATURAL',
  'STRAIGHT_JOIN', 'ON', 'USING', 'FOR', 'LOCK', 'WINDOW', 'OFFSET', 'SET',
  'INTO', 'PROCEDURE', 'VALUES', 'RETURNING', 'AS', 'SELECT', 'FROM', 'UPDATE',
  'DELETE', 'INSERT', 'REPLACE', 'TABLE', 'AND', 'OR', 'NOT', 'WHEN', 'THEN',
  'ELSE', 'END', 'PARTITION'
])

const CONTEXTO_TABELA = new Set([
  'FROM',
  'JOIN',
  'UPDATE',
  'INTO',
  'TABLE',
  'REFERENCES',
  'DESCRIBE',
  'DESC',
  'EXPLAIN'
])

const INICIO_INSERT = new Set(['INSERT', 'REPLACE'])

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  let profundidade = 0

  while (i < texto.length) {
    const caractere = texto[i]
    if (/\s/.test(caractere)) {
      i += 1
      continue
    }
    if (caractere === '`') {
      const inicio = i
      i += 1
      let valor = ''
      while (i < texto.length) {
        if (texto[i] === '`') {
          if (texto[i + 1] === '`') {
            valor += '`'
            i += 2
            continue
          }
          i += 1
          break
        }
        valor += texto[i]
        i += 1
      }
      tokens.push({ valor, citado: true, profundidade, inicio, fim: i })
      continue
    }
    if (caractere === '(') {
      tokens.push({ valor: caractere, citado: false, profundidade, inicio: i, fim: i + 1 })
      profundidade += 1
      i += 1
      continue
    }
    if (caractere === ')') {
      profundidade = Math.max(0, profundidade - 1)
      tokens.push({ valor: caractere, citado: false, profundidade, inicio: i, fim: i + 1 })
      i += 1
      continue
    }
    if (/[A-Za-z0-9_$]/.test(caractere)) {
      const inicio = i
      while (i < texto.length && /[A-Za-z0-9_$]/.test(texto[i])) i += 1
      tokens.push({
        valor: texto.slice(inicio, i),
        citado: false,
        profundidade,
        inicio,
        fim: i
      })
      continue
    }
    tokens.push({ valor: caractere, citado: false, profundidade, inicio: i, fim: i + 1 })
    i += 1
  }
  return tokens
}

function ehPalavra(token: Token | undefined): boolean {
  return Boolean(
    token && (token.citado || /^[A-Za-z0-9_$]+$/.test(token.valor))
  )
}

function upper(token: Token | undefined): string {
  return token && !token.citado ? token.valor.toUpperCase() : ''
}

interface FonteLida {
  fonte: Fonte | null
  proximo: number
}

/** Lê um identificador de tabela (`tabela` ou `banco.tabela`) e seu alias. */
function lerFonte(
  tokens: Token[],
  inicio: number,
  profundidade: number
): FonteLida {
  let i = inicio
  while (tokens[i] && tokens[i].profundidade > profundidade) i += 1

  const primeiro = tokens[i]
  if (!primeiro || primeiro.profundidade !== profundidade) {
    return { fonte: null, proximo: i }
  }
  if (primeiro.valor === '(') {
    // Tabela derivada: pula até fechar o parêntese no mesmo nível.
    let nivel = 0
    while (i < tokens.length) {
      const atual = tokens[i]
      if (atual.profundidade === profundidade) {
        if (atual.valor === '(') nivel += 1
        else if (atual.valor === ')') {
          nivel -= 1
          if (nivel <= 0) {
            i += 1
            break
          }
        }
      }
      i += 1
    }
    // Alias de subconsulta não tem colunas conhecidas.
    if (
      !tokens[i]?.citado &&
      upper(tokens[i]) === 'AS'
    ) {
      i += 1
    }
    if (
      ehPalavra(tokens[i]) &&
      tokens[i]?.profundidade === profundidade &&
      (tokens[i].citado ||
        !PALAVRAS_PARADA_ALIAS.has(upper(tokens[i])))
    ) {
      i += 1
    }
    return { fonte: null, proximo: i }
  }
  if (!ehPalavra(primeiro)) return { fonte: null, proximo: i }
  if (!primeiro.citado && PALAVRAS_PARADA_ALIAS.has(upper(primeiro))) {
    return { fonte: null, proximo: i }
  }

  const partes: string[] = []
  while (i < tokens.length) {
    const atual = tokens[i]
    if (!atual || atual.profundidade !== profundidade) break
    if (!ehPalavra(atual)) break
    if (
      partes.length > 0 &&
      !atual.citado &&
      PALAVRAS_PARADA_ALIAS.has(upper(atual))
    ) {
      break
    }
    partes.push(atual.valor)
    i += 1
    if (
      tokens[i]?.profundidade === profundidade &&
      tokens[i].valor === '.'
    ) {
      i += 1
      continue
    }
    break
  }
  if (partes.length === 0) return { fonte: null, proximo: i }

  const banco = partes.length >= 2 ? partes[partes.length - 2] : null
  const tabela = partes[partes.length - 1]

  if (!banco && tabela.toUpperCase() === 'DUAL') {
    return { fonte: null, proximo: i }
  }

  let alias: string | undefined
  if (
    tokens[i]?.profundidade === profundidade &&
    !tokens[i].citado &&
    upper(tokens[i]) === 'AS'
  ) {
    i += 1
    if (ehPalavra(tokens[i]) && tokens[i].profundidade === profundidade) {
      alias = tokens[i].valor
      i += 1
    }
  } else if (
    ehPalavra(tokens[i]) &&
    tokens[i]?.profundidade === profundidade &&
    (tokens[i].citado || !PALAVRAS_PARADA_ALIAS.has(upper(tokens[i])))
  ) {
    alias = tokens[i].valor
    i += 1
  }

  return { fonte: { banco, tabela, alias }, proximo: i }
}

/**
 * Fontes de tabela (`FROM`/`JOIN`, `UPDATE`, `INSERT INTO`) do nível
 * principal da instrução, com aliases. Subconsultas em parênteses não são
 * desmontadas; o fallback do completar usa as colunas do schema.
 */
export function fontesDeTabela(
  textoMascarado: string,
  bancoPadrao: string | null = null,
  profundidade = 0
): Fonte[] {
  const tokens = tokenizar(textoMascarado)
  const primeiro = tokens.find((token) => token.profundidade === profundidade)
  const primeiroUpper = upper(primeiro)
  const indicePrimeiro = primeiro ? tokens.indexOf(primeiro) : -1
  const fontes: Fonte[] = []
  let i = 0

  while (i < tokens.length) {
    const token = tokens[i]
    if (!token || token.profundidade !== profundidade || token.citado) {
      i += 1
      continue
    }
    const palavra = upper(token)

    if (palavra === 'FROM' || palavra === 'JOIN') {
      let j = i + 1
      const lida = lerFonte(tokens, j, profundidade)
      if (lida.fonte) {
        fontes.push({
          ...lida.fonte,
          banco: lida.fonte.banco ?? bancoPadrao
        })
      }
      j = lida.proximo
      if (palavra === 'FROM') {
        while (
          tokens[j]?.profundidade === profundidade &&
          tokens[j].valor === ','
        ) {
          const proxima = lerFonte(tokens, j + 1, profundidade)
          if (!proxima.fonte) {
            j = proxima.proximo
            break
          }
          fontes.push({
            ...proxima.fonte,
            banco: proxima.fonte.banco ?? bancoPadrao
          })
          j = proxima.proximo
        }
      }
      i = Math.max(i + 1, j)
      continue
    }

    if (palavra === 'UPDATE' && i === indicePrimeiro) {
      let j = i + 1
      const lida = lerFonte(tokens, j, profundidade)
      if (lida.fonte) {
        fontes.push({
          ...lida.fonte,
          banco: lida.fonte.banco ?? bancoPadrao
        })
      }
      j = lida.proximo
      while (
        tokens[j]?.profundidade === profundidade &&
        tokens[j].valor === ','
      ) {
        const proxima = lerFonte(tokens, j + 1, profundidade)
        if (!proxima.fonte) break
        fontes.push({
          ...proxima.fonte,
          banco: proxima.fonte.banco ?? bancoPadrao
        })
        j = proxima.proximo
      }
      i = Math.max(i + 1, j)
      continue
    }

    if (palavra === 'INTO' && INICIO_INSERT.has(primeiroUpper)) {
      const lida = lerFonte(tokens, i + 1, profundidade)
      if (lida.fonte) {
        fontes.push({
          ...lida.fonte,
          banco: lida.fonte.banco ?? bancoPadrao
        })
        i = Math.max(i + 1, lida.proximo)
        continue
      }
    }

    i += 1
  }

  const vistas = new Set<string>()
  return fontes.filter((fonte) => {
    const chave = `${(fonte.banco ?? '').toLowerCase()}.${fonte.tabela.toLowerCase()}.${(fonte.alias ?? '').toLowerCase()}`
    if (vistas.has(chave)) return false
    vistas.add(chave)
    return true
  })
}

function nomeIdentificador(nome: string): string {
  return /^[A-Za-z_][A-Za-z0-9_$]*$/.test(nome)
    ? nome
    : `\`${nome.replace(/`/g, '``')}\``
}

function opcaoIdentificador(
  nome: string,
  type: OpcaoCompletacaoSql['type'],
  detail: string | undefined,
  boost: number
): OpcaoCompletacaoSql {
  const simples = /^[A-Za-z_][A-Za-z0-9_$]*$/.test(nome)
  return {
    label: nome,
    type,
    ...(detail ? { detail } : {}),
    boost,
    ...(simples ? {} : { apply: nomeIdentificador(nome) })
  }
}

function correspondeFuzzy(texto: string, prefixo: string): boolean {
  if (!prefixo) return true
  const alvo = texto.toLowerCase()
  const busca = prefixo.toLowerCase()
  let j = 0
  for (let i = 0; i < alvo.length && j < busca.length; i += 1) {
    if (alvo[i] === busca[j]) j += 1
  }
  return j === busca.length
}

function filtrarPrefixo(
  opcoes: OpcaoCompletacaoSql[],
  prefixo: string
): OpcaoCompletacaoSql[] {
  if (!prefixo) return opcoes
  return opcoes.filter((opcao) => correspondeFuzzy(opcao.label, prefixo))
}

function opcoesTabelas(indice: IndiceEsquema): OpcaoCompletacaoSql[] {
  return [...indice.tabelas.values()]
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map((tabela) => opcaoIdentificador(tabela.nome, 'type', undefined, 1))
}

function opcoesColunasDaTabela(
  tabela: TabelaIndice,
  detalhe: string | undefined
): OpcaoCompletacaoSql[] {
  return tabela.colunas.map((coluna) =>
    opcaoIdentificador(coluna, 'property', detalhe, 1.5)
  )
}

function opcoesColunasDasFontes(
  fontes: Fonte[],
  indice: IndiceEsquema
): OpcaoCompletacaoSql[] | null {
  const alvo: Array<{ tabela: TabelaIndice }> = []
  const bancoAtual = indice.banco.toLowerCase()
  for (const fonte of fontes) {
    if (fonte.banco && fonte.banco.toLowerCase() !== bancoAtual) continue
    const tabela = indice.tabelas.get(fonte.tabela.toLowerCase())
    if (tabela) alvo.push({ tabela })
  }
  if (alvo.length === 0) return null

  const porColuna = new Map<
    string,
    { label: string; tabelas: Set<string> }
  >()
  for (const { tabela } of alvo) {
    for (const coluna of tabela.colunas) {
      const chave = coluna.toLowerCase()
      const entrada = porColuna.get(chave) ?? {
        label: coluna,
        tabelas: new Set<string>()
      }
      entrada.tabelas.add(tabela.nome)
      porColuna.set(chave, entrada)
    }
  }

  const opcoes: OpcaoCompletacaoSql[] = []
  const ordenadas = [...porColuna.values()].sort((a, b) =>
    a.label.localeCompare(b.label)
  )
  for (const entrada of ordenadas) {
    const tabelas = [...entrada.tabelas]
    const detalhe =
      tabelas.length === 1 ? tabelas[0] : `${tabelas[0]} +${tabelas.length - 1}`
    opcoes.push(opcaoIdentificador(entrada.label, 'property', detalhe, 1.5))
  }

  const aliases = new Set<string>()
  for (const fonte of fontes) {
    if (!fonte.alias) continue
    const chave = fonte.alias.toLowerCase()
    if (aliases.has(chave)) continue
    aliases.add(chave)
    opcoes.push(
      opcaoIdentificador(fonte.alias, 'variable', fonte.tabela, 0.5)
    )
  }
  return opcoes
}

function opcoesColunasDoSchema(
  indice: IndiceEsquema
): OpcaoCompletacaoSql[] {
  const porColuna = new Map<
    string,
    { label: string; tabelas: Set<string> }
  >()
  for (const tabela of indice.tabelas.values()) {
    for (const coluna of tabela.colunas) {
      const chave = coluna.toLowerCase()
      const entrada = porColuna.get(chave) ?? {
        label: coluna,
        tabelas: new Set<string>()
      }
      entrada.tabelas.add(tabela.nome)
      porColuna.set(chave, entrada)
    }
  }
  return [...porColuna.values()]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((entrada) => {
      const tabelas = [...entrada.tabelas]
      const detalhe =
        tabelas.length === 1
          ? tabelas[0]
          : `${tabelas[0]} +${tabelas.length - 1}`
      return opcaoIdentificador(entrada.label, 'property', detalhe, 1)
    })
}

function profundidadeEm(texto: string, posicao: number): number {
  let profundidade = 0
  let i = 0
  const limite = Math.min(posicao, texto.length)
  while (i < limite) {
    const caractere = texto[i]
    if (caractere === '`') {
      i += 1
      while (i < limite && texto[i] !== '`') i += 1
      if (i < limite) i += 1
      continue
    }
    if (caractere === '(') profundidade += 1
    else if (caractere === ')') profundidade = Math.max(0, profundidade - 1)
    i += 1
  }
  return profundidade
}

const INICIO_CONSULTA = new Set([
  'SELECT',
  'UPDATE',
  'INSERT',
  'REPLACE',
  'DELETE'
])

function profundidadeDaConsulta(tokens: Token[], profundidadeCursor: number): number {
  for (let profundidade = profundidadeCursor; profundidade >= 0; profundidade -= 1) {
    if (
      tokens.some(
        (token) =>
          token.profundidade === profundidade &&
          !token.citado &&
          INICIO_CONSULTA.has(token.valor.toUpperCase())
      )
    ) {
      return profundidade
    }
  }
  return 0
}

function separarCadeia(texto: string): string[] {
  const partes: string[] = []
  const padrao = /`((?:[^`]|``)+)`|([A-Za-z0-9_$]+)/g
  let achado: RegExpExecArray | null
  while ((achado = padrao.exec(texto)) !== null) {
    if (achado[1] !== undefined) {
      partes.push(achado[1].replace(/``/g, '`'))
    } else if (achado[2]) {
      partes.push(achado[2])
    }
  }
  return partes
}

/**
 * Contexto de autocompletar para SQL: nomes de campos sem qualificador (das
 * tabelas citadas na instrução ou, antes do `FROM`, de todo o schema), após
 * `alias.`/`tabela.`/`banco.tabela.` (inclusive com caixa diferente) e nomes
 * de tabelas em `FROM`/`JOIN`/`UPDATE`/`INSERT INTO`. Nunca trata strings ou
 * comentários como identificadores porque lê a versão mascarada da instrução.
 */
export function completarSql(
  texto: string,
  posicao: number,
  indice: IndiceEsquema,
  explicito: boolean
): ResultadoCompletacaoSql | null {
  if (indice.tabelas.size === 0) return null
  const pos = Math.max(0, Math.min(posicao, texto.length))
  const intervalo = intervaloDaDeclaracao(texto, pos)
  const inicio = intervalo?.inicio ?? 0
  const fim = intervalo?.fim ?? texto.length
  const bruto = texto.slice(inicio, fim)
  const posRel = Math.max(0, Math.min(pos - inicio, bruto.length))
  const mascarado = mascararSql(bruto)

  // Dentro de string/comentário o mascaramento virou espaço; não completa.
  const antesBruto = bruto[posRel - 1] ?? ''
  const antesMasc = mascarado[posRel - 1] ?? ''
  if (antesBruto.trim() && !antesMasc.trim()) return null

  const antes = mascarado.slice(0, posRel)
  const prefixo = /([A-Za-z0-9_$]*)$/.exec(antes)?.[1] ?? ''
  const fromRel = posRel - prefixo.length
  const antesDoPrefixo = mascarado.slice(0, fromRel)
  const from = pos - prefixo.length

  // Cadeia `alias.` / `tabela.` / `banco.tabela.` imediatamente antes do prefixo.
  const cadeiaAchada =
    /((?:`(?:[^`]|``)+`|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:`(?:[^`]|``)+`|[A-Za-z0-9_$]+))*)\s*\.\s*$/.exec(
      antesDoPrefixo.trimEnd()
    )
  const cadeia = cadeiaAchada ? separarCadeia(cadeiaAchada[1]) : null

  if (!prefixo && !explicito && !cadeia) return null

  const tokens = tokenizar(mascarado)
  const profundidadeCursor = profundidadeEm(mascarado, posRel)
  const profundidadeConsulta = profundidadeDaConsulta(tokens, profundidadeCursor)

  if (cadeia && cadeia.length > 0) {
    const bancoAtual = indice.banco.toLowerCase()
    const fontes = fontesDeTabela(mascarado, indice.banco, profundidadeConsulta)

    if (cadeia.length === 1) {
      const alvo = cadeia[0]
      const alvoLower = alvo.toLowerCase()
      if (alvoLower === bancoAtual) {
        const opcoes = filtrarPrefixo(opcoesTabelas(indice), prefixo)
        return opcoes.length > 0 ? { from, opcoes } : null
      }
      const alias = fontes.find(
        (fonte) =>
          fonte.alias &&
          fonte.alias.toLowerCase() === alvoLower &&
          (!fonte.banco ||
            fonte.banco.toLowerCase() === bancoAtual)
      )
      if (alias) {
        const tabela = indice.tabelas.get(alias.tabela.toLowerCase())
        if (!tabela) return null
        const opcoes = filtrarPrefixo(
          opcoesColunasDaTabela(tabela, undefined),
          prefixo
        )
        return opcoes.length > 0 ? { from, opcoes } : null
      }
      const tabela = indice.tabelas.get(alvoLower)
      if (!tabela) return null
      const opcoes = filtrarPrefixo(
        opcoesColunasDaTabela(tabela, undefined),
        prefixo
      )
      return opcoes.length > 0 ? { from, opcoes } : null
    }

    if (cadeia.length === 2) {
      const [primeiro, segundo] = cadeia
      if (primeiro.toLowerCase() !== bancoAtual) return null
      const tabela = indice.tabelas.get(segundo.toLowerCase())
      if (!tabela) return null
      const opcoes = filtrarPrefixo(
        opcoesColunasDaTabela(tabela, undefined),
        prefixo
      )
      return opcoes.length > 0 ? { from, opcoes } : null
    }
    return null
  }

  // Sem qualificador: o token anterior no mesmo nível da consulta diz se o
  // contexto pede tabela (`FROM`/`JOIN`/`UPDATE`/`INSERT INTO`…). `FROM`
  // dentro de EXTRACT(...) ou subconsulta não é usado como cláusula externa.
  const anterior = [...tokens]
    .reverse()
    .find(
      (token) =>
        token.profundidade === profundidadeConsulta && token.fim <= fromRel
    )
  const palavraAnterior =
    anterior && !anterior.citado ? anterior.valor.toUpperCase() : ''
  const contextoDeTabela = CONTEXTO_TABELA.has(palavraAnterior)

  if (contextoDeTabela) {
    const opcoes = filtrarPrefixo(opcoesTabelas(indice), prefixo)
    return opcoes.length > 0 ? { from, opcoes } : null
  }

  const fontes = fontesDeTabela(mascarado, indice.banco, profundidadeConsulta)
  const dasFontes =
    fontes.length > 0 ? opcoesColunasDasFontes(fontes, indice) : null
  const opcoes = dasFontes ?? opcoesColunasDoSchema(indice)
  if (!opcoes) return null
  const filtradas = filtrarPrefixo(opcoes, prefixo)
  if (filtradas.length === 0) return null
  // Evita listas gigantes quando o schema é enorme e o usuário pediu Ctrl+Espaço.
  const limite = explicito && !prefixo ? 800 : 400
  return { from, opcoes: filtradas.slice(0, limite) }
}
