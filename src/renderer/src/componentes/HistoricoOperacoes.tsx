import { ChevronDown, ChevronUp, History, Play, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import type { HistoricoOperacao } from '../tipos-ui'
import { formatarTempo } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  historico: HistoricoOperacao[]
  aoLimpar: () => void
  /** Reabre o SQL da entrada numa aba de consulta. */
  aoAbrirSql?: (item: HistoricoOperacao) => void
}

function comandoDaOperacao(item: HistoricoOperacao): string {
  const sql = item.comandos?.[0] ?? item.sql
  const encontrado = /^\s*(?:(?:--[^\n]*|#[^\n]*)\s*)*([A-Za-z]+)/.exec(sql)
  return encontrado?.[1]?.toUpperCase() ?? (item.origem === 'edicao' ? 'EDIT' : 'SQL')
}

interface Ocorrencia {
  itemId: string
}

/** Texto visível de cada operação, na ordem em que aparece na lista. */
function segmentosDoItem(item: HistoricoOperacao): string[] {
  const comandos = item.comandos?.length ? item.comandos : [item.sql]
  return [
    ...comandos,
    ...(item.aviso ? [item.aviso] : []),
    ...(item.erro ? [item.erro] : []),
    ...(item.avisos ?? [])
  ]
}

export default function HistoricoOperacoes({
  historico,
  aoLimpar,
  aoAbrirSql
}: Props): JSX.Element {
  const { t } = useI18n()
  const [painelAberto, setPainelAberto] = useState(false)
  const [termo, setTermo] = useState('')
  const [atual, setAtual] = useState(0)
  const campoRef = useRef<HTMLInputElement>(null)
  const listaRef = useRef<HTMLDivElement>(null)

  // Localizar com Ctrl+F, como no editor (sem o campo de substituição):
  // abre o painel flutuante já focado/selecionado e destaca as ocorrências.
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (!(evento.ctrlKey || evento.metaKey) || evento.key.toLowerCase() !== 'f') return
      if (document.querySelector('.fixed.inset-0')) return
      evento.preventDefault()
      setPainelAberto(true)
      window.requestAnimationFrame(() => {
        campoRef.current?.focus()
        campoRef.current?.select()
      })
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])

  const ocorrencias = useMemo<Ocorrencia[]>(() => {
    const alvo = termo.toLowerCase()
    if (!alvo) return []
    const lista: Ocorrencia[] = []
    for (const item of historico) {
      for (const segmento of segmentosDoItem(item)) {
        const texto = segmento.toLowerCase()
        let posicao = texto.indexOf(alvo)
        while (posicao >= 0) {
          lista.push({ itemId: item.id })
          posicao = texto.indexOf(alvo, posicao + alvo.length)
        }
      }
    }
    return lista
  }, [historico, termo])

  const total = ocorrencias.length
  const indiceAtual = total === 0 ? 0 : Math.min(atual, total - 1)

  // Rola até a operação da ocorrência atual (como o find do editor).
  useEffect(() => {
    if (!painelAberto || total === 0) return
    const itemId = ocorrencias[indiceAtual]?.itemId
    if (!itemId) return
    listaRef.current
      ?.querySelector<HTMLElement>(`[data-historico-item="${CSS.escape(itemId)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [painelAberto, indiceAtual, ocorrencias, total])

  function navegar(delta: number): void {
    if (total === 0) return
    setAtual((valor) => (valor + delta + total) % total)
  }

  function fecharPainel(): void {
    setTermo('')
    setAtual(0)
    setPainelAberto(false)
  }

  // Contador sequencial durante o render: a lista é percorrida na mesma
  // ordem de `ocorrencias`, então cada trecho sabe seu índice global.
  let proximoIndice = 0

  function destacar(texto: string): ReactNode {
    const alvo = termo.toLowerCase()
    if (!alvo) return texto

    const partes: ReactNode[] = []
    const minusculas = texto.toLowerCase()
    let posicao = 0
    let chave = 0
    for (;;) {
      const encontrada = minusculas.indexOf(alvo, posicao)
      if (encontrada < 0) break
      if (encontrada > posicao) partes.push(texto.slice(posicao, encontrada))
      const ehAtual = proximoIndice === indiceAtual
      proximoIndice++
      partes.push(
        <mark
          key={chave++}
          className={
            ehAtual
              ? 'rounded-[2px] bg-marca text-[var(--texto-marca)]'
              : 'rounded-[2px] bg-alerta/45 text-texto'
          }
        >
          {texto.slice(encontrada, encontrada + alvo.length)}
        </mark>
      )
      posicao = encontrada + alvo.length
    }
    if (posicao < texto.length) partes.push(texto.slice(posicao))
    return partes
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-fundo">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-borda bg-painel px-3">
        <History size={13} className="shrink-0 text-marca" />
        <span className="text-[11px] font-semibold">{t('history.title')}</span>
        <span className="rounded bg-painel2 px-1.5 py-0.5 text-[10px] text-suave">
          {historico.length}
        </span>
        <button
          onClick={aoLimpar}
          disabled={historico.length === 0}
          className="ml-auto flex items-center gap-1.5 rounded border border-borda px-2 py-1 text-[10.5px] text-suave transition hover:border-erro/60 hover:text-erro disabled:cursor-default disabled:opacity-30"
        >
          <Trash2 size={11} />
          {t('history.clear')}
        </button>
      </header>

      <div ref={listaRef} className="min-h-0 flex-1 overflow-auto">
        {historico.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-suave/70">
            <History size={24} />
            <p className="text-xs">{t('history.empty')}</p>
          </div>
        ) : (
          <div className="py-0.5 font-mono text-[10.5px]">
            {historico.map((item) => {
              const comandos = item.comandos?.length ? item.comandos : [item.sql]

              return (
                <div
                  key={item.id}
                  data-historico-item={item.id}
                  className="border-b border-borda/40 px-3 py-1.5 last:border-b-0"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-suave/80">
                    <span
                      className={`size-1.5 shrink-0 rounded-full ${
                        item.sucesso ? 'bg-ok' : 'bg-erro'
                      }`}
                    />
                    <span className="tabular-nums">
                      {new Date(item.em).toLocaleTimeString()}
                    </span>
                    <span className="rounded bg-marca/10 px-1 py-px font-semibold text-marca">
                      {comandoDaOperacao(item)}
                    </span>
                    <span>
                      {item.origem === 'edicao'
                        ? t('history.origin.edicao')
                        : t('history.origin.editor')}
                    </span>
                    {item.banco && <span>{item.banco}</span>}
                    {item.tempoMs !== undefined && (
                      <span>{formatarTempo(item.tempoMs)}</span>
                    )}
                    {item.linhas !== undefined && item.linhas !== null && (
                      <span>{t('history.rows', { n: item.linhas })}</span>
                    )}
                    {aoAbrirSql && (
                      <button
                        type="button"
                        onClick={() => aoAbrirSql(item)}
                        data-tip={t('history.openInQuery')}
                        aria-label={t('history.openInQuery')}
                        className="ml-auto flex shrink-0 items-center gap-1 rounded bg-marca/10 px-1.5 py-px font-semibold text-marca transition hover:bg-marca/20"
                      >
                        <Play size={9} /> {t('history.openInQuery')}
                      </button>
                    )}
                  </div>

                  {comandos.map((comando, indice) => (
                    <pre
                      key={indice}
                      className="mt-0.5 whitespace-pre-wrap break-words leading-snug text-texto"
                    >
                      <span className="mr-1.5 text-marca/70">›</span>
                      {destacar(comando)}
                    </pre>
                  ))}

                  {item.aviso && (
                    <p className="mt-0.5 text-[10px] text-alerta">
                      {destacar(item.aviso)}
                    </p>
                  )}
                  {item.erro && (
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-[10px] text-erro">
                      {destacar(item.erro)}
                    </p>
                  )}
                  {item.avisos && item.avisos.length > 0 && (
                    <ul className="mt-0.5 space-y-0.5 text-[10px] text-alerta">
                      {item.avisos.map((aviso, indice) => (
                        <li key={indice} className="whitespace-pre-wrap break-words">
                          {destacar(aviso)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {painelAberto && (
        <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-md border border-borda bg-painel px-2 py-1.5 shadow-xl">
          <Search size={12} className="shrink-0 text-suave/70" />
          <input
            ref={campoRef}
            value={termo}
            onChange={(evento) => {
              setTermo(evento.target.value)
              setAtual(0)
            }}
            onKeyDown={(evento) => {
              if (evento.key === 'Escape') {
                evento.preventDefault()
                fecharPainel()
              } else if (evento.key === 'Enter') {
                evento.preventDefault()
                navegar(evento.shiftKey ? -1 : 1)
              }
            }}
            placeholder={t('history.filter')}
            className="w-44 rounded border border-borda bg-fundo px-1.5 py-1 text-[11px] outline-none focus:border-marca"
          />
          <span className="min-w-10 text-center text-[10px] tabular-nums text-suave">
            {total === 0 ? '0/0' : `${indiceAtual + 1}/${total}`}
          </span>
          <button
            onClick={() => navegar(-1)}
            disabled={total === 0}
            className="rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-default disabled:opacity-30"
            aria-label={t('history.prevMatch')}
            data-tip={t('history.prevMatch')}
          >
            <ChevronUp size={13} />
          </button>
          <button
            onClick={() => navegar(1)}
            disabled={total === 0}
            className="rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-default disabled:opacity-30"
            aria-label={t('history.nextMatch')}
            data-tip={t('history.nextMatch')}
          >
            <ChevronDown size={13} />
          </button>
          <button
            onClick={fecharPainel}
            className="rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('history.closeFind')}
            data-tip={t('history.closeFind')}
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
