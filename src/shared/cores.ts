const HEX6 = /^#[0-9a-f]{6}$/i

/**
 * Aceita `#rgb`, `rgb`, `#rrggbb` ou `rrggbb` e devolve sempre `#rrggbb`
 * minúsculo. Retorna `null` quando o texto não é uma cor hexadecimal válida.
 */
export function normalizarHex(bruto: string): string | null {
  const limpo = bruto.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(limpo)) {
    return `#${limpo
      .split('')
      .map((digito) => digito + digito)
      .join('')}`.toLowerCase()
  }
  if (/^[0-9a-f]{6}$/i.test(limpo)) return `#${limpo}`.toLowerCase()
  return null
}

/** `true` quando o valor já está no formato `#rrggbb`. */
export function ehHex(valor: string): boolean {
  return HEX6.test(valor)
}
