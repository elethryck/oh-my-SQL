import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Keyboard,
  Loader2,
  Pencil,
  Plus,
  Search,
  Server,
  Trash2,
  X
} from 'lucide-react'
import type { PerfilPublico } from '@shared/tipos'
import { mensagemDe } from '../lib/api'
import type { EstadoConexao } from '../tipos-ui'
import { useI18n } from '../i18n'

interface Props {
  perfis: PerfilPublico[]
  /** Estado de cada perfil que já tem uma aba aberta. */
  abertas: Record<string, EstadoConexao>
  aoAbrir: (perfil: PerfilPublico) => Promise<boolean>
  aoEditar: (perfil: PerfilPublico) => void
  aoRemover: (perfil: PerfilPublico) => void
  aoNova: () => void
  aoFechar: () => void
}

export default function TelaConexoes({
  perfis,
  abertas,
  aoAbrir,
  aoEditar,
  aoRemover,
  aoNova,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [filtro, setFiltro] = useState('')
  const [selecionado, setSelecionado] = useState(0)
  const [abrindo, setAbrindo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)

  const termo = filtro.trim().toLowerCase()

  const filtrados = useMemo(() => {
    if (!termo) return perfis

    return perfis.filter((perfil) =>
      [perfil.nome, perfil.host, perfil.usuario, perfil.base ?? '']
        .join(' ')
        .toLowerCase()
        .includes(termo)
    )
  }, [perfis, termo])

  useEffect(() => {
    setSelecionado(0)
  }, [termo])

  useEffect(() => {
    campo.current?.focus()
  }, [])

  useEffect(() => {
    const item = lista.current?.querySelector<HTMLElement>('[data-selecionado="true"]')
    item?.scrollIntoView({ block: 'nearest' })
  }, [selecionado])

  async function abrir(perfil: PerfilPublico): Promise<void> {
    if (abrindo) return

    setErro(null)
    setAbrindo(perfil.id)

    try {
      const conectou = await aoAbrir(perfil)
      if (conectou) aoFechar()
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setAbrindo(null)
    }
  }

  function aoTeclar(evento: KeyboardEvent<HTMLDivElement>): void {
    if (evento.key === 'Escape') {
      evento.preventDefault()
      aoFechar()
      return
    }

    if (evento.key === 'ArrowDown') {
      evento.preventDefault()
      setSelecionado((valor) => Math.min(valor + 1, filtrados.length - 1))
      return
    }

    if (evento.key === 'ArrowUp') {
      evento.preventDefault()
      setSelecionado((valor) => Math.max(valor - 1, 0))
      return
    }

    if (evento.key === 'Enter') {
      const perfil = filtrados[selecionado]
      if (perfil) {
        evento.preventDefault()
        void abrir(perfil)
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-6 pt-[8vh]"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      onKeyDown={aoTeclar}
    >
      <div className="flex h-[min(80vh,560px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-3 border-b border-borda px-4 py-3">
          <Server size={16} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('conn.title')}</h2>
            <p className="text-[11px] text-suave">{t('conn.subtitle')}</p>
          </div>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.cancel')}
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
              placeholder={t('conn.search')}
              className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-8 pr-3 text-sm outline-none transition focus:border-marca"
            />
          </div>
        </div>

        <div ref={lista} className="min-h-0 flex-1 overflow-y-auto py-1">
          {filtrados.length === 0 && (
            <div className="px-4 py-8 text-center text-xs text-suave">
              {perfis.length === 0 ? t('conn.emptyNone') : t('conn.emptyFilter')}
            </div>
          )}

          {filtrados.map((perfil, indice) => {
            const estado = abertas[perfil.id]
            const ativa = estado !== undefined
            const conectada = estado === 'conectada'
            const conectando = estado === 'conectando'
            const escolhida = indice === selecionado

            return (
              <div
                key={perfil.id}
                data-selecionado={escolhida}
                onMouseEnter={() => setSelecionado(indice)}
                onDoubleClick={() => void abrir(perfil)}
                className={`group mx-1 flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 transition ${
                  escolhida ? 'bg-selecao' : 'hover:bg-painel2'
                }`}
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: ativa
                      ? conectada
                        ? 'var(--ok)'
                        : conectando
                          ? 'var(--alerta)'
                          : 'var(--erro)'
                      : perfil.cor
                  }}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{perfil.nome}</span>
                    {ativa && (
                      <span
                        className={`rounded px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide ${
                          conectada
                            ? 'bg-ok/15 text-ok'
                            : conectando
                              ? 'bg-alerta/15 text-alerta'
                              : 'bg-erro/15 text-erro'
                        }`}
                        title={
                          conectada
                            ? undefined
                            : conectando
                              ? t('conn.connecting')
                              : t('conn.disconnected')
                        }
                      >
                        {t('conn.badgeOpen')}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-suave">
                    {perfil.usuario}@{perfil.host}:{perfil.porta}
                    {perfil.base ? ` · ${perfil.base}` : ''}
                  </p>
                </div>

                {abrindo === perfil.id && <Loader2 size={14} className="animate-spin text-marca" />}

                <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    onClick={(evento) => {
                      evento.stopPropagation()
                      aoEditar(perfil)
                    }}
                    className="rounded p-1.5 text-suave hover:bg-painel hover:text-texto"
                    title={t('conn.edit')}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={(evento) => {
                      evento.stopPropagation()
                      aoRemover(perfil)
                    }}
                    className="rounded p-1.5 text-suave hover:bg-painel hover:text-erro"
                    title={t('conn.remove')}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {erro && (
          <p className="mx-4 mb-2 rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
            {erro}
          </p>
        )}

        <footer className="flex items-center gap-3 border-t border-borda bg-painel2/40 px-4 py-2.5">
          <span className="flex items-center gap-1.5 text-[10px] text-suave/80">
            <Keyboard size={12} />
            <kbd className="flex items-center gap-0.5 rounded border border-borda px-1 py-0.5">
              <ArrowUp size={9} />
              <ArrowDown size={9} />
            </kbd>
            {t('conn.navigate')}
            <kbd className="ml-1 rounded border border-borda px-1 py-0.5 font-mono">Enter</kbd>
            {t('conn.open')}
          </span>

          <button
            onClick={aoNova}
            className="ml-auto flex items-center gap-1.5 rounded-md bg-marca px-3 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            <Plus size={13} /> {t('conn.new')}
          </button>
        </footer>
      </div>
    </div>
  )
}
