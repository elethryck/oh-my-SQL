import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { CircleHelp, Folder, List, Pencil, Plus, Search, Star, Trash2, X } from 'lucide-react'
import type { Favorito, PastaFavorito } from '@shared/tipos'
import { marca } from '../marca'
import SeletorCor from './SeletorCor'
import { mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import { confirmar } from './ProvedorMensagem'
import SeletorPesquisavel from './SeletorPesquisavel'
import { useVistaCompacta } from '../lib/vista-compacta'

interface Props {
  favoritos: Favorito[]
  pastas: PastaFavorito[]
  podeCarregar: boolean
  aoCarregar: (favorito: Favorito) => void
  aoRemover: (favorito: Favorito) => void
  aoSalvarPasta: (
    nome: string,
    id?: string,
    cor?: string
  ) => Promise<void>
  aoRemoverPasta: (id: string) => Promise<void>
  aoMoverFavorito: (favoritoId: string, pastaId: string | null) => Promise<void>
  coresPersonalizadas: string[]
  aoMudarCoresPersonalizadas: (cores: string[]) => void
  aoAjudaTela: () => void
  aoFechar: () => void
}

const TODAS = 'todas'
const SEM_PASTA = 'sem'

interface FormPasta {
  id?: string
  nome: string
  cor: string
}

export default function TelaFavoritos({
  favoritos,
  pastas,
  podeCarregar,
  aoCarregar,
  aoRemover,
  aoSalvarPasta,
  aoRemoverPasta,
  aoMoverFavorito,
  coresPersonalizadas,
  aoMudarCoresPersonalizadas,
  aoAjudaTela,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [compacta, alternarCompacta] = useVistaCompacta('oh-my-sql:favoritos-compacta')
  const [filtro, setFiltro] = useState('')
  const [pastaSelecionada, setPastaSelecionada] = useState<string>(TODAS)
  const [formPasta, setFormPasta] = useState<FormPasta | null>(null)
  const [erroPasta, setErroPasta] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campo.current?.focus()
  }, [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return

      // Com o formulário de pasta aberto, o Esc cancela só ele.
      const alvo = evento.target as HTMLElement | null
      if (formPasta && alvo?.closest('aside')) return

      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar, formPasta])

  useEffect(() => {
    if (
      pastaSelecionada !== TODAS &&
      pastaSelecionada !== SEM_PASTA &&
      !pastas.some((pasta) => pasta.id === pastaSelecionada)
    ) {
      setPastaSelecionada(TODAS)
    }
  }, [pastas, pastaSelecionada])

  const termo = filtro.trim().toLowerCase()

  const contagem = (pastaId?: string): number =>
    favoritos.filter((favorito) =>
      pastaId === undefined ? !favorito.pastaId : favorito.pastaId === pastaId
    ).length

  const porPasta = useMemo(() => {
    if (pastaSelecionada === TODAS) return favoritos
    if (pastaSelecionada === SEM_PASTA) {
      return favoritos.filter((favorito) => !favorito.pastaId)
    }
    return favoritos.filter((favorito) => favorito.pastaId === pastaSelecionada)
  }, [favoritos, pastaSelecionada])

  const lista = useMemo(() => {
    const ordenados = [...porPasta].sort((a, b) =>
      b.atualizadoEm.localeCompare(a.atualizadoEm)
    )
    if (!termo) return ordenados

    return ordenados.filter((favorito) =>
      `${favorito.titulo} ${favorito.observacoes} ${favorito.sql}`
        .toLowerCase()
        .includes(termo)
    )
  }, [porPasta, termo])

  function proximaCor(): string {
    return marca.cores[pastas.length % marca.cores.length]
  }

  function iniciarCriacao(): void {
    setFormPasta({ nome: '', cor: proximaCor() })
    setErroPasta(null)
  }

  function iniciarEdicao(pasta: PastaFavorito): void {
    setFormPasta({
      id: pasta.id,
      nome: pasta.nome,
      cor: pasta.cor ?? marca.cores[0]
    })
    setErroPasta(null)
  }

  function cancelarFormulario(): void {
    setFormPasta(null)
    setErroPasta(null)
  }

  function nomeDuplicado(nome: string, id?: string): boolean {
    return pastas.some(
      (pasta) =>
        pasta.id !== id && pasta.nome.toLowerCase() === nome.trim().toLowerCase()
    )
  }

  async function salvarFormulario(): Promise<void> {
    if (!formPasta) return

    const nome = formPasta.nome.trim()
    if (!nome) {
      setErroPasta(t('favorites.folderNamePlaceholder'))
      return
    }
    if (nomeDuplicado(nome, formPasta.id)) {
      setErroPasta(t('favorites.folderDuplicate'))
      return
    }

    try {
      await aoSalvarPasta(nome, formPasta.id, formPasta.cor)
      cancelarFormulario()
    } catch (falha) {
      setErroPasta(mensagemDe(falha))
    }
  }

  async function excluirPasta(pasta: PastaFavorito): Promise<void> {
    if (
      !(await confirmar(t('favorites.deleteFolderConfirm', { name: pasta.nome }), {
        perigo: true
      }))
    ) {
      return
    }

    try {
      await aoRemoverPasta(pasta.id)
      if (pastaSelecionada === pasta.id) setPastaSelecionada(TODAS)
      setErroPasta(null)
    } catch (falha) {
      setErroPasta(mensagemDe(falha))
    }
  }

  async function moverFavorito(
    favorito: Favorito,
    pastaId: string
  ): Promise<void> {
    try {
      await aoMoverFavorito(favorito.id, pastaId || null)
      setErroPasta(null)
    } catch (falha) {
      setErroPasta(mensagemDe(falha))
    }
  }

  const vazio =
    favoritos.length === 0
      ? t('favorites.empty')
      : termo
        ? t('favorites.noMatch')
        : t('favorites.emptyFolder')

  const linhaPasta = (selecionada: boolean): string =>
    `flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] transition ${
      selecionada ? 'bg-selecao text-texto' : 'text-suave hover:bg-painel2'
    }`

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-3 border-b border-borda px-4 py-3">
          <Star size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('favorites.title')}</h2>
          <button
            type="button"
            onClick={alternarCompacta}
            aria-pressed={compacta}
            data-vista-compacta={compacta ? 'true' : 'false'}
            className={`ml-auto rounded-md p-1.5 transition hover:bg-painel2 hover:text-texto ${
              compacta ? 'bg-marca/15 text-marca' : 'text-suave'
            }`}
            title={compacta ? t('list.comfortableView') : t('list.compactView')}
            aria-label={compacta ? t('list.comfortableView') : t('list.compactView')}
          >
            <List size={15} />
          </button>
          <button
            onClick={aoAjudaTela}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            title={t('help.screenOpen')}
            aria-label={t('help.screenOpen')}
          >
            <CircleHelp size={15} />
          </button>
          <button
            onClick={aoFechar}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-56 shrink-0 flex-col border-r border-borda">
            <div className="flex items-center gap-1.5 border-b border-borda px-3 py-2">
              <Folder size={12} className="text-suave" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-suave">
                {t('favorites.folders')}
              </span>
              <button
                onClick={iniciarCriacao}
                className="ml-auto rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('favorites.newFolder')}
                aria-label={t('favorites.newFolder')}
              >
                <Plus size={12} />
              </button>
            </div>

            {formPasta && (
              <div className="border-b border-borda p-2">
                <input
                  autoFocus
                  value={formPasta.nome}
                  onChange={(evento) =>
                    setFormPasta((atual) =>
                      atual ? { ...atual, nome: evento.target.value } : atual
                    )
                  }
                  onKeyDown={(evento) => {
                    if (evento.key === 'Enter') {
                      evento.preventDefault()
                      evento.stopPropagation()
                      void salvarFormulario()
                    }
                    if (evento.key === 'Escape') {
                      evento.preventDefault()
                      evento.stopPropagation()
                      cancelarFormulario()
                    }
                  }}
                  placeholder={t('favorites.folderNamePlaceholder')}
                  className="h-7 w-full rounded border border-marca bg-fundo px-2 text-[11px] outline-none"
                />

                <div className="mt-1.5 flex items-center gap-1">
                  <span className="text-[9px] uppercase tracking-wide text-suave/70">
                    {t('favorites.folderColor')}
                  </span>
                  <SeletorCor
                    valor={formPasta.cor}
                    aoMudar={(cor) =>
                      setFormPasta((atual) =>
                        atual ? { ...atual, cor } : atual
                      )
                    }
                    coresPersonalizadas={coresPersonalizadas}
                    aoMudarCoresPersonalizadas={aoMudarCoresPersonalizadas}
                    rotulo={t('favorites.folderColor')}
                    tamanho="sm"
                  />
                </div>

                <div className="mt-1.5 flex justify-end gap-1">
                  <button
                    onClick={cancelarFormulario}
                    className="rounded px-1.5 py-0.5 text-[10px] text-suave transition hover:text-texto"
                  >
                    {t('form.cancel')}
                  </button>
                  <button
                    onClick={() => void salvarFormulario()}
                    className="rounded bg-marca px-2 py-0.5 text-[10px] font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
                  >
                    {t('form.save')}
                  </button>
                </div>
              </div>
            )}

            {erroPasta && (
              <p className="border-b border-erro/30 bg-erro/10 px-2 py-1 text-[10px] text-erro">
                {erroPasta}
              </p>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-1">
              <button
                onClick={() => setPastaSelecionada(TODAS)}
                className={linhaPasta(pastaSelecionada === TODAS)}
              >
                <Star size={12} className="shrink-0" />
                <span className="truncate">{t('favorites.all')}</span>
                <span className="ml-auto text-[10px] text-suave/60">{favoritos.length}</span>
              </button>

              <button
                onClick={() => setPastaSelecionada(SEM_PASTA)}
                className={linhaPasta(pastaSelecionada === SEM_PASTA)}
              >
                <Folder size={12} className="shrink-0" />
                <span className="truncate">{t('favorites.noFolder')}</span>
                <span className="ml-auto text-[10px] text-suave/60">{contagem()}</span>
              </button>

              <div className="my-1 h-px bg-borda/60" />

              {pastas.map((pasta) => {
                const selecionada = pastaSelecionada === pasta.id

                return (
                  <div
                    key={pasta.id}
                    className={`group flex items-center gap-1 rounded px-1 ${
                      selecionada ? 'bg-selecao' : ''
                    }`}
                  >
                    <button
                      onClick={() => setPastaSelecionada(pasta.id)}
                      className={`${linhaPasta(selecionada)} min-w-0 flex-1`}
                    >
                      <Folder
                        size={12}
                        className="shrink-0"
                        style={{ color: pasta.cor }}
                      />
                      <span className="truncate">{pasta.nome}</span>
                      <span className="ml-auto text-[10px] text-suave/60">
                        {contagem(pasta.id)}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center opacity-0 transition group-hover:opacity-100">
                      <button
                        onClick={() => iniciarEdicao(pasta)}
                        className="rounded p-0.5 text-suave/60 hover:bg-painel2 hover:text-texto"
                        title={t('favorites.renameFolder')}
                        aria-label={t('favorites.renameFolder')}
                      >
                        <Pencil size={10} />
                      </button>
                      <button
                        onClick={() => void excluirPasta(pasta)}
                        className="rounded p-0.5 text-suave/60 hover:bg-painel2 hover:text-erro"
                        title={t('favorites.deleteFolder')}
                        aria-label={t('favorites.deleteFolder')}
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="border-b border-borda px-4 py-2.5">
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-suave"
                />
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
                <p className="px-4 py-8 text-center text-xs text-suave">{vazio}</p>
              )}

              {lista.map((favorito) => {
                const pasta = favorito.pastaId
                  ? pastas.find((item) => item.id === favorito.pastaId)
                  : undefined

                return (
                <div
                  key={favorito.id}
                  onDoubleClick={() => podeCarregar && aoCarregar(favorito)}
                  className={`group mx-1 flex rounded-md transition hover:bg-painel2 ${
                    compacta
                      ? 'items-center gap-2 px-2.5 py-1'
                      : 'items-start gap-3 px-3 py-2'
                  }`}
                  title={
                    podeCarregar ? t('favorites.hint') : t('favorites.needConnection')
                  }
                >
                  {compacta && pasta && (
                    <span
                      className="flex max-w-[130px] shrink-0 items-center gap-1 rounded border border-borda/60 bg-fundo px-1.5 py-px text-[10px] text-suave"
                      title={pasta.nome}
                      data-pasta-compacta={pasta.id}
                    >
                      <Folder
                        size={10}
                        className="shrink-0"
                        style={{ color: pasta.cor }}
                      />
                      <span className="truncate">{pasta.nome}</span>
                    </span>
                  )}

                  <Star
                    size={13}
                    className={`${compacta ? '' : 'mt-0.5'} shrink-0 text-marca/80`}
                  />

                  <div
                    className={`min-w-0 flex-1 ${
                      compacta ? 'flex items-center gap-2' : ''
                    }`}
                  >
                    <p
                      className={`min-w-0 shrink-0 truncate font-medium ${
                        compacta ? 'max-w-[32%] text-[13px]' : 'text-sm'
                      }`}
                    >
                      {favorito.titulo}
                    </p>
                    {!compacta && favorito.observacoes && (
                      <p className="truncate text-[11px] text-suave">
                        {favorito.observacoes}
                      </p>
                    )}
                    <p
                      className={`truncate font-mono text-suave/60 ${
                        compacta
                          ? 'min-w-0 flex-1 text-[10.5px]'
                          : 'text-[10px]'
                      }`}
                    >
                      {favorito.sql
                        .replace(/\s+/g, ' ')
                        .slice(0, compacta ? 120 : 90)}
                    </p>

                    {!compacta && (
                    <div className="mt-1 flex items-center gap-1">
                      <Folder
                        size={10}
                        className={`shrink-0 ${pasta ? '' : 'text-suave/60'}`}
                        style={{ color: pasta?.cor }}
                      />
                      <SeletorPesquisavel
                        valor={favorito.pastaId ?? ''}
                        opcoes={[
                          { valor: '', rotulo: t('favorites.noFolder') },
                          ...pastas.map((pasta) => ({
                            valor: pasta.id,
                            rotulo: pasta.nome
                          }))
                        ]}
                        aoMudar={(valor) => void moverFavorito(favorito, valor)}
                        aoClicar={(evento) => evento.stopPropagation()}
                        aoDuploClique={(evento) => evento.stopPropagation()}
                        className="h-5 min-w-0 max-w-[170px] rounded border border-borda bg-fundo px-1 text-[10px] text-suave outline-none focus:border-marca"
                        title={t('favorites.folder')}
                      />
                    </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => aoCarregar(favorito)}
                      disabled={!podeCarregar}
                      className={`rounded border border-borda text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40 ${
                        compacta ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1'
                      }`}
                    >
                      {t('favorites.load')}
                    </button>
                    <button
                      onClick={() => aoRemover(favorito)}
                      className={`rounded text-suave/60 opacity-0 transition hover:text-erro group-hover:opacity-100 ${
                        compacta ? 'p-1' : 'p-1.5'
                      }`}
                      title={t('favorites.delete')}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                )
              })}
            </div>
          </div>
        </div>

        <footer className="flex items-center gap-3 border-t border-borda bg-painel2/40 px-4 py-2.5 text-[10px] text-suave">
          <span>
            {lista.length === 1
              ? t('favorites.countOne')
              : t('favorites.countMany', { n: lista.length })}
          </span>
          {!podeCarregar && (
            <span className="text-alerta">{t('favorites.needConnection')}</span>
          )}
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
