/** Utilitários de cor usados na conversão de temas do VS Code. */

export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

const HEX = /^#?([0-9a-f]{3,8})$/i

export function lerCor(valor: string | undefined | null): Rgba | null {
  if (!valor) return null

  const achado = HEX.exec(valor.trim())
  if (!achado) return null

  const bruto = achado[1]

  if (bruto.length === 3 || bruto.length === 4) {
    const [r, g, b, a] = bruto.split('')
    return {
      r: parseInt(r + r, 16),
      g: parseInt(g + g, 16),
      b: parseInt(b + b, 16),
      a: bruto.length === 4 ? parseInt(a + a, 16) / 255 : 1
    }
  }

  if (bruto.length === 6 || bruto.length === 8) {
    return {
      r: parseInt(bruto.slice(0, 2), 16),
      g: parseInt(bruto.slice(2, 4), 16),
      b: parseInt(bruto.slice(4, 6), 16),
      a: bruto.length === 8 ? parseInt(bruto.slice(6, 8), 16) / 255 : 1
    }
  }

  return null
}

function canal(valor: number): string {
  return Math.max(0, Math.min(255, Math.round(valor))).toString(16).padStart(2, '0')
}

export function paraHex(cor: Rgba): string {
  return `#${canal(cor.r)}${canal(cor.g)}${canal(cor.b)}`
}

/** Mistura `a` com `b`; `quantidade` 0 devolve `a`, 1 devolve `b`. */
export function misturar(a: string, b: string, quantidade: number): string {
  const ca = lerCor(a)
  const cb = lerCor(b)
  if (!ca || !cb) return a

  return paraHex({
    r: ca.r + (cb.r - ca.r) * quantidade,
    g: ca.g + (cb.g - ca.g) * quantidade,
    b: ca.b + (cb.b - ca.b) * quantidade,
    a: 1
  })
}

/** Achata um canal alfa sobre uma cor de fundo (temas do VS Code usam #rrggbbaa). */
export function sobrepor(valor: string | undefined, fundo: string): string | null {
  const cor = lerCor(valor)
  if (!cor) return null
  if (cor.a >= 1) return paraHex(cor)

  return misturar(fundo, paraHex(cor), cor.a)
}

export function luminancia(hex: string): number {
  const cor = lerCor(hex)
  if (!cor) return 0

  const linear = [cor.r, cor.g, cor.b].map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

/** Texto legível sobre a cor informada. */
export function textoContraste(fundo: string): string {
  return luminancia(fundo) > 0.45 ? '#1b1e24' : '#ffffff'
}

export function clarear(hex: string, quantidade: number): string {
  return misturar(hex, '#ffffff', quantidade)
}

export function escurecer(hex: string, quantidade: number): string {
  return misturar(hex, '#000000', quantidade)
}
