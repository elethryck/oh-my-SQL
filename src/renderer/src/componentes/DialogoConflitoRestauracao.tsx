import { useEffect, type JSX } from 'react'
import { AlertTriangle, Loader2, RotateCcw, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  mensagem: string
  restaurando: boolean
  aoManter: () => void
  aoRestaurar: () => void
  aoCancelar: () => void
}

export default function DialogoConflitoRestauracao({
  mensagem,
  restaurando,
  aoManter,
  aoRestaurar,
  aoCancelar
}: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !restaurando) aoCancelar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoCancelar, restaurando])

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !restaurando) aoCancelar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <AlertTriangle size={16} className="text-alerta" />
          <h2 className="text-sm font-semibold">{t('debug.restoreConflictTitle')}</h2>
          <button
            onClick={aoCancelar}
            disabled={restaurando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-50"
            aria-label={t('ssh.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4 text-[12px] leading-relaxed text-suave">
          <p>{t('debug.restoreConflictText')}</p>
          <p className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-md border border-erro/30 bg-erro/10 p-2 font-mono text-[10px] text-erro">
            {mensagem}
          </p>
          <p className="text-[10px] text-suave/70">
            {t('debug.restoreConflictRestoreWarning')}
          </p>
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-borda px-5 py-3">
          <button
            onClick={aoCancelar}
            disabled={restaurando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-50"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={aoManter}
            disabled={restaurando}
            className="rounded-md border border-borda px-3 py-1.5 text-xs text-texto transition hover:bg-painel2 disabled:opacity-50"
          >
            {t('debug.restoreConflictKeep')}
          </button>
          <button
            onClick={aoRestaurar}
            disabled={restaurando}
            className="flex items-center gap-1.5 rounded-md border border-alerta/50 px-3 py-1.5 text-xs text-alerta transition hover:bg-alerta/10 disabled:opacity-50"
          >
            {restaurando ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <RotateCcw size={12} />
            )}
            {t('debug.restoreConflictRestore')}
          </button>
        </footer>
      </div>
    </div>
  )
}
