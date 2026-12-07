import { useEffect, useState, type JSX } from 'react'
import { Download, Loader2, X } from 'lucide-react'
import type { EstiloInsercao, ValorCelula } from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  perfilId: string
  banco: string
  tabela: string
  colunas: string[]
  linhas: ValorCelula[][]
  aoFechar: () => void
}

export default function DialogoInserts({
  perfilId,
  banco,
  tabela,
  colunas,
  linhas,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [incluirEstrutura, setIncluirEstrutura] = useState(false)
  const [incluirDrop, setIncluirDrop] = useState(false)
  const [insercoes, setInsercoes] = useState<EstiloInsercao>('bulk')
  const [exportando, setExportando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [caminho, setCaminho] = useState<string | null>(null)

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !exportando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, exportando])

  async function exportar(): Promise<void> {
    if (exportando) return

    setExportando(true)
    setErro(null)
    setCaminho(null)

    try {
      const destino = await desembrulhar(
        window.ohMySql.dump.insercoes({
          perfilId,
          banco,
          tabela,
          colunas,
          linhas,
          incluirEstrutura,
          incluirDrop: incluirEstrutura && incluirDrop,
          insercoes,
          nomeSugerido: tabela
        })
      )

      setCaminho(destino)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExportando(false)
    }
  }

  const caixa =
    'flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-suave'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !exportando) aoFechar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Download size={16} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('inserts.title')}</h2>
            <p className="truncate text-[11px] text-suave">
              {t('inserts.table')}: {banco}.{tabela}
            </p>
          </div>
          <button
            onClick={aoFechar}
            disabled={exportando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4">
          <p className="text-[11px] text-suave">
            {t('inserts.summary', {
              n: linhas.length,
              c: colunas.length
            })}
          </p>

          <div className="space-y-1.5">
            <label className={caixa}>
              <input
                type="checkbox"
                checked={incluirEstrutura}
                onChange={(evento) => setIncluirEstrutura(evento.target.checked)}
                className="mt-0.5 accent-[var(--marca)]"
              />
              {t('inserts.structure')}
            </label>
            <label className={`${caixa} ${incluirEstrutura ? '' : 'opacity-40'}`}>
              <input
                type="checkbox"
                checked={incluirDrop}
                disabled={!incluirEstrutura}
                onChange={(evento) => setIncluirDrop(evento.target.checked)}
                className="mt-0.5 accent-[var(--marca)]"
              />
              {t('inserts.drop')}
            </label>
          </div>

          <div className="border-t border-borda/60 pt-2">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-suave">
              {t('dump.inserts')}
            </p>
            <div className="space-y-1.5">
              <label className={caixa}>
                <input
                  type="radio"
                  name="inserts-estilo"
                  checked={insercoes === 'linha'}
                  onChange={() => setInsercoes('linha')}
                  className="mt-0.5 accent-[var(--marca)]"
                />
                {t('dump.rowByRow')}
              </label>
              <label className={caixa}>
                <input
                  type="radio"
                  name="inserts-estilo"
                  checked={insercoes === 'bulk'}
                  onChange={() => setInsercoes('bulk')}
                  className="mt-0.5 accent-[var(--marca)]"
                />
                {t('dump.bulk')}
              </label>
            </div>
          </div>

          {erro && (
            <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
              {erro}
            </p>
          )}

          {caminho && (
            <p className="rounded-md border border-ok/40 bg-ok/10 px-3 py-2 text-[11px] text-ok">
              {t('inserts.saved', { path: caminho })}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          <button
            onClick={aoFechar}
            disabled={exportando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={() => void exportar()}
            disabled={exportando || (linhas.length === 0 && !incluirEstrutura)}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {exportando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            {exportando ? t('dump.exporting') : t('inserts.export')}
          </button>
        </footer>
      </div>
    </div>
  )
}
