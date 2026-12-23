import { useEffect, useMemo, useState, type JSX } from 'react'
import {
  Bug,
  CircleHelp,
  Code2,
  ExternalLink,
  Keyboard,
  ListTree,
  Search,
  Table2,
  X
} from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'
import { useI18n } from '../i18n'
import {
  TELAS_AJUDA,
  type TelaAjuda,
  type TelaAjudaId
} from '../ajuda-telas'

interface Props {
  aoFechar: () => void
  /** Abre a ajuda já na tela indicada. */
  telaInicial?: TelaAjudaId
}

interface Item {
  acao: ChaveI18n
  teclas: string[]
}

type GrupoId = 'geral' | 'editor' | 'arvore' | 'debug' | 'grade'

/** Guia publicado no GitHub Pages (documentação do repositório). */
const GUIA_WEB = 'https://elethryck.github.io/oh-my-SQL/'

interface Grupo {
  id: GrupoId
  titulo: ChaveI18n
  descricao: ChaveI18n
  icone: JSX.Element
  itens: Item[]
}

const GRUPOS: Grupo[] = [
  {
    id: 'geral',
    titulo: 'help.general',
    descricao: 'help.generalDesc',
    icone: <Keyboard size={14} />,
    itens: [
      { acao: 'help.openConnections', teclas: ['Ctrl+K'] },
      { acao: 'help.newQuery', teclas: ['Ctrl+T'] },
      { acao: 'help.closeTab', teclas: ['Ctrl+W'] },
      { acao: 'help.helpKey', teclas: ['F1'] },
      { acao: 'help.escape', teclas: ['Esc'] }
    ]
  },
  {
    id: 'editor',
    titulo: 'help.editor',
    descricao: 'help.editorDesc',
    icone: <Code2 size={14} />,
    itens: [
      { acao: 'help.run', teclas: ['F9', 'Ctrl+Enter'] },
      { acao: 'help.runScript', teclas: ['Shift+F9'] },
      { acao: 'help.runEdit', teclas: ['F8'] },
      { acao: 'help.runScriptEdit', teclas: ['Shift+F8'] },
      { acao: 'help.format', teclas: ['F12'] },
      { acao: 'help.explain', teclas: ['Ctrl+Shift+E', 'Ctrl+F1'] },
      { acao: 'help.expandEditor', teclas: ['F11'] },
      { acao: 'help.search', teclas: ['Ctrl+F'] },
      { acao: 'help.replace', teclas: ['Ctrl+H'] },
      { acao: 'help.save', teclas: ['Ctrl+S'] },
      { acao: 'help.editRoutine', teclas: ['Ctrl+click'] },
      { acao: 'help.indent', teclas: ['Tab', 'Shift+Tab'] },
      { acao: 'help.zoomEditor', teclas: ['Ctrl+scroll'] }
    ]
  },
  {
    id: 'arvore',
    titulo: 'help.tree',
    descricao: 'help.treeDesc',
    icone: <ListTree size={14} />,
    itens: [
      { acao: 'help.treeOpen', teclas: ['Enter'] },
      { acao: 'help.editObject', teclas: ['F6'] },
      { acao: 'help.treeCopy', teclas: ['Ctrl+C'] },
      { acao: 'help.treeDelete', teclas: ['Del'] },
      { acao: 'help.treeSearch', teclas: ['Ctrl+F'] },
      { acao: 'help.treeNavigate', teclas: ['↑', '↓'] },
      { acao: 'help.treeExpand', teclas: ['→', '←'] },
      { acao: 'help.zoomTree', teclas: ['Ctrl+scroll'] }
    ]
  },
  {
    id: 'debug',
    titulo: 'help.debug',
    descricao: 'help.debugDesc',
    icone: <Bug size={14} />,
    itens: [
      { acao: 'help.debugStepIn', teclas: ['F7'] },
      { acao: 'help.debugStepOver', teclas: ['F8'] },
      { acao: 'help.debugStepOut', teclas: ['Shift+F8'] },
      { acao: 'help.debugContinue', teclas: ['F9'] },
      { acao: 'help.debugRunCursor', teclas: ['F10'] },
      { acao: 'help.debugVs', teclas: ['F5', 'F10', 'F11', 'Shift+F11'] }
    ]
  },
  {
    id: 'grade',
    titulo: 'help.grid',
    descricao: 'help.gridDesc',
    icone: <Table2 size={14} />,
    itens: [
      { acao: 'help.gridNavigate', teclas: ['↑', '↓', '←', '→'] },
      { acao: 'help.gridHome', teclas: ['Home', 'End'] },
      { acao: 'help.gridHomeAll', teclas: ['Ctrl+Home', 'Ctrl+End'] },
      { acao: 'help.gridPage', teclas: ['PageUp', 'PageDown'] },
      { acao: 'help.gridTab', teclas: ['Tab', 'Shift+Tab'] },
      { acao: 'help.gridEdit', teclas: ['Enter', 'F2'] },
      { acao: 'help.gridCopy', teclas: ['Ctrl+C'] }
    ]
  }
]

interface ResultadoAtalho {
  tipo: 'atalho'
  grupo: Grupo
  item: Item
}

interface ResultadoTela {
  tipo: 'tela'
  tela: TelaAjuda
}

type ResultadoBusca = ResultadoAtalho | ResultadoTela

export default function DialogoAjuda({
  aoFechar,
  telaInicial
}: Props): JSX.Element {
  const { idioma, t } = useI18n()
  const [grupo, setGrupo] = useState<GrupoId>('geral')
  const [tela, setTela] = useState<TelaAjudaId | null>(telaInicial ?? null)
  const [busca, setBusca] = useState('')

  const comparar = (a: string, b: string): number =>
    a.localeCompare(b, idioma, { sensitivity: 'base', numeric: true })

  const gruposOrdenados = useMemo(
    () => [...GRUPOS].sort((a, b) => comparar(t(a.titulo), t(b.titulo))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idioma, t]
  )
  const telasOrdenadas = useMemo(
    () => [...TELAS_AJUDA].sort((a, b) => comparar(t(a.titulo), t(b.titulo))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idioma, t]
  )

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar])

  const termo = busca.trim().toLowerCase()

  const resultados = useMemo(() => {
    if (!termo) return []
    const encontrados: ResultadoBusca[] = []
    for (const grupoAtual of gruposOrdenados) {
      for (const item of grupoAtual.itens) {
        const partes = [t(item.acao), ...item.teclas, t(grupoAtual.titulo)]
        if (partes.join(' ').toLowerCase().includes(termo)) {
          encontrados.push({ tipo: 'atalho', grupo: grupoAtual, item })
        }
      }
    }
    for (const guia of telasOrdenadas) {
      const partes = [
        t(guia.titulo),
        t(guia.descricao),
        t(guia.casoUso),
        t('help.screens')
      ]
      if (partes.join(' ').toLowerCase().includes(termo)) {
        encontrados.push({ tipo: 'tela', tela: guia })
      }
    }
    return encontrados.sort((a, b) =>
      comparar(
        a.tipo === 'tela' ? t(a.tela.titulo) : t(a.item.acao),
        b.tipo === 'tela' ? t(b.tela.titulo) : t(b.item.acao)
      )
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termo, t, gruposOrdenados, telasOrdenadas])

  const contagemPorGrupo = useMemo(() => {
    const mapa = new Map<GrupoId, number>()
    if (!termo) return mapa
    for (const resultado of resultados) {
      if (resultado.tipo !== 'atalho') continue
      mapa.set(
        resultado.grupo.id,
        (mapa.get(resultado.grupo.id) ?? 0) + 1
      )
    }
    return mapa
  }, [resultados, termo])

  const grupoAtual = gruposOrdenados.find((item) => item.id === grupo) ?? gruposOrdenados[0]
  const telaAtual = tela
    ? telasOrdenadas.find((item) => item.id === tela) ?? null
    : null
  const itensDoGrupo = useMemo(
    () =>
      [...grupoAtual.itens].sort((a, b) => comparar(t(a.acao), t(b.acao))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grupoAtual, idioma, t]
  )

  function abrirGrupo(id: GrupoId): void {
    setGrupo(id)
    setTela(null)
    setBusca('')
  }

  function abrirTela(id: TelaAjudaId): void {
    setTela(id)
    setBusca('')
  }

  const tecla =
    'rounded border border-borda bg-fundo px-1.5 py-0.5 font-mono text-[10px] text-texto'

  function renderizarTeclas(item: Item, prefixo: string): JSX.Element {
    return (
      <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
        {item.teclas.map((valor, indice) => (
          <span key={`${prefixo}:${valor}`} className="flex items-center gap-1">
            {indice > 0 && <span className="text-[9px] text-suave/40">/</span>}
            <kbd className={tecla}>{valor}</kbd>
          </span>
        ))}
      </span>
    )
  }

  const listaDeAtalhos = (
    <div className="overflow-hidden rounded-lg border border-borda">
      {itensDoGrupo.map((item) => (
        <div
          key={item.acao}
          className="flex items-start justify-between gap-4 border-b border-borda/50 px-3 py-2.5 text-xs last:border-0"
        >
          <span className="min-w-0 text-suave">{t(item.acao)}</span>
          {renderizarTeclas(item, item.acao)}
        </div>
      ))}
    </div>
  )

  const resultadosBusca = (
    <div className="space-y-1">
      {resultados.length === 0 ? (
        <p className="rounded-lg border border-borda bg-fundo/40 px-3 py-6 text-center text-[11px] text-suave">
          {t('help.noMatch')}
        </p>
      ) : (
        resultados.map((resultado) => {
          if (resultado.tipo === 'tela') {
            return (
              <button
                key={`tela:${resultado.tela.id}`}
                onClick={() => abrirTela(resultado.tela.id)}
                className="flex w-full items-start gap-3 rounded-lg border border-transparent px-3 py-2 text-left transition hover:border-borda hover:bg-painel2"
              >
                <span className="mt-0.5 text-suave/70">
                  {resultado.tela.icone}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-texto">
                    {t(resultado.tela.titulo)}
                  </span>
                  <span className="mt-1 line-clamp-2 text-[10px] text-suave/70">
                    {t(resultado.tela.descricao)}
                  </span>
                </span>
                <span className="shrink-0 rounded bg-marca/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-marca">
                  {t('help.screens')}
                </span>
              </button>
            )
          }
          return (
            <button
              key={`${resultado.grupo.id}:${resultado.item.acao}`}
              onClick={() => abrirGrupo(resultado.grupo.id)}
              className="flex w-full items-start gap-3 rounded-lg border border-transparent px-3 py-2 text-left transition hover:border-borda hover:bg-painel2"
            >
              <span className="mt-0.5 text-suave/70">
                {resultado.grupo.icone}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-texto">
                  {t(resultado.item.acao)}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-1">
                  {resultado.item.teclas.map((valor, indice) => (
                    <span
                      key={`${valor}:${indice}`}
                      className="flex items-center gap-1"
                    >
                      {indice > 0 && (
                        <span className="text-[9px] text-suave/40">/</span>
                      )}
                      <kbd className={tecla}>{valor}</kbd>
                    </span>
                  ))}
                </span>
              </span>
              <span className="shrink-0 rounded bg-painel2 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-suave/70">
                {t(resultado.grupo.titulo)}
              </span>
            </button>
          )
        })
      )}
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-6"
      data-ajuda="true"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-60 shrink-0 flex-col border-r border-borda bg-painel2/40">
            <div className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
              <CircleHelp size={16} className="text-marca" />
              <h2 className="text-sm font-semibold">{t('help.title')}</h2>
            </div>

            <div className="border-b border-borda p-2">
              <div className="relative">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-suave/60"
                />
                <input
                  autoFocus
                  value={busca}
                  onChange={(evento) => setBusca(evento.target.value)}
                  placeholder={t('help.searchPlaceholder')}
                  className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-7 pr-7 text-xs text-texto outline-none placeholder:text-suave/50 focus:border-marca"
                />
                {busca && (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    aria-label={t('help.searchClear')}
                    className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-texto"
                  >
                    <X size={10} />
                  </button>
                )}
              </div>
            </div>

            <nav className="min-h-0 flex-1 overflow-y-auto p-2">
              <p className="px-2 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-wider text-suave/60">
                {t('help.groups')}
              </p>
              <div className="space-y-0.5">
                {gruposOrdenados.map((item) => {
                  const ativa = !tela && item.id === grupo
                  const contagem = contagemPorGrupo.get(item.id) ?? 0
                  return (
                    <button
                      key={item.id}
                      onClick={() => abrirGrupo(item.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                        ativa
                          ? 'bg-marca/10 font-medium text-texto'
                          : 'text-suave hover:bg-painel2 hover:text-texto'
                      }`}
                    >
                      <span className={ativa ? 'text-marca' : 'text-suave/70'}>
                        {item.icone}
                      </span>
                      <span className="flex-1">{t(item.titulo)}</span>
                      {termo && contagem > 0 && (
                        <span className="rounded bg-painel px-1 font-mono text-[9px] text-suave/70">
                          {contagem}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              <p className="px-2 pb-1 pt-3 text-[9px] font-semibold uppercase tracking-wider text-suave/60">
                {t('help.screens')}
              </p>
              <div className="space-y-0.5">
                {telasOrdenadas.map((item) => {
                  const ativa = tela === item.id
                  return (
                    <button
                      key={item.id}
                      onClick={() => abrirTela(item.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                        ativa
                          ? 'bg-marca/10 font-medium text-texto'
                          : 'text-suave hover:bg-painel2 hover:text-texto'
                      }`}
                    >
                      <span className={ativa ? 'text-marca' : 'text-suave/70'}>
                        {item.icone}
                      </span>
                      <span className="flex-1">{t(item.titulo)}</span>
                    </button>
                  )
                })}
              </div>
            </nav>

            <div className="border-t border-borda px-4 py-3 text-[10px] leading-relaxed text-suave/70">
              {t('help.subtitle')}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-start justify-between gap-4 border-b border-borda px-5 py-3">
              <div className="flex min-w-0 items-start gap-2">
                {telaAtual && (
                  <span className="mt-0.5 shrink-0 text-marca">
                    {telaAtual.icone}
                  </span>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">
                    {termo
                      ? t('help.searchResults', { n: resultados.length })
                      : telaAtual
                        ? t(telaAtual.titulo)
                        : t(grupoAtual.titulo)}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-suave">
                    {termo
                      ? t('help.searchHint')
                      : telaAtual
                        ? t('help.screenBadge')
                        : t(grupoAtual.descricao)}
                  </p>
                </div>
              </div>
              <button
                onClick={aoFechar}
                className="shrink-0 rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('settings.close')}
                aria-label={t('settings.close')}
              >
                <X size={16} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="mx-auto w-full max-w-2xl">
                {termo ? (
                  resultadosBusca
                ) : telaAtual ? (
                  <div className="space-y-4">
                    <section>
                      <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
                        {t('help.screenHow')}
                      </h4>
                      <div className="space-y-2">
                        {t(telaAtual.descricao)
                          .split('\n\n')
                          .map((paragrafo, indice) => (
                            <p
                              key={indice}
                              className="text-xs leading-relaxed text-texto"
                            >
                              {paragrafo}
                            </p>
                          ))}
                      </div>
                    </section>
                    <section className="rounded-lg border border-marca/30 bg-marca/5 p-3">
                      <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-marca">
                        {t('help.screenUse')}
                      </h4>
                      <div className="space-y-2">
                        {t(telaAtual.casoUso)
                          .split('\n\n')
                          .map((paragrafo, indice) => (
                            <p
                              key={indice}
                              className="text-xs leading-relaxed text-texto"
                            >
                              {paragrafo}
                            </p>
                          ))}
                      </div>
                    </section>
                  </div>
                ) : (
                  <>
                    <div className="mb-2 flex items-baseline justify-between gap-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-suave/80">
                        {t('help.shortcuts')}
                      </p>
                      <span className="rounded bg-painel2 px-1.5 py-0.5 font-mono text-[9px] text-suave/70">
                        {itensDoGrupo.length}
                      </span>
                    </div>
                    {listaDeAtalhos}
                  </>
                )}
              </div>
            </div>

            <footer className="flex items-center justify-between gap-3 border-t border-borda bg-painel2/40 px-5 py-2.5">
              <button
                type="button"
                onClick={() => window.open(GUIA_WEB, '_blank')}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-suave transition hover:bg-painel2 hover:text-texto"
                title={GUIA_WEB}
              >
                <ExternalLink size={12} />
                {t('help.webGuide')}
              </button>
              <button
                onClick={aoFechar}
                className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
              >
                {t('settings.close')}
              </button>
            </footer>
          </div>
        </div>
      </div>
    </div>
  )
}
