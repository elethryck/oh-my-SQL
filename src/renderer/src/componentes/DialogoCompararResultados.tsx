import { useEffect, useMemo, useState, type JSX } from 'react'
import { ArrowRight, Columns3, X } from 'lucide-react'
import type { ResultadoDebug } from '@shared/tipos'
import {
  compararResultados,
  type StatusComparacao
} from '@shared/comparacao-resultados'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'

interface Props {
  resultados: [ResultadoDebug, ResultadoDebug]
  rotulos: [string, string]
  aoFechar: () => void
}

const ESTILO_STATUS: Record<StatusComparacao, string> = {
  igual: 'bg-painel2 text-suave',
  alterada: 'bg-alerta/15 text-alerta',
  adicionada: 'bg-ok/15 text-ok',
  removida: 'bg-erro/15 text-erro'
}

function exibirValor(valor: string): JSX.Element {
  if (valor === 'NULL') {
    return <span className="italic text-suave/60">NULL</span>
  }
  if (valor === '') {
    return <span className="italic text-suave/40">—</span>
  }
  return <>{valor}</>
}

export default function DialogoCompararResultados({
  resultados,
  rotulos,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const colunasComuns = useMemo(
    () => compararResultados(resultados[0], resultados[1], null).colunas,
    [resultados]
  )
  const [chave, setChave] = useState(() => colunasComuns[0] ?? '')
  const [apenasDiferencas, setApenasDiferencas] = useState(true)

  const comparacao = useMemo(
    () => compararResultados(resultados[0], resultados[1], chave || null),
    [resultados, chave]
  )
  const linhasVisiveis = apenasDiferencas
    ? comparacao.linhas.filter((linha) => linha.status !== 'igual')
    : comparacao.linhas
  const semColunas = comparacao.colunas.length === 0

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar])

  const rotuloStatus = (status: StatusComparacao): string =>
    t(
      status === 'igual'
        ? 'debug.compareEqual'
        : status === 'alterada'
          ? 'debug.compareChanged'
          : status === 'adicionada'
            ? 'debug.compareAdded'
            : 'debug.compareRemoved'
    )

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      data-comparacao="true"
    >
      <div className="flex h-[min(88vh,720px)] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2 border-b border-borda px-4 py-3">
          <Columns3 size={16} className="text-marca" />
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold">
              {t('debug.compareDialogTitle')}
            </h2>
            <p className="truncate text-[10px] text-suave/70">
              {rotulos[0]} × {rotulos[1]}
            </p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-3 border-b border-borda px-4 py-2 text-[10px]">
          <label className="flex items-center gap-1.5 text-suave">
            <span className="font-medium uppercase tracking-wide">
              {t('debug.compareKey')}
            </span>
            <SeletorPesquisavel
              valor={chave}
              opcoes={[
                { valor: '', rotulo: t('debug.compareRowOrder') },
                ...comparacao.colunas.map((coluna) => ({
                  valor: coluna,
                  rotulo: coluna
                }))
              ]}
              aoMudar={setChave}
              disabled={semColunas}
              className="h-6 rounded border border-borda bg-fundo px-1.5 font-mono text-[10px] text-texto outline-none focus:border-marca disabled:opacity-50"
            />
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-suave">
            <input
              type="checkbox"
              checked={apenasDiferencas}
              onChange={(evento) =>
                setApenasDiferencas(evento.target.checked)
              }
              className="size-3 accent-[var(--marca)]"
            />
            {t('debug.compareOnlyDiff')}
          </label>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-alerta/15 px-1.5 py-0.5 text-alerta">
              {t('debug.compareChanged')} {comparacao.alteradas}
            </span>
            <span className="rounded bg-ok/15 px-1.5 py-0.5 text-ok">
              {t('debug.compareAdded')} {comparacao.adicionadas}
            </span>
            <span className="rounded bg-erro/15 px-1.5 py-0.5 text-erro">
              {t('debug.compareRemoved')} {comparacao.removidas}
            </span>
            <span className="rounded bg-painel2 px-1.5 py-0.5 text-suave">
              {t('debug.compareEqual')} {comparacao.iguais}
            </span>
          </div>
        </div>

        {comparacao.colunasSoA.length > 0 && (
          <p className="border-b border-borda/60 px-4 py-1 text-[9px] text-alerta">
            {t('debug.compareOnlyIn', {
              rotulo: rotulos[0],
              colunas: comparacao.colunasSoA.join(', ')
            })}
          </p>
        )}
        {comparacao.colunasSoB.length > 0 && (
          <p className="border-b border-borda/60 px-4 py-1 text-[9px] text-alerta">
            {t('debug.compareOnlyIn', {
              rotulo: rotulos[1],
              colunas: comparacao.colunasSoB.join(', ')
            })}
          </p>
        )}
        {comparacao.chave && !comparacao.chaveUnica && (
          <p className="border-b border-borda/60 px-4 py-1 text-[9px] text-alerta">
            {t('debug.compareDuplicateKey')}
          </p>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {semColunas ? (
            <p className="p-4 text-xs text-suave/70">
              {t('debug.compareNoCommon')}
            </p>
          ) : linhasVisiveis.length === 0 ? (
            <p className="p-4 text-xs text-suave/70">
              {t('debug.compareNoDiff')}
            </p>
          ) : (
            <table className="w-full border-collapse font-mono text-[10px]">
              <thead className="sticky top-0 z-10 bg-painel2/95">
                <tr>
                  <th className="border-b border-borda px-2 py-1.5 text-left font-semibold text-suave">
                    {comparacao.chave ?? '#'}
                  </th>
                  <th className="border-b border-borda px-2 py-1.5 text-left font-semibold text-suave">
                    {t('debug.compareStatus')}
                  </th>
                  {comparacao.colunas.map((coluna) => (
                    <th
                      key={coluna}
                      className="border-b border-borda px-2 py-1.5 text-left font-semibold text-suave"
                    >
                      {coluna}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhasVisiveis.map((linha, indice) => (
                  <tr
                    key={`${linha.chave}:${indice}`}
                    data-comparacao-linha={linha.status}
                    className={
                      linha.status === 'alterada'
                        ? 'bg-alerta/5'
                        : linha.status === 'adicionada'
                          ? 'bg-ok/5'
                          : linha.status === 'removida'
                            ? 'bg-erro/5'
                            : ''
                    }
                  >
                    <td className="border-b border-borda/40 px-2 py-1 text-suave">
                      {comparacao.chave ? linha.chave : `#${linha.chave}`}
                    </td>
                    <td className="border-b border-borda/40 px-2 py-1">
                      <span
                        className={`rounded px-1 py-px text-[8px] font-semibold uppercase ${ESTILO_STATUS[linha.status]}`}
                      >
                        {rotuloStatus(linha.status)}
                      </span>
                    </td>
                    {comparacao.colunas.map((coluna, colunaIndice) => {
                      const a = linha.valoresA[colunaIndice] ?? ''
                      const b = linha.valoresB[colunaIndice] ?? ''
                      return (
                        <td
                          key={coluna}
                          className="border-b border-borda/40 px-2 py-1"
                        >
                          {linha.status === 'igual' ? (
                            exibirValor(a)
                          ) : linha.status === 'alterada' ? (
                            <span className="inline-flex items-center gap-1">
                              <span className="text-suave">
                                {exibirValor(a)}
                              </span>
                              <ArrowRight size={9} className="text-alerta" />
                              <span className="text-alerta">
                                {exibirValor(b)}
                              </span>
                            </span>
                          ) : linha.status === 'adicionada' ? (
                            <span className="text-ok">{exibirValor(b)}</span>
                          ) : (
                            <span className="text-erro">{exibirValor(a)}</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-borda px-4 py-2 text-[10px] text-suave/60">
          <span>
            {t('debug.compareRows', { n: comparacao.linhas.length })}
          </span>
          <button
            type="button"
            onClick={aoFechar}
            className="rounded px-2 py-1 text-suave transition hover:bg-painel2 hover:text-texto"
          >
            {t('form.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
