import { useEffect, type JSX } from 'react'
import { AlertTriangle, Bug, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  conexao: string
  banco: string
  rotina: string
  remotos: string[]
  /** Conexão marcada como produção: o aviso reforça o ambiente, não só o remoto. */
  producao?: boolean
  aoCancelar: () => void
  aoConfirmar: () => void
}

export default function DialogoConfirmarDebug({
  conexao,
  banco,
  rotina,
  remotos,
  producao = false,
  aoCancelar,
  aoConfirmar
}: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoCancelar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoCancelar])

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoCancelar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <AlertTriangle size={16} className="text-alerta" />
          <h2 className="text-sm font-semibold">{t('debug.guardTitle')}</h2>
          <button
            onClick={aoCancelar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('ssh.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4 text-[12px] leading-relaxed text-suave">
          <p>{t('debug.guardText', { rotina, banco, conexao })}</p>

          {remotos.length > 0 && (
            <div className="rounded-md border border-borda bg-fundo px-2.5 py-2">
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-suave/70">
                {t('debug.guardRemote')}
              </p>
              <ul className="space-y-0.5 font-mono text-[11px] text-texto">
                {remotos.map((endpoint) => (
                  <li key={endpoint} className="flex items-center gap-1.5">
                    <Bug size={10} className="shrink-0 text-alerta" />
                    {endpoint}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="rounded-md border border-alerta/40 bg-alerta/10 p-2 text-[10px] text-alerta">
            {producao ? t('conn.productionWarning') : t('debug.guardWarning')}
          </p>
          <p className="text-[10px] text-suave/70">{t('debug.guardOnce')}</p>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda px-5 py-3">
          <button
            onClick={aoCancelar}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={aoConfirmar}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            <Bug size={12} />
            {t('debug.guardConfirm')}
          </button>
        </footer>
      </div>
    </div>
  )
}
