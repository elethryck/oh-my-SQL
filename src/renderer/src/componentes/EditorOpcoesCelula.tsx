import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as EventoTeclado
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { alternarOpcaoSet, valorSetParaLista } from '@shared/opcoes-enum'
import { useI18n } from '../i18n'

interface Props {
  tipo: 'enum' | 'set'
  opcoes: string[]
  valorInicial: string
  ehNullInicial: boolean
  permiteNull: boolean
  buscaInicial?: string
  /** Fecha a edição aplicando o valor (null = NULL). */
  aoConfirmar: (valor: string | null, manterFoco: boolean) => void
  /** Fecha a edição sem alterar (Esc; clique fora em ENUM). */
  aoCancelar: (manterFoco: boolean) => void
  /** Tab/Shift+Tab: aplica e leva o foco para a célula vizinha. */
  aoNavegar: (
    direcao: 'proximo' | 'anterior',
    valor: string | null
  ) => void
}

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function filtrarItens(
  opcoes: string[],
  permiteNull: boolean,
  termo: string
): Array<string | null> {
  const filtradas = termo
    ? opcoes.filter((opcao) => normalizarBusca(opcao).includes(termo))
    : opcoes
  return permiteNull ? [...filtradas, null] : filtradas
}

/**
 * Edição inline de ENUM/SET na grade: abre o menu de opções já no modo edição,
 * com busca (sem acento/caixa), teclado e portal (mesmo visual do
 * SeletorPesquisavel). ENUM escolhe e confirma direto; SET alterna membros e
 * confirma com Aplicar/Ctrl+Enter/Tab/clique fora; Esc cancela.
 */
export default function EditorOpcoesCelula({
  tipo,
  opcoes,
  valorInicial,
  ehNullInicial,
  permiteNull,
  buscaInicial,
  aoConfirmar,
  aoCancelar,
  aoNavegar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [busca, setBusca] = useState(buscaInicial ?? '')
  const [nulo, setNulo] = useState(ehNullInicial)
  const [rascunhoSet, setRascunhoSet] = useState(() =>
    tipo === 'set' && !ehNullInicial ? valorInicial : ''
  )
  const [destaque, setDestaque] = useState(() => {
    const termo = normalizarBusca((buscaInicial ?? '').trim())
    const lista = filtrarItens(opcoes, permiteNull, termo)
    if (tipo === 'enum') {
      const alvo = ehNullInicial ? null : valorInicial
      const indice = lista.indexOf(alvo)
      return indice >= 0 ? indice : 0
    }
    return 0
  })
  const [posicao, setPosicao] = useState<{
    left: number
    width: number
    maxHeight: number
    /** Abaixo da célula: `top` fixo. */
    top?: number
    /** Acima da célula: ancorado pelo `bottom` para não depender da altura real do menu. */
    bottom?: number
  } | null>(null)

  const ancoraRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const listaRef = useRef<HTMLDivElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)

  const itens = useMemo(
    () =>
      filtrarItens(opcoes, permiteNull, normalizarBusca(busca.trim())),
    [opcoes, permiteNull, busca]
  )
  const destaqueAtual = Math.min(destaque, Math.max(0, itens.length - 1))
  const selecionadosSet = useMemo(
    () => new Set(valorSetParaLista(nulo ? '' : rascunhoSet)),
    [nulo, rascunhoSet]
  )

  useEffect(() => {
    function posicionar(): void {
      const ancora = ancoraRef.current
      if (!ancora) return
      const retangulo = ancora.getBoundingClientRect()
      const largura = Math.min(
        Math.max(retangulo.width, 190),
        Math.max(140, window.innerWidth - 8)
      )
      const espacoAbaixo = window.innerHeight - retangulo.bottom - 8
      const espacoAcima = retangulo.top - 8
      const abrirAcima = espacoAbaixo < 190 && espacoAcima > espacoAbaixo
      const disponivel = Math.max(100, abrirAcima ? espacoAcima : espacoAbaixo)
      const altura = Math.min(tipo === 'set' ? 300 : 260, disponivel)
      const left = Math.min(
        Math.max(4, retangulo.left),
        Math.max(4, window.innerWidth - largura - 4)
      )
      setPosicao(
        abrirAcima
          ? {
              left,
              width: largura,
              maxHeight: altura,
              bottom: window.innerHeight - retangulo.top + 2
            }
          : {
              left,
              width: largura,
              maxHeight: altura,
              top: retangulo.bottom + 2
            }
      )
    }

    posicionar()
    window.addEventListener('resize', posicionar)
    window.addEventListener('scroll', posicionar, true)
    return () => {
      window.removeEventListener('resize', posicionar)
      window.removeEventListener('scroll', posicionar, true)
    }
  }, [tipo])

  useEffect(() => {
    buscaRef.current?.focus({ preventScroll: true })
  }, [posicao])

  useEffect(() => {
    listaRef.current
      ?.querySelector<HTMLElement>(
        `[data-indice-opcao="${destaqueAtual}"]`
      )
      ?.scrollIntoView({ block: 'nearest' })
  }, [destaqueAtual, itens.length])

  useEffect(() => {
    function clicarFora(evento: MouseEvent): void {
      const alvo = evento.target as Node | null
      if (!alvo) return
      if (ancoraRef.current?.contains(alvo)) return
      if (menuRef.current?.contains(alvo)) return
      if (tipo === 'enum') aoCancelar(false)
      else aoConfirmar(nulo ? null : rascunhoSet, false)
    }

    document.addEventListener('mousedown', clicarFora, true)
    return () => document.removeEventListener('mousedown', clicarFora, true)
  }, [tipo, nulo, rascunhoSet, aoConfirmar, aoCancelar])

  function alternarMembro(opcao: string): void {
    setNulo(false)
    setRascunhoSet((atual) =>
      alternarOpcaoSet(nulo ? '' : atual, opcao, opcoes)
    )
  }

  function escolherItem(item: string | null): void {
    if (item === null) {
      aoConfirmar(null, true)
      return
    }
    if (tipo === 'enum') {
      aoConfirmar(item, true)
      return
    }
    alternarMembro(item)
  }

  function mudarBusca(texto: string): void {
    setBusca(texto)
    const termo = normalizarBusca(texto.trim())
    const lista = filtrarItens(opcoes, permiteNull, termo)
    if (tipo === 'enum') {
      const alvo = nulo ? null : valorInicial
      const indice = lista.indexOf(alvo)
      setDestaque(indice >= 0 ? indice : 0)
      return
    }
    const indice = lista.findIndex(
      (item) => item !== null && selecionadosSet.has(item)
    )
    setDestaque(indice >= 0 ? indice : 0)
  }

  function moverDestaque(passo: 1 | -1): void {
    if (itens.length === 0) return
    setDestaque(
      Math.min(itens.length - 1, Math.max(0, destaqueAtual + passo))
    )
  }

  function confirmarAtual(manterFoco: boolean): void {
    if (tipo === 'enum') {
      const item = itens[destaqueAtual]
      if (item === undefined) {
        aoConfirmar(nulo ? null : valorInicial, manterFoco)
        return
      }
      aoConfirmar(item, manterFoco)
      return
    }
    aoConfirmar(nulo ? null : rascunhoSet, manterFoco)
  }

  function aoTeclar(evento: EventoTeclado<HTMLInputElement>): void {
    evento.stopPropagation()
    const tecla = evento.key

    if (tecla === 'Escape') {
      evento.preventDefault()
      evento.stopPropagation()
      aoCancelar(true)
      return
    }
    if (tecla === 'ArrowDown') {
      evento.preventDefault()
      moverDestaque(1)
      return
    }
    if (tecla === 'ArrowUp') {
      evento.preventDefault()
      moverDestaque(-1)
      return
    }
    if (tecla === 'Tab') {
      evento.preventDefault()
      evento.stopPropagation()
      const direcao = evento.shiftKey ? 'anterior' : 'proximo'
      if (tipo === 'enum') {
        const item = itens[destaqueAtual]
        aoNavegar(
          direcao,
          item !== undefined ? item : nulo ? null : valorInicial
        )
      } else {
        aoNavegar(direcao, nulo ? null : rascunhoSet)
      }
      return
    }
    if (tecla === 'Enter') {
      evento.preventDefault()
      if (tipo === 'enum' || evento.ctrlKey || evento.metaKey) {
        confirmarAtual(true)
        return
      }
      const item = itens[destaqueAtual]
      if (item === null) {
        aoConfirmar(null, true)
        return
      }
      if (item !== undefined) alternarMembro(item)
    }
  }

  const menu = posicao ? (
    <div
      ref={menuRef}
      data-editor-opcoes-menu
      className="fixed z-[130] flex flex-col overflow-hidden rounded-md border border-borda bg-painel text-[11px] shadow-xl"
      style={{
        left: posicao.left,
        ...(posicao.top !== undefined
          ? { top: posicao.top }
          : { bottom: posicao.bottom }),
        width: posicao.width,
        maxHeight: posicao.maxHeight
      }}
      onMouseDown={(evento) => evento.stopPropagation()}
      onClick={(evento) => evento.stopPropagation()}
    >
      <div className="relative shrink-0 border-b border-borda p-1.5">
        <Search
          size={11}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave/70"
        />
        <input
          ref={buscaRef}
          data-editor-opcoes-busca
          value={busca}
          onChange={(evento) => mudarBusca(evento.target.value)}
          onKeyDown={aoTeclar}
          placeholder={t('select.search')}
          aria-label={t('select.search')}
          autoComplete="off"
          spellCheck={false}
          className="h-7 w-full rounded border border-borda bg-fundo pl-6 pr-6 font-sans text-[11px] text-texto outline-none transition focus:border-marca"
        />
        {busca && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(evento) => {
              evento.preventDefault()
              evento.stopPropagation()
            }}
            onClick={(evento) => {
              evento.stopPropagation()
              mudarBusca('')
              buscaRef.current?.focus()
            }}
            title={t('tree.clearFilter')}
            aria-label={t('tree.clearFilter')}
            className="absolute right-3 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition hover:bg-painel2 hover:text-texto"
          >
            <X size={10} />
          </button>
        )}
      </div>

      <div
        ref={listaRef}
        role="listbox"
        aria-multiselectable={tipo === 'set' ? true : undefined}
        className="min-h-0 flex-1 overflow-auto py-1 font-mono"
      >
        {itens.length === 0 ? (
          <p className="px-2 py-2 text-center font-sans text-[10px] text-suave/70">
            {t('select.notFound')}
          </p>
        ) : (
          itens.map((item, indice) => {
            const ehNulo = item === null
            const selecionado = ehNulo
              ? nulo
              : tipo === 'enum'
                ? !nulo && valorInicial === item
                : selecionadosSet.has(item)
            const rotulo = ehNulo
              ? 'NULL'
              : item === ''
                ? t('edition.emptyValue')
                : item
            return (
              <button
                key={ehNulo ? '__null__' : `v:${item}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={selecionado}
                data-editor-opcao={ehNulo ? '__null__' : item}
                data-indice-opcao={indice}
                title={ehNulo ? 'NULL' : item}
                onMouseDown={(evento) => {
                  evento.preventDefault()
                  evento.stopPropagation()
                }}
                onMouseEnter={() => setDestaque(indice)}
                onClick={(evento) => {
                  evento.stopPropagation()
                  escolherItem(item)
                }}
                className={`flex h-6 w-full items-center gap-1.5 px-2 text-left transition ${
                  indice === destaqueAtual
                    ? 'bg-marca/15 text-texto'
                    : selecionado
                      ? 'text-marca'
                      : 'text-suave hover:bg-painel2 hover:text-texto'
                }`}
              >
                {tipo === 'set' && !ehNulo && (
                  <span
                    className={`grid size-3 shrink-0 place-items-center rounded border ${
                      selecionado
                        ? 'border-marca bg-marca text-[var(--texto-marca)]'
                        : 'border-borda'
                    }`}
                  >
                    {selecionado && <Check size={9} />}
                  </span>
                )}
                <span
                  className={`truncate ${
                    ehNulo ? 'font-sans italic' : ''
                  }`}
                >
                  {rotulo}
                </span>
                {((tipo === 'enum' && selecionado) ||
                  (tipo === 'set' && ehNulo && nulo)) && (
                  <Check size={11} className="ml-auto shrink-0" />
                )}
              </button>
            )
          })
        )}
      </div>

      {tipo === 'set' && (
        <div className="flex shrink-0 items-center gap-2 border-t border-borda px-2 py-1.5">
          <span className="min-w-0 flex-1 truncate text-[10px] text-suave">
            {t('edition.setHint')}
          </span>
          <button
            type="button"
            data-editor-aplicar
            onMouseDown={(evento) => {
              evento.preventDefault()
              evento.stopPropagation()
            }}
            onClick={(evento) => {
              evento.stopPropagation()
              aoConfirmar(nulo ? null : rascunhoSet, true)
            }}
            className="flex shrink-0 items-center gap-1 rounded border border-marca bg-marca px-2 py-1 text-[10px] font-medium text-[var(--texto-marca)] transition hover:brightness-110"
          >
            <Check size={10} /> {t('edition.apply')}
          </button>
        </div>
      )}
    </div>
  ) : null

  const textoCelula =
    tipo === 'enum'
      ? nulo
        ? 'NULL'
        : valorInicial === ''
          ? t('edition.emptyValue')
          : valorInicial
      : nulo
        ? 'NULL'
        : rascunhoSet === ''
          ? t('edition.emptyValue')
          : rascunhoSet

  return (
    <>
      <div
        ref={ancoraRef}
        data-editor-opcoes={tipo}
        onMouseDown={(evento) => {
          evento.preventDefault()
          evento.stopPropagation()
          buscaRef.current?.focus()
        }}
        className="flex h-full w-full min-w-0 items-center justify-between gap-1 bg-fundo px-1.5 font-mono text-xs text-texto"
      >
        <span
          className={`truncate ${nulo ? 'italic text-suave/70' : ''}`}
        >
          {textoCelula}
        </span>
        <ChevronDown size={11} className="shrink-0 text-suave" />
      </div>
      {posicao && createPortal(menu, document.body)}
    </>
  )
}
