import { Fragment, useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface ItemMenu {
  rotulo: string
  icone?: LucideIcon
  atalho?: string
  desabilitado?: boolean
  /** Item destrutivo: usa a cor de erro no rótulo, ícone e hover. */
  destrutivo?: boolean
  /** Texto de ajuda exibido ao passar o mouse. */
  dica?: string
  separadorAntes?: boolean
  cabecalho?: boolean
  aoClicar?: () => void
}

interface Props {
  x: number
  y: number
  itens: ItemMenu[]
  aoFechar: () => void
}

const LARGURA = 252

export default function MenuContexto({ x, y, itens, aoFechar }: Props): JSX.Element {
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function aoClicarFora(evento: MouseEvent): void {
      if (caixa.current && !caixa.current.contains(evento.target as Node)) aoFechar()
    }

    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }

    window.addEventListener('mousedown', aoClicarFora)
    window.addEventListener('keydown', aoTeclar)
    window.addEventListener('resize', aoFechar)
    window.addEventListener('blur', aoFechar)

    return () => {
      window.removeEventListener('mousedown', aoClicarFora)
      window.removeEventListener('keydown', aoTeclar)
      window.removeEventListener('resize', aoFechar)
      window.removeEventListener('blur', aoFechar)
    }
  }, [aoFechar])

  const alturaEstimada = itens.length * 30 + 12
  const esquerdaEstimada = Math.max(8, Math.min(x, window.innerWidth - LARGURA - 8))
  const topoEstimado = Math.max(8, Math.min(y, window.innerHeight - alturaEstimada - 8))
  const [posicao, setPosicao] = useState({ esquerda: esquerdaEstimada, topo: topoEstimado })

  // A estimativa por item erra para baixo (separadores e cabeçalhos somam
  // altura), e perto da borda inferior o menu vazava para fora da tela,
  // escondendo as últimas opções. Mede a caixa real e prende na viewport.
  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const margem = 8
    const esquerda = Math.max(
      margem,
      Math.min(posicao.esquerda, window.innerWidth - r.width - margem)
    )
    const topo = Math.max(
      margem,
      Math.min(posicao.topo, window.innerHeight - r.height - margem)
    )
    if (esquerda !== posicao.esquerda || topo !== posicao.topo) {
      setPosicao({ esquerda, topo })
    }
    // Só no mount/abertura: reposicionar a cada render brigaria com o clique.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const { esquerda, topo } = posicao

  return (
    <div
      ref={caixa}
      style={{ left: esquerda, top: topo, width: LARGURA }}
      className="fixed z-[60] max-h-[calc(100vh-16px)] overflow-y-auto rounded-lg border border-borda bg-painel py-1 shadow-2xl"
      onContextMenu={(evento) => evento.preventDefault()}
    >
      {itens.map((item, indice) => {
        if (item.cabecalho) {
          return (
            <p
              key={`cabecalho-${indice}`}
              className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-suave/70"
            >
              {item.rotulo}
            </p>
          )
        }

        const Icone = item.icone

        return (
          <Fragment key={`${item.rotulo}-${indice}`}>
            {item.separadorAntes && <div className="my-1 border-t border-borda" />}
            <button
              disabled={item.desabilitado}
              title={item.dica}
              onClick={() => {
                item.aoClicar?.()
                aoFechar()
              }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11.5px] transition disabled:cursor-default disabled:text-suave/50 disabled:hover:bg-transparent ${
                item.destrutivo
                  ? 'text-erro hover:bg-erro/10'
                  : 'text-texto hover:bg-painel2'
              }`}
            >
              {Icone ? (
                <Icone
                  size={12}
                  className={`shrink-0 ${
                    item.destrutivo ? 'text-erro' : 'text-suave'
                  }`}
                />
              ) : (
                <span className="w-3" />
              )}
              <span className="flex-1 truncate">{item.rotulo}</span>
              {item.atalho && (
                <span
                  className={`ml-3 shrink-0 text-[10px] ${
                    item.destrutivo ? 'text-erro/70' : 'text-suave/60'
                  }`}
                >
                  {item.atalho}
                </span>
              )}
            </button>
          </Fragment>
        )
      })}
    </div>
  )
}
