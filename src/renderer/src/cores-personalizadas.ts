import { normalizarHex } from '@shared/cores'

const CHAVE = 'oh-my-sql:cores-personalizadas'
const LIMITE = 8

let cache: string[] | null = null
const ouvintes = new Set<() => void>()
const VAZIO: string[] = []

function notificar(): void {
  for (const ouvinte of ouvintes) ouvinte()
}

function ler(): string[] {
  try {
    const bruto = localStorage.getItem(CHAVE)
    if (!bruto) return []
    const lista: unknown = JSON.parse(bruto)
    if (!Array.isArray(lista)) return []
    const vistos = new Set<string>()
    const saida: string[] = []
    for (const item of lista) {
      if (typeof item !== 'string') continue
      const cor = normalizarHex(item)
      if (!cor || vistos.has(cor)) continue
      vistos.add(cor)
      saida.push(cor)
      if (saida.length >= LIMITE) break
    }
    return saida
  } catch {
    return []
  }
}

/** Cores personalizadas escolhidas pelo usuário, da mais recente para a mais antiga. */
export function coresPersonalizadas(): string[] {
  if (cache === null) cache = ler()
  return cache
}

export function adicionarCorPersonalizada(cor: string): void {
  const normalizada = normalizarHex(cor)
  if (!normalizada) return
  const atuais = coresPersonalizadas()
  if (atuais.includes(normalizada)) return
  cache = [normalizada, ...atuais].slice(0, LIMITE)
  try {
    localStorage.setItem(CHAVE, JSON.stringify(cache))
  } catch {
    // Sem localStorage a paleta continua válida só nesta sessão.
  }
  notificar()
}

export function removerCorPersonalizada(cor: string): void {
  const normalizada = normalizarHex(cor)
  if (!normalizada) return
  const atuais = coresPersonalizadas()
  if (!atuais.includes(normalizada)) return
  cache = atuais.filter((item) => item !== normalizada)
  try {
    localStorage.setItem(CHAVE, JSON.stringify(cache))
  } catch {
    // idem
  }
  notificar()
}

export function assinarCoresPersonalizadas(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
  }
}

export function coresPersonalizadasVazias(): string[] {
  return VAZIO
}
