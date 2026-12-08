import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Search, Star, Trash2, X } from 'lucide-react'
import type { Favorito } from '@shared/tipos'
import { useI18n } from '../i18n'

interface Props {
  favoritos: Favorito[]
  podeCarregar: boolean
  aoCarregar: (favorito: Favorito) => void
  aoAbrirEmNovaAba: (favorito: Favorito) => void
  aoRemover: (favorito: Favorito) => void
  aoFechar: () => void
}

export default function TelaFavoritos({
  favoritos,
  podeCarregar,
  aoCarregar,
  aoAbrirEmNovaAba,
  aoRemover,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [filtro, setFiltro] = useState('')
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campo.current?.focus()
  }, [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  const termo = filtro.trim().toLowerCase()

  const lista = useMemo(() => {
    const ordenados = [...favoritos].sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))
    if (!termo) return ordenados

    return ordenados.filter((favorito) =>
      `${favorito.titulo} ${favorito.observacoes} ${favorito.sql}`.toLowerCase().includes(termo)
    )
  }, [favoritos, termo])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-6 pt-[8vh]"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex h-[min(78vh,560px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-3 border-b border-borda px-4 py-3">
          <Star size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('favorites.title')}</h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="border-b border-borda px-4 py-2.5">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-suave" />
            <input
              ref={campo}
              value={filtro}
              onChange={(evento) => setFiltro(evento.target.value)}
              placeholder={t('favorites.search')}
              className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-8 pr-3 text-sm outline-none transition focus:border-marca"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {lista.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-suave">
              {favoritos.length === 0 ? t('favorites.empty') : t('favorites.noMatch')}
            </p>
          )}

          {lista.map((favorito) => (
            <div
              key={favorito.id}
              onDoubleClick={() => podeCarregar && aoCarregar(favorito)}
              className="group mx-1 flex items-start gap-3 rounded-md px-3 py-2 transition hover:bg-painel2"
              title={podeCarregar ? t('favorites.hint') : t('favorites.needConnection')}
            >
              <Star size={13} className="mt-0.5 shrink-0 text-marca/80" />

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{favorito.titulo}</p>
                {favorito.observacoes && (
                  <p className="truncate text-[11px] text-suave">{favorito.observacoes}</p>
                )}
                <p className="truncate font-mono text-[10px] text-suave/60">
                  {favorito.sql.replace(/\s+/g, ' ').slice(0, 90)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  onClick={() => aoCarregar(favorito)}
                  disabled={!podeCarregar}
                  className="rounded border border-borda px-2 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                >
                  {t('favorites.load')}
                </button>
                <button
                  onClick={() => aoAbrirEmNovaAba(favorito)}
                  disabled={!podeCarregar}
                  className="rounded border border-borda px-2 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                >
                  {t('favorites.loadNew')}
                </button>
                <button
                  onClick={() => aoRemover(favorito)}
                  className="rounded p-1.5 text-suave/60 opacity-0 transition hover:text-erro group-hover:opacity-100"
                  title={t('favorites.delete')}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <footer className="flex items-center gap-3 border-t border-borda bg-painel2/40 px-4 py-2.5 text-[10px] text-suave">
          <span>
            {lista.length === 1
              ? t('favorites.countOne')
              : t('favorites.countMany', { n: lista.length })}
          </span>
          {!podeCarregar && <span className="text-alerta">{t('favorites.needConnection')}</span>}
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            {t('settings.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
