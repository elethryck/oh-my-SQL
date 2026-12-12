import type { JSX } from 'react'
import {
  Copy,
  Database,
  ListFilter,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Table2,
  Trash2,
  Undo2
} from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  bancos: string[]
  banco: string
  tabela: string
  tabelas: string[]
  sql?: string
  sqlLinha?: number
  aoLocalizarSql?: () => void
  aoReexecutar?: () => void
  reexecutando?: boolean
  carregando: boolean
  bloqueio: string | null
  pendentes: number
  filtroAtivo: boolean
  filtrosAtivos: number
  podeInserir: boolean
  podeDuplicar: boolean
  podeExcluir: boolean
  podeSalvar: boolean
  salvando: boolean
  aoMudarBanco: (banco: string) => void
  aoMudarTabela: (tabela: string) => void
  aoAbrirFiltro: () => void
  aoInserir: () => void
  aoDuplicar: () => void
  aoExcluir: () => void
  aoSalvar: () => void
  aoCancelar: () => void
}

const botao =
  'grid size-6 shrink-0 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent'

export default function BarraEdicao({
  bancos,
  banco,
  tabela,
  tabelas,
  sql,
  sqlLinha,
  aoLocalizarSql,
  aoReexecutar,
  reexecutando,
  carregando,
  bloqueio,
  pendentes,
  filtroAtivo,
  filtrosAtivos,
  podeInserir,
  podeDuplicar,
  podeExcluir,
  podeSalvar,
  salvando,
  aoMudarBanco,
  aoMudarTabela,
  aoAbrirFiltro,
  aoInserir,
  aoDuplicar,
  aoExcluir,
  aoSalvar,
  aoCancelar
}: Props): JSX.Element {
  const { t } = useI18n()

  const selecao =
    'h-6 rounded border border-borda bg-fundo px-1.5 text-[11px] text-texto outline-none transition focus:border-marca disabled:opacity-50'

  const previa = sql ? sql.replace(/\s+/g, ' ').trim() : ''
  const dica = [
    previa,
    sqlLinha ? t('sqlIndicator.line', { n: sqlLinha }) : '',
    aoLocalizarSql ? t('sqlIndicator.locateHint') : ''
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-2 text-[11px]">
      <Database size={11} className="shrink-0 text-suave" />
      <select
        value={banco}
        onChange={(evento) => aoMudarBanco(evento.target.value)}
        className={`${selecao} max-w-[170px]`}
        data-tip={t('edition.database')}
        aria-label={t('edition.database')}
      >
        <option value="">—</option>
        {bancos.map((nome) => (
          <option key={nome} value={nome}>
            {nome}
          </option>
        ))}
      </select>

      <Table2 size={11} className="shrink-0 text-suave" />
      <select
        value={tabela}
        onChange={(evento) => aoMudarTabela(evento.target.value)}
        disabled={!banco}
        className={`${selecao} max-w-[210px]`}
        data-tip={t('edition.table')}
        aria-label={t('edition.table')}
      >
        <option value="">{t('edition.readOnly')}</option>
        {tabelas.map((nome) => (
          <option key={nome} value={nome}>
            {nome}
          </option>
        ))}
      </select>

      {carregando && <Loader2 size={11} className="animate-spin text-marca" />}

      {bloqueio && <span className="truncate text-alerta">{bloqueio}</span>}

      <div className="flex min-w-0 flex-1 items-center gap-1">
        {previa && (
          <>
            {sqlLinha && (
              <span className="shrink-0 rounded bg-marca/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-marca">
                L{sqlLinha}
              </span>
            )}
            {aoReexecutar && (
              <button
                type="button"
                onClick={aoReexecutar}
                disabled={reexecutando}
                className={botao}
                data-tip={t('sqlIndicator.reload')}
                aria-label={t('sqlIndicator.reload')}
              >
                {reexecutando ? (
                  <Loader2 size={11} className="animate-spin" />
                ) : (
                  <RefreshCw size={11} />
                )}
              </button>
            )}
            <button
              type="button"
              onDoubleClick={aoLocalizarSql}
              data-tip={dica}
              className="flex min-w-0 flex-1 items-center rounded px-1.5 py-0.5 text-left transition hover:bg-painel2"
            >
              <span className="truncate font-mono text-[10px] text-suave">{previa}</span>
            </button>
          </>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1">
        <button
          onClick={aoAbrirFiltro}
          className={`${botao} relative ${filtroAtivo ? 'text-marca' : ''}`}
          data-tip={
            filtroAtivo
              ? t('filter.buttonActive', { n: filtrosAtivos })
              : t('filter.button')
          }
        >
          <ListFilter size={12} />
          {filtrosAtivos > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-3 place-items-center rounded-full bg-marca px-0.5 font-mono text-[8px] font-semibold leading-3 text-[var(--texto-marca)]">
              {filtrosAtivos}
            </span>
          )}
        </button>

        <span className="mx-0.5 h-4 w-px bg-borda" />

        {pendentes > 0 && (
          <span className="mr-1 rounded bg-marca/15 px-1.5 py-0.5 text-[10px] font-medium text-marca">
            {pendentes === 1
              ? t('edition.pendingOne')
              : t('edition.pendingMany', { n: pendentes })}
          </span>
        )}

        <button
          onClick={aoInserir}
          disabled={!podeInserir}
          className={botao}
          data-tip={t('edition.insert')}
          aria-label={t('edition.insert')}
        >
          <Plus size={13} />
        </button>

        <button
          onClick={aoDuplicar}
          disabled={!podeDuplicar}
          className={botao}
          data-tip={t('edition.duplicate')}
          aria-label={t('edition.duplicate')}
        >
          <Copy size={12} />
        </button>

        <button
          onClick={aoExcluir}
          disabled={!podeExcluir}
          className={`${botao} hover:text-erro`}
          data-tip={t('edition.delete')}
          aria-label={t('edition.delete')}
        >
          <Trash2 size={12} />
        </button>

        <span className="mx-0.5 h-4 w-px bg-borda" />

        <button
          onClick={aoSalvar}
          disabled={!podeSalvar || salvando}
          className={`${botao} hover:text-marca`}
          data-tip={t('edition.save')}
          aria-label={t('edition.save')}
        >
          {salvando ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
        </button>

        <button
          onClick={aoCancelar}
          disabled={pendentes === 0 || salvando}
          className={`${botao} hover:text-alerta`}
          data-tip={t('edition.cancel')}
          aria-label={t('edition.cancel')}
        >
          <Undo2 size={13} />
        </button>
      </div>
    </div>
  )
}
