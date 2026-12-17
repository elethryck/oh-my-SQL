import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import type { ProgressoLoteAba } from '@shared/tipos'
import {
  formatarDuracaoLote,
  tempoTotalAtualProgressoLote
} from '@shared/progresso-lote'
import { useI18n } from '../i18n'

interface Props {
  progresso: ProgressoLoteAba
}

const ITENS_VISIVEIS = 40

/**
 * Painel de progresso ao vivo de um lote: prévia e relógio do script atual,
 * tempos das instruções já concluídas, contagens e tempo total decorrido.
 */
export default function ProgressoLote({ progresso }: Props): JSX.Element {
  const { t } = useI18n()
  const [agora, setAgora] = useState(() => performance.now())
  const listaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setAgora(performance.now()), 100)
    return () => window.clearInterval(timer)
  }, [])

  const visiveis = progresso.itens.slice(-ITENS_VISIVEIS)
  const ocultos =
    progresso.itensOcultos +
    Math.max(0, progresso.itens.length - visiveis.length)
  const totalMs = tempoTotalAtualProgressoLote(progresso, agora)
  const atual = progresso.atual
  const indiceAtual = atual
    ? atual.indice + 1
    : Math.min(
        progresso.total,
        progresso.executadas + (progresso.executadas < progresso.total ? 1 : 0)
      )

  useEffect(() => {
    const elemento = listaRef.current
    if (elemento) elemento.scrollTop = elemento.scrollHeight
  }, [progresso.itens.length])

  return (
    <div
      data-lote-progresso
      className="shrink-0 border-b border-borda bg-painel2/50 px-3 py-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Loader2 size={12} className="shrink-0 animate-spin text-marca" />
        <span className="font-medium text-texto">
          {t('query.batchProgress', {
            indice: indiceAtual,
            total: progresso.total
          })}
        </span>
        <span className="text-suave">
          {t('query.batchDoneCount', { n: progresso.executadas })}
        </span>
        <span className="text-ok">
          {t('query.batchSuccessCount', { n: progresso.sucessos })}
        </span>
        <span className={progresso.falhas > 0 ? 'text-erro' : 'text-suave'}>
          {t('query.batchFailCount', { n: progresso.falhas })}
        </span>
        <span
          data-lote-total
          className="ml-auto font-mono text-[11px] text-suave"
        >
          {t('query.batchTotalTime', {
            tempo: formatarDuracaoLote(totalMs)
          })}
        </span>
      </div>

      {atual && (
        <div
          data-lote-atual
          className="mt-1.5 rounded-md border border-borda bg-fundo px-2 py-1.5"
        >
          <div className="mb-1 flex items-center gap-2 text-[10px] text-suave">
            <span className="font-medium text-marca">
              {t('query.batchCurrent')}
            </span>
            <span className="font-mono text-texto" data-lote-atual-tempo>
              {formatarDuracaoLote(agora - atual.iniciadoEm)}
            </span>
            <span className="text-suave/70">#{atual.indice + 1}</span>
          </div>
          <pre
            className="max-h-16 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-snug text-texto"
            title={atual.declaracao}
          >
            {atual.declaracao}
          </pre>
        </div>
      )}

      {visiveis.length > 0 && (
        <div
          ref={listaRef}
          data-lote-historico
          className="mt-1.5 max-h-24 overflow-auto rounded border border-borda/60 bg-fundo/60 font-mono text-[10px] leading-relaxed"
        >
          {ocultos > 0 && (
            <p className="px-2 py-0.5 text-suave/60">
              {t('query.batchEarlier', { n: ocultos })}
            </p>
          )}
          {visiveis.map((item) => (
            <div
              key={item.indice}
              data-lote-item={item.indice}
              data-lote-item-estado={item.sucesso ? 'ok' : 'erro'}
              className="flex items-baseline gap-2 px-2 py-0.5"
            >
              <span
                className={`flex w-12 shrink-0 items-center justify-end gap-1 whitespace-nowrap ${
                  item.sucesso ? 'text-ok' : 'text-erro'
                }`}
              >
                {item.sucesso ? <Check size={9} /> : <X size={9} />}
                {formatarDuracaoLote(item.duracaoMs)}
              </span>
              <span className="shrink-0 text-suave/70">#{item.indice + 1}</span>
              <span
                className={`min-w-0 flex-1 truncate ${
                  item.sucesso ? 'text-suave' : 'text-erro'
                }`}
                title={item.declaracao}
              >
                {item.declaracao}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
