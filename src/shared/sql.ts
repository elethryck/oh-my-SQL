/**
 * Divisão de scripts SQL em instruções.
 *
 * O separador é o ponto e vírgula, mas só quando está fora de strings,
 * identificadores entre crases, comentários e blocos compostos
 * (`BEGIN ... END`, `IF ... END IF`, `LOOP ... END LOOP`…), que existem em
 * procedures, funções, triggers e eventos.
 */

export interface Declaracao {
  inicio: number
  fim: number
}

const ABRE_BLOCO = new Set(['IF', 'LOOP', 'WHILE', 'CASE', 'REPEAT'])

function fimDeTexto(texto: string, inicio: number, aspas: string): number {
  let i = inicio + 1

  while (i < texto.length) {
    if (texto[i] === '\\') {
      i += 2
      continue
    }

    if (texto[i] === aspas) {
      // Em strings, '' e "" representam uma aspa escapada.
      if (aspas !== '`' && texto[i + 1] === aspas) {
        i += 2
        continue
      }
      return i + 1
    }

    i++
  }

  return texto.length
}

function fimDeLinha(texto: string, inicio: number): number {
  const quebra = texto.indexOf('\n', inicio)
  return quebra === -1 ? texto.length : quebra + 1
}

function fimDeBloco(texto: string, inicio: number): number {
  const fim = texto.indexOf('*/', inicio + 2)
  return fim === -1 ? texto.length : fim + 2
}

function ehLetra(caractere: string): boolean {
  return /[A-Za-z_]/.test(caractere)
}

function ehParteDePalavra(caractere: string): boolean {
  return /[A-Za-z0-9_$]/.test(caractere)
}

/** Verdadeiro quando o trecho tem algo além de espaços e comentários. */
export function temCodigo(texto: string): boolean {
  let i = 0

  while (i < texto.length) {
    const atual = texto[i]

    if (/\s/.test(atual)) {
      i++
      continue
    }

    if (atual === '-' && texto[i + 1] === '-') {
      i = fimDeLinha(texto, i)
      continue
    }

    if (atual === '#') {
      i = fimDeLinha(texto, i)
      continue
    }

    if (atual === '/' && texto[i + 1] === '*') {
      i = fimDeBloco(texto, i)
      continue
    }

    return true
  }

  return false
}

export function dividirDeclaracoes(texto: string): Declaracao[] {
  const declaracoes: Declaracao[] = []
  let inicio = 0
  let profundidade = 0
  let i = 0

  while (i < texto.length) {
    const atual = texto[i]

    if (atual === "'" || atual === '"' || atual === '`') {
      i = fimDeTexto(texto, i, atual)
      continue
    }

    if (atual === '-' && texto[i + 1] === '-') {
      i = fimDeLinha(texto, i)
      continue
    }

    if (atual === '#') {
      i = fimDeLinha(texto, i)
      continue
    }

    if (atual === '/' && texto[i + 1] === '*') {
      i = fimDeBloco(texto, i)
      continue
    }

    if (atual === ';') {
      if (profundidade === 0) {
        declaracoes.push({ inicio, fim: i + 1 })
        inicio = i + 1
      }
      i++
      continue
    }

    if (ehLetra(atual)) {
      let fim = i
      while (fim < texto.length && ehParteDePalavra(texto[fim])) fim++

      const palavra = texto.slice(i, fim).toUpperCase()
      const seguidoDeParentese = /^\s*\(/.test(texto.slice(fim, fim + 8))

      if (palavra === 'BEGIN') {
        profundidade++
      } else if (palavra === 'END') {
        if (profundidade > 0) profundidade--

        // `END IF`, `END LOOP`… são um único fechamento, não um novo bloco.
        const qualificador = /^\s+(IF|LOOP|WHILE|CASE|REPEAT)\b/i.exec(texto.slice(fim))
        if (qualificador) fim += qualificador[0].length
      } else if (ABRE_BLOCO.has(palavra) && profundidade > 0 && !seguidoDeParentese) {
        profundidade++
      }

      i = fim
      continue
    }

    i++
  }

  if (temCodigo(texto.slice(inicio))) {
    declaracoes.push({ inicio, fim: texto.length })
  }

  return declaracoes
}

/** Intervalo da instrução que contém a posição informada. */
export function intervaloDaDeclaracao(texto: string, posicao: number): Declaracao | null {
  const declaracoes = dividirDeclaracoes(texto)
  if (declaracoes.length === 0) return null

  const alvo = Math.max(0, Math.min(posicao, texto.length))

  return (
    declaracoes.find((declaracao) => alvo >= declaracao.inicio && alvo <= declaracao.fim) ??
    declaracoes[declaracoes.length - 1]
  )
}

/** Instrução que contém a posição informada, já sem espaços nas pontas. */
export function declaracaoNaPosicao(texto: string, posicao: number): string | null {
  const encontrada = intervaloDaDeclaracao(texto, posicao)
  if (!encontrada) return null

  const trecho = texto.slice(encontrada.inicio, encontrada.fim).trim()
  return temCodigo(trecho) ? trecho : null
}

export interface TabelaDetectada {
  banco: string | null
  tabela: string
}

function semCrase(identificador: string): string {
  const limpo = identificador.trim()
  if (limpo.startsWith('`') && limpo.endsWith('`')) {
    return limpo.slice(1, -1).replace(/``/g, '`')
  }
  return limpo
}

/**
 * Tenta descobrir a tabela de origem de um `SELECT` simples, para pré-selecionar
 * o alvo da edição inline. É deliberadamente conservador: junções, uniões,
 * subconsultas e agregações devolvem `null`, deixando o seletor em "somente
 * leitura" até o usuário escolher a tabela.
 */
export function detectarTabelaConsulta(
  texto: string,
  bancoPadrao?: string | null
): TabelaDetectada | null {
  if (dividirDeclaracoes(texto).length !== 1) return null

  const sql = texto.trim().replace(/;+\s*$/, '')
  if (!/^select\b/i.test(sql)) return null
  if (/\b(union|join|group\s+by|having|distinct|straight_join)\b/i.test(sql)) return null

  const de = sql.match(/\bfrom\b/gi)
  if (!de || de.length !== 1) return null

  const alvo =
    /(?:^|\s)from\s+(`(?:[^`]|``)+`|[A-Za-z0-9_$]+)(?:\s*\.\s*(`(?:[^`]|``)+`|[A-Za-z0-9_$]+))?(?:\s+(?:as\s+)?[A-Za-z0-9_$]+)?\s*(?:where\b|order\s+by\b|limit\b|for\s+update\b|$)/i.exec(
      sql
    )

  if (!alvo) return null

  const primeira = semCrase(alvo[1])
  const segunda = alvo[2] ? semCrase(alvo[2]) : null

  if (segunda) return { banco: primeira, tabela: segunda }
  return { banco: bancoPadrao ?? null, tabela: primeira }
}
