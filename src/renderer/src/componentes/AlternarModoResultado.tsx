import type { JSX } from 'react'
import { AlignLeft, Grid2x2 } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  modo: 'grade' | 'texto'
  aoMudar: (modo: 'grade' | 'texto') => void
  /** Desabilita a troca (ex.: edições pendentes na grade). */
  desabilitado?: boolean
  dicaDesabilitado?: string
}

/** Alternador Grade/Texto do resultado, usado no rodapé da grade e do texto. */
export default function AlternarModoResultado({
  modo,
  aoMudar,
  desabilitado,
  dicaDesabilitado
}: Props): JSX.Element {
  const { t } = useI18n()

  return (
    <div
      className="flex shrink-0 overflow-hidden rounded border border-borda"
      role="group"
      aria-label={t('result.display')}
    >
      <button
        type="button"
        data-modo-resultado="grade"
        aria-pressed={modo === 'grade'}
        onClick={() => aoMudar('grade')}
        className={`flex items-center gap-1 px-2 py-0.5 text-[10px] uppercase tracking-wide transition ${
          modo === 'grade'
            ? 'bg-marca/15 text-texto'
            : 'text-suave hover:bg-painel2 hover:text-texto'
        }`}
        data-tip={t('result.gridHint')}
      >
        <Grid2x2 size={10} />
        {t('result.grid')}
      </button>
      <button
        type="button"
        data-modo-resultado="texto"
        aria-pressed={modo === 'texto'}
        disabled={desabilitado}
        onClick={() => aoMudar('texto')}
        className={`flex items-center gap-1 border-l border-borda px-2 py-0.5 text-[10px] uppercase tracking-wide transition disabled:cursor-default disabled:opacity-40 ${
          modo === 'texto'
            ? 'bg-marca/15 text-texto'
            : 'text-suave hover:bg-painel2 hover:text-texto'
        }`}
        data-tip={desabilitado ? dicaDesabilitado : t('result.textHint')}
      >
        <AlignLeft size={10} />
        {t('result.text')}
      </button>
    </div>
  )
}
