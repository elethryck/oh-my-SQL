/**
 * Lê o formato atual (`nome=HEX;nome2=HEX`) e, por compatibilidade, o JSON das
 * sessões antigas. Usado no main e na janela de debug (timeline).
 */
export function lerVariaveis(
  texto: string | null | undefined
): Record<string, string | null> | null {
  if (!texto) return null
  const limpo = texto.trim()
  const normalizado: Record<string, string | null> = {}

  if (limpo.startsWith('{')) {
    try {
      const dados = JSON.parse(limpo) as Record<string, unknown>
      for (const [chave, valor] of Object.entries(dados)) {
        normalizado[chave] =
          valor === null || valor === undefined ? null : String(valor)
      }
      return normalizado
    } catch {
      return null
    }
  }

  for (const parte of limpo.split(';')) {
    if (!parte) continue
    const separador = parte.indexOf('=')
    if (separador <= 0) continue
    const nome = parte.slice(0, separador)
    const hex = parte.slice(separador + 1)
    normalizado[nome] =
      hex === '~' ? null : textoDeHex(hex)
  }

  return normalizado
}

function textoDeHex(hex: string): string {
  const bytes = new Uint8Array(Math.floor(hex.length / 2))
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return new TextDecoder('utf-8').decode(bytes)
}
