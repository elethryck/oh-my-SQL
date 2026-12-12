import { useEffect, useRef, useState, type JSX } from 'react'

interface Dica {
  texto: string
  x: number
  y: number
  acima: boolean
}

/**
 * Tooltip global instantâneo para elementos com `data-tip`.
 *
 * O `title` nativo do Chromium só aparece depois de ~0,5–1 s — para botões
 * de ação conhecidos isso lê como atraso. Aqui a dica aparece no evento de
 * entrada (0 ms), fica num elemento `fixed` (nunca cortada por
 * `overflow` de barras/árvore/grade) e some ao sair, rolar ou clicar.
 * Elementos com dado dinâmico por linha/célula continuam com `title`
 * nativo de propósito: instantâneo ali viraria flash a cada hover.
 */
export default function DicaInstantanea(): JSX.Element | null {
  const [dica, setDica] = useState<Dica | null>(null)
  const alvoRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    function mostrar(alvo: HTMLElement): void {
      const texto = alvo.dataset.tip
      if (!texto) return
      alvoRef.current = alvo
      const rect = alvo.getBoundingClientRect()
      const acima = rect.top > 44
      setDica({
        texto,
        x: Math.min(Math.max(rect.left + rect.width / 2, 72), window.innerWidth - 72),
        y: acima ? rect.top - 6 : rect.bottom + 6,
        acima
      })
    }

    function esconder(): void {
      alvoRef.current = null
      setDica(null)
    }

    function aoEntrar(evento: MouseEvent): void {
      const origin = evento.target as HTMLElement | null
      const alvo = origin?.closest<HTMLElement>('[data-tip]')
      if (!alvo) {
        if (alvoRef.current) esconder()
        return
      }
      mostrar(alvo)
    }

    // pointerover cobre alvos SVG/navegadores onde o mouseover pode vir
    // apenas no pai; mousemove reexibe se um mouseout anterior escondeu
    // enquanto o cursor continua sobre o mesmo alvo.
    function aoMover(evento: MouseEvent): void {
      if (alvoRef.current) return
      const origin = evento.target as HTMLElement | null
      const alvo = origin?.closest<HTMLElement>('[data-tip]')
      if (alvo) mostrar(alvo)
    }

    function aoSair(evento: MouseEvent): void {
      const alvo = alvoRef.current
      if (!alvo) return
      const destino = evento.relatedTarget as HTMLElement | null
      if (destino && alvo.contains(destino)) return
      esconder()
    }

    function aoRolar(): void {
      if (alvoRef.current) esconder()
    }

    document.addEventListener('mouseover', aoEntrar)
    document.addEventListener('pointerover', aoEntrar)
    document.addEventListener('mousemove', aoMover)
    document.addEventListener('mouseout', aoSair)
    document.addEventListener('scroll', aoRolar, true)
    document.addEventListener('mousedown', aoRolar)

    return () => {
      document.removeEventListener('mouseover', aoEntrar)
      document.removeEventListener('pointerover', aoEntrar)
      document.removeEventListener('mousemove', aoMover)
      document.removeEventListener('mouseout', aoSair)
      document.removeEventListener('scroll', aoRolar, true)
      document.removeEventListener('mousedown', aoRolar)
    }
  }, [])

  if (!dica) return null

  return (
    <div
      role="tooltip"
      style={{
        left: dica.x,
        top: dica.y,
        transform: dica.acima ? 'translate(-50%, -100%)' : 'translate(-50%, 0)'
      }}
      className="pointer-events-none fixed z-[100] max-w-[380px] whitespace-pre-wrap break-words rounded-md border border-borda bg-painel2 px-2 py-1 text-center text-[11px] leading-snug text-texto shadow-xl"
    >
      {dica.texto}
    </div>
  )
}
