import { useEffect, type JSX } from 'react'
import { AlertTriangle, BookmarkCheck, Loader2, Save, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  titulos: string[]
  salvando: boolean
  aoCancelar: () => void
  aoDescartar: () => void
  aoSalvar: () => void
  /**
   * Salvar todas as abas da conexão (inclusive as sujas, sem gravar arquivo)
   * para reabri-las com ela. Só quando o fechamento é da conexão inteira.
   */
  aoSalvarNaConexao?: () => void
}

export default function DialogoFecharAbas({
  titulos,
  salvando,
  aoCancelar,
  aoDescartar,
  aoSalvar,
  aoSalvarNaConexao
}: Props): JSX.Element {
  const { t } = useI18n()
  const uma = titulos.length === 1

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !salvando) aoCancelar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoCancelar, salvando])

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !salvando) aoCancelar()
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <AlertTriangle size={16} className="text-alerta" />
          <h2 className="text-sm font-semibold">{t('tab.unsavedTitle')}</h2>
          <button
            onClick={aoCancelar}
            disabled={salvando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-50"
            aria-label={t('ssh.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-2 px-5 py-4 text-[12px] leading-relaxed text-suave">
          <p>
            {uma
              ? t('tab.unsavedOne', { name: titulos[0] })
              : t('tab.unsavedMany', { n: titulos.length })}
          </p>

          {!uma && (
            <ul className="max-h-32 overflow-y-auto rounded-md border border-borda bg-fundo px-2.5 py-1.5 font-mono text-[11px] text-texto">
              {titulos.map((titulo, indice) => (
                <li key={`${titulo}-${indice}`} className="truncate py-0.5">
                  {titulo}
                </li>
              ))}
            </ul>
          )}

          {aoSalvarNaConexao && (
            <div className="flex items-center gap-3 rounded-md border border-borda bg-fundo px-2.5 py-2">
              <BookmarkCheck size={15} className="shrink-0 text-marca" />
              <p className="flex-1">{t('tab.saveToConnectionHint')}</p>
              <button
                onClick={aoSalvarNaConexao}
                disabled={salvando}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-marca/60 px-2.5 py-1.5 text-xs font-medium text-texto transition hover:bg-marca/10 disabled:opacity-60"
              >
                {salvando ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <BookmarkCheck size={12} />
                )}
                {t('tab.saveToConnectionAndClose')}
              </button>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda px-5 py-3">
          <button
            onClick={aoCancelar}
            disabled={salvando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-50"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={aoDescartar}
            disabled={salvando}
            className="rounded-md border border-erro/50 px-3 py-1.5 text-xs text-erro transition hover:bg-erro/10 disabled:opacity-50"
          >
            {t('tab.discard')}
          </button>
          <button
            onClick={aoSalvar}
            disabled={salvando}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {salvando ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            {salvando ? t('tab.saving') : t('tab.save')}
          </button>
        </footer>
      </div>
    </div>
  )
}
