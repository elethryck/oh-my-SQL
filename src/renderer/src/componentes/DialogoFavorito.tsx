import { useEffect, useState, type JSX } from 'react'
import { Star, Trash2, X } from 'lucide-react'
import type { PastaFavorito } from '@shared/tipos'
import { useI18n } from '../i18n'

interface Props {
  tituloInicial: string
  observacoesIniciais?: string
  pastaInicial?: string | null
  sql: string
  pastas: PastaFavorito[]
  editando?: boolean
  aoSalvar: (
    titulo: string,
    observacoes: string,
    pastaId: string | null
  ) => Promise<void>
  aoExcluir?: () => Promise<void>
  aoFechar: () => void
}

export default function DialogoFavorito({
  tituloInicial,
  observacoesIniciais,
  pastaInicial,
  sql,
  pastas,
  editando,
  aoSalvar,
  aoExcluir,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [titulo, setTitulo] = useState(tituloInicial)
  const [observacoes, setObservacoes] = useState(observacoesIniciais ?? '')
  const [pastaId, setPastaId] = useState(pastaInicial ?? '')
  const [salvando, setSalvando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  async function salvar(): Promise<void> {
    if (!titulo.trim()) {
      setErro(t('favorites.errTitle'))
      return
    }

    setSalvando(true)
    setErro(null)

    try {
      await aoSalvar(titulo.trim(), observacoes.trim(), pastaId || null)
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha))
      setSalvando(false)
    }
  }

  async function excluir(): Promise<void> {
    if (!aoExcluir) return

    setExcluindo(true)
    setErro(null)

    try {
      await aoExcluir()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : String(falha))
    } finally {
      setExcluindo(false)
    }
  }

  const campo =
    'w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca'
  const rotulo = 'mb-1 block text-[11px] font-medium uppercase tracking-wide text-suave'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Star size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">
            {editando ? t('favorites.edit') : t('favorites.save')}
          </h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4">
          <div>
            <label className={rotulo} htmlFor="favorito-titulo">
              {t('favorites.name')}
            </label>
            <input
              id="favorito-titulo"
              className={campo}
              value={titulo}
              onChange={(evento) => setTitulo(evento.target.value)}
              onFocus={(evento) => evento.target.select()}
              placeholder={t('favorites.namePlaceholder')}
              autoFocus
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="favorito-observacoes">
              {t('favorites.notes')}
            </label>
            <textarea
              id="favorito-observacoes"
              className={`${campo} resize-none`}
              rows={3}
              value={observacoes}
              onChange={(evento) => setObservacoes(evento.target.value)}
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="favorito-pasta">
              {t('favorites.folder')}
            </label>
            <select
              id="favorito-pasta"
              className={campo}
              value={pastaId}
              onChange={(evento) => setPastaId(evento.target.value)}
            >
              <option value="">{t('favorites.noFolder')}</option>
              {pastas.map((pasta) => (
                <option key={pasta.id} value={pasta.id}>
                  {pasta.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className={rotulo}>{t('favorites.script')}</p>
            <pre className="max-h-28 overflow-auto rounded-md border border-borda bg-fundo px-2.5 py-2 font-mono text-[11px] leading-relaxed text-suave">
              {sql.trim().slice(0, 600) || '—'}
            </pre>
          </div>

          {erro && (
            <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
              {erro}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          {aoExcluir && (
            <button
              onClick={() => void excluir()}
              disabled={excluindo || salvando}
              className="mr-auto flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-erro transition hover:bg-erro/10 disabled:opacity-60"
            >
              <Trash2 size={13} />
              {t('favorites.delete')}
            </button>
          )}
          <button
            onClick={aoFechar}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={() => void salvar()}
            disabled={salvando || excluindo}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {salvando ? t('form.saving') : t('favorites.saveAction')}
          </button>
        </footer>
      </div>
    </div>
  )
}
