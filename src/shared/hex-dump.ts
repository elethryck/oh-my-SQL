/**
 * Tamanho real (bytes) de um BLOB a partir da prévia da grade
 * (`0x<hex>[…][<total>]`): o marcador `[n]` presente quando truncou, ou a
 * contagem direta quando não truncou. `null` quando não é prévia binária.
 */
export function tamanhoDoPreviewBinario(valor: string): number | null {
  const achado = /^0x([0-9a-fA-F]+)(…)?(?:\[(\d+)\])?$/.exec(valor.trim())
  if (!achado) return null
  if (achado[3] !== undefined) return Number(achado[3])
  if (achado[2] !== undefined) return null
  return Math.floor(achado[1].replace(/[^0-9a-fA-F]/g, '').length / 2)
}

/**
 * Dump hexadecimal de um BLOB para visualização na grade: 16 bytes por linha
 * com offset e versão ASCII ao lado, como nas ferramentas de dump.
 */
export function formatarHexDump(hex: string): string {
  const limpo = hex.replace(/[^0-9a-fA-F]/g, '')
  const linhas: string[] = []

  for (let posicao = 0; posicao < limpo.length; posicao += 32) {
    const pedaco = limpo.slice(posicao, posicao + 32)
    const bytes: string[] = []
    let ascii = ''
    for (let i = 0; i < pedaco.length; i += 2) {
      const par = pedaco.slice(i, i + 2).toUpperCase()
      bytes.push(par)
      if (par.length === 2) {
        const codigo = Number.parseInt(par, 16)
        ascii += codigo >= 32 && codigo <= 126 ? String.fromCharCode(codigo) : '·'
      }
    }
    const offset = (posicao / 2).toString(16).toUpperCase().padStart(8, '0')
    const esquerda = bytes.slice(0, 8).join(' ')
    const direita = bytes.slice(8).join(' ')
    linhas.push(
      `${offset}  ${esquerda}${direita ? `  ${direita}` : ''}`.padEnd(58) +
        `  |${ascii.padEnd(16, '·')}|`
    )
  }

  return linhas.join('\n')
}
