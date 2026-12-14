/**
 * Notas de uma versão do CHANGELOG. O app mostra o bloco da versão em execução
 * no diálogo "O que há de novo?" — a mesma seção que o workflow de release
 * publica no GitHub.
 */

export interface NotasVersao {
  /** Versão sem o prefixo `v`, como no `package.json`. */
  versao: string
  /** Data de publicação, quando o título da seção traz `— AAAA-MM-DD`. */
  data?: string
  /** Corpo da seção em Markdown (títulos, bullets e blocos de código). */
  notas: string
}

const TITULO = /^##\s+(.+?)\s*$/
const PROXIMO_TITULO = /^##\s+/

function normalizarVersao(valor: string): string {
  return valor.trim().replace(/^v/i, '')
}

/**
 * Extrai a seção `## <versão> [— data]` do CHANGELOG. Devolve `null` quando a
 * versão não está no arquivo (por exemplo, antes de renomear `## Não lançado`).
 */
export function extrairNotasVersao(
  changelog: string,
  versao: string
): NotasVersao | null {
  const alvo = normalizarVersao(versao)
  if (!alvo) return null

  const linhas = changelog.split(/\r?\n/)
  let inicio = -1
  let titulo = ''
  let data: string | undefined

  for (let indice = 0; indice < linhas.length; indice += 1) {
    const achado = TITULO.exec(linhas[indice])
    if (!achado) continue

    // `0.79.0 — 2026-12-13` ou `v0.79.0`; o separador é travessão com espaços
    // (o hífen dentro da data não conta).
    const partes = achado[1].split(/\s+[—–]\s+|\s+-\s+/)
    const candidata = normalizarVersao(partes[0])
    if (candidata !== alvo) continue

    inicio = indice
    titulo = candidata
    data = partes.slice(1).join(' — ').trim() || undefined
    break
  }

  if (inicio < 0) return null

  let fim = linhas.length
  for (let indice = inicio + 1; indice < linhas.length; indice += 1) {
    if (PROXIMO_TITULO.test(linhas[indice])) {
      fim = indice
      break
    }
  }

  return {
    versao: titulo,
    data,
    notas: linhas.slice(inicio + 1, fim).join('\n').trim()
  }
}
