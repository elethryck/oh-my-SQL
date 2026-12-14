import { useEffect, useState, type JSX } from 'react'
import { Loader2, Sparkles, X } from 'lucide-react'
import type { NotasVersao } from '@shared/novidades'
import { useI18n } from '../i18n'
import NotasAtualizacao from './NotasAtualizacao'

interface Props {
  aberto: boolean
  aoFechar: () => void
}

/**
 * "O que há de novo?": notas da versão em execução, lidas do CHANGELOG
 * empacotado (sem rede). Aberto pelo menu Ajuda, pelas Configurações e pelo
 * resultado "você está atualizado" da verificação manual.
 */
export default function DialogoNovidades({
  aberto,
  aoFechar
}: Props): JSX.Element | null {
  const { t } = useI18n()
  const [notas, setNotas] = useState<NotasVersao | null>(null)
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    let ativo = true
    setCarregando(true)
    void window.ohMySql.atualizacoes
      .novidades()
      .then((resposta) => {
        if (ativo && resposta.ok) setNotas(resposta.dados)
      })
      .catch(() => undefined)
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [aberto])

  useEffect(() => {
    if (!aberto) return
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aberto, aoFechar])

  if (!aberto) return null

  async function abrirPagina(): Promise<void> {
    await window.ohMySql.atualizacoes.abrirPagina().catch(() => undefined)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('whatsNew.title')}
        className="flex max-h-[min(90vh,860px)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Sparkles size={16} className="text-marca" />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold">
              {t('whatsNew.title')}
              {notas ? ` · ${notas.versao}` : ''}
            </h3>
            <p className="text-[10px] text-suave/80">
              {t('whatsNew.subtitle')}
              {notas?.data
                ? ` · ${t('whatsNew.releasedOn', { data: notas.data })}`
                : ''}
            </p>
          </div>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('update.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {carregando ? (
            <p className="flex items-center gap-2 text-[11px] text-suave">
              <Loader2 size={13} className="animate-spin text-marca" />
              {t('whatsNew.subtitle')}
            </p>
          ) : notas && notas.notas ? (
            <div className="rounded-lg border border-borda bg-fundo/60 p-3">
              <NotasAtualizacao
                texto={notas.notas}
                aoAbrirLink={(url) => window.open(url, '_blank')}
              />
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-suave">
              {t('whatsNew.empty')}
            </p>
          )}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-borda px-4 py-2.5">
          <button
            onClick={() => void abrirPagina()}
            className="rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto"
          >
            {t('whatsNew.openRelease')}
          </button>
          <button
            onClick={aoFechar}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            {t('update.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
