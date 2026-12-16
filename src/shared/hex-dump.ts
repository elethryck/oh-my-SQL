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
 * Decodifica um hex para texto quando o conteúdo é texto UTF-8 legível
 * (sem bytes de controle além de tab/quebra de linha). BLOB com texto
 * guardado (legado comum) abre como texto editável, não como dump hex;
 * binário de verdade (imagem apartada, executável etc.) devolve `null`.
 */
export function hexParaTextoLegivel(hex: string): string | null {
  const limpo = hex.replace(/[^0-9a-fA-F]/g, '')
  if (limpo.length % 2 !== 0) return null
  const bytes = new Uint8Array(limpo.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(limpo.slice(i * 2, i * 2 + 2), 16)
  }
  let texto: string
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
  for (const caractere of texto) {
    const codigo = caractere.codePointAt(0) ?? 0
    if ((codigo < 0x20 && codigo !== 0x09 && codigo !== 0x0a && codigo !== 0x0d) || codigo === 0x7f) {
      return null
    }
  }
  return texto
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
