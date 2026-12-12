import { useEffect, useRef, useState, type JSX } from 'react'

interface Dica {
  texto: string
  x: number
  y: number
  acima: boolean
}

/** Atraso proposital: varrer a barra com o mouse não deve piscar dicas. */
const ATRASO_MS = 500

/**
 * Tooltip global para elementos com `data-tip`, com atraso de exibição
 * pensado para manter a interface limpa ao varrer o mouse (sair do alvo
 * antes cancela). Fica num elemento `fixed` (nunca cortado por `overflow`
 * de barras/árvore/grade) e some ao sair, rolar ou clicar. Elementos com
 * dado dinâmico por linha/célula continuam com `title` nativo de propósito.
 */
export default function Dica(): JSX.Element | null {
  const [dica, setDica] = useState<Dica | null>(null)
  const alvoRef = useRef<HTMLElement | null>(null)
  const visivelRef = useRef(false)

  useEffect(() => {
    let timer: number | null = null

    function cancelarTimer(): void {
      if (timer !== null) {
        window.clearTimeout(timer)
        timer = null
      }
    }

    function mostrar(alvo: HTMLElement): void {
      const texto = alvo.dataset.tip
      if (!texto) return
      visivelRef.current = true
      const rect = alvo.getBoundingClientRect()
      const acima = rect.top > 44
      setDica({
        texto,
        x: Math.min(Math.max(rect.left + rect.width / 2, 72), window.innerWidth - 72),
        y: acima ? rect.top - 6 : rect.bottom + 6,
        acima
      })
    }

    function agendar(alvo: HTMLElement): void {
      if (alvoRef.current === alvo && (visivelRef.current || timer !== null)) return
      alvoRef.current = alvo
      cancelarTimer()
      timer = window.setTimeout(() => {
        timer = null
        if (alvoRef.current === alvo) mostrar(alvo)
      }, ATRASO_MS)
    }

    function esconder(): void {
      cancelarTimer()
      alvoRef.current = null
      visivelRef.current = false
      setDica(null)
    }

    function aoEntrar(evento: MouseEvent): void {
      const origin = evento.target as HTMLElement | null
      const alvo = origin?.closest<HTMLElement>('[data-tip]')
      if (!alvo) {
        if (alvoRef.current) esconder()
        return
      }
      agendar(alvo)
    }

    // pointerover cobre alvos SVG/navegadores onde o mouseover pode vir
    // apenas no pai; mousemove reagenda se um mouseout anterior cancelou
    // enquanto o cursor continua sobre o mesmo alvo.
    function aoMover(evento: MouseEvent): void {
      if (alvoRef.current) return
      const origin = evento.target as HTMLElement | null
      const alvo = origin?.closest<HTMLElement>('[data-tip]')
      if (alvo) agendar(alvo)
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
      cancelarTimer()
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
