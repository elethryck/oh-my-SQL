import type { JSX } from 'react'
import { Keyboard, Plus } from 'lucide-react'
import Logo from './Logo'
import { useI18n } from '../i18n'

interface Props {
  aoAbrirConexoes: () => void
}

export default function TelaInicial({ aoAbrirConexoes }: Props): JSX.Element {
  const { t } = useI18n()

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-4 bg-fundo px-6 text-center">
      <span className="text-marca/90">
        <Logo tamanho={64} />
      </span>

      <div>
        <h1 className="text-lg font-semibold">{t('app.name')}</h1>
        <p className="mt-1 text-xs text-suave">{t('app.tagline')}</p>
      </div>

      <button
        onClick={aoAbrirConexoes}
        className="mt-2 flex items-center gap-2 rounded-md bg-marca px-4 py-2 text-sm font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
      >
        <Plus size={15} /> {t('app.newConnection')}
      </button>

      <p className="flex items-center gap-1.5 text-[11px] text-suave/70">
        <Keyboard size={12} />
        <kbd className="rounded border border-borda bg-painel px-1.5 py-0.5 font-mono">Ctrl</kbd>
        <span>+</span>
        <kbd className="rounded border border-borda bg-painel px-1.5 py-0.5 font-mono">K</kbd>
        <span>{t('initial.shortcutHint')}</span>
      </p>
    </section>
  )
}
