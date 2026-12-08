import { useEffect, type JSX } from 'react'
import { AlertTriangle, Loader2, Play, Trash2 } from 'lucide-react'
import type { PreviaEdicao } from '@shared/tipos'
import { useI18n } from '../i18n'

interface Props {
  previa: PreviaEdicao
  salvando: boolean
  aoConfirmar: () => void
  aoCancelar: () => void
  aoDescartar: () => void
}

const CORES: Record<string, string> = {
  update: 'bg-marca/15 text-marca',
  insert: 'bg-alerta/15 text-alerta',
  delete: 'bg-erro/15 text-erro'
}

export default function DialogoPreviaEdicao({
  previa,
  salvando,
  aoConfirmar,
  aoCancelar,
  aoDescartar
}: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !salvando) aoCancelar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoCancelar, salvando])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !salvando) aoCancelar()
      }}
    >
      <div className="flex h-[min(86vh,600px)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <AlertTriangle size={16} className="text-alerta" />
          <h2 className="text-sm font-semibold">{t('edition.previewTitle')}</h2>
          <span className="ml-auto rounded bg-painel2 px-2 py-0.5 text-[11px] text-suave">
            {previa.linhas === 1
              ? t('edition.previewRowsOne')
              : t('edition.previewRowsMany', { n: previa.linhas })}
          </span>
        </header>

        <div className="border-b border-borda/60 px-5 py-2 text-[11px] text-suave">
          {t('edition.previewSummary', {
            updated: previa.atualizacoes,
            inserted: previa.insercoes,
            deleted: previa.exclusoes
          })}
          {' · '}
          {t('edition.previewHint')}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {previa.comandos.map((comando, indice) => (
            <section key={indice} className="overflow-hidden rounded-md border border-borda bg-fundo">
              <div className="flex items-center gap-2 border-b border-borda/60 px-2.5 py-1.5">
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                    CORES[comando.tipo] ?? 'bg-painel2 text-suave'
                  }`}
                >
                  {comando.tipo}
                </span>
                <span className="text-[10px] text-suave/60">#{indice + 1}</span>
              </div>

              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all px-2.5 py-2 font-mono text-[11px] leading-relaxed text-texto">
                {comando.sql}
              </pre>

              {comando.colunas.length === 0 ? (
                <p className="border-t border-borda/40 px-2.5 py-1 text-[10px] text-suave/50">
                  {t('edition.previewNoPlan')}
                </p>
              ) : (
                <div className="overflow-x-auto border-t border-borda/40">
                  <div className="px-2.5 pt-1 text-[9px] uppercase tracking-wide text-suave/60">
                    {t('edition.previewExplain')}
                  </div>
                  <table className="w-full border-collapse font-mono text-[10px]">
                    <thead>
                      <tr className="text-left text-suave">
                        {comando.colunas.map((coluna) => (
                          <th key={coluna} className="whitespace-nowrap px-2 py-1 font-semibold">
                            {coluna}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {comando.linhas.map((linha, posicao) => (
                        <tr key={posicao} className="border-t border-borda/30">
                          {linha.map((valor, coluna) => (
                            <td key={coluna} className="whitespace-nowrap px-2 py-0.5 text-suave">
                              {valor}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}

          {previa.omitidos > 0 && (
            <p className="text-[11px] text-suave">
              {t('edition.previewOmitted', { n: previa.omitidos })}
            </p>
          )}
        </div>

        <footer className="flex items-center gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          <button
            onClick={aoCancelar}
            disabled={salvando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-50"
          >
            {t('edition.previewCancel')}
          </button>

          <button
            onClick={aoDescartar}
            disabled={salvando}
            className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-erro disabled:opacity-50"
          >
            <Trash2 size={12} />
            {t('edition.previewDiscard')}
          </button>

          <button
            onClick={aoConfirmar}
            disabled={salvando}
            className="ml-auto flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {salvando ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
            {t('edition.previewConfirm')}
          </button>
        </footer>
      </div>
    </div>
  )
}
