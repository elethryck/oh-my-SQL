import type { Tema } from '@shared/temas'

export * from '@shared/temas'

function kebab(nome: string): string {
  return nome.replace(/[A-Z]/g, (letra) => `-${letra.toLowerCase()}`)
}

/** Aplica a paleta como variáveis CSS; a interface inteira lê essas variáveis. */
export function aplicarTema(tema: Tema): void {
  const raiz = document.documentElement
  raiz.dataset.tema = tema.id
  raiz.dataset.tipo = tema.tipo

  for (const [chave, valor] of Object.entries(tema.paleta)) {
    raiz.style.setProperty(`--${kebab(chave)}`, valor)
  }
}
