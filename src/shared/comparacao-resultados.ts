import type { ResultadoDebug } from './tipos'

export type StatusComparacao =
  | 'igual'
  | 'alterada'
  | 'adicionada'
  | 'removida'

export interface LinhaComparacao {
  /** Valor da coluna-chave ou o número da linha (ordem). */
  chave: string
  status: StatusComparacao
  valoresA: string[]
  valoresB: string[]
}

export interface ComparacaoResultados {
  /** Colunas comuns, na ordem do resultado A. */
  colunas: string[]
  colunasSoA: string[]
  colunasSoB: string[]
  linhas: LinhaComparacao[]
  iguais: number
  alteradas: number
  adicionadas: number
  removidas: number
  /** Coluna usada como chave; null quando a comparação é por ordem. */
  chave: string | null
  /** false quando há chaves repetidas (o pareamento é por ocorrência). */
  chaveUnica: boolean
}

function chaveColuna(nome: string): string {
  return nome.toLowerCase()
}

function indicesComuns(a: ResultadoDebug, b: ResultadoDebug): number[] {
  const nomesB = new Set(b.colunas.map(chaveColuna))
  return a.colunas
    .map((coluna, indice) => ({ coluna, indice }))
    .filter(({ coluna }) => nomesB.has(chaveColuna(coluna)))
    .map(({ indice }) => indice)
}

function valoresDaLinha(
  linha: string[] | undefined,
  indices: number[]
): string[] {
  if (!linha) return []
  return indices.map((indice) => linha[indice] ?? '')
}

export function compararResultados(
  a: ResultadoDebug,
  b: ResultadoDebug,
  chave?: string | null
): ComparacaoResultados {
  const nomesB = new Set(b.colunas.map(chaveColuna))
  const nomesA = new Set(a.colunas.map(chaveColuna))
  const colunas = a.colunas.filter((coluna) => nomesB.has(chaveColuna(coluna)))
  const colunasSoA = a.colunas.filter(
    (coluna) => !nomesB.has(chaveColuna(coluna))
  )
  const colunasSoB = b.colunas.filter(
    (coluna) => !nomesA.has(chaveColuna(coluna))
  )

  const indicesA = indicesComuns(a, b)
  const indicesB = colunas.map((coluna) =>
    b.colunas.findIndex((nome) => chaveColuna(nome) === chaveColuna(coluna))
  )

  if (colunas.length === 0) {
    return {
      colunas,
      colunasSoA,
      colunasSoB,
      linhas: [],
      iguais: 0,
      alteradas: 0,
      adicionadas: 0,
      removidas: 0,
      chave: null,
      chaveUnica: true
    }
  }

  const indiceChave = chave
    ? colunas.findIndex((coluna) => chaveColuna(coluna) === chaveColuna(chave))
    : -1
  const chaveUsada = indiceChave >= 0 ? colunas[indiceChave] : null

  const linhas: LinhaComparacao[] = []
  const contagem = {
    igual: 0,
    alterada: 0,
    adicionada: 0,
    removida: 0
  }

  function compararPar(
    linhaA: string[] | undefined,
    linhaB: string[] | undefined,
    chaveTexto: string
  ): void {
    const valoresA = valoresDaLinha(linhaA, indicesA)
    const valoresB = valoresDaLinha(linhaB, indicesB)
    let status: StatusComparacao
    if (valoresA.length > 0 && valoresB.length > 0) {
      status = valoresA.every((valor, indice) => valor === valoresB[indice])
        ? 'igual'
        : 'alterada'
    } else if (valoresA.length > 0) {
      status = 'removida'
    } else {
      status = 'adicionada'
    }
    linhas.push({ chave: chaveTexto, status, valoresA, valoresB })
    contagem[status] += 1
  }

  let chaveUnica = true

  if (chaveUsada) {
    const indiceA = a.colunas.findIndex(
      (coluna) => chaveColuna(coluna) === chaveColuna(chaveUsada)
    )
    const indiceB = b.colunas.findIndex(
      (coluna) => chaveColuna(coluna) === chaveColuna(chaveUsada)
    )
    const grupos = new Map<string, { a: string[][]; b: string[][] }>()

    for (const linha of a.linhas) {
      const valor = linha[indiceA] ?? ''
      const grupo = grupos.get(valor) ?? { a: [], b: [] }
      grupo.a.push(linha)
      grupos.set(valor, grupo)
    }
    for (const linha of b.linhas) {
      const valor = linha[indiceB] ?? ''
      const grupo = grupos.get(valor) ?? { a: [], b: [] }
      grupo.b.push(linha)
      grupos.set(valor, grupo)
    }

    for (const [valor, grupo] of grupos) {
      if (grupo.a.length > 1 || grupo.b.length > 1) chaveUnica = false
      const total = Math.max(grupo.a.length, grupo.b.length)
      for (let i = 0; i < total; i++) {
        compararPar(grupo.a[i], grupo.b[i], valor)
      }
    }
  } else {
    const total = Math.max(a.linhas.length, b.linhas.length)
    for (let i = 0; i < total; i++) {
      compararPar(a.linhas[i], b.linhas[i], String(i + 1))
    }
  }

  return {
    colunas,
    colunasSoA,
    colunasSoB,
    linhas,
    iguais: contagem.igual,
    alteradas: contagem.alterada,
    adicionadas: contagem.adicionada,
    removidas: contagem.removida,
    chave: chaveUsada,
    chaveUnica
  }
}
