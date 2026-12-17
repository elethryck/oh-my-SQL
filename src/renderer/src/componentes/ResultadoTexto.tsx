import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type MouseEvent as EventoMouse } from 'react'
import { Check, Copy, Maximize2, Minimize2, TextCursorInput } from 'lucide-react'
import type { ResultadoConsulta, ValorCelula } from '@shared/tipos'
import { ehDefinicao } from '@shared/sql'
import { formatarTempo } from '../lib/api'
import { useI18n } from '../i18n'
import AlternarModoResultado from './AlternarModoResultado'
import MenuContexto, { type ItemMenu } from './MenuContexto'

interface Props {
  resultado: ResultadoConsulta
  /** SQL que gerou o resultado: `SHOW CREATE` vira definição em texto. */
  sql?: string
  modo: 'grade' | 'texto'
  aoMudarModo: (modo: 'grade' | 'texto') => void
  /** Tela cheia da área de resultados. */
  expandido?: boolean
  aoAlternarExpandir?: () => void
}

function valorTexto(valor: ValorCelula): string {
  return valor === null ? 'NULL' : String(valor)
}

/** Índice da coluna que guarda a definição num `SHOW CREATE ...`. */
function colunaDefinicao(resultado: ResultadoConsulta): number {
  return resultado.colunas.findIndex((coluna) => /^Create\s/i.test(coluna.nome))
}

/**
 * Resultado em texto: definição de objeto (`SHOW CREATE`) em parágrafo legível
 * e result set comum em TSV (cabeçalho + linhas), como um cliente de console.
 * O alternador fica no rodapé, igual ao da grade.
 */
export default function ResultadoTexto({
  resultado,
  sql,
  modo,
  aoMudarModo,
  expandido,
  aoAlternarExpandir
}: Props): JSX.Element {
  const { t } = useI18n()
  const [copiado, setCopiado] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; temSelecao: boolean } | null>(null)
  const corpoRef = useRef<HTMLPreElement | null>(null)

  const definicao = ehDefinicao(sql ?? '')
  const indiceDefinicao = definicao ? colunaDefinicao(resultado) : -1

  const texto = useMemo(() => {
    if (resultado.colunas.length === 0) return ''
    if (indiceDefinicao >= 0) {
      // Só o corpo da definição: nome/collation do SHOW CREATE são metadados.
      return resultado.linhas
        .map((linha) => valorTexto(linha[indiceDefinicao] ?? null))
        .join('\n\n')
    }
    const cabecalho = resultado.colunas.map((coluna) => coluna.nome).join('\t')
    const linhas = resultado.linhas.map((linha) =>
      linha
        .map((valor) => valorTexto(valor).replace(/\r?\n/g, '\\n'))
        .join('\t')
    )
    return [cabecalho, ...linhas].join('\n')
  }, [resultado, indiceDefinicao])

  const selecionarTudo = useCallback((): void => {
    const corpo = corpoRef.current
    if (!corpo) return
    const selecao = window.getSelection()
    selecao?.removeAllRanges()
    selecao?.selectAllChildren(corpo)
  }, [])

  // Ctrl+A com foco/seleção dentro do resultado seleciona só o resultado —
  // sem isto, ele marcava o texto da interface inteira.
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (!(evento.ctrlKey || evento.metaKey) || evento.altKey) return
      if (evento.key.toLowerCase() !== 'a') return
      const corpo = corpoRef.current
      if (!corpo) return
      const selecao = window.getSelection()
      const dentro =
        (selecao?.anchorNode != null && corpo.contains(selecao.anchorNode)) ||
        (document.activeElement != null && corpo.contains(document.activeElement))
      if (!dentro) return
      evento.preventDefault()
      selecionarTudo()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [selecionarTudo])

  function abrirMenu(evento: EventoMouse): void {
    evento.preventDefault()
    const selecao = window.getSelection()
    const corpo = corpoRef.current
    const temSelecao = Boolean(
      selecao &&
        !selecao.isCollapsed &&
        selecao.anchorNode &&
        corpo?.contains(selecao.anchorNode)
    )
    setMenu({ x: evento.clientX, y: evento.clientY, temSelecao })
  }

  function copiarSelecao(): void {
    const texto = window.getSelection()?.toString() ?? ''
    if (texto) {
      void window.ohMySql.areaTransferencia.escreverTexto(texto).catch(() => undefined)
    }
  }

  const itensMenu: ItemMenu[] = [
    {
      rotulo: t('resultMenu.copySelection'),
      icone: Copy,
      atalho: 'Ctrl+C',
      desabilitado: !menu?.temSelecao,
      aoClicar: copiarSelecao
    },
    {
      rotulo: t('result.copyText'),
      icone: Copy,
      desabilitado: texto.length === 0,
      aoClicar: () => void copiar()
    },
    {
      rotulo: t('menu.selectAll'),
      icone: TextCursorInput,
      atalho: 'Ctrl+A',
      desabilitado: !corpoRef.current,
      separadorAntes: true,
      aoClicar: selecionarTudo
    },
    ...(aoAlternarExpandir
      ? [
          {
            rotulo: t(expandido ? 'query.restoreResults' : 'query.expandResults'),
            icone: expandido ? Minimize2 : Maximize2,
            separadorAntes: true,
            aoClicar: aoAlternarExpandir
          } satisfies ItemMenu
        ]
      : [])
  ]

  async function copiar(): Promise<void> {
    try {
      await window.ohMySql.areaTransferencia.escreverTexto(texto)
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 1500)
    } catch {
      // Sem clipboard: o texto continua selecionável.
    }
  }

  const rodape = (
    <footer
      data-barra-status-resultado="true"
      onDoubleClick={(evento) => {
        const alvo = evento.target as HTMLElement
        if (
          alvo.closest('button, input, select, textarea, a, [role="button"]')
        ) {
          return
        }
        evento.preventDefault()
        // Sem isto o duplo clique selecionava o rótulo dos botões da barra.
        window.getSelection()?.removeAllRanges()
        aoAlternarExpandir?.()
      }}
      className="flex h-7 shrink-0 select-none items-center gap-2 border-t border-borda bg-painel2 px-3 text-[10px] text-suave/70"
    >
      <AlternarModoResultado modo={modo} aoMudar={aoMudarModo} />
      <span className="font-semibold uppercase tracking-wide">
        {indiceDefinicao >= 0 ? t('result.definition') : t('result.text')}
      </span>
      <span>
        {resultado.linhas.length === 1
          ? t('grade.rowOne')
          : t('grade.rowMany', { n: resultado.linhas.length.toLocaleString() })}
      </span>
      {resultado.tempoMs > 0 && <span>{resultado.tempoMs} ms</span>}
      {resultado.truncado && (
        <span className="text-alerta">
          {t('grade.truncated', { n: resultado.linhas.length.toLocaleString() })}
        </span>
      )}
      <button
        type="button"
        onClick={() => void copiar()}
        className="ml-auto flex items-center gap-1 rounded border border-borda px-2 py-0.5 text-[10px] uppercase tracking-wide text-suave transition hover:border-marca hover:text-texto"
        data-tip={t('result.copyText')}
      >
        {copiado ? <Check size={10} className="text-ok" /> : <Copy size={10} />}
        {copiado ? t('result.copied') : t('result.copyText')}
      </button>
      {aoAlternarExpandir && (
        <button
          type="button"
          data-resultado-expandir="true"
          aria-pressed={Boolean(expandido)}
          onClick={aoAlternarExpandir}
          title={t(expandido ? 'query.restoreResults' : 'query.expandResults')}
          aria-label={t(expandido ? 'query.restoreResults' : 'query.expandResults')}
          className={`grid size-5 shrink-0 place-items-center rounded border border-borda transition hover:border-marca hover:text-texto ${
            expandido ? 'text-marca' : 'text-suave'
          }`}
        >
          {expandido ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
        </button>
      )}
    </footer>
  )

  if (resultado.colunas.length === 0) {
    return (
      <div className="flex h-full flex-col" data-resultado-texto="true" onContextMenu={abrirMenu}>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-suave">
          <p className="text-sm">{t('grade.noRows')}</p>
          {resultado.linhasAfetadas !== null && (
            <p className="text-xs">
              {resultado.linhasAfetadas === 1
                ? t('grade.affectedOne')
                : t('grade.affectedMany', {
                    n: resultado.linhasAfetadas.toLocaleString()
                  })}
            </p>
          )}
          {resultado.aviso && (
            <p className="text-xs text-alerta">{resultado.aviso}</p>
          )}
          {resultado.linhasAfetadas === null && resultado.tempoMs > 0 && (
            <p className="text-xs" data-lote-tempo-final>
              {t('query.batchTotalTime', {
                tempo: formatarTempo(resultado.tempoMs)
              })}
            </p>
          )}
        </div>
        {rodape}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col" data-resultado-texto="true" onContextMenu={abrirMenu}>
      <div className="min-h-0 flex-1 overflow-auto bg-fundo">
        <pre
          ref={corpoRef}
          className={`p-3 font-mono text-[12px] leading-relaxed text-texto ${
            indiceDefinicao >= 0
              ? 'whitespace-pre-wrap break-words'
              : 'whitespace-pre'
          }`}
          data-resultado-texto-corpo="true"
        >
          {texto}
        </pre>
      </div>
      {rodape}

      {menu && (
        <MenuContexto
          x={menu.x}
          y={menu.y}
          itens={itensMenu}
          aoFechar={() => setMenu(null)}
        />
      )}
    </div>
  )
}
