export type ComandoSql =
  | { tipo: 'sql'; valor: string }
  | { tipo: 'delimiter'; valor: string }

const ABRE_BLOCO = new Set(['IF', 'LOOP', 'WHILE', 'CASE', 'REPEAT'])

function fimDeLinha(texto: string, inicio: number): number {
  const quebra = texto.indexOf('\n', inicio)
  return quebra === -1 ? texto.length : quebra + 1
}

function fimDeTexto(texto: string, inicio: number, aspas: string): number {
  let i = inicio + 1
  while (i < texto.length) {
    if (texto[i] === '\\') {
      i += 2
      continue
    }
    if (texto[i] === aspas) {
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

function ehLetra(caractere: string): boolean {
  return /[A-Za-z_]/.test(caractere)
}

function ehParteDePalavra(caractere: string): boolean {
  return /[A-Za-z0-9_$]/.test(caractere)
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
      const fim = texto.indexOf('*/', i + 2)
      i = fim < 0 ? texto.length : fim + 2
    } else {
      return i
    }
  }
}

/** `BEGIN;` / `BEGIN WORK;` abre transação; sem `;`/WORK é bloco procedural. */
function beginEhTransacao(texto: string, fim: number): boolean {
  const i = depoisDeEspacosEComentarios(texto, fim)
  if (i >= texto.length || texto[i] === ';') return true
  const resto = texto.slice(i, i + 4).toUpperCase()
  if (resto !== 'WORK') return false
  const proximo = texto[i + 4]
  return proximo === undefined || !ehParteDePalavra(proximo)
}

/** `IF` de bloco (com THEN) versus função `IF(cond, a, b)`. */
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

/**
 * Divide um dump/script em comandos, respeitando strings, comentários e a
 * diretiva `DELIMITER` (necessária para procedures, funções, triggers e
 * eventos). Quando o delimitador é `;`, também respeita blocos
 * `BEGIN...END`/`IF...END IF`/`LOOP` etc. (um script pode misturar blocos com
 * `DELIMITER $$` e uma rotina sem `DELIMITER`, como os arquivos consolidados
 * gerados pelo Retguarda).
 * A leitura é incremental: o resto incompleto fica para o próximo bloco.
 */
export class DivisorSql {
  private resto = ''
  private delimitador = ';'

  adicionar(texto: string): ComandoSql[] {
    const completo = this.resto + texto
    const comandos: ComandoSql[] = []
    let inicio = 0

    while (inicio < completo.length) {
      const aposComentarios = this.depoisDeComentarios(completo, inicio)
      if (aposComentarios.incompleto) {
        this.resto = completo.slice(inicio)
        return comandos
      }

      const diretiva = /^delimiter[ \t]+(\S+)[^\r\n]*(?:\r?\n|$)/i.exec(
        completo.slice(aposComentarios.pos)
      )
      if (diretiva) {
        this.delimitador = diretiva[1]
        comandos.push({ tipo: 'delimiter', valor: diretiva[1] })
        inicio = aposComentarios.pos + diretiva[0].length
        continue
      }

      const delimitadorPadrao = this.delimitador === ';'
      let i = inicio
      let achou = false
      let profundidade = 0
      let inicioInstrucao = true
      let depoisDeRotulo = false

      while (i < completo.length) {
        const atual = completo[i]

        if (atual === "'" || atual === '"' || atual === '`') {
          i = fimDeTexto(completo, i, atual)
          continue
        }

        if (atual === '-' && completo[i + 1] === '-') {
          i = fimDeLinha(completo, i)
          continue
        }

        if (atual === '#') {
          i = fimDeLinha(completo, i)
          continue
        }

        if (atual === '/' && completo[i + 1] === '*') {
          const fim = completo.indexOf('*/', i + 2)
          if (fim < 0) {
            i = completo.length
            break
          }
          i = fim + 2
          continue
        }

        if (completo.startsWith(this.delimitador, i)) {
          if (!delimitadorPadrao || profundidade === 0) {
            const trecho = completo.slice(inicio, i).trim()
            if (trecho) comandos.push({ tipo: 'sql', valor: trecho })
            i += this.delimitador.length
            inicio = i
            achou = true
            break
          }
          // `;` dentro de BEGIN...END/IF...END IF não termina o comando.
          inicioInstrucao = true
          depoisDeRotulo = false
          i++
          continue
        }

        if (delimitadorPadrao) {
          if (atual === ':') {
            depoisDeRotulo = true
            i++
            continue
          }

          if (ehLetra(atual)) {
            let fim = i
            while (fim < completo.length && ehParteDePalavra(completo[fim])) fim++
            const palavra = completo.slice(i, fim).toUpperCase()
            const abreRotulo =
              depoisDeRotulo && ['LOOP', 'REPEAT', 'WHILE'].includes(palavra)

            if (palavra === 'BEGIN') {
              if (!beginEhTransacao(completo, fim)) profundidade++
              inicioInstrucao = true
            } else if (palavra === 'END') {
              if (profundidade > 0) profundidade--
              let depois = fim
              for (;;) {
                while (depois < completo.length && /\s/.test(completo[depois])) {
                  depois++
                }
                if (completo[depois] === '-' && completo[depois + 1] === '-') {
                  depois = fimDeLinha(completo, depois)
                } else if (completo[depois] === '#') {
                  depois = fimDeLinha(completo, depois)
                } else if (
                  completo[depois] === '/' &&
                  completo[depois + 1] === '*'
                ) {
                  const fecha = completo.indexOf('*/', depois + 2)
                  depois = fecha < 0 ? completo.length : fecha + 2
                } else {
                  break
                }
              }
              if (depois > fim) {
                const resto = completo.slice(depois, depois + 7).toUpperCase()
                for (const qualificador of [
                  'REPEAT',
                  'WHILE',
                  'CASE',
                  'LOOP',
                  'IF'
                ]) {
                  if (!resto.startsWith(qualificador)) continue
                  const proximo = completo[depois + qualificador.length]
                  if (proximo !== undefined && ehParteDePalavra(proximo)) continue
                  fim = depois + qualificador.length
                  break
                }
              }
              inicioInstrucao = true
            } else if (
              ABRE_BLOCO.has(palavra) &&
              (inicioInstrucao || abreRotulo) &&
              (palavra !== 'IF' || ifEhDeBloco(completo, fim))
            ) {
              profundidade++
              inicioInstrucao = true
            } else if (
              ['ELSE', 'ELSEIF', 'THEN', 'DO', 'WHEN'].includes(palavra)
            ) {
              inicioInstrucao = true
            } else {
              inicioInstrucao = false
            }

            depoisDeRotulo = false
            i = fim
            continue
          }

          if (!/\s/.test(atual)) inicioInstrucao = false
        }

        i++
      }

      if (!achou) {
        this.resto = completo.slice(inicio)
        return comandos
      }
    }

    this.resto = ''
    return comandos
  }

  finalizar(): string | null {
    const trecho = this.resto.trim()
    this.resto = ''
    return trecho ? trecho : null
  }

  /** Avança sobre espaços e comentários para achar uma diretiva DELIMITER. */
  private depoisDeComentarios(
    texto: string,
    posicao: number
  ): { pos: number; incompleto: boolean } {
    let i = posicao
    while (i < texto.length) {
      while (i < texto.length && /\s/.test(texto[i])) i++
      if (texto[i] === '-' && texto[i + 1] === '-') {
        i = fimDeLinha(texto, i)
        continue
      }
      if (texto[i] === '#') {
        i = fimDeLinha(texto, i)
        continue
      }
      if (texto[i] === '/' && texto[i + 1] === '*') {
        const fim = texto.indexOf('*/', i + 2)
        if (fim < 0) return { pos: i, incompleto: true }
        i = fim + 2
        continue
      }
      break
    }
    return { pos: i, incompleto: false }
  }
}
