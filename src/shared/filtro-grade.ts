/** Filtro local das linhas já carregadas na grade. */

import type { ValorCelula } from './tipos'

export type OperadorFiltro =
  | 'igual'
  | 'diferente'
  | 'contem'
  | 'nao_contem'
  | 'comeca'
  | 'termina'
  | 'maior'
  | 'maior_igual'
  | 'menor'
  | 'menor_igual'
  | 'nulo'
  | 'nao_nulo'

export type CombinacaoFiltro = 'e' | 'ou'

export interface CondicaoFiltro {
  /** Índice da coluna no resultado; `null` enquanto o usuário não escolheu. */
  coluna: number | null
  operador: OperadorFiltro
  valor: string
}

export const OPERADORES_FILTRO: OperadorFiltro[] = [
  'igual',
  'diferente',
  'contem',
  'nao_contem',
  'comeca',
  'termina',
  'maior',
  'maior_igual',
  'menor',
  'menor_igual',
  'nulo',
  'nao_nulo'
]

/** Operadores que não usam o campo de valor. */
export function operadorSemValor(operador: OperadorFiltro): boolean {
  return operador === 'nulo' || operador === 'nao_nulo'
}

const colator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function numero(valor: ValorCelula | string): number | null {
  if (valor === null) return null
  if (typeof valor === 'number') return valor
  const texto = valor.trim()
  if (!texto) return null
  const convertido = Number(texto)
  return Number.isFinite(convertido) ? convertido : null
}

/** Compara um valor da célula com uma condição; NULL só casa com `nulo`. */
export function correspondeFiltro(
  valor: ValorCelula,
  condicao: CondicaoFiltro
): boolean {
  if (condicao.operador === 'nulo') return valor === null
  if (condicao.operador === 'nao_nulo') return valor !== null
  if (valor === null) return false

  const texto = String(valor)
  const alvo = condicao.valor
  const minusculo = texto.toLocaleLowerCase()
  const alvoMinusculo = alvo.toLocaleLowerCase()

  switch (condicao.operador) {
    case 'igual':
      return colator.compare(texto, alvo) === 0
    case 'diferente':
      return colator.compare(texto, alvo) !== 0
    case 'contem':
      return minusculo.includes(alvoMinusculo)
    case 'nao_contem':
      return !minusculo.includes(alvoMinusculo)
    case 'comeca':
      return minusculo.startsWith(alvoMinusculo)
    case 'termina':
      return minusculo.endsWith(alvoMinusculo)
    case 'maior':
    case 'maior_igual':
    case 'menor':
    case 'menor_igual': {
      const a = numero(valor)
      const b = numero(alvo)
      const comparacao = a !== null && b !== null ? a - b : colator.compare(texto, alvo)
      if (condicao.operador === 'maior') return comparacao > 0
      if (condicao.operador === 'maior_igual') return comparacao >= 0
      if (condicao.operador === 'menor') return comparacao < 0
      return comparacao <= 0
    }
    default:
      return false
  }
}

/** Condições com coluna escolhida; as incompletas são ignoradas. */
export function condicoesAtivas(condicoes: CondicaoFiltro[]): CondicaoFiltro[] {
  return condicoes.filter((condicao) => condicao.coluna !== null)
}

/** Verdadeiro quando a linha atende ao conjunto de condições. */
export function linhaCorresponde(
  valores: ValorCelula[],
  condicoes: CondicaoFiltro[],
  combinacao: CombinacaoFiltro
): boolean {
  const ativas = condicoesAtivas(condicoes)
  if (ativas.length === 0) return true

  const resultados = ativas.map((condicao) =>
    correspondeFiltro(valores[condicao.coluna as number] ?? null, condicao)
  )

  return combinacao === 'e' ? resultados.every(Boolean) : resultados.some(Boolean)
}
