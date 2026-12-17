import { useEffect, useState, type JSX } from 'react'
import { Loader2, Plus, Save, Star, Trash2, X } from 'lucide-react'
import type { PastaFavorito } from '@shared/tipos'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'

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
  aoCriarPasta: (nome: string) => Promise<PastaFavorito>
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
  aoCriarPasta,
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
  const [criandoPasta, setCriandoPasta] = useState(false)
  const [nomePasta, setNomePasta] = useState('')
  const [salvandoPasta, setSalvandoPasta] = useState(false)
  const [erroPasta, setErroPasta] = useState<string | null>(null)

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

  function nomePastaDuplicado(nome: string): boolean {
    return pastas.some(
      (pasta) => pasta.nome.toLowerCase() === nome.trim().toLowerCase()
    )
  }

  async function criarPasta(): Promise<void> {
    const nome = nomePasta.trim()
    if (!nome) {
      setErroPasta(t('favorites.folderNamePlaceholder'))
      return
    }
    if (nomePastaDuplicado(nome)) {
      setErroPasta(t('favorites.folderDuplicate'))
      return
    }

    setSalvandoPasta(true)
    setErroPasta(null)

    try {
      const pasta = await aoCriarPasta(nome)
      setPastaId(pasta.id)
      setCriandoPasta(false)
      setNomePasta('')
    } catch (falha) {
      setErroPasta(falha instanceof Error ? falha.message : String(falha))
    } finally {
      setSalvandoPasta(false)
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
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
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

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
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
            <div className="flex gap-2">
              <SeletorPesquisavel
                id="favorito-pasta"
                className={campo}
                valor={pastaId}
                opcoes={[
                  { valor: '', rotulo: t('favorites.noFolder') },
                  ...pastas.map((pasta) => ({
                    valor: pasta.id,
                    rotulo: pasta.nome
                  }))
                ]}
                aoMudar={setPastaId}
              />
              <button
                type="button"
                onClick={() => {
                  setCriandoPasta((valor) => !valor)
                  setNomePasta('')
                  setErroPasta(null)
                }}
                className="grid size-9 shrink-0 place-items-center rounded-md border border-borda text-suave transition hover:border-marca hover:text-texto"
                title={t('favorites.newFolder')}
                aria-label={t('favorites.newFolder')}
              >
                <Plus size={13} />
              </button>
            </div>

            {criandoPasta && (
              <div className="mt-2 space-y-1">
                <div className="flex gap-2">
                  <input
                    autoFocus
                    value={nomePasta}
                    onChange={(evento) => setNomePasta(evento.target.value)}
                    onKeyDown={(evento) => {
                      if (evento.key === 'Enter') {
                        evento.preventDefault()
                        void criarPasta()
                      }
                      if (evento.key === 'Escape') {
                        evento.preventDefault()
                        evento.stopPropagation()
                        setCriandoPasta(false)
                        setNomePasta('')
                        setErroPasta(null)
                      }
                    }}
                    placeholder={t('favorites.folderNamePlaceholder')}
                    className="h-9 min-w-0 flex-1 rounded-md border border-marca bg-fundo px-2.5 text-sm text-texto outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void criarPasta()}
                    disabled={salvandoPasta}
                    className="grid size-9 shrink-0 place-items-center rounded-md bg-marca text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
                    title={t('favorites.createFolder')}
                    aria-label={t('favorites.createFolder')}
                  >
                    {salvandoPasta ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Save size={13} />
                    )}
                  </button>
                </div>
                {erroPasta && (
                  <p className="text-[10px] text-erro">{erroPasta}</p>
                )}
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-col">
            <p className={rotulo}>{t('favorites.script')}</p>
            <pre className="min-h-24 flex-1 overflow-auto rounded-md border border-borda bg-fundo px-2.5 py-2 font-mono text-[11px] leading-relaxed text-suave">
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
