import type { AnaliseImportacaoSql, TipoObjeto, ValorCelula } from './tipos'
import { DivisorSql } from './divisor.ts'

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

/** `IF` de bloco (com THEN) versus função `IF(cond, a, b)`: olha o que vem
 *  depois do grupo parentético da condição, se houver. */
function ifEhDeBloco(texto: string, fim: number): boolean {
  let i = fim
  while (i < texto.length && /\s/.test(texto[i])) i++
  if (texto[i] !== '(') return true
  let profundidadeParen = 0
  while (i < texto.length) {
    const atual = texto[i]
    if (atual === "'" || atual === '"' || atual === '`') {
      i = fimDeTexto(texto, i, atual)
      continue
    }
    if (atual === '(') profundidadeParen++
    else if (atual === ')') {
      profundidadeParen--
      if (profundidadeParen === 0) {
        i++
        break
      }
    }
    i++
  }
  while (i < texto.length && /\s/.test(texto[i])) i++
  return texto.slice(i, i + 4).toUpperCase() === 'THEN'
}

function depoisDeEspacosEComentarios(texto: string, inicio: number): number {
  let i = inicio
  for (;;) {
    while (i < texto.length && /\s/.test(texto[i])) i++
    if (texto[i] === '-' && texto[i + 1] === '-') {
      i = fimDeLinha(texto, i)
    } else if (texto[i] === '#') {
      i = fimDeLinha(texto, i)
    } else if (texto[i] === '/' && texto[i + 1] === '*') {
      i = fimDeBloco(texto, i)
    } else {
      return i
    }
  }
}

/**
 * `BEGIN;` / `BEGIN WORK;` abre transação no nível de cima; só `BEGIN`
 * seguido de corpo é bloco procedural. Confundir os dois escondia o DROP de
 * dentro de `BEGIN; DROP ...; COMMIT;` durante a varredura de declarações.
 */
function beginEhTransacao(texto: string, fim: number): boolean {
  const i = depoisDeEspacosEComentarios(texto, fim)
  if (i >= texto.length || texto[i] === ';') return true
  const resto = texto.slice(i, i + 4).toUpperCase()
  if (resto !== 'WORK') return false
  const proximo = texto[i + 4]
  return proximo === undefined || !ehParteDePalavra(proximo)
}

export function dividirDeclaracoes(texto: string): Declaracao[] {
  const declaracoes: Declaracao[] = []
  let inicio = 0
  let profundidade = 0
  let i = 0
  let inicioInstrucao = true
  let depoisDeRotulo = false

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
      inicioInstrucao = true
      depoisDeRotulo = false
      i++
      continue
    }

    if (atual === ':') {
      depoisDeRotulo = true
      i++
      continue
    }

    if (ehLetra(atual)) {
      let fim = i
      while (fim < texto.length && ehParteDePalavra(texto[fim])) fim++

      const palavra = texto.slice(i, fim).toUpperCase()
      const abreRotulo =
        depoisDeRotulo && ['LOOP', 'REPEAT', 'WHILE'].includes(palavra)

      if (palavra === 'BEGIN') {
        if (!beginEhTransacao(texto, fim)) profundidade++
        inicioInstrucao = true
      } else if (palavra === 'END') {
        if (profundidade > 0) profundidade--

        // `END IF`, `END LOOP`… são um único fechamento, não um novo bloco.
        // Atravessa espaços e comentários entre END e o qualificador
        // (`END /*c*/ IF`), sem fatiar o resto do documento.
        let depois = fim
        for (;;) {
          while (depois < texto.length && /\s/.test(texto[depois])) depois++
          if (texto[depois] === '-' && texto[depois + 1] === '-') {
            depois = fimDeLinha(texto, depois)
          } else if (texto[depois] === '#') {
            depois = fimDeLinha(texto, depois)
          } else if (texto[depois] === '/' && texto[depois + 1] === '*') {
            depois = fimDeBloco(texto, depois)
          } else {
            break
          }
        }
        if (depois > fim) {
          const resto = texto.slice(depois, depois + 7).toUpperCase()
          for (const qualificador of ['REPEAT', 'WHILE', 'CASE', 'LOOP', 'IF']) {
            if (!resto.startsWith(qualificador)) continue
            const proximo = texto[depois + qualificador.length]
            if (proximo !== undefined && ehParteDePalavra(proximo)) continue
            fim = depois + qualificador.length
            break
          }
        }
        inicioInstrucao = true
      } else if (
        ABRE_BLOCO.has(palavra) &&
        profundidade >= 0 &&
        (inicioInstrucao || abreRotulo) &&
        // IF( é função, não bloco: só é bloco se o grupo parentético da
        // condição for seguido de THEN (IF (cond) THEN...).
        (palavra !== 'IF' || ifEhDeBloco(texto, fim))
      ) {
        profundidade++
        // O corpo começa já como início de instrução: um IF/LOOP/etc. logo
        // no início do bloco também conta como abertura (senão o END IF
        // dele decrementa a profundidade de um bloco errado e o corte
        // sai no meio da rotina).
        inicioInstrucao = true
      } else if (['ELSE', 'ELSEIF', 'THEN', 'DO', 'WHEN'].includes(palavra)) {
        inicioInstrucao = true
      } else {
        inicioInstrucao = false
      }

      depoisDeRotulo = false
      i = fim
      continue
    }

    if (!/\s/.test(atual)) inicioInstrucao = false
    i++
  }

  if (temCodigo(texto.slice(inicio))) {
    declaracoes.push({ inicio, fim: texto.length })
  }

  return declaracoes
}

export interface Expressao {
  texto: string
  inicio: number
  fim: number
}

/**
 * Divide o console de debug em expressões por `;` ou quebra de linha no nível
 * de fora dos parênteses, respeitando strings e comentários. Diferente de
 * `dividirDeclaracoes`, não tenta entender BEGIN/END: o console avalia
 * expressões, não scripts de rotina.
 */
export function dividirExpressoes(texto: string): Expressao[] {
  const partes: Expressao[] = []
  let inicio = 0
  let i = 0
  let profundidade = 0

  const adicionar = (fim: number): void => {
    const bruto = texto.slice(inicio, fim)
    const inicioAjustado = inicio + (bruto.length - bruto.trimStart().length)
    const fimAjustado = fim - (bruto.length - bruto.trimEnd().length)
    const trecho = texto.slice(inicioAjustado, fimAjustado)
    if (!temCodigo(trecho)) return
    partes.push({ texto: trecho, inicio: inicioAjustado, fim: fimAjustado })
  }

  while (i < texto.length) {
    const atual = texto[i]

    if (atual === "'" || atual === '"' || atual === '`') {
      i = fimDeTexto(texto, i, atual)
      continue
    }

    if (atual === '-' && texto[i + 1] === '-') {
      if (profundidade === 0) {
        adicionar(i)
        inicio = fimDeLinha(texto, i)
        i = inicio
      } else {
        i = fimDeLinha(texto, i)
      }
      continue
    }

    if (atual === '#') {
      if (profundidade === 0) {
        adicionar(i)
        inicio = fimDeLinha(texto, i)
        i = inicio
      } else {
        i = fimDeLinha(texto, i)
      }
      continue
    }

    if (atual === '/' && texto[i + 1] === '*') {
      i = fimDeBloco(texto, i)
      continue
    }

    if (atual === '(') {
      profundidade++
      i++
      continue
    }

    if (atual === ')') {
      if (profundidade > 0) profundidade--
      i++
      continue
    }

    if ((atual === ';' || atual === '\n') && profundidade === 0) {
      adicionar(i)
      inicio = i + 1
      i++
      continue
    }

    i++
  }

  adicionar(texto.length)
  return partes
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

/**
 * Intervalo e texto da instrução sob `posicao` numa única varredura do
 * documento. Usado pelo editor a cada tecla: chamar `intervaloDaDeclaracao`
 * e `declaracaoNaPosicao` em sequência varreria o texto duas vezes.
 */
export function declaracaoComIntervalo(
  texto: string,
  posicao: number
): { intervalo: Declaracao | null; declaracao: string } {
  const intervalo = intervaloDaDeclaracao(texto, posicao)
  if (!intervalo) return { intervalo, declaracao: '' }

  const trecho = texto.slice(intervalo.inicio, intervalo.fim).trim()
  return { intervalo, declaracao: temCodigo(trecho) ? trecho : '' }
}


export interface TabelaConsulta {
  banco: string | null
  tabela: string
}

const PALAVRAS_FIM = new Set([
  'WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'JOIN', 'INNER', 'LEFT',
  'RIGHT', 'CROSS', 'STRAIGHT_JOIN', 'NATURAL', 'ON', 'USING', 'FOR', 'LOCK',
  'WINDOW', 'OFFSET', 'SET', 'INTO', 'PROCEDURE', 'VALUES', 'RETURNING', 'AS'
])

/**
 * Troca strings e comentários por espaços, preservando os identificadores.
 * Com `manterTextos`, só os comentários são apagados: usado para achar o fim
 * real de uma consulta sem perder um literal no final.
 */
export function mascararSql(
  texto: string,
  manterTextos = false,
  manterComentariosExecutaveis = false
): string {
  const saida = texto.split('')
  let i = 0

  const apagar = (inicio: number, fim: number): void => {
    for (let j = inicio; j < fim; j++) {
      if (saida[j] !== '\n') saida[j] = ' '
    }
  }

  while (i < texto.length) {
    const atual = texto[i]

    if (atual === "'" || atual === '"') {
      const fim = fimDeTexto(texto, i, atual)
      if (!manterTextos) apagar(i, fim)
      i = fim
      continue
    }

    if (atual === '`') {
      let j = i + 1
      while (j < texto.length) {
        if (texto[j] === '`') {
          if (texto[j + 1] === '`') {
            j += 2
            continue
          }
          j++
          break
        }
        j++
      }
      i = j
      continue
    }

    if (atual === '-' && texto[i + 1] === '-') {
      const fim = fimDeLinha(texto, i)
      apagar(i, fim)
      i = fim
      continue
    }

    if (atual === '#') {
      const fim = fimDeLinha(texto, i)
      apagar(i, fim)
      i = fim
      continue
    }

    if (atual === '/' && texto[i + 1] === '*') {
      if (manterComentariosExecutaveis) {
        // `/*!NNNNN ... */` (MySQL) e `/*M!NNNNN ... */` (MariaDB) são
        // executados pelo servidor; preserva o conteúdo interno e remove só
        // os marcadores do comentário.
        const marcador =
          texto[i + 2] === '!'
            ? i + 3
            : (texto[i + 2] === 'M' || texto[i + 2] === 'm') &&
                texto[i + 3] === '!'
              ? i + 4
              : -1
        if (marcador >= 0) {
          let j = marcador
          while (j < texto.length && /\d/.test(texto[j])) j++
          apagar(i, j)
          i = j
          continue
        }
      }
      const fim = fimDeBloco(texto, i)
      apagar(i, fim)
      i = fim
      continue
    }

    if (
      manterComentariosExecutaveis &&
      atual === '*' &&
      texto[i + 1] === '/'
    ) {
      apagar(i, i + 2)
      i += 2
      continue
    }

    i++
  }

  return saida.join('')
}

function pularEspacos(texto: string, posicao: number): number {
  let i = posicao
  while (i < texto.length && /\s/.test(texto[i])) i++
  return i
}

function semCrase(nome: string): string {
  if (nome.startsWith('`') && nome.endsWith('`')) {
    return nome.slice(1, -1).replace(/``/g, '`')
  }
  return nome
}

function lerIdentificador(texto: string, posicao: number): { nome: string; fim: number } | null {
  const encontrado = /^(`(?:[^`]|``)+`|[A-Za-z0-9_$]+)/.exec(texto.slice(posicao))
  if (!encontrado) return null
  return { nome: encontrado[1], fim: posicao + encontrado[0].length }
}

function lerFonte(
  texto: string,
  posicao: number,
  bancoPadrao: string | null
): { fonte: TabelaConsulta; fim: number } | null {
  let p = pularEspacos(texto, posicao)
  if (texto[p] === '(') return null

  const primeira = lerIdentificador(texto, p)
  if (!primeira) return null

  p = pularEspacos(texto, primeira.fim)

  if (texto[p] === '.') {
    const segunda = lerIdentificador(texto, pularEspacos(texto, p + 1))
    if (!segunda) return null
    return {
      fonte: { banco: semCrase(primeira.nome), tabela: semCrase(segunda.nome) },
      fim: segunda.fim
    }
  }

  return {
    fonte: { banco: bancoPadrao, tabela: semCrase(primeira.nome) },
    fim: primeira.fim
  }
}

function pularAlias(texto: string, posicao: number): number {
  let p = pularEspacos(texto, posicao)
  const palavra = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(texto.slice(p))
  if (!palavra) return p

  const nome = palavra[0].toUpperCase()

  if (nome === 'AS') {
    const alvo = lerIdentificador(texto, pularEspacos(texto, p + palavra[0].length))
    return alvo ? alvo.fim : p
  }

  if (PALAVRAS_FIM.has(nome)) return p
  return p + palavra[0].length
}

function ultimaDeclaracao(texto: string): string {
  const declaracoes = dividirDeclaracoes(texto)
  for (let i = declaracoes.length - 1; i >= 0; i--) {
    const trecho = texto.slice(declaracoes[i].inicio, declaracoes[i].fim)
    if (temCodigo(trecho)) return trecho
  }
  return ''
}

/**
 * Lista as tabelas citadas no `SELECT` que gerou o resultado, na ordem em que
 * aparecem em `FROM`/`JOIN`. É a lista que alimenta o seletor de edição: só é
 * possível escolher uma tabela que faça parte da consulta.
 *
 * Devolve `[]` para `UNION`, CTEs e consultas que não começam por `SELECT` —
 * nesses casos a grade fica em somente leitura.
 */
export function detectarTabelasConsulta(
  texto: string,
  bancoPadrao?: string | null
): TabelaConsulta[] {
  let sql = ultimaDeclaracao(texto).trim().replace(/;+\s*$/, '')
  if (!sql) return []

  const mascarado = mascararSql(sql)
  if (!/^\s*select\b/i.test(mascarado)) return []
  if (/\bunion\b/i.test(mascarado) || /^\s*with\b/i.test(mascarado)) return []
  if (/\binto\s+(outfile|dumpfile)\b/i.test(mascarado)) return []

  const tabelas: TabelaConsulta[] = []
  let profundidade = 0
  let i = 0

  while (i < mascarado.length) {
    const atual = mascarado[i]

    if (atual === '(') {
      profundidade++
      i++
      continue
    }

    if (atual === ')') {
      profundidade = Math.max(0, profundidade - 1)
      i++
      continue
    }

    if (profundidade === 0 && /[A-Za-z_]/.test(atual)) {
      let fim = i
      while (fim < mascarado.length && /[A-Za-z0-9_$]/.test(mascarado[fim])) fim++

      const palavra = mascarado.slice(i, fim).toUpperCase()

      if (palavra === 'FROM' || palavra === 'JOIN') {
        let p = pularEspacos(mascarado, fim)
        const primeira = lerFonte(mascarado, p, bancoPadrao ?? null)

        if (primeira) {
          tabelas.push(primeira.fonte)
          p = pularAlias(mascarado, primeira.fim)
        }

        while (palavra === 'FROM') {
          const virgula = pularEspacos(mascarado, p)
          if (mascarado[virgula] !== ',') break

          const proxima = lerFonte(mascarado, pularEspacos(mascarado, virgula + 1), bancoPadrao ?? null)
          if (!proxima) break

          tabelas.push(proxima.fonte)
          p = pularAlias(mascarado, proxima.fim)
        }
      }

      i = fim
      continue
    }

    i++
  }

  const vistas = new Set<string>()
  return tabelas.filter((tabela) => {
    const chave = `${tabela.banco ?? ''}.${tabela.tabela.toLowerCase()}`
    if (vistas.has(chave)) return false
    vistas.add(chave)
    return true
  })
}


/**
 * Limite de linhas declarado no `LIMIT` da última instrução (a que fornece o
 * resultado exibido). Devolve `null` quando não há `LIMIT` ou quando o valor
 * não é literal.
 *
 * Aceita `LIMIT n`, `LIMIT n OFFSET m` e `LIMIT m, n` (MySQL) e ignora
 * `LIMIT` de subconsultas.
 */
export function limiteDaConsulta(texto: string): number | null {
  const sql = mascararSql(ultimaDeclaracao(texto))
  let profundidade = 0
  let i = 0
  let limite: number | null = null

  while (i < sql.length) {
    const atual = sql[i]

    if (atual === '(') {
      profundidade++
      i++
      continue
    }

    if (atual === ')') {
      profundidade = Math.max(0, profundidade - 1)
      i++
      continue
    }

    if (profundidade === 0 && /[A-Za-z_]/.test(atual)) {
      let fim = i
      while (fim < sql.length && /[A-Za-z0-9_$]/.test(sql[fim])) fim++

      if (sql.slice(i, fim).toUpperCase() === 'LIMIT') {
        let p = pularEspacos(sql, fim)
        const primeiro = /^(\d+)/.exec(sql.slice(p))

        if (primeiro) {
          p = pularEspacos(sql, p + primeiro[0].length)
          let valor = Number(primeiro[1])

          if (sql[p] === ',') {
            const segundo = /^(\d+)/.exec(sql.slice(pularEspacos(sql, p + 1)))
            if (segundo) valor = Number(segundo[1])
          }

          if (Number.isSafeInteger(valor)) limite = valor
        }

        i = p
        continue
      }

      i = fim
      continue
    }

    i++
  }

  return limite
}

/**
 * Adiciona um `LIMIT` ao final de uma instrução `SELECT` simples, para o
 * servidor devolver apenas as linhas que a grade vai exibir (mais uma, para
 * detectar truncamento).
 *
 * Devolve `null` quando não é seguro reescrever a instrução: scripts com mais
 * de uma declaração, `INTO`, `FOR UPDATE`/`LOCK IN SHARE MODE`, `PROCEDURE` ou
 * instruções que não começam por `SELECT`. Nesses casos o resultado continua
 * sendo cortado só na exibição.
 */
export function adicionarLimite(sql: string, quantidade: number): string | null {
  const declaracoes = dividirDeclaracoes(sql)
  if (declaracoes.length !== 1) return null

  const { inicio, fim } = declaracoes[0]
  const trecho = sql.slice(inicio, fim)
  const mascarado = mascararSql(trecho)

  if (!/^\s*select\b/i.test(mascarado)) return null
  if (/\binto\b/i.test(mascarado)) return null
  if (/\b(for\s+update|for\s+share|lock\s+in\s+share\s+mode)\b/i.test(mascarado)) return null
  if (/\bprocedure\b/i.test(mascarado)) return null
  if (limiteDaConsulta(trecho) !== null) return null

  // Insere depois do último código real, antes de `;`, espaços e comentários
  // finais. Literais são preservados aqui para o ponto não cair antes deles.
  const semPontoVirgula = mascararSql(trecho, true).replace(/;\s*$/, '')
  const ponto = inicio + semPontoVirgula.trimEnd().length
  return `${sql.slice(0, ponto)} LIMIT ${Math.max(0, Math.floor(quantidade))}${sql.slice(ponto)}`
}

const TIPO_DDL: Record<string, TipoObjeto> = {
  table: 'tabela',
  view: 'view',
  procedure: 'procedimento',
  function: 'funcao',
  trigger: 'trigger',
  event: 'evento'
}

/**
 * Mesmo critério de `adicionarLimite`, mas com `LIMIT n OFFSET m` para a
 * página pedida. `deslocamento` deve ser múltiplo do tamanho.
 */
export function adicionarPaginacao(
  sql: string,
  quantidade: number,
  deslocamento: number
): string | null {
  const declaracoes = dividirDeclaracoes(sql)
  if (declaracoes.length !== 1) return null

  const { inicio, fim } = declaracoes[0]
  const trecho = sql.slice(inicio, fim)
  const mascarado = mascararSql(trecho)

  if (!/^\s*select\b/i.test(mascarado)) return null
  if (/\binto\b/i.test(mascarado)) return null
  if (/\b(for\s+update|for\s+share|lock\s+in\s+share\s+mode)\b/i.test(mascarado)) {
    return null
  }
  if (/\bprocedure\b/i.test(mascarado)) return null
  if (limiteDaConsulta(trecho) !== null) return null

  const semPontoVirgula = mascararSql(trecho, true).replace(/;\s*$/, '')
  const ponto = inicio + semPontoVirgula.trimEnd().length
  const linhas = Math.max(1, Math.floor(quantidade))
  const pulo = Math.max(0, Math.floor(deslocamento))
  return `${sql.slice(0, ponto)} LIMIT ${linhas} OFFSET ${pulo}${sql.slice(ponto)}`
}

/** `true` quando a instrução aceita paginação (SELECT simples sem LIMIT). */
export function paginavel(sql: string): boolean {
  return adicionarPaginacao(sql, 1, 0) !== null
}

/** Verdadeiro quando todas as instruções são consultas somente leitura. */
export function scriptSomenteLeitura(texto: string): boolean {
  return dividirDeclaracoes(texto).every(({ inicio, fim }) => {
    const trecho = mascararSql(texto.slice(inicio, fim)).trim()
    if (trecho.length === 0) return true
    if (!/^(select|show|describe|desc|explain|with|table)\b/i.test(trecho)) {
      return false
    }
    // SELECT ... INTO grava arquivo/variável; não é uma consulta só de leitura.
    return !/\binto\b/i.test(trecho)
  })
}

/** Verdadeiro quando o script contém CREATE/DROP/ALTER/RENAME (DDL). */
export function contemDdl(texto: string): boolean {
  return dividirDeclaracoes(texto).some(({ inicio, fim }) => {
    const trecho = mascararSql(texto.slice(inicio, fim)).trim()
    return /^(create|drop|alter|rename)\b/i.test(trecho)
  })
}

/**
 * Instrução que apaga/reescreve dados sem volta simples: TRUNCATE, DROP,
 * DELETE, UPDATE sem WHERE e ALTER com DROP. Usada para pedir confirmação
 * em conexões marcadas como produção. Referências em strings/comentários
 * não contam (passa pelo `mascararSql`, como o `contemDdl`).
 */
export function instrucaoDestrutiva(texto: string): boolean {
  return instrucoesDestrutivas(texto).length > 0
}

/**
 * Instruções destrutivas do lote, em ordem, cada uma numa linha (prévia do
 * diálogo de confirmação). Um script inteiro gera uma confirmação só, com
 * esta lista — em vez de perguntar instrução a instrução.
 */
export function instrucoesDestrutivas(texto: string): string[] {
  const encontradas: string[] = []
  const comandos = /^\s*delimiter\s+\S/im.test(texto)
    ? comandosComDelimiter(texto)
    : dividirDeclaracoes(texto).map(({ inicio, fim }) => texto.slice(inicio, fim))

  for (const original of comandos) {
    const trecho = mascararSql(original, false, true).trim()
    const destrutiva =
      /^(truncate|drop|delete)\b/i.test(trecho) ||
      (/^update\b/i.test(trecho) && !/\bwhere\b/i.test(trecho)) ||
      (/^alter\b/i.test(trecho) && /\bdrop\b/i.test(trecho))
    if (destrutiva) encontradas.push(original.trim().replace(/\s+/g, ' '))
  }

  return encontradas
}

function comandosComDelimiter(texto: string): string[] {
  const divisor = new DivisorSql()
  const comandos = divisor.adicionar(texto)
  const restante = divisor.finalizar()
  if (restante) comandos.push({ tipo: 'sql', valor: restante })
  return comandos
    .filter((comando) => comando.tipo === 'sql')
    .map((comando) => comando.valor)
}

/**
 * Verdadeiro quando o script altera o `event_scheduler` global. O `SET GLOBAL`
 * não é DDL, mas muda o comportamento dos eventos; a árvore usa isso para
 * atualizar o badge do grupo Events sem recarregar todos os metadados.
 */
export function alteraEventScheduler(texto: string): boolean {
  return dividirDeclaracoes(texto).some(({ inicio, fim }) => {
    const trecho = mascararSql(texto.slice(inicio, fim)).trim()
    return /^set\s+(?:(?:global|persist|persist_only)\s+|@@(?:global\.)?)(?=[^;]*\bevent_scheduler\b)/i.test(
      trecho
    )
  })
}

/**
 * Banco de um `USE` no início do SQL (primeira instrução). O app executa cada
 * aba numa conexão própria e refaz o `USE` antes de cada consulta, então o
 * `USE` digitado precisa atualizar o contexto da árvore/aba, não só o servidor.
 */
export function bancoDoUse(texto: string): string | null {
  let limpo = texto.replace(/^\uFEFF/, '')

  // Comentários iniciais não impedem o `USE` de ser a primeira instrução.
  for (;;) {
    const antes = limpo
    limpo = limpo.replace(/^\s+/, '')
    if (limpo.startsWith('--') || limpo.startsWith('#')) {
      const fim = limpo.indexOf('\n')
      limpo = fim === -1 ? '' : limpo.slice(fim + 1)
      continue
    }
    if (limpo.startsWith('/*')) {
      const fim = limpo.indexOf('*/')
      limpo = fim === -1 ? '' : limpo.slice(fim + 2)
      continue
    }
    if (limpo === antes) break
  }

  const encontrado = /^use\s+(?:`((?:``|[^`])*)`|([^\s;]+))\s*(?:;|$)/i.exec(
    limpo
  )
  if (!encontrado) return null
  const nome =
    encontrado[1] !== undefined
      ? encontrado[1].replace(/``/g, '`')
      : encontrado[2]
  return nome?.trim() || null
}

function nomeIdentificador(bruto: string | undefined, simples: string | undefined): string | null {
  const nome = (
    bruto !== undefined ? bruto.replace(/``/g, '`') : (simples ?? '')
  ).trim()
  return nome || null
}

function coletarNomes(
  texto: string,
  padrao: RegExp,
  destino: string[],
  limite = 12
): void {
  padrao.lastIndex = 0
  let achado: RegExpExecArray | null
  while ((achado = padrao.exec(texto)) !== null && destino.length < limite) {
    const nome = nomeIdentificador(achado[1], achado[2])
    if (nome && !destino.includes(nome)) destino.push(nome)
    if (padrao.lastIndex === achado.index) padrao.lastIndex++
  }
}

const IDENT = String.raw`(?:` + '`((?:``|[^`])*)`' + String.raw`|([A-Za-z0-9_$]+))`

/**
 * Lê o início de um dump para explicar o arquivo antes de importar:
 * bancos de `USE`/`CREATE DATABASE`/`DROP DATABASE` (qualquer forma —
 * crases, espaços, quebras, comentários antes), bancos de nomes
 * qualificados, charset do `SET NAMES` e a versão do servidor de origem
 * do cabeçalho. Strings e comentários são mascarados antes da busca, para
 * um `USE` dentro de texto não contar.
 */
export function analisarDumpSql(texto: string): AnaliseImportacaoSql {
  const limpo = texto.replace(/^\uFEFF/, '')
  const mascarado = mascararSql(limpo)
  const comTextos = mascararSql(limpo, true)

  const bancosUse: string[] = []
  coletarNomes(mascarado, new RegExp(String.raw`\buse\s+` + IDENT, 'gi'), bancosUse)

  const bancosCriados: string[] = []
  coletarNomes(
    mascarado,
    new RegExp(
      String.raw`\bcreate\s+(?:database|schema)\s+(?:if\s+not\s+exists\s+)?` + IDENT,
      'gi'
    ),
    bancosCriados
  )

  const bancosApagados: string[] = []
  coletarNomes(
    mascarado,
    new RegExp(
      String.raw`\bdrop\s+(?:database|schema)\s+(?:if\s+exists\s+)?` + IDENT,
      'gi'
    ),
    bancosApagados
  )

  // Só posição de tabela (FROM/JOIN): `alias.coluna` em expressão e
  // `@@GLOBAL.something` de cabeçalho de dump não são banco qualificado.
  const bancosQualificados: string[] = []
  coletarNomes(
    mascarado,
    new RegExp(
      String.raw`\b(?:from|join)\s+` +
        IDENT +
        String.raw`\s*\.\s*(?:` +
        '`(?:(?:``|[^`])+)`' +
        String.raw`|[A-Za-z_][A-Za-z0-9_$]*)`,
      'gi'
    ),
    bancosQualificados
  )

  const charset =
    /\bset\s+names\s+['"`]?([A-Za-z0-9_]+)/i.exec(comTextos)?.[1] ?? undefined
  const versaoServidor =
    /server version\s+([^\s\r\n]+)/i.exec(limpo)?.[1] ??
    /\bdistrib\s+([^\s,]+)/i.exec(limpo)?.[1] ??
    undefined

  return {
    bancosUse,
    bancosCriados,
    bancosApagados,
    bancosQualificados,
    charset,
    versaoServidor,
    temDelimiter: /^\s*delimiter\s+\S+/im.test(mascarado)
  }
}

/**
 * O comando (sozinho) troca o banco da sessão? Usado na importação com
 * banco de destino escolhido, em que `USE`/`CREATE`/`DROP DATABASE` do
 * arquivo devem ser ignorados em vez de obedecer.
 */
export function tipoComandoBanco(
  texto: string
): 'use' | 'create' | 'drop' | null {
  const limpo = mascararSql(texto).trim()
  if (/^use\s+(?:`|[A-Za-z0-9_$])/i.test(limpo)) return 'use'
  if (/^create\s+(?:database|schema)\b/i.test(limpo)) return 'create'
  if (/^drop\s+(?:database|schema)\b/i.test(limpo)) return 'drop'
  return null
}

/**
 * Converte o valor de uma célula numérica que chegou como texto — a conexão
 * usa `bigNumberStrings`, então BIGINT/DECIMAL (e, em alguns drivers,
 * inteiros) vêm como string — de volta a número, para a grade alinhar,
 * ordenar e exportar como número. Só converte quando a conversão é exata
 * o bastante: inteiro dentro do inteiro seguro do JS e decimal com até 15
 * dígitos significativos (acima disso o texto fica intacto, sem arredondar
 * dinheiro grande). Coluna de texto com cara de número ('00123') intocada:
 * quem decide é o tipo do campo, não o conteúdo.
 */
export function numeroDeCelula(valor: ValorCelula, tipoMysql: number): ValorCelula {
  if (typeof valor !== 'string') return valor
  const texto = valor.trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(texto)) return valor

  // DECIMAL=0, TINY=1, SHORT=2, LONG=3, FLOAT=4, DOUBLE=5, BIGINT=8,
  // INT24=9, YEAR=13, NEWDECIMAL=246 (mysql_com.h).
  const inteiro = tipoMysql === 1 || tipoMysql === 2 || tipoMysql === 3 || tipoMysql === 9 || tipoMysql === 13
  if (inteiro || tipoMysql === 8) {
    const numero = Number(texto)
    return Number.isSafeInteger(numero) ? numero : valor
  }
  if (tipoMysql === 0 || tipoMysql === 246) {
    const significativos = texto.replace('-', '').replace('.', '').replace(/^0+/, '').length
    if (significativos > 15) return valor
    const numero = Number(texto)
    return Number.isFinite(numero) ? numero : valor
  }
  if (tipoMysql === 4 || tipoMysql === 5) {
    const numero = Number(texto)
    return Number.isFinite(numero) ? numero : valor
  }
  return valor
}

/**
 * Reescreve qualificadores `banco.tabela` dos bancos `de` para o banco
 * `para`, fora de strings/comentários (a máscara tem o mesmo comprimento do
 * original, então os índices valem para os dois). É o que faz a importação
 * com destino escolhido funcionar em dumps cujos INSERTs/triggers vêm
 * qualificados com o banco de origem (`INSERT INTO \`origem\`.\`t\``,
 * `CREATE TRIGGER ... ON \`origem\`.\`t\``): sem isso eles iriam para o
 * banco original — chave duplicada lá, "tabela não existe" aqui. O
 * caractere antes do qualificador não pode ser `@` (variáveis de sistema
 * `@@GLOBAL.x`), letra/dígito/`$`/crase ou ponto (segunda parte de
 * `a.b.c`, decimal). Qualificadores de outros bancos não são tocados.
 */
export function reescreverBancoQualificado(
  texto: string,
  de: string[],
  para: string
): string {
  const destino = para.trim()
  if (!de.length || !destino) return texto
  const alvos = new Set(de.map((nome) => nome.toLowerCase()))
  const mascarado = mascararSql(texto)
  const padrao =
    /(`(?:``|[^`])+`|[A-Za-z_][A-Za-z0-9_$]*)\s*\.\s*(`(?:``|[^`])+`|[A-Za-z_][A-Za-z0-9_$]*)/g

  let saida = ''
  let cursor = 0
  let achado: RegExpExecArray | null
  while ((achado = padrao.exec(mascarado)) !== null) {
    const anterior = achado.index > 0 ? mascarado[achado.index - 1] : ''
    if (anterior === '@' || /[A-Za-z0-9_$`.]/.test(anterior)) continue
    const bruto = (achado[1] ?? '').trim()
    const nome = bruto.startsWith('`')
      ? bruto.slice(1, -1).replace(/``/g, '`')
      : bruto
    if (!alvos.has(nome.toLowerCase())) continue
    const destinoSql = `\`${destino.replace(/`/g, '``')}\``
    saida += texto.slice(cursor, achado.index)
    saida += `${destinoSql}.${achado[2]}`
    cursor = achado.index + achado[0].length
  }
  return cursor > 0 ? saida + texto.slice(cursor) : texto
}

/**
 * `SHOW CREATE ...` (tabela, view, rotina, trigger, evento): o resultado é a
 * definição em texto, exibida assim por padrão em vez da grade de uma linha.
 */
export function ehDefinicao(texto: string): boolean {
  // Uma única instrução: um script com SHOW CREATE + SELECT é grade.
  const limpo = texto.trim().replace(/;\s*$/, '')
  if (limpo.includes(';')) return false
  return /^SHOW\s+(?:FULL\s+)?CREATE\s+/i.test(limpo)
}

/** Tipo de objeto citado no DDL, para abrir o grupo certo na árvore. */
export function tipoDoDdl(texto: string): TipoObjeto | null {
  const encontrado = /\b(table|view|procedure|function|trigger|event)\b/i.exec(mascararSql(texto))
  if (!encontrado) return null
  return TIPO_DDL[encontrado[1].toLowerCase()] ?? null
}

/**
 * Banco alvo de um DDL, quando o nome é qualificado (`base.objeto`). Sem
 * qualificação, vale o banco de contexto da execução.
 */
export function bancoDoDdl(texto: string, bancoPadrao?: string | null): string | null {
  const mascarado = mascararSql(texto)

  // CREATE/DROP/ALTER DATABASE: o banco afetado é o nome do comando, não o
  // contexto — sem isso a revisão da árvore recarregava o banco errado e o
  // sumido continuava listado pedindo leitura (erro 1049 grudado).
  const deBanco = /\b(?:create|drop|alter)\s+(?:database|schema)\s+(?:if\s+(?:not\s+)?exists\s+)?/i.exec(
    mascarado
  )
  if (deBanco) {
    const nome = lerIdentificador(mascarado, deBanco.index + deBanco[0].length)
    if (nome) return semCrase(nome.nome)
  }
  const tipo = /\b(table|view|procedure|function|trigger|event)\b/i.exec(mascarado)
  if (!tipo) return bancoPadrao ?? null

  let p = pularEspacos(mascarado, tipo.index + tipo[0].length)
  const condicional = /^if\s+(not\s+)?exists\b/i.exec(mascarado.slice(p))
  if (condicional) p = pularEspacos(mascarado, p + condicional[0].length)

  const primeiro = lerIdentificador(mascarado, p)
  if (!primeiro) return bancoPadrao ?? null

  const depois = pularEspacos(mascarado, primeiro.fim)
  if (mascarado[depois] === '.') return semCrase(primeiro.nome)

  return bancoPadrao ?? null
}
