import { useEffect, useMemo, type JSX } from 'react'
import { GitCompare, X } from 'lucide-react'
import type { ValorCelula } from '@shared/tipos'
import { useI18n } from '../i18n'

export interface LinhaComparada {
  /** Posição 1-based na grade, para identificar a linha. */
  posicao: number
  valores: ValorCelula[]
}

interface Props {
  colunas: string[]
  linhas: LinhaComparada[]
  aoFechar: () => void
}

function chave(valor: ValorCelula): string {
  return valor === null ? '\u0000NULL' : `${typeof valor}:${String(valor)}`
}

export default function DialogoCompararLinhas({
  colunas,
  linhas,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  const diferentes = useMemo(
    () =>
      colunas.map(
        (_, indice) =>
          new Set(linhas.map((linha) => chave(linha.valores[indice]))).size > 1
      ),
    [colunas, linhas]
  )

  const total = diferentes.filter(Boolean).length

  function exibir(valor: ValorCelula): JSX.Element {
    if (valor === null) return <span className="italic text-suave/60">NULL</span>
    if (valor === '') return <span className="italic text-suave/40">{t('compare.empty')}</span>
    return <>{String(valor)}</>
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex h-[min(88vh,640px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
          <GitCompare size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('compare.title')}</h2>
          <span className="ml-auto rounded bg-painel2 px-2 py-0.5 text-[11px] text-suave">
            {t('compare.rows', { n: linhas.length })}
          </span>
          <button
            onClick={aoFechar}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('compare.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex shrink-0 items-center gap-2 border-b border-borda/60 px-5 py-2 text-[11px] text-suave">
          <span
            className={`rounded px-1.5 py-0.5 font-semibold ${
              total > 0 ? 'bg-alerta/15 text-alerta' : 'bg-painel2 text-suave'
            }`}
          >
            {total === 0
              ? t('compare.noDiff')
              : total === 1
                ? t('compare.diffOne')
                : t('compare.diffMany', { n: total })}
          </span>
          <span>{t('compare.hint')}</span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead className="sticky top-0 z-10 bg-painel2">
              <tr className="text-left text-suave">
                <th className="sticky left-0 z-20 min-w-[150px] border-b border-r border-borda bg-painel2 px-2.5 py-1.5 font-semibold">
                  {t('compare.field')}
                </th>
                {linhas.map((linha) => (
                  <th
                    key={linha.posicao}
                    className="min-w-[150px] border-b border-borda px-2.5 py-1.5 font-semibold"
                  >
                    {t('compare.row', { n: linha.posicao })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {colunas.map((coluna, indice) => (
                <tr key={coluna + indice} className="border-t border-borda/30">
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 max-w-[220px] truncate border-r border-borda/40 bg-painel px-2.5 py-1.5 text-left font-medium ${
                      diferentes[indice] ? 'text-alerta' : 'text-suave'
                    }`}
                    title={coluna}
                  >
                    {diferentes[indice] && <span className="mr-1">≠</span>}
                    {coluna}
                  </th>
                  {linhas.map((linha) => (
                    <td
                      key={linha.posicao}
                      className={`max-w-[260px] truncate px-2.5 py-1.5 font-mono ${
                        diferentes[indice]
                          ? 'bg-alerta/10 text-alerta'
                          : 'text-suave'
                      }`}
                      title={
                        linha.valores[indice] === null
                          ? 'NULL'
                          : String(linha.valores[indice])
                      }
                    >
                      {exibir(linha.valores[indice])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="flex shrink-0 items-center justify-end border-t border-borda bg-painel2/40 px-5 py-3">
          <button
            onClick={aoFechar}
            className="rounded-md px-3.5 py-1.5 text-xs text-suave transition hover:bg-painel2 hover:text-texto"
          >
            {t('compare.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
