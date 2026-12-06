import { useEffect, useRef, useState, type JSX } from 'react'
import { Database, Download, List, Loader2, Play, Plus, Square, X } from 'lucide-react'
import type { EsquemaCompletacao } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import type { AbaConsulta, ConexaoAberta } from '../tipos-ui'
import { useI18n } from '../i18n'
import EditorSQL from './EditorSQL'
import GradeResultado from './GradeResultado'

interface Props {
  conexao: ConexaoAberta
  tema: Tema
  esquema: EsquemaCompletacao | null
  bancoPadrao?: string
  aoSelecionarAba: (abaId: string) => void
  aoFecharAba: (abaId: string) => void
  aoNovaConsulta: () => void
  aoMudarSql: (abaId: string, texto: string) => void
  aoMudarBanco: (abaId: string, banco: string) => void
  aoExecutar: (abaId: string, sql?: string) => void
  aoCancelar: (abaId: string) => void
  aoExportar: (abaId: string) => void
}

const ALTURA_INICIAL = 300

export default function PainelConexao({
  conexao,
  tema,
  esquema,
  bancoPadrao,
  aoSelecionarAba,
  aoFecharAba,
  aoNovaConsulta,
  aoMudarSql,
  aoMudarBanco,
  aoExecutar,
  aoCancelar,
  aoExportar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [alturaEditor, setAlturaEditor] = useState(ALTURA_INICIAL)
  const [contexto, setContexto] = useState({ selecao: '', declaracao: '' })
  const contextoRef = useRef(contexto)
  const abaRef = useRef<AbaConsulta | null>(null)
  const executarRef = useRef(aoExecutar)

  contextoRef.current = contexto
  executarRef.current = aoExecutar
  const inicio = useRef<{ y: number; altura: number } | null>(null)

  useEffect(() => {
    function mover(evento: MouseEvent): void {
      if (!inicio.current) return
      const delta = evento.clientY - inicio.current.y
      setAlturaEditor(Math.max(110, Math.min(window.innerHeight - 320, inicio.current.altura + delta)))
    }

    function soltar(): void {
      inicio.current = null
      document.body.style.cursor = ''
    }

    window.addEventListener('mousemove', mover)
    window.addEventListener('mouseup', soltar)
    return () => {
      window.removeEventListener('mousemove', mover)
      window.removeEventListener('mouseup', soltar)
    }
  }, [])

  const aba: AbaConsulta | null =
    conexao.abas.find((item) => item.id === conexao.abaAtiva) ?? conexao.abas[0] ?? null

  // Cada aba tem seu próprio editor; o contexto não atravessa abas.
  useEffect(() => {
    setContexto({ selecao: '', declaracao: '' })
  }, [aba?.id])

  /*
   * F9 fora do editor usa o último contexto conhecido (seleção ou instrução
   * sob o cursor). Dentro do editor o CodeMirror cuida do atalho e o evento
   * nem chega aqui, por causa do stopPropagation.
   */
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'F9') return

      const alvo = evento.target as HTMLElement | null
      if (alvo?.closest('.cm-editor')) return

      const atual = abaRef.current
      if (!atual) return

      evento.preventDefault()

      if (evento.shiftKey) {
        executarRef.current(atual.id, atual.sql)
        return
      }

      const atualContexto = contextoRef.current
      executarRef.current(
        atual.id,
        atualContexto.selecao || atualContexto.declaracao || atual.sql
      )
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])

  abaRef.current = aba

  const temSelecao = contexto.selecao.trim().length > 0
  const temDeclaracao = contexto.declaracao.trim().length > 0

  const rotuloExecutar = temSelecao
    ? t('query.runSelection')
    : temDeclaracao
      ? t('query.runStatement')
      : t('query.execute')

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-fundo">
      <div className="flex h-8 shrink-0 items-stretch gap-px overflow-x-auto border-b border-borda bg-painel2/40">
        {conexao.abas.map((item) => {
          const ativa = aba?.id === item.id

          return (
            <div
              key={item.id}
              className={`group flex min-w-0 shrink-0 items-center gap-1.5 border-r border-borda px-2.5 text-[11.5px] transition ${
                ativa
                  ? 'bg-fundo text-texto shadow-[inset_0_-2px_0_0_var(--marca)]'
                  : 'text-suave hover:bg-painel2'
              }`}
            >
              <button
                onClick={() => aoSelecionarAba(item.id)}
                className="flex min-w-0 items-center gap-1.5"
                title={item.titulo}
              >
                {item.executando && <Loader2 size={10} className="animate-spin text-marca" />}
                <span className="max-w-[180px] truncate">{item.titulo}</span>
              </button>

              <button
                onClick={() => aoFecharAba(item.id)}
                className="rounded p-0.5 text-suave/60 opacity-0 transition hover:bg-painel hover:text-texto group-hover:opacity-100"
                title={t('query.closeTab')}
              >
                <X size={10} />
              </button>
            </div>
          )
        })}

        <button
          onClick={aoNovaConsulta}
          className="flex shrink-0 items-center gap-1 px-2.5 text-suave transition hover:bg-painel2 hover:text-texto"
          title={t('query.newTab')}
        >
          <Plus size={12} />
        </button>
      </div>

      {!aba && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm text-suave">{t('query.none')}</p>
          <button
            onClick={aoNovaConsulta}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            <Plus size={13} /> {t('query.new')}
          </button>
        </div>
      )}

      {aba && (
        <>
          <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-2">
            <button
              onClick={() =>
                aoExecutar(aba.id, contexto.selecao || contexto.declaracao || undefined)
              }
              disabled={aba.executando}
              className="flex items-center gap-1.5 rounded-md bg-marca px-2.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-50"
              title={`${rotuloExecutar} (F9)`}
            >
              {aba.executando ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
              {rotuloExecutar}
            </button>

            <button
              onClick={() => aoExecutar(aba.id, aba.sql)}
              disabled={aba.executando || !aba.sql.trim()}
              className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
              title={`${t('query.runAll')} (Ctrl+Shift+F9)`}
            >
              <List size={12} /> {t('query.runAll')}
            </button>

            {aba.executando && (
              <button
                onClick={() => aoCancelar(aba.id)}
                className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-xs text-suave transition hover:border-erro hover:text-erro"
                title={t('query.cancel')}
              >
                <Square size={11} /> {t('query.cancel')}
              </button>
            )}

            <div className="ml-auto flex items-center gap-2">
              <label
                className="flex items-center gap-1.5 text-[11px] text-suave"
                title={t('query.autocomplete')}
              >
                <Database size={12} />
                <select
                  value={aba.banco ?? bancoPadrao ?? ''}
                  onChange={(evento) => aoMudarBanco(aba.id, evento.target.value)}
                  className="max-w-[170px] rounded border border-borda bg-fundo px-1.5 py-1 text-[11px] text-texto outline-none focus:border-marca"
                >
                  {!aba.banco && !bancoPadrao && (
                    <option value="">{t('query.noDatabase')}</option>
                  )}
                  {conexao.bancos.map((banco) => (
                    <option key={banco} value={banco}>
                      {banco}
                    </option>
                  ))}
                </select>
              </label>

              <button
                onClick={() => aoExportar(aba.id)}
                disabled={!aba.resultado || aba.resultado.linhas.length === 0}
                className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                title={t('query.export')}
              >
                <Download size={12} /> CSV
              </button>
            </div>
          </div>

          <div className="min-h-0 shrink-0" style={{ height: alturaEditor }}>
            <EditorSQL
              key={aba.id}
              valor={aba.sql}
              tema={tema}
              banco={aba.banco ?? bancoPadrao}
              esquema={esquema}
              aoMudar={(texto) => aoMudarSql(aba.id, texto)}
              aoExecutar={(sql) => aoExecutar(aba.id, sql)}
              aoMudarContexto={setContexto}
            />
          </div>

          <div
            onMouseDown={(evento) => {
              inicio.current = { y: evento.clientY, altura: alturaEditor }
              document.body.style.cursor = 'row-resize'
            }}
            className="h-1 shrink-0 cursor-row-resize bg-borda/60 transition hover:bg-marca"
            title={t('query.resize')}
          />

          <div className="min-h-0 flex-1 overflow-hidden">
            {aba.erro && (
              <div className="h-full overflow-auto bg-erro/5 p-4">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-erro">
                  {t('query.error')}
                </p>
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-erro/90">
                  {aba.erro}
                </pre>
              </div>
            )}

            {!aba.erro && aba.resultado && <GradeResultado resultado={aba.resultado} />}

            {!aba.erro && !aba.resultado && (
              <div className="flex h-full items-center justify-center text-xs text-suave/60">
                {aba.executando ? t('query.running') : t('query.noneHint')}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
