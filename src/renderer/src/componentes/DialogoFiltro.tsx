import { useEffect, useMemo, useState, type JSX } from 'react'
import { ListFilter, Plus, X } from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'
import type { ColunaResultado } from '@shared/tipos'
import {
  OPERADORES_FILTRO,
  operadorSemValor,
  type CombinacaoFiltro,
  type CondicaoFiltro,
  type OperadorFiltro
} from '@shared/filtro-grade'
import { useI18n } from '../i18n'

interface Props {
  colunas: ColunaResultado[]
  condicoes: CondicaoFiltro[]
  combinacao: CombinacaoFiltro
  aoAplicar: (condicoes: CondicaoFiltro[], combinacao: CombinacaoFiltro) => void
  aoFechar: () => void
}

const ROTULOS: Record<OperadorFiltro, ChaveI18n> = {
  igual: 'filter.op.equals',
  diferente: 'filter.op.notEquals',
  contem: 'filter.op.contains',
  nao_contem: 'filter.op.notContains',
  comeca: 'filter.op.startsWith',
  termina: 'filter.op.endsWith',
  maior: 'filter.op.greater',
  maior_igual: 'filter.op.greaterOrEqual',
  menor: 'filter.op.less',
  menor_igual: 'filter.op.lessOrEqual',
  nulo: 'filter.op.isNull',
  nao_nulo: 'filter.op.isNotNull'
}

const campo =
  'h-7 w-full min-w-0 rounded border border-borda bg-fundo px-2 text-[11px] text-texto outline-none transition focus:border-marca'

const grade = 'grid grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1fr)_1.75rem] items-center gap-2'

/** Campo de coluna com busca; a lista abre ao focar e filtra pelo texto. */
function SeletorColuna({
  colunas,
  indice,
  aoEscolher
}: {
  colunas: ColunaResultado[]
  indice: number | null
  aoEscolher: (indice: number) => void
}): JSX.Element {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const selecionada = indice !== null ? colunas[indice] : null

  const lista = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase()
    return colunas
      .map((coluna, posicao) => ({ coluna, posicao }))
      .filter(({ coluna }) => !termo || coluna.nome.toLocaleLowerCase().includes(termo))
      .slice(0, 80)
  }, [colunas, busca])

  return (
    <div className="relative min-w-0">
      <input
        value={aberto ? busca : (selecionada?.nome ?? '')}
        placeholder={t('filter.searchColumn')}
        onChange={(evento) => setBusca(evento.target.value)}
        onFocus={() => {
          setAberto(true)
          setBusca('')
        }}
        onBlur={() => {
          window.setTimeout(() => setAberto(false), 120)
        }}
        onKeyDown={(evento) => {
          if (evento.key === 'Escape') {
            evento.stopPropagation()
            setAberto(false)
          } else if (evento.key === 'Enter') {
            evento.preventDefault()
            const primeiro = lista[0]
            if (primeiro) {
              aoEscolher(primeiro.posicao)
              setAberto(false)
            }
          }
        }}
        className={campo}
        aria-label={t('filter.column')}
      />

      {aberto && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-44 overflow-auto rounded-md border border-borda bg-painel py-1 shadow-xl">
          {lista.length === 0 && (
            <p className="px-2 py-1.5 text-[10px] text-suave/70">{t('filter.noColumn')}</p>
          )}
          {lista.map(({ coluna, posicao }) => (
            <button
              key={`${posicao}-${coluna.nome}`}
              type="button"
              onMouseDown={(evento) => {
                evento.preventDefault()
                aoEscolher(posicao)
                setAberto(false)
              }}
              className="flex w-full items-center gap-2 px-2 py-1 text-left text-[11px] transition hover:bg-painel2"
            >
              <span className="truncate">{coluna.nome}</span>
              <span className="ml-auto shrink-0 rounded bg-fundo px-1 py-px font-mono text-[9px] normal-case text-suave/80">
                {coluna.tipo}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function DialogoFiltro({
  colunas,
  condicoes,
  combinacao,
  aoAplicar,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [locais, setLocais] = useState<CondicaoFiltro[]>(() =>
    condicoes.length > 0
      ? condicoes.map((condicao) => ({ ...condicao }))
      : [{ coluna: null, operador: 'contem', valor: '' }]
  )
  const [combo, setCombo] = useState<CombinacaoFiltro>(combinacao)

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

  function atualizar(indice: number, mudanca: Partial<CondicaoFiltro>): void {
    setLocais((atual) =>
      atual.map((condicao, posicao) =>
        posicao === indice ? { ...condicao, ...mudanca } : condicao
      )
    )
  }

  function adicionar(): void {
    setLocais((atual) => [...atual, { coluna: null, operador: 'contem', valor: '' }])
  }

  function remover(indice: number): void {
    setLocais((atual) => {
      const restantes = atual.filter((_, posicao) => posicao !== indice)
      return restantes.length > 0
        ? restantes
        : [{ coluna: null, operador: 'contem', valor: '' }]
    })
  }

  const ativas = locais.filter((condicao) => condicao.coluna !== null)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex h-[min(78vh,560px)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <ListFilter size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('filter.title')}</h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('filter.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-suave">
            <span>{t('filter.match')}</span>
            <select
              value={combo}
              onChange={(evento) => setCombo(evento.target.value as CombinacaoFiltro)}
              className="h-7 rounded border border-borda bg-fundo px-2 text-[11px] text-texto outline-none transition focus:border-marca"
            >
              <option value="e">{t('filter.all')}</option>
              <option value="ou">{t('filter.any')}</option>
            </select>
            <span className="text-suave/60">{t('filter.gradeHint')}</span>
          </div>

          <div className={`${grade} text-[10px] font-semibold uppercase tracking-wider text-suave/80`}>
            <span>{t('filter.column')}</span>
            <span>{t('filter.condition')}</span>
            <span>{t('filter.value')}</span>
            <span />
          </div>

          {locais.map((condicao, indice) => (
            <div key={indice} className={grade}>
              <SeletorColuna
                colunas={colunas}
                indice={condicao.coluna}
                aoEscolher={(coluna) => atualizar(indice, { coluna })}
              />

              <select
                value={condicao.operador}
                onChange={(evento) =>
                  atualizar(indice, { operador: evento.target.value as OperadorFiltro })
                }
                className={`${campo} pr-1`}
                aria-label={t('filter.condition')}
              >
                {OPERADORES_FILTRO.map((operador) => (
                  <option key={operador} value={operador}>
                    {t(ROTULOS[operador])}
                  </option>
                ))}
              </select>

              <input
                value={condicao.valor}
                onChange={(evento) => atualizar(indice, { valor: evento.target.value })}
                disabled={operadorSemValor(condicao.operador)}
                placeholder={
                  operadorSemValor(condicao.operador) ? '—' : t('filter.value')
                }
                className={`${campo} disabled:opacity-40`}
                aria-label={t('filter.value')}
              />

              <button
                type="button"
                onClick={() => remover(indice)}
                className="grid size-7 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-erro"
                title={t('filter.remove')}
                aria-label={t('filter.remove')}
              >
                <X size={12} />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={adicionar}
            className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
          >
            <Plus size={12} /> {t('filter.add')}
          </button>
        </div>

        <footer className="flex items-center gap-2 border-t border-borda bg-painel2/40 px-4 py-2.5">
          <span className="mr-auto text-[10px] text-suave/60">
            {t('filter.rowsHint', { n: colunas.length })}
          </span>
          <button
            type="button"
            onClick={() => aoAplicar([], 'e')}
            className="rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-erro hover:text-erro"
          >
            {t('filter.clear')}
          </button>
          <button
            type="button"
            onClick={aoFechar}
            className="rounded-md border border-borda px-3 py-1.5 text-[11px] text-suave transition hover:bg-painel2 hover:text-texto"
          >
            {t('filter.cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              aoAplicar(ativas, combo)
            }}
            disabled={ativas.length === 0}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:cursor-default disabled:opacity-40"
          >
            {t('filter.apply')}
          </button>
        </footer>
      </div>
    </div>
  )
}
