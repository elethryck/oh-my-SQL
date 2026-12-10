import { Bug, Loader2, Play, X } from 'lucide-react'
import { useEffect, useState, type JSX } from 'react'
import type { EventoTrace, ResultadoTrace } from '@shared/tipos'
import { instrumentarProcedure, type ProcedureInstrumentada } from '@shared/instrumentador-procedure'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  perfilId: string
  banco: string
  rotina: string
  aoFechar: () => void
}

function formatarVariaveis(json: string | null | undefined): string | null {
  if (!json) return null
  try {
    return JSON.stringify(JSON.parse(json), null, 1)
  } catch {
    return json
  }
}

function rotuloEvento(evento: EventoTrace): string {
  return evento.evento
}

export default function DialogoDebug({
  perfilId,
  banco,
  rotina,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [definicao, setDefinicao] = useState('')
  const [instrumentada, setInstrumentada] = useState<ProcedureInstrumentada | null>(null)
  const [preparando, setPreparando] = useState(true)
  const [executando, setExecutando] = useState(false)
  const [resultado, setResultado] = useState<ResultadoTrace | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let ativo = true

    async function preparar(): Promise<void> {
      setPreparando(true)
      setErro(null)

      try {
        const texto = await desembrulhar(
          window.ohMySql.schema.definicao(perfilId, banco, 'procedimento', rotina)
        )
        if (!ativo) return
        setDefinicao(texto)
        setInstrumentada(instrumentarProcedure(banco, rotina, texto))
      } catch (falha) {
        if (ativo) setErro(mensagemDe(falha))
      } finally {
        if (ativo) setPreparando(false)
      }
    }

    void preparar()
    return () => {
      ativo = false
    }
  }, [banco, perfilId, rotina])

  async function iniciar(): Promise<void> {
    if (!instrumentada || !definicao) return

    setExecutando(true)
    setErro(null)
    setResultado(null)

    try {
      const dados = await desembrulhar(
        window.ohMySql.debug.executar({
          perfilId,
          banco,
          rotina,
          ddlOriginal: definicao,
          ddlInstrumentado: instrumentada.ddl
        })
      )
      setResultado(dados)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExecutando(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Bug size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">
            {t('debug.title')} · {banco}.{rotina}
          </h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-auto px-4 py-3 text-xs">
          {preparando && (
            <p className="flex items-center gap-2 text-suave">
              <Loader2 size={13} className="animate-spin text-marca" />
              {t('debug.preparing')}
            </p>
          )}

          {!preparando && instrumentada && (
            <div className="rounded-md border border-borda bg-fundo/50 px-3 py-2 text-[11px] text-suave">
              <p>
                {t('debug.summary', {
                  n: instrumentada.instrucoes,
                  vars: instrumentada.variaveis.join(', ') || '—'
                })}
              </p>
              <p className="mt-1 text-[10px] text-suave/70">{t('debug.scope')}</p>
            </div>
          )}

          {erro && (
            <pre className="whitespace-pre-wrap rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
              {erro}
            </pre>
          )}

          {resultado && (
            <div className="space-y-2">
              <div
                className={`flex items-center gap-2 rounded-md border px-3 py-2 text-[11px] ${
                  resultado.restaurada
                    ? 'border-ok/40 bg-ok/10 text-ok'
                    : 'border-erro/40 bg-erro/10 text-erro'
                }`}
              >
                {resultado.restaurada
                  ? t('debug.restored')
                  : t('debug.restoreFailed')}
              </div>

              {resultado.erro && (
                <pre className="whitespace-pre-wrap rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                  {resultado.erro}
                </pre>
              )}
              {resultado.erroRestauracao && (
                <pre className="whitespace-pre-wrap rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                  {resultado.erroRestauracao}
                </pre>
              )}

              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
                  {t('debug.events')}
                </p>
                {resultado.eventos.length === 0 ? (
                  <p className="text-suave/70">{t('debug.noEvents')}</p>
                ) : (
                  <div className="space-y-1">
                    {resultado.eventos.map((evento) => {
                      const variaveis = formatarVariaveis(evento.variaveis)
                      return (
                        <div
                          key={evento.id}
                          className="rounded border border-borda/70 bg-fundo/40 px-2.5 py-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-suave">
                            <span className="rounded bg-marca/10 px-1.5 py-0.5 font-mono font-semibold text-marca">
                              {rotuloEvento(evento)}
                            </span>
                            <span>L{evento.linha ?? '—'}</span>
                            <span className="text-suave/60">{evento.modulo}</span>
                            {evento.linhas !== null && evento.linhas !== undefined && (
                              <span>{t('history.rows', { n: evento.linhas })}</span>
                            )}
                          </div>
                          {variaveis && (
                            <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-texto">
                              {variaveis}
                            </pre>
                          )}
                          {evento.mensagem && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-[10px] text-alerta">
                              {evento.mensagem}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-4 py-3">
          <button
            onClick={aoFechar}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
          >
            {t('form.close')}
          </button>
          <button
            onClick={() => void iniciar()}
            disabled={!instrumentada || preparando || executando}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {executando ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Play size={12} />
            )}
            {executando ? t('debug.running') : t('debug.start')}
          </button>
        </footer>
      </div>
    </div>
  )
}
