import type { JSX } from 'react'
import { Check, Settings, Trash2, X } from 'lucide-react'
import { IDIOMAS } from '@shared/i18n'
import type { Preferencias } from '../tipos-ui'
import { useI18n } from '../i18n'

interface Props {
  preferencias: Preferencias
  aoMudarPreferencias: (preferencias: Preferencias) => void
  aoLimparWorkspace: () => void
  aoFechar: () => void
}

export default function TelaConfiguracoes({
  preferencias,
  aoMudarPreferencias,
  aoLimparWorkspace,
  aoFechar
}: Props): JSX.Element {
  const { idioma, definirIdioma, t } = useI18n()

  const secao = 'mb-1 text-[10px] font-semibold uppercase tracking-wider text-suave/80'
  const linha = 'flex items-start justify-between gap-6 py-3'
  const titulo = 'text-xs font-medium'
  const detalhe = 'mt-0.5 text-[11px] leading-relaxed text-suave'

  function alternar(chave: keyof Preferencias): void {
    aoMudarPreferencias({ ...preferencias, [chave]: !preferencias[chave] })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Settings size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('settings.title')}</h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="max-h-[70vh] overflow-y-auto px-4 py-3">
          <p className={secao}>{t('settings.language')}</p>

          <div className="mb-4 overflow-hidden rounded-md border border-borda">
            {IDIOMAS.map((opcao) => (
              <button
                key={opcao.id}
                onClick={() => definirIdioma(opcao.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-painel2"
              >
                <span className="flex-1">{opcao.nome}</span>
                {idioma === opcao.id && <Check size={13} className="text-marca" />}
              </button>
            ))}
          </div>

          <p className={secao}>{t('settings.workspace')}</p>

          <div className="divide-y divide-borda rounded-md border border-borda px-3">
            <div className={linha}>
              <div>
                <p className={titulo}>{t('settings.saveOnExit')}</p>
                <p className={detalhe}>{t('settings.saveOnExitHint')}</p>
              </div>
              <button
                role="switch"
                aria-checked={preferencias.salvarWorkspace}
                onClick={() => alternar('salvarWorkspace')}
                className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
                  preferencias.salvarWorkspace
                    ? 'border-marca bg-marca'
                    : 'border-borda bg-painel2'
                }`}
              >
                <span
                  className={`block size-3.5 rounded-full bg-white transition ${
                    preferencias.salvarWorkspace ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            <div className={linha}>
              <div>
                <p className={titulo}>{t('settings.restoreOnStart')}</p>
                <p className={detalhe}>{t('settings.restoreOnStartHint')}</p>
              </div>
              <button
                role="switch"
                aria-checked={preferencias.restaurarWorkspace}
                onClick={() => alternar('restaurarWorkspace')}
                className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
                  preferencias.restaurarWorkspace
                    ? 'border-marca bg-marca'
                    : 'border-borda bg-painel2'
                }`}
              >
                <span
                  className={`block size-3.5 rounded-full bg-white transition ${
                    preferencias.restaurarWorkspace ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <div>
                <p className={titulo}>{t('settings.clearWorkspace')}</p>
                <p className={detalhe}>{t('settings.clearWorkspaceHint')}</p>
              </div>
              <button
                onClick={aoLimparWorkspace}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-erro hover:text-erro"
              >
                <Trash2 size={12} /> {t('settings.clearWorkspaceAction')}
              </button>
            </div>
          </div>
        </div>

        <footer className="flex justify-end border-t border-borda bg-painel2/40 px-4 py-2.5">
          <button
            onClick={aoFechar}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            {t('settings.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
