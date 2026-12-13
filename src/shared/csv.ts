/**
 * Leitor de CSV/TSV incremental (sem carregar o arquivo inteiro). Aceita
 * aspas, aspas duplicadas (`""`), quebras de linha dentro do campo, CRLF e
 * delimitadores `,` `;` tab e `|`.
 */

export interface OpcoesParserCsv {
  /** Um único caractere. */
  delimitador: string
  /** Caractere de citação (padrão `"`). */
  citacao?: string
}

export class ParserCsv {
  private readonly delimitador: string
  private readonly citacao: string
  private campo = ''
  private linha: string[] = []
  /** Uma aspa foi vista e o próximo caractere decide (`""` × fim da citação). */
  private citacaoPendente = false
  private emCitacao = false
  private temConteudo = false

  constructor(opcoes: OpcoesParserCsv) {
    this.delimitador = opcoes.delimitador || ','
    this.citacao = opcoes.citacao ?? '"'
  }

  alimentar(texto: string): string[][] {
    const linhas: string[][] = []

    for (let i = 0; i < texto.length; i += 1) {
      const caractere = texto[i]

      if (this.citacaoPendente) {
        this.citacaoPendente = false
        if (caractere === this.citacao) {
          // Aspas duplicadas dentro do campo: `""` vira uma aspa.
          this.campo += this.citacao
          continue
        }
        this.emCitacao = false
        // O caractere atual ainda pode ser separador, quebra de linha, etc.
        i -= 1
        continue
      }

      if (this.emCitacao) {
        if (caractere === this.citacao) {
          this.citacaoPendente = true
        } else {
          this.campo += caractere
        }
        continue
      }

      if (caractere === this.citacao && this.campo === '') {
        this.emCitacao = true
        this.temConteudo = true
        continue
      }

      if (caractere === this.delimitador) {
        this.concluirCampo()
        continue
      }

      if (caractere === '\n' || caractere === '\r') {
        if (caractere === '\r' && texto[i + 1] === '\n') i += 1
        this.concluirLinha(linhas)
        continue
      }

      this.campo += caractere
      this.temConteudo = true
    }

    return linhas
  }

  /** Última linha sem quebra de linha no fim do arquivo. */
  finalizar(): string[][] {
    const linhas: string[][] = []
    if (this.emCitacao) {
      // Arquivo truncado no meio de um campo citado: entrega o que há.
      this.emCitacao = false
    }
    if (this.temConteudo || this.campo !== '' || this.linha.length > 0) {
      this.concluirLinha(linhas)
    }
    return linhas
  }

  private concluirCampo(): void {
    this.linha.push(this.campo)
    this.campo = ''
    this.temConteudo = true
  }

  private concluirLinha(destino: string[][]): void {
    this.linha.push(this.campo)
    this.campo = ''
    destino.push(this.linha)
    this.linha = []
    this.temConteudo = false
    this.citacaoPendente = false
  }
}

const CANDIDATOS = [',', ';', '\t', '|']

/**
 * Delimitador mais provável: o que aparece mais vezes fora de aspas na
 * primeira linha (empate fica na ordem `, ; tab |`).
 */
export function detectarDelimitador(amostra: string): string {
  const primeiraLinha = amostra.split(/\r?\n/)[0] ?? ''
  let melhor = ','
  let melhorContagem = 0
  let emCitacao = false

  for (const candidato of CANDIDATOS) {
    let contagem = 0
    emCitacao = false
    for (let i = 0; i < primeiraLinha.length; i += 1) {
      const caractere = primeiraLinha[i]
      if (caractere === '"') {
        if (emCitacao && primeiraLinha[i + 1] === '"') {
          i += 1
          continue
        }
        emCitacao = !emCitacao
        continue
      }
      if (!emCitacao && caractere === candidato) contagem += 1
    }
    if (contagem > melhorContagem) {
      melhor = candidato
      melhorContagem = contagem
    }
  }

  return melhor
}

/**
 * Heurística de cabeçalho: sem nenhum campo numérico e com pelo menos um
 * campo que parece nome. O usuário pode corrigir na tela.
 */
export function pareceCabecalho(linha: string[]): boolean {
  if (linha.length === 0) return false
  const numerico = /^[-+]?\d+(?:[.,]\d+)?$/
  if (linha.some((campo) => numerico.test(campo.trim()))) return false
  if (linha.some((campo) => campo.trim() === '')) return false
  return linha.some((campo) => /[A-Za-z_]/.test(campo))
}

const INTEIRO = /^[-+]?\d{1,18}$/
const DECIMAL = /^[-+]?\d+(?:[.,]\d+)?$/
const DATA = /^\d{4}-\d{2}-\d{2}$/
const DATA_BR = /^\d{2}\/\d{2}\/\d{4}$/
const DATA_HORA = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/
const DATA_HORA_BR = /^\d{2}\/\d{2}\/\d{4}[ T]\d{2}:\d{2}(?::\d{2})?$/

/** Tipo SQL aproximado a partir de uma amostra de valores da coluna. */
export function inferirTipo(valores: Array<string | null>): string {
  const limpos = valores
    .map((valor) => (valor ?? '').trim())
    .filter((valor) => valor !== '')
  if (limpos.length === 0) return 'TEXT'
  if (limpos.every((valor) => INTEIRO.test(valor))) return 'BIGINT'
  if (limpos.every((valor) => DECIMAL.test(valor))) return 'DOUBLE'
  if (limpos.every((valor) => DATA.test(valor) || DATA_BR.test(valor))) {
    return 'DATE'
  }
  if (
    limpos.every(
      (valor) => DATA_HORA.test(valor) || DATA_HORA_BR.test(valor)
    )
  ) {
    return 'DATETIME'
  }
  const maior = limpos.reduce(
    (tamanho, valor) => Math.max(tamanho, valor.length),
    0
  )
  return maior <= 255 ? `VARCHAR(${Math.max(1, maior)})` : 'TEXT'
}

const COLUNA_NUMERICA =
  /^(tiny|small|medium|big)?int|^decimal|^numeric|^float|^double|^real|^year|^bit/i
const COLUNA_DATA = /^(date|datetime|timestamp)/i

/** Converte `1.234,56` / `1,5` / `31/12/2024` para o formato do MySQL. */
export function normalizarValor(valor: string, tipo: string): string {
  const texto = valor.trim()
  if (!texto) return texto

  if (COLUNA_NUMERICA.test(tipo)) {
    const soDigitos = texto.replace(/[^\d,.-]/g, '')
    if (soDigitos.includes(',') && soDigitos.includes('.')) {
      // Ponto como separador de milhar, vírgula como decimal.
      return soDigitos.replace(/\./g, '').replace(',', '.')
    }
    if (soDigitos.includes(',')) return soDigitos.replace(',', '.')
    return soDigitos
  }

  if (COLUNA_DATA.test(tipo)) {
    const brasileira = /^(\d{2})\/(\d{2})\/(\d{4})(.*)$/.exec(texto)
    if (brasileira) {
      return `${brasileira[3]}-${brasileira[2]}-${brasileira[1]}${brasileira[4]}`
    }
  }

  return texto
}

/** Nome ASCII seguro para coluna criada a partir de um cabeçalho. */
export function nomeColunaCsv(valor: string, indice: number): string {
  const limpo = valor
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  const nome = limpo || `coluna_${indice + 1}`
  return /^\d/.test(nome) ? `c_${nome}` : nome.slice(0, 64)
}
