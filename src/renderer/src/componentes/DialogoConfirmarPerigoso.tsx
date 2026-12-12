import { useEffect, type JSX } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  conexao: string
  banco: string
  sql: string
  /** Destrutivas do lote, em ordem (script completo = uma confirmação só). */
  destrutivas?: string[]
  aoCancelar: () => void
  aoConfirmar: () => void
}

/** Confirmação antes de instrução destrutiva em conexão de produção. */
export default function DialogoConfirmarPerigoso({
  conexao,
  banco,
  sql,
  destrutivas,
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

  const previa = sql.trim().replace(/\s+/g, ' ')

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoCancelar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <AlertTriangle size={16} className="text-erro" />
          <h2 className="text-sm font-semibold">{t('prod.confirmTitle')}</h2>
          <button
            onClick={aoCancelar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('ssh.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4 text-[12px] leading-relaxed text-suave">
          <p>{t('prod.confirmText', { conexao, banco })}</p>

          {destrutivas && destrutivas.length > 0 ? (
            <div className="rounded-md border border-erro/40 bg-fundo px-2.5 py-2">
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-erro/80">
                {t('prod.destructiveList', { n: destrutivas.length })}
              </p>
              <ul className="max-h-36 space-y-0.5 overflow-auto font-mono text-[11px] leading-snug text-texto">
                {destrutivas.map((instrucao, indice) => (
                  <li key={indice} className="break-words">
                    {instrucao}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-md border border-erro/40 bg-fundo px-2.5 py-2 font-mono text-[11px] leading-snug text-texto">
              {previa.length > 400 ? `${previa.slice(0, 400)}…` : previa}
            </pre>
          )}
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
            className="rounded-md border border-erro/60 bg-erro/15 px-3.5 py-1.5 text-xs font-medium text-erro transition hover:bg-erro/25"
          >
            {t('prod.confirmButton')}
          </button>
        </footer>
      </div>
    </div>
  )
}
