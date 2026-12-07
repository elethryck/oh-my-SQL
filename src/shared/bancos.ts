/** Utilitários da lista de bancos de um perfil. */
export function basesDoPerfil(base?: string): string[] {
  const vistos = new Set<string>()
  const bases: string[] = []

  for (const parte of (base ?? '').split(';')) {
    const nome = parte.replace(/\0/g, '').trim()
    if (nome && !vistos.has(nome)) {
      vistos.add(nome)
      bases.push(nome)
    }
  }

  return bases
}

/** Normaliza a lista para gravar no perfil (sem espaços/duplicados). */
export function normalizarBases(base?: string): string | undefined {
  const bases = basesDoPerfil(base)
  return bases.length > 0 ? bases.join(';') : undefined
}
