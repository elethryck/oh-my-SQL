import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useI18n } from '../i18n'

export type OpcaoSeletor =
  | string
  | {
      valor: string
      rotulo: string
      titulo?: string
    }

interface Props {
  valor: string
  opcoes: OpcaoSeletor[]
  aoMudar: (valor: string) => void
  disabled?: boolean
  className?: string
  containerClassName?: string
  id?: string
  ariaLabel?: string
  title?: string
  dataTip?: string
  dataPastaId?: string
  menuMinWidth?: number
  /** Fonte monoespaçada na lista (ex.: tipos de coluna). */
  mono?: boolean
  placeholderBusca?: string
  aoClicar?: (evento: MouseEvent<HTMLButtonElement>) => void
  aoDuploClique?: (evento: MouseEvent<HTMLButtonElement>) => void
}

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function normalizarOpcoes(opcoes: OpcaoSeletor[]): Array<{
  valor: string
  rotulo: string
  titulo?: string
}> {
  return opcoes.map((opcao) =>
    typeof opcao === 'string'
      ? { valor: opcao, rotulo: opcao }
      : opcao
  )
}

// Fechamento por Esc em captura registrado uma vez, antes dos efeitos dos
// diálogos: com um select aberto, Esc fecha só o menu e não o diálogo atrás.
let fecharSeletorAtivo: (() => void) | null = null
if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (evento) => {
      if (evento.key !== 'Escape' || !fecharSeletorAtivo) return
      evento.preventDefault()
      evento.stopImmediatePropagation()
      const fechar = fecharSeletorAtivo
      fecharSeletorAtivo = null
      fechar()
    },
    true
  )
}

/** Select com busca: abre por clique em qualquer ponto do campo e filtra ao digitar. */
export default function SeletorPesquisavel({
  valor,
  opcoes,
  aoMudar,
  disabled = false,
  className = '',
  containerClassName = '',
  id,
  ariaLabel,
  title,
  dataTip,
  dataPastaId,
  menuMinWidth = 160,
  mono = false,
  placeholderBusca,
  aoClicar,
  aoDuploClique
}: Props): JSX.Element {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [destaque, setDestaque] = useState(0)
  const [posicao, setPosicao] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)
  const botaoRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const listaRef = useRef<HTMLDivElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)

  const normalizadas = normalizarOpcoes(opcoes)
  const selecionada = normalizadas.find((opcao) => opcao.valor === valor)
  const termo = normalizarBusca(busca.trim())
  const visiveis = termo
    ? normalizadas.filter((opcao) => normalizarBusca(opcao.rotulo).includes(termo))
    : normalizadas
  const destaqueAtual = Math.min(destaque, Math.max(0, visiveis.length - 1))

  useEffect(() => {
    if (!aberto) return

    function posicionar(): void {
      const botao = botaoRef.current
      if (!botao) return
      const retangulo = botao.getBoundingClientRect()
      const largura = Math.min(
        Math.max(retangulo.width, menuMinWidth),
        Math.max(120, window.innerWidth - 8)
      )
      const espacoAbaixo = window.innerHeight - retangulo.bottom - 8
      const espacoAcima = retangulo.top - 8
      const abrirAcima = espacoAbaixo < 190 && espacoAcima > espacoAbaixo
      const disponivel = Math.max(110, abrirAcima ? espacoAcima : espacoAbaixo)
      const altura = Math.min(300, disponivel)
      setPosicao({
        left: Math.min(
          Math.max(4, retangulo.left),
          Math.max(4, window.innerWidth - largura - 4)
        ),
        top: abrirAcima
          ? Math.max(4, retangulo.top - altura - 2)
          : retangulo.bottom + 2,
        width: largura,
        height: altura
      })
    }

    function fechar(): void {
      setAberto(false)
      botaoRef.current?.focus()
    }

    function clicarFora(evento: globalThis.MouseEvent): void {
      const alvo = evento.target as Node | null
      if (!alvo) return
      if (botaoRef.current?.contains(alvo) || menuRef.current?.contains(alvo)) return
      setAberto(false)
    }

    posicionar()
    fecharSeletorAtivo = fechar
    document.addEventListener('mousedown', clicarFora, true)
    window.addEventListener('resize', posicionar)
    window.addEventListener('scroll', posicionar, true)
    return () => {
      if (fecharSeletorAtivo === fechar) fecharSeletorAtivo = null
      document.removeEventListener('mousedown', clicarFora, true)
      window.removeEventListener('resize', posicionar)
      window.removeEventListener('scroll', posicionar, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  function rolarPara(indice: number): void {
    const item = listaRef.current?.querySelector<HTMLElement>(
      `[data-indice-opcao="${indice}"]`
    )
    item?.scrollIntoView({ block: 'nearest' })
  }

  useEffect(() => {
    if (!aberto || !posicao) return
    buscaRef.current?.focus({ preventScroll: true })
    rolarPara(destaqueAtual)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, posicao])

  function abrirMenu(): void {
    if (disabled) return
    const atual = normalizadas.findIndex((opcao) => opcao.valor === valor)
    setBusca('')
    setDestaque(atual >= 0 ? atual : 0)
    setPosicao(null)
    setAberto(true)
  }

  function escolher(opcao: { valor: string } | undefined): void {
    setAberto(false)
    if (opcao !== undefined) aoMudar(opcao.valor)
    botaoRef.current?.focus()
  }

  function mudarBusca(texto: string): void {
    setBusca(texto)
    const filtro = normalizarBusca(texto.trim())
    const filtradas = filtro
      ? normalizadas.filter((opcao) =>
          normalizarBusca(opcao.rotulo).includes(filtro)
        )
      : normalizadas
    const atual = filtradas.findIndex((opcao) => opcao.valor === valor)
    setDestaque(atual >= 0 ? atual : 0)
    if (listaRef.current) listaRef.current.scrollTop = 0
  }

  function moverDestaque(passo: 1 | -1): void {
    if (visiveis.length === 0) return
    const proximo = Math.min(
      visiveis.length - 1,
      Math.max(0, destaqueAtual + passo)
    )
    setDestaque(proximo)
    rolarPara(proximo)
  }

  function aoTeclarNoBotao(evento: KeyboardEvent<HTMLButtonElement>): void {
    if (disabled) return
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      if (!aberto) abrirMenu()
      else buscaRef.current?.focus()
    }
  }

  function aoTeclarNaBusca(evento: KeyboardEvent<HTMLInputElement>): void {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault()
      moverDestaque(1)
      return
    }
    if (evento.key === 'ArrowUp') {
      evento.preventDefault()
      moverDestaque(-1)
      return
    }
    if (evento.key === 'Enter') {
      evento.preventDefault()
      escolher(visiveis[destaqueAtual])
      return
    }
    if (evento.key === 'Tab') {
      evento.preventDefault()
      setAberto(false)
      botaoRef.current?.focus()
    }
  }

  const menu = posicao ? (
    <div
      ref={menuRef}
      data-seletor-pesquisavel-menu
      onClick={(evento) => evento.stopPropagation()}
      onDoubleClick={(evento) => evento.stopPropagation()}
      onMouseDown={(evento) => evento.stopPropagation()}
      className="fixed z-[130] flex flex-col overflow-hidden rounded-md border border-borda bg-painel text-[11px] shadow-xl"
      style={{
        left: posicao.left,
        top: posicao.top,
        width: posicao.width,
        maxHeight: posicao.height
      }}
    >
      <div className="relative shrink-0 border-b border-borda p-1.5">
        <Search
          size={11}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave/70"
        />
        <input
          ref={buscaRef}
          data-seletor-pesquisavel-busca
          value={busca}
          onChange={(evento) => mudarBusca(evento.target.value)}
          onKeyDown={aoTeclarNaBusca}
          placeholder={placeholderBusca ?? t('select.search')}
          aria-label={placeholderBusca ?? t('select.search')}
          autoComplete="off"
          spellCheck={false}
          className="h-7 w-full rounded border border-borda bg-fundo pl-6 pr-6 font-sans text-[11px] text-texto outline-none transition focus:border-marca"
        />
        {busca && (
          <button
            type="button"
            onMouseDown={(evento) => evento.preventDefault()}
            onClick={() => {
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
        aria-label={ariaLabel ?? title ?? valor}
        className={`min-h-0 flex-1 overflow-auto py-1 ${mono ? 'font-mono' : ''}`}
      >
        {visiveis.length === 0 ? (
          <p className="px-2 py-2 text-center font-sans text-[10px] text-suave/70">
            {t('select.notFound')}
          </p>
        ) : (
          visiveis.map((opcao, indice) => (
            <button
              key={opcao.valor}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={opcao.valor === valor}
              data-seletor-pesquisavel-opcao={opcao.valor}
              data-indice-opcao={indice}
              title={opcao.titulo}
              onMouseDown={(evento) => {
                evento.preventDefault()
                evento.stopPropagation()
              }}
              onMouseEnter={() => setDestaque(indice)}
              onClick={(evento) => {
                evento.stopPropagation()
                escolher(opcao)
              }}
              className={`flex h-6 w-full items-center justify-between gap-1.5 px-2 text-left transition ${
                indice === destaqueAtual
                  ? 'bg-marca/15 text-texto'
                  : opcao.valor === valor
                    ? 'text-marca'
                    : 'text-suave hover:bg-painel2 hover:text-texto'
              }`}
            >
              <span className="truncate">{opcao.rotulo}</span>
              {opcao.valor === valor && <Check size={11} className="shrink-0" />}
            </button>
          ))
        )}
      </div>
    </div>
  ) : null

  return (
    <div
      data-seletor-pesquisavel
      className={`relative min-w-0 ${containerClassName}`}
    >
      <button
        ref={botaoRef}
        id={id}
        type="button"
        data-seletor-pesquisavel-botao
        data-tip={dataTip}
        data-pasta-id={dataPastaId}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={(evento) => {
          aoClicar?.(evento)
          if (aberto) setAberto(false)
          else abrirMenu()
        }}
        onDoubleClick={aoDuploClique}
        onKeyDown={aoTeclarNoBotao}
        className={`flex min-w-0 items-center justify-between gap-1 text-left text-texto outline-none transition disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        <span className="truncate">{selecionada?.rotulo ?? ''}</span>
        <ChevronDown
          size={11}
          className={`shrink-0 text-suave transition ${aberto ? 'rotate-180' : ''}`}
        />
      </button>
      {aberto && menu && createPortal(menu, document.body)}
    </div>
  )
}
