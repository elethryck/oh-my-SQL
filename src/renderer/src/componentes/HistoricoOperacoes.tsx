import { History, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { HistoricoOperacao } from '../tipos-ui'
import { formatarTempo } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  historico: HistoricoOperacao[]
  aoLimpar: () => void
}

function comandoDaOperacao(item: HistoricoOperacao): string {
  const sql = item.comandos?.[0] ?? item.sql
  const encontrado = /^\s*(?:(?:--[^\n]*|#[^\n]*)\s*)*([A-Za-z]+)/.exec(sql)
  return encontrado?.[1]?.toUpperCase() ?? (item.origem === 'edicao' ? 'EDIT' : 'SQL')
}

export default function HistoricoOperacoes({
  historico,
  aoLimpar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [termo, setTermo] = useState('')
  const campoRef = useRef<HTMLInputElement>(null)

  // Localizar com Ctrl+F (como na árvore): abre o campo já focado/selecionado.
  // É só afunilar a lista — sem campo permanente ocupando o cabeçalho.
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (!(evento.ctrlKey || evento.metaKey) || evento.key.toLowerCase() !== 'f') return
      if (document.querySelector('.fixed.inset-0')) return
      evento.preventDefault()
      setBuscaAberta(true)
      window.requestAnimationFrame(() => {
        campoRef.current?.focus()
        campoRef.current?.select()
      })
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])

  const filtrados = useMemo(() => {
    const alvo = termo.trim().toLowerCase()
    if (!alvo) return historico
    return historico.filter((item) => {
      const comandos = item.comandos?.length ? item.comandos : [item.sql]
      const texto = [
        comandoDaOperacao(item),
        item.banco ?? '',
        item.erro ?? '',
        item.aviso ?? '',
        ...(item.avisos ?? []),
        ...comandos
      ]
        .join('\n')
        .toLowerCase()
      return texto.includes(alvo)
    })
  }, [historico, termo])

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-fundo">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-borda bg-painel px-3">
        <History size={13} className="shrink-0 text-marca" />
        <span className="text-[11px] font-semibold">{t('history.title')}</span>
        <span className="rounded bg-painel2 px-1.5 py-0.5 text-[10px] text-suave">
          {termo.trim() ? `${filtrados.length}/${historico.length}` : historico.length}
        </span>
        {buscaAberta && (
          <div className="relative">
            <Search
              size={12}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-suave/70"
            />
            <input
              ref={campoRef}
              value={termo}
              onChange={(evento) => setTermo(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key !== 'Escape') return
                evento.preventDefault()
                setTermo('')
                setBuscaAberta(false)
                evento.currentTarget.blur()
              }}
              placeholder={t('history.filter')}
              className="w-48 rounded-md border border-borda bg-fundo py-1 pl-7 pr-6 text-[11px] outline-none transition focus:border-marca"
            />
            {termo && (
              <button
                onClick={() => {
                  setTermo('')
                  campoRef.current?.focus()
                }}
                className="absolute right-1.5 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition hover:bg-painel2 hover:text-texto"
                aria-label={t('history.clearFilter')}
              >
                <X size={11} />
              </button>
            )}
          </div>
        )}
        <button
          onClick={aoLimpar}
          disabled={historico.length === 0}
          className="ml-auto flex items-center gap-1.5 rounded border border-borda px-2 py-1 text-[10.5px] text-suave transition hover:border-erro/60 hover:text-erro disabled:cursor-default disabled:opacity-30"
        >
          <Trash2 size={11} />
          {t('history.clear')}
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        {historico.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-suave/70">
            <History size={24} />
            <p className="text-xs">{t('history.empty')}</p>
          </div>
        ) : filtrados.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-suave/70">
            <Search size={24} />
            <p className="text-xs">{t('history.noMatch')}</p>
          </div>
        ) : (
          <div className="py-0.5 font-mono text-[10.5px]">
            {filtrados.map((item) => {
              const comandos = item.comandos?.length ? item.comandos : [item.sql]

              return (
                <div
                  key={item.id}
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
                  </div>

                  {comandos.map((comando, indice) => (
                    <pre
                      key={indice}
                      className="mt-0.5 whitespace-pre-wrap break-words leading-snug text-texto"
                    >
                      <span className="mr-1.5 text-marca/70">›</span>
                      {comando}
                    </pre>
                  ))}

                  {item.aviso && (
                    <p className="mt-0.5 text-[10px] text-alerta">{item.aviso}</p>
                  )}
                  {item.erro && (
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-[10px] text-erro">
                      {item.erro}
                    </p>
                  )}
                  {item.avisos && item.avisos.length > 0 && (
                    <ul className="mt-0.5 space-y-0.5 text-[10px] text-alerta">
                      {item.avisos.map((aviso, indice) => (
                        <li key={indice} className="whitespace-pre-wrap break-words">
                          {aviso}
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
    </div>
  )
}
