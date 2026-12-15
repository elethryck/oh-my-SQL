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

export interface Hsv {
  h: number
  s: number
  v: number
}

/** Converte `#rrggbb` para matiz (0–360), saturação e valor (0–1). */
export function hexParaHsv(hex: string): Hsv | null {
  const normalizada = normalizarHex(hex)
  if (!normalizada) return null
  const r = parseInt(normalizada.slice(1, 3), 16) / 255
  const g = parseInt(normalizada.slice(3, 5), 16) / 255
  const b = parseInt(normalizada.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  let h = 0
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max }
}

/** Converte matiz (0–360), saturação e valor (0–1) para `#rrggbb`. */
export function hsvParaHex(h: number, s: number, v: number): string {
  const matiz = ((h % 360) + 360) % 360
  const saturacao = Math.min(1, Math.max(0, s))
  const valor = Math.min(1, Math.max(0, v))
  const c = valor * saturacao
  const x = c * (1 - Math.abs(((matiz / 60) % 2) - 1))
  const m = valor - c
  let r = 0
  let g = 0
  let b = 0
  if (matiz < 60) [r, g, b] = [c, x, 0]
  else if (matiz < 120) [r, g, b] = [x, c, 0]
  else if (matiz < 180) [r, g, b] = [0, c, x]
  else if (matiz < 240) [r, g, b] = [0, x, c]
  else if (matiz < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const canal = (n: number): string =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${canal(r)}${canal(g)}${canal(b)}`
}

/** Quantidade máxima de cores personalizadas guardadas. */
export const LIMITE_CORES_PERSONALIZADAS = 8

/** Valida, remove duplicatas e limita uma lista de cores hexadecimais. */
export function normalizarListaCores(valor: unknown): string[] {
  if (!Array.isArray(valor)) return []
  const vistos = new Set<string>()
  const saida: string[] = []
  for (const item of valor) {
    if (typeof item !== 'string') continue
    const cor = normalizarHex(item)
    if (!cor || vistos.has(cor)) continue
    vistos.add(cor)
    saida.push(cor)
    if (saida.length >= LIMITE_CORES_PERSONALIZADAS) break
  }
  return saida
}

/** Adiciona uma cor no início da lista, sem duplicar e respeitando o limite. */
export function adicionarCorNaLista(lista: string[], cor: string): string[] {
  const normalizada = normalizarHex(cor)
  if (!normalizada || lista.includes(normalizada)) return lista
  return [normalizada, ...lista].slice(0, LIMITE_CORES_PERSONALIZADAS)
}

export function removerCorDaLista(lista: string[], cor: string): string[] {
  const normalizada = normalizarHex(cor)
  if (!normalizada) return lista
  return lista.filter((item) => item !== normalizada)
}

/** Troca uma cor da lista pela nova, preservando a posição e removendo duplicatas. */
export function substituirCorNaLista(
  lista: string[],
  antiga: string,
  nova: string
): string[] {
  const alvo = normalizarHex(antiga)
  const cor = normalizarHex(nova)
  if (!alvo || !cor) return lista
  const resultado: string[] = []
  for (const item of lista) {
    const valor = item === alvo ? cor : item
    if (!resultado.includes(valor)) resultado.push(valor)
  }
  return resultado.slice(0, LIMITE_CORES_PERSONALIZADAS)
}

/**
 * Cor de texto com contraste sobre `fundo` (clara sobre fundos escuros e
 * vice-versa), pela luminância percebida. Aceita hex `#rrggbb`.
 */
export function corDeContraste(fundo: string): string {
  const normalizada = normalizarHex(fundo)
  if (!normalizada) return '#f5f7fa'
  const r = Number.parseInt(normalizada.slice(1, 3), 16)
  const g = Number.parseInt(normalizada.slice(3, 5), 16)
  const b = Number.parseInt(normalizada.slice(5, 7), 16)
  const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminancia > 0.6 ? '#1f2430' : '#f5f7fa'
}
