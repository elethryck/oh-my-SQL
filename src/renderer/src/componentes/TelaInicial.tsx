import type { JSX } from 'react'
import { CircleHelp, Keyboard, Plus } from 'lucide-react'
import logo from '../assets/logo.png'
import { useI18n } from '../i18n'

interface Props {
  aoAbrirConexoes: () => void
  aoAjuda: () => void
}

export default function TelaInicial({ aoAbrirConexoes, aoAjuda }: Props): JSX.Element {
  const { t } = useI18n()

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-4 bg-fundo px-6 text-center">
      <div className="rounded-2xl bg-white px-7 py-5 shadow-2xl">
        <img src={logo} alt={t('app.name')} className="h-32 w-auto" />
      </div>

      <p className="text-xs text-suave">{t('app.tagline')}</p>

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

      <button
        onClick={aoAjuda}
        className="mt-1 flex items-center gap-1.5 rounded-md border border-borda px-3 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
      >
        <CircleHelp size={12} /> {t('help.open')}
        <kbd className="rounded border border-borda bg-painel px-1 py-0.5 font-mono text-[9px]">
          F1
        </kbd>
      </button>
    </section>
  )
}
