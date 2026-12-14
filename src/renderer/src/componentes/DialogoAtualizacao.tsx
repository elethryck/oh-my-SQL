import { useEffect, useRef, useState, type JSX } from 'react'
import { Download, Loader2, RotateCcw, X } from 'lucide-react'
import type { EstadoAtualizacao } from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import NotasAtualizacao from './NotasAtualizacao'

function deveAbrir(
  estado: EstadoAtualizacao,
  abertoNoMomento: boolean
): boolean {
  switch (estado.fase) {
    case 'disponivel':
    case 'pronta':
      return true
    case 'baixando':
      return abertoNoMomento
    case 'verificando':
    case 'atualizado':
    case 'erro':
      return Boolean(estado.manual)
    default:
      return false
  }
}

export default function DialogoAtualizacao({
  aoNovidades
}: {
  aoNovidades?: () => void
}): JSX.Element | null {
  const { t } = useI18n()
  const [estado, setEstado] = useState<EstadoAtualizacao | null>(null)
  const [aberto, setAberto] = useState(false)
  const [erroAcao, setErroAcao] = useState<string | null>(null)
  const abertoRef = useRef(false)

  function definirAberto(valor: boolean): void {
    abertoRef.current = valor
    setAberto(valor)
  }

  useEffect(() => {
    let ativo = true

    const aplicar = (novo: EstadoAtualizacao): void => {
      if (!ativo) return
      setEstado(novo)
      setErroAcao(null)
      definirAberto(deveAbrir(novo, abertoRef.current))
    }

    const remover = window.ohMySql.atualizacoes.aoMudar(aplicar)

    void window.ohMySql.atualizacoes
      .estado()
      .then((resposta) => {
        if (ativo && resposta.ok) aplicar(resposta.dados)
      })
      .catch(() => undefined)

    return () => {
      ativo = false
      remover()
    }
  }, [])

  if (!aberto || !estado) return null

  const info = estado.info
  const progresso = estado.progresso

  async function baixar(): Promise<void> {
    setErroAcao(null)
    try {
      await desembrulhar(window.ohMySql.atualizacoes.baixar())
    } catch (falha) {
      setErroAcao(mensagemDe(falha))
    }
  }

  async function pular(): Promise<void> {
    if (!info) return
    await window.ohMySql.atualizacoes.pular(info.versao).catch(() => undefined)
    definirAberto(false)
  }

  async function abrirPagina(): Promise<void> {
    await window.ohMySql.atualizacoes.abrirPagina().catch(() => undefined)
    definirAberto(false)
  }

  function instalar(): void {
    void window.ohMySql.atualizacoes.instalar()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-6">
      <div className="flex max-h-[min(90vh,860px)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Download size={16} className="text-marca" />
          <h3 className="text-sm font-semibold">
            {t('update.title')}
            {info?.versao ? ` · ${info.versao}` : ''}
          </h3>
          <button
            onClick={() => definirAberto(false)}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('update.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-auto px-5 py-4 text-[11px] leading-relaxed text-suave">
          {estado.fase === 'verificando' && (
            <p className="flex items-center gap-2">
              <Loader2 size={13} className="animate-spin text-marca" />
              {t('update.checking')}
            </p>
          )}

          {estado.fase === 'disponivel' && (
            <p>{t('update.available', { version: info?.versao ?? '' })}</p>
          )}

          {estado.fase === 'disponivel' && info?.notas && (
            <div className="rounded-lg border border-borda bg-fundo/60 p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
                {t('update.notes')}
              </p>
              <div className="max-h-[52vh] min-h-[35vh] overflow-auto pr-1">
                <NotasAtualizacao
                  texto={info.notas}
                  aoAbrirLink={(url) =>
                    window.open(url, '_blank')
                  }
                />
              </div>
            </div>
          )}

          {estado.fase === 'baixando' && (
            <div className="space-y-2">
              <p>{t('update.downloading')}</p>
              <div className="h-1.5 overflow-hidden rounded-full bg-fundo">
                <div
                  className="h-full rounded-full bg-marca transition-[width]"
                  style={{ width: `${progresso?.percentual ?? 0}%` }}
                />
              </div>
              <p className="text-[10px] text-suave/80">
                {progresso?.percentual ?? 0}%
                {progresso?.total
                  ? ` · ${(progresso.transferido / 1024 / 1024).toFixed(1)} / ${(
                      progresso.total /
                      1024 /
                      1024
                    ).toFixed(1)} MB`
                  : ''}
              </p>
            </div>
          )}

          {estado.fase === 'pronta' && <p>{t('update.ready')}</p>}
          {estado.fase === 'atualizado' && <p>{t('update.current')}</p>}

          {estado.fase === 'erro' && (
            <div className="rounded-md border border-erro/40 bg-erro/10 p-2 text-erro">
              <p className="mb-1 font-semibold">{t('update.error')}</p>
              <p className="whitespace-pre-wrap">{estado.erro}</p>
            </div>
          )}

          {estado.fase === 'disponivel' && info?.manual && (
            <p>{t('update.manual')}</p>
          )}

          {erroAcao && <p className="text-erro">{erroAcao}</p>}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-borda px-4 py-2.5">
          {estado.fase === 'disponivel' && (
            <>
              <button
                onClick={() => definirAberto(false)}
                className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
              >
                {t('update.later')}
              </button>
              <button
                onClick={() => void pular()}
                className="rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto"
              >
                {t('update.skip')}
              </button>
              {info?.manual ? (
                <button
                  onClick={() => void abrirPagina()}
                  className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
                >
                  {t('update.openPage')}
                </button>
              ) : (
                <button
                  onClick={() => void baixar()}
                  className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
                >
                  <Download size={12} /> {t('update.download')}
                </button>
              )}
            </>
          )}

          {estado.fase === 'baixando' && (
            <button
              onClick={() => definirAberto(false)}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
            >
              {t('update.later')}
            </button>
          )}

          {estado.fase === 'pronta' && (
            <>
              <button
                onClick={() => definirAberto(false)}
                className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
              >
                {t('update.later')}
              </button>
              <button
                onClick={instalar}
                className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
              >
                <RotateCcw size={12} /> {t('update.restart')}
              </button>
            </>
          )}

          {estado.fase === 'atualizado' && aoNovidades && (
            <button
              onClick={() => {
                definirAberto(false)
                aoNovidades()
              }}
              className="rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto"
            >
              {t('settings.whatsNew')}
            </button>
          )}

          {(estado.fase === 'atualizado' || estado.fase === 'erro') && (
            <button
              onClick={() => definirAberto(false)}
              className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
            >
              {t('update.close')}
            </button>
          )}

          {estado.fase === 'verificando' && (
            <button
              onClick={() => definirAberto(false)}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
            >
              {t('update.later')}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
