export type ComandoSql =
  | { tipo: 'sql'; valor: string }
  | { tipo: 'delimiter'; valor: string }

/**
 * Divide um dump em comandos, respeitando strings, comentários e a diretiva
 * `DELIMITER` (necessária para procedures, funções, triggers e eventos).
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
      const restante = completo.slice(inicio)

      const diretiva = /^\s*delimiter\s+(\S+)[^\n]*\n?/i.exec(restante)
      if (diretiva) {
        this.delimitador = diretiva[1]
        comandos.push({ tipo: 'delimiter', valor: diretiva[1] })
        inicio += diretiva[0].length
        continue
      }

      let i = inicio
      let achou = false

      while (i < completo.length) {
        const atual = completo[i]

        if (atual === "'" || atual === '"' || atual === '`') {
          i = this.fimTexto(completo, i, atual)
          continue
        }

        if (atual === '-' && completo[i + 1] === '-') {
          i = this.fimLinha(completo, i)
          continue
        }

        if (atual === '#') {
          i = this.fimLinha(completo, i)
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
          const trecho = completo.slice(inicio, i).trim()
          if (trecho) comandos.push({ tipo: 'sql', valor: trecho })

          i += this.delimitador.length
          inicio = i
          achou = true
          break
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

  private fimTexto(texto: string, inicio: number, aspas: string): number {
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

  private fimLinha(texto: string, inicio: number): number {
    const quebra = texto.indexOf('\n', inicio)
    return quebra === -1 ? texto.length : quebra + 1
  }
}
