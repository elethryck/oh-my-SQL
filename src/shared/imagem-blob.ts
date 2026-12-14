/**
 * Detecção de imagem em BLOB a partir dos primeiros bytes (hex), para a
 * janela de conteúdo exibir a imagem em vez de só o dump hexadecimal —
 * como o SQLyog faz com campos de imagem.
 */

export interface ImagemDetectada {
  mime: string
}

const ASSINATURAS: Array<{ bytes: number[]; mime: string }> = [
  { bytes: [0x89, 0x50, 0x4e, 0x47], mime: 'image/png' },
  { bytes: [0xff, 0xd8, 0xff], mime: 'image/jpeg' },
  { bytes: [0x47, 0x49, 0x46, 0x38], mime: 'image/gif' },
  { bytes: [0x42, 0x4d], mime: 'image/bmp' },
  { bytes: [0x00, 0x00, 0x01, 0x00], mime: 'image/x-icon' },
  { bytes: [0x49, 0x49, 0x2a, 0x00], mime: 'image/tiff' },
  { bytes: [0x4d, 0x4d, 0x00, 0x2a], mime: 'image/tiff' }
]

const WEBP = 'image/webp'

function bytesDoHex(hex: string, quantidade: number): number[] {
  const limpo = hex.replace(/[^0-9a-fA-F]/g, '')
  const bytes: number[] = []
  for (let i = 0; i + 1 < limpo.length && bytes.length < quantidade; i += 2) {
    bytes.push(Number.parseInt(limpo.slice(i, i + 2), 16))
  }
  return bytes
}

/** MIME da imagem, pelos magic bytes no início do hex; `null` se não for imagem conhecida. */
export function detectarImagem(hex: string): ImagemDetectada | null {
  if (!hex) return null
  const bytes = bytesDoHex(hex, 12)

  // WEBP: `RIFF` nos bytes 0–3 e `WEBP` nos 8–11.
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mime: WEBP }
  }

  for (const assinatura of ASSINATURAS) {
    const confere = assinatura.bytes.every(
      (byte, indice) => bytes[indice] === byte
    )
    if (confere) return { mime: assinatura.mime }
  }

  return null
}

/** Converte o hex completo em data URL para uso em `<img src>`. */
export function hexParaDataUrl(hex: string, mime: string): string {
  const limpo = hex.replace(/[^0-9a-fA-F]/g, '')
  let binario = ''
  const BLOCO = 0x8000
  for (let i = 0; i + 1 < limpo.length; i += 2 * BLOCO) {
    const pedaco = limpo.slice(i, i + 2 * BLOCO)
    const bytes = new Uint8Array(pedaco.length / 2)
    for (let j = 0; j < bytes.length; j += 1) {
      bytes[j] = Number.parseInt(pedaco.slice(j * 2, j * 2 + 2), 16)
    }
    binario += String.fromCharCode(...bytes)
  }
  return `data:${mime};base64,${btoa(binario)}`
}
