import { useMemo, useState, type JSX } from 'react'
import { Check, Copy, Maximize2, Minimize2 } from 'lucide-react'
import type { ResultadoConsulta, ValorCelula } from '@shared/tipos'
import { ehDefinicao } from '@shared/sql'
import { useI18n } from '../i18n'
import AlternarModoResultado from './AlternarModoResultado'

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
        aoAlternarExpandir?.()
      }}
      className="flex h-7 shrink-0 items-center gap-2 border-t border-borda bg-painel2 px-3 text-[10px] text-suave/70"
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
      <div className="flex h-full flex-col" data-resultado-texto="true">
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
        </div>
        {rodape}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col" data-resultado-texto="true">
      <div className="min-h-0 flex-1 overflow-auto bg-fundo">
        <pre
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
    </div>
  )
}
