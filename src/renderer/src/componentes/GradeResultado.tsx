import { useMemo, useRef, type JSX } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { ResultadoConsulta } from '@shared/tipos'
import { formatarTempo } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  resultado: ResultadoConsulta
}

const ALTURA_LINHA = 26
const LARGURA_MINIMA = 96
const LARGURA_MAXIMA = 420

export default function GradeResultado({ resultado }: Props): JSX.Element {
  const { t } = useI18n()
  const rolagem = useRef<HTMLDivElement>(null)

  const larguras = useMemo(() => {
    const amostra = resultado.linhas.slice(0, 200)

    return resultado.colunas.map((coluna, indice) => {
      let maior = coluna.nome.length

      for (const linha of amostra) {
        const valor = linha[indice]
        const tamanho = valor === null ? 4 : String(valor).length
        if (tamanho > maior) maior = tamanho
      }

      // O cabeçalho carrega o nome e a etiqueta de tipo, então precisa de folga extra.
      const larguraCabecalho = coluna.nome.length * 7.2 + coluna.tipo.length * 6 + 44
      const larguraConteudo = maior * 7.2 + 26

      return Math.min(
        LARGURA_MAXIMA,
        Math.max(LARGURA_MINIMA, Math.round(Math.max(larguraCabecalho, larguraConteudo)))
      )
    })
  }, [resultado])

  const virtual = useVirtualizer({
    count: resultado.linhas.length,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA,
    overscan: 12
  })

  const larguraTotal = larguras.reduce((soma, largura) => soma + largura, 0)
  const grade = {
    display: 'grid',
    gridTemplateColumns: larguras.map((largura) => `${largura}px`).join(' '),
    width: larguraTotal
  } as const

  const linhasTexto = (n: number): string =>
    n === 1 ? t('grade.rowOne') : t('grade.rowMany', { n: n.toLocaleString() })

  if (resultado.colunas.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-suave">
        <p className="text-sm">{t('grade.noRows')}</p>
        {resultado.linhasAfetadas !== null && (
          <p className="text-xs">
            {resultado.linhasAfetadas === 1
              ? t('grade.affectedOne')
              : t('grade.affectedMany', { n: resultado.linhasAfetadas.toLocaleString() })}
            {' · '}
            {formatarTempo(resultado.tempoMs)}
          </p>
        )}
        {resultado.aviso && <p className="text-xs text-alerta">{resultado.aviso}</p>}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div ref={rolagem} className="min-h-0 flex-1 overflow-auto">
        <div style={{ minWidth: larguraTotal }}>
          <div
            style={grade}
            className="sticky top-0 z-10 border-b border-borda bg-painel2 text-[11px] font-semibold uppercase tracking-wide text-suave"
          >
            {resultado.colunas.map((coluna) => (
              <div
                key={coluna.nome}
                className="flex min-w-0 items-center gap-1.5 overflow-hidden border-r border-borda/70 px-2 py-1.5"
                title={`${coluna.nome} · ${coluna.tipo}`}
              >
                <span className="whitespace-nowrap">{coluna.nome}</span>
                <span className="ml-auto shrink-0 rounded bg-fundo px-1 py-px font-mono text-[9px] font-normal normal-case tracking-normal text-suave/80">
                  {coluna.tipo}
                </span>
              </div>
            ))}
          </div>

          <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
            {virtual.getVirtualItems().map((item) => {
              const linha = resultado.linhas[item.index]

              return (
                <div
                  key={item.key}
                  style={{
                    ...grade,
                    position: 'absolute',
                    top: 0,
                    transform: `translateY(${item.start}px)`,
                    height: ALTURA_LINHA
                  }}
                  className={`border-b border-borda/40 font-mono text-xs hover:bg-painel2 ${
                    item.index % 2 === 1 ? 'bg-painel/40' : ''
                  }`}
                >
                  {linha.map((valor, indice) => (
                    <div
                      key={indice}
                      className={`truncate border-r border-borda/40 px-2 py-1 ${
                        typeof valor === 'number' ? 'text-right' : ''
                      }`}
                      title={valor === null ? 'NULL' : String(valor)}
                    >
                      {valor === null ? (
                        <span className="italic text-suave/60">NULL</span>
                      ) : (
                        String(valor)
                      )}
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t border-borda px-3 py-1 text-[11px] text-suave">
        <span>
          {linhasTexto(resultado.linhas.length)}
          {resultado.truncado ? '+' : ''}
        </span>
        <span>·</span>
        <span>
          {resultado.colunas.length === 1
            ? t('grade.colOne')
            : t('grade.colMany', { n: resultado.colunas.length })}
        </span>
        <span>·</span>
        <span>{formatarTempo(resultado.tempoMs)}</span>
        {resultado.aviso && <span className="ml-auto text-alerta">{resultado.aviso}</span>}
      </div>
    </div>
  )
}
