import type { JSX } from 'react'
import { Bug, Loader2, Lock } from 'lucide-react'
import type { StatusJanelaDebug } from '@shared/tipos'
import { useI18n } from '../i18n'

interface Props {
  status: StatusJanelaDebug
  travado?: boolean
  aoAbrir: () => void
}

/**
 * Faixa fixa no topo da janela principal enquanto existe depurador aberto. O
 * chip da StatusBar era fácil de não notar; esta faixa dá um alvo grande e
 * óbvio para voltar à sessão.
 */
export default function BarraDebug({
  status,
  travado,
  aoAbrir
}: Props): JSX.Element {
  const { t } = useI18n()

  const pausado = status.status === 'paused'
  const finalizado = ['done', 'error', 'cancelled'].includes(status.status)
  const preparando = status.status === 'idle'

  const cores = pausado
    ? 'border-alerta/40 bg-alerta/15'
    : status.status === 'error'
      ? 'border-erro/40 bg-erro/10'
      : finalizado
        ? 'border-ok/40 bg-ok/10'
        : 'border-marca/30 bg-marca/10'

  return (
    <div
      data-barra-debug="true"
      className={`flex h-8 shrink-0 items-center gap-2 border-b px-3 text-[11px] ${cores}`}
    >
      <Bug
        size={13}
        className={
          pausado
            ? 'shrink-0 text-alerta'
            : finalizado
              ? 'shrink-0 text-ok'
              : 'shrink-0 text-marca'
        }
      />
      <span className="font-semibold uppercase tracking-wide text-suave">
        {t('debug.barTitle')}
      </span>
      {preparando && <Loader2 size={11} className="animate-spin text-marca" />}
      {travado && (
        <span className="shrink-0 text-suave" title={t('debug.lockActive')}>
          <Lock size={10} />
        </span>
      )}
      <span className="min-w-0 truncate font-mono text-[11px] text-texto">
        {status.rotulo}
      </span>
      <span
        className={`shrink-0 rounded px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide ${
          pausado
            ? 'bg-alerta/25 text-alerta'
            : status.status === 'error'
              ? 'bg-erro/20 text-erro'
              : finalizado
                ? 'bg-ok/20 text-ok'
                : 'bg-marca/20 text-marca'
        }`}
      >
        {t(`debug.status.${status.status}` as Parameters<typeof t>[0])}
      </span>
      {pausado && status.linhaAtual ? (
        <span className="shrink-0 text-suave">
          {t('debug.barLine', { n: status.linhaAtual })}
        </span>
      ) : null}

      <button
        type="button"
        onClick={aoAbrir}
        className="ml-auto flex shrink-0 items-center gap-1.5 rounded bg-marca px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--texto-marca)] transition hover:bg-marca-forte"
      >
        <Bug size={11} />
        {t('debug.barOpen')}
      </button>
    </div>
  )
}
