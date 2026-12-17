import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  CircleHelp,
  Copy,
  Folder,
  Keyboard,
  List,
  Loader2,
  Pencil,
  Plus,
  Search,
  Server,
  Trash2,
  X
} from 'lucide-react'
import type { PastaConexao, PerfilPublico } from '@shared/tipos'
import { marca } from '../marca'
import SeletorCor from './SeletorCor'
import { mensagemDe } from '../lib/api'
import type { EstadoConexao } from '../tipos-ui'
import { useI18n } from '../i18n'
import { confirmar } from './ProvedorMensagem'
import SeletorPesquisavel from './SeletorPesquisavel'
import { useVistaCompacta } from '../lib/vista-compacta'

interface Props {
  perfis: PerfilPublico[]
  pastas: PastaConexao[]
  /** Estado de cada perfil que já tem uma aba aberta. */
  abertas: Record<string, EstadoConexao>
  aoAbrir: (perfil: PerfilPublico) => Promise<boolean>
  aoEditar: (perfil: PerfilPublico) => void
  aoDuplicar: (perfil: PerfilPublico) => void
  aoRemover: (perfil: PerfilPublico) => void
  aoSalvarPasta: (
    nome: string,
    id?: string,
    cor?: string
  ) => Promise<PastaConexao | void>
  aoRemoverPasta: (id: string) => Promise<void>
  aoMover: (perfilId: string, pastaId: string | null) => Promise<void>
  coresPersonalizadas: string[]
  aoMudarCoresPersonalizadas: (cores: string[]) => void
  aoNova: (pastaId?: string) => void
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

export default function TelaConexoes({
  perfis,
  pastas,
  abertas,
  aoAbrir,
  aoEditar,
  aoDuplicar,
  aoRemover,
  aoSalvarPasta,
  aoRemoverPasta,
  aoMover,
  coresPersonalizadas,
  aoMudarCoresPersonalizadas,
  aoNova,
  aoAjudaTela,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [compacta, alternarCompacta] = useVistaCompacta('oh-my-sql:conexoes-compacta')
  const [filtro, setFiltro] = useState('')
  const [pastaSelecionada, setPastaSelecionada] = useState<string>(TODAS)
  const [selecionado, setSelecionado] = useState(0)
  const [abrindo, setAbrindo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [formPasta, setFormPasta] = useState<FormPasta | null>(null)
  const [erroPasta, setErroPasta] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)

  const termo = filtro.trim().toLowerCase()

  const contagem = (pastaId?: string): number =>
    perfis.filter((perfil) =>
      pastaId === undefined ? !perfil.pastaId : perfil.pastaId === pastaId
    ).length

  const porPasta = useMemo(() => {
    if (pastaSelecionada === TODAS) return perfis
    if (pastaSelecionada === SEM_PASTA) {
      return perfis.filter((perfil) => !perfil.pastaId)
    }
    return perfis.filter((perfil) => perfil.pastaId === pastaSelecionada)
  }, [perfis, pastaSelecionada])

  const filtrados = useMemo(() => {
    if (!termo) return porPasta

    return porPasta.filter((perfil) =>
      [perfil.nome, perfil.host, perfil.usuario, perfil.base ?? '']
        .join(' ')
        .toLowerCase()
        .includes(termo)
    )
  }, [porPasta, termo])

  useEffect(() => {
    campo.current?.focus()
  }, [])

  useEffect(() => {
    setSelecionado(0)
  }, [termo, pastaSelecionada])

  useEffect(() => {
    setSelecionado((valor) =>
      Math.min(valor, Math.max(0, filtrados.length - 1))
    )
  }, [filtrados.length])

  useEffect(() => {
    if (
      pastaSelecionada !== TODAS &&
      pastaSelecionada !== SEM_PASTA &&
      !pastas.some((pasta) => pasta.id === pastaSelecionada)
    ) {
      setPastaSelecionada(TODAS)
    }
  }, [pastas, pastaSelecionada])

  useEffect(() => {
    const item = lista.current?.querySelector<HTMLElement>('[data-selecionado="true"]')
    item?.scrollIntoView({ block: 'nearest' })
  }, [selecionado])

  function proximaCor(): string {
    return marca.cores[pastas.length % marca.cores.length]
  }

  function iniciarCriacao(): void {
    setFormPasta({ nome: '', cor: proximaCor() })
    setErroPasta(null)
  }

  function iniciarEdicao(pasta: PastaConexao): void {
    setFormPasta({ id: pasta.id, nome: pasta.nome, cor: pasta.cor })
    setErroPasta(null)
  }

  function cancelarFormulario(): void {
    setFormPasta(null)
    setErroPasta(null)
  }

  async function salvarFormulario(): Promise<void> {
    if (!formPasta) return

    const nome = formPasta.nome.trim()
    if (!nome) {
      setErroPasta(t('conn.folderNamePlaceholder'))
      return
    }

    const duplicada = pastas.some(
      (pasta) =>
        pasta.id !== formPasta.id &&
        pasta.nome.trim().toLowerCase() === nome.toLowerCase()
    )
    if (duplicada) {
      setErroPasta(t('conn.folderDuplicate'))
      return
    }

    try {
      await aoSalvarPasta(nome, formPasta.id, formPasta.cor)
      cancelarFormulario()
    } catch (falha) {
      setErroPasta(mensagemDe(falha))
    }
  }

  async function excluirPasta(pasta: PastaConexao): Promise<void> {
    if (
      !(await confirmar(t('conn.deleteFolderConfirm', { name: pasta.nome }), {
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

  async function moverPerfil(
    perfil: PerfilPublico,
    pastaId: string
  ): Promise<void> {
    try {
      await aoMover(perfil.id, pastaId || null)
      setErroPasta(null)
    } catch (falha) {
      setErroPasta(mensagemDe(falha))
    }
  }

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
    const alvo = evento.target as HTMLElement
    const editavel =
      alvo instanceof HTMLInputElement ||
      alvo instanceof HTMLTextAreaElement ||
      alvo instanceof HTMLSelectElement ||
      alvo.isContentEditable

    if (evento.key === 'Escape') {
      if (formPasta) {
        evento.preventDefault()
        evento.stopPropagation()
        cancelarFormulario()
        return
      }
      evento.preventDefault()
      aoFechar()
      return
    }

    // A busca principal também navega a lista; controles da sidebar e botões
    // (inclusive os da própria linha) mantêm o comportamento nativo.
    const naBusca = alvo === campo.current
    if (!naBusca && (editavel || alvo.closest('aside, button'))) return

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

  const linhaPasta = (selecionada: boolean): string =>
    `flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] transition ${
      selecionada ? 'bg-selecao text-texto' : 'text-suave hover:bg-painel2'
    }`

  const vazio =
    perfis.length === 0
      ? t('conn.emptyNone')
      : termo
        ? t('conn.emptyFilter')
        : t('conn.emptyFolder')

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      onKeyDown={aoTeclar}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-3 border-b border-borda px-4 py-3">
          <Server size={16} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('conn.title')}</h2>
            <p className="text-[11px] text-suave">{t('conn.subtitle')}</p>
          </div>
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
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-56 shrink-0 flex-col border-r border-borda">
            <div className="flex items-center gap-1.5 border-b border-borda px-3 py-2">
              <Folder size={12} className="text-suave" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-suave">
                {t('conn.folders')}
              </span>
              <button
                onClick={iniciarCriacao}
                className="ml-auto rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('conn.newFolder')}
                aria-label={t('conn.newFolder')}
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
                  placeholder={t('conn.folderNamePlaceholder')}
                  className="h-7 w-full rounded border border-marca bg-fundo px-2 text-[11px] outline-none"
                />

                <div className="mt-1.5 flex items-center gap-1">
                  <span className="text-[9px] uppercase tracking-wide text-suave/70">
                    {t('conn.folderColor')}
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
                    rotulo={t('conn.folderColor')}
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
                <Server size={12} className="shrink-0" />
                <span className="truncate">{t('conn.all')}</span>
                <span className="ml-auto text-[10px] text-suave/60">
                  {perfis.length}
                </span>
              </button>

              <button
                onClick={() => setPastaSelecionada(SEM_PASTA)}
                className={linhaPasta(pastaSelecionada === SEM_PASTA)}
              >
                <Folder size={12} className="shrink-0" />
                <span className="truncate">{t('conn.noFolder')}</span>
                <span className="ml-auto text-[10px] text-suave/60">
                  {contagem()}
                </span>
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
                        title={t('conn.renameFolder')}
                        aria-label={t('conn.renameFolder')}
                      >
                        <Pencil size={10} />
                      </button>
                      <button
                        onClick={() => void excluirPasta(pasta)}
                        className="rounded p-0.5 text-suave/60 hover:bg-painel2 hover:text-erro"
                        title={t('conn.deleteFolder')}
                        aria-label={t('conn.deleteFolder')}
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
                  placeholder={t('conn.search')}
                  className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-8 pr-3 text-sm outline-none transition focus:border-marca"
                />
              </div>
            </div>

            <div ref={lista} className="min-h-0 flex-1 overflow-y-auto py-1">
              {filtrados.length === 0 && (
                <div className="px-4 py-8 text-center text-xs text-suave">
                  {vazio}
                </div>
              )}

              {filtrados.map((perfil, indice) => {
                const estado = abertas[perfil.id]
                const ativa = estado !== undefined
                const conectada = estado === 'conectada'
                const conectando = estado === 'conectando'
                const escolhida = indice === selecionado
                const pasta = perfil.pastaId
                  ? pastas.find((item) => item.id === perfil.pastaId)
                  : undefined

                return (
                  <div
                    key={perfil.id}
                    data-selecionado={escolhida}
                    onMouseEnter={() => setSelecionado(indice)}
                    onDoubleClick={() => void abrir(perfil)}
                    className={`group mx-1 flex cursor-pointer items-center rounded-md transition ${
                      compacta ? 'gap-2 px-2.5 py-1' : 'gap-3 px-3 py-2'
                    } ${escolhida ? 'bg-selecao' : 'hover:bg-painel2'}`}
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

                    <span
                      className={`${compacta ? 'size-2' : 'size-2.5'} shrink-0 rounded-full`}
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

                    <div className={`min-w-0 flex-1 ${compacta ? 'flex items-center gap-2' : ''}`}>
                      <div
                        className={`flex min-w-0 items-center gap-2 ${
                          compacta ? 'shrink-0' : ''
                        }`}
                      >
                        <span
                          className={`truncate font-medium ${
                            compacta ? 'text-[13px]' : 'text-sm'
                          }`}
                        >
                          {perfil.nome}
                        </span>
                        {perfil.producao && (
                          <span className="shrink-0 rounded border border-erro/40 bg-erro/10 px-1.5 py-px text-[9px] font-bold tracking-wide text-erro">
                            {t('conn.productionBadge')}
                          </span>
                        )}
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
                      <p
                        className={`truncate text-[11px] text-suave ${
                          compacta ? 'min-w-0 max-w-[42%] flex-1' : ''
                        }`}
                        title={
                          compacta
                            ? `${perfil.usuario}@${perfil.host}:${perfil.porta}${
                                perfil.base ? ` · ${perfil.base}` : ''
                              }${pasta ? ` · ${pasta.nome}` : ''}`
                            : undefined
                        }
                      >
                        {perfil.usuario}@{perfil.host}:{perfil.porta}
                        {perfil.base ? ` · ${perfil.base}` : ''}
                      </p>

                      {!compacta && (
                      <div className="mt-1 flex items-center gap-1">
                        <Folder
                          size={10}
                          className="shrink-0 text-suave/60"
                          style={{ color: pasta?.cor }}
                        />
                        <SeletorPesquisavel
                          valor={perfil.pastaId ?? ''}
                          opcoes={[
                            { valor: '', rotulo: t('conn.noFolder') },
                            ...pastas.map((opcao) => ({
                              valor: opcao.id,
                              rotulo: opcao.nome
                            }))
                          ]}
                          aoMudar={(valor) => void moverPerfil(perfil, valor)}
                          aoClicar={(evento) => evento.stopPropagation()}
                          aoDuploClique={(evento) => evento.stopPropagation()}
                          className="h-5 min-w-0 max-w-[170px] rounded border border-borda bg-fundo px-1 text-[10px] text-suave outline-none focus:border-marca"
                          title={t('conn.folder')}
                        />
                      </div>
                      )}
                    </div>

                    {abrindo === perfil.id && (
                      <Loader2 size={14} className="animate-spin text-marca" />
                    )}

                    <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                      <button
                        onClick={(evento) => {
                          evento.stopPropagation()
                          aoDuplicar(perfil)
                        }}
                        className={`rounded text-suave hover:bg-painel hover:text-texto ${
                          compacta ? 'p-1' : 'p-1.5'
                        }`}
                        title={t('conn.duplicate')}
                        aria-label={t('conn.duplicate')}
                      >
                        <Copy size={compacta ? 12 : 13} />
                      </button>
                      <button
                        onClick={(evento) => {
                          evento.stopPropagation()
                          aoEditar(perfil)
                        }}
                        className={`rounded text-suave hover:bg-painel hover:text-texto ${
                          compacta ? 'p-1' : 'p-1.5'
                        }`}
                        title={t('conn.edit')}
                      >
                        <Pencil size={compacta ? 12 : 13} />
                      </button>
                      <button
                        onClick={(evento) => {
                          evento.stopPropagation()
                          aoRemover(perfil)
                        }}
                        className={`rounded text-suave hover:bg-painel hover:text-erro ${
                          compacta ? 'p-1' : 'p-1.5'
                        }`}
                        title={t('conn.remove')}
                      >
                        <Trash2 size={compacta ? 12 : 13} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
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
            <kbd className="ml-1 rounded border border-borda px-1 py-0.5 font-mono">
              Enter
            </kbd>
            {t('conn.open')}
          </span>

          <button
            onClick={() =>
              aoNova(
                pastaSelecionada !== TODAS && pastaSelecionada !== SEM_PASTA
                  ? pastaSelecionada
                  : undefined
              )
            }
            className="ml-auto flex items-center gap-1.5 rounded-md bg-marca px-3 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            <Plus size={13} /> {t('conn.new')}
          </button>
        </footer>
      </div>
    </div>
  )
}
