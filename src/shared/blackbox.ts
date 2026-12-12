/**
 * Verdadeiro quando `modulo` (`banco.rotina`) casa com algum padrão da lista
 * de caixas-pretas do debugger. Padrões aceitos, sem diferenciar maiúsculas:
 * `banco.rotina` (exato), `banco.*` (todo o schema), `rotina` (qualquer schema)
 * e `*` (todas).
 */
export function combinaCaixaPreta(
  padroes: readonly string[],
  modulo: string
): boolean {
  const alvo = modulo.trim().toLowerCase()
  if (!alvo) return false

  const separador = alvo.indexOf('.')
  const banco = separador === -1 ? '' : alvo.slice(0, separador)
  const rotina = separador === -1 ? alvo : alvo.slice(separador + 1)

  return padroes.some((bruto) => {
    const padrao = bruto.trim().toLowerCase()
    if (!padrao) return false
    if (padrao === '*') return true
    if (padrao.endsWith('.*')) return banco === padrao.slice(0, -2)
    if (padrao.includes('.')) return alvo === padrao
    return rotina === padrao
  })
}

/** Normaliza o texto do editor de caixas-pretas em uma lista de padrões. */
export function padroesCaixaPreta(texto: string): string[] {
  return [
    ...new Set(
      texto
        .split('\n')
        .map((linha) => linha.trim())
        .filter((linha) => linha.length > 0 && !linha.startsWith('#'))
    )
  ].slice(0, 100)
}
