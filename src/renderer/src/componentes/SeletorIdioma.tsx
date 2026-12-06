import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, ChevronDown, Languages } from 'lucide-react'
import { IDIOMAS } from '@shared/i18n'
import { useI18n } from '../i18n'

export default function SeletorIdioma(): JSX.Element {
  const { idioma, definirIdioma, t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return

    function aoClicarFora(evento: MouseEvent): void {
      if (caixa.current && !caixa.current.contains(evento.target as Node)) setAberto(false)
    }

    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') setAberto(false)
    }

    document.addEventListener('mousedown', aoClicarFora)
    document.addEventListener('keydown', aoTeclar)
    return () => {
      document.removeEventListener('mousedown', aoClicarFora)
      document.removeEventListener('keydown', aoTeclar)
    }
  }, [aberto])

  return (
    <div className="relative" ref={caixa}>
      <button
        onClick={() => setAberto((valor) => !valor)}
        className="flex items-center gap-1 rounded-md border border-borda px-1.5 py-1 text-[10px] font-semibold uppercase text-suave transition hover:border-marca hover:text-texto"
        title={t('lang.title')}
      >
        <Languages size={11} />
        {idioma === 'pt-BR' ? 'PT' : 'EN'}
        <ChevronDown size={10} />
      </button>

      {aberto && (
        <div className="absolute right-0 top-full z-50 mt-1 w-[180px] rounded-lg border border-borda bg-painel py-1 shadow-2xl">
          <p className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
            {t('lang.title')}
          </p>

          {IDIOMAS.map((opcao) => (
            <button
              key={opcao.id}
              onClick={() => {
                definirIdioma(opcao.id)
                setAberto(false)
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11.5px] transition hover:bg-painel2"
            >
              <span className="flex-1">{opcao.nome}</span>
              {idioma === opcao.id && <Check size={12} className="text-marca" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
