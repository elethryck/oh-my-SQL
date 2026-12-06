import { useEffect, useRef, useState, type JSX } from 'react'
import { Database, Download, Loader2, Play, Square, X } from 'lucide-react'
import type { EsquemaCompletacao, SessaoInfo } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import type { Aba } from '../tipos-ui'
import EditorSQL from './EditorSQL'
import GradeResultado from './GradeResultado'

interface Props {
  abas: Aba[]
  abaAtiva: string | null
  tema: Tema
  sessao: SessaoInfo | null
  bancos: string[]
  /** Esquema da base usada para autocomplete da aba ativa. */
  esquema: EsquemaCompletacao | null
  bancoPadrao: string | undefined
  aoSelecionar: (id: string) => void
  aoFechar: (id: string) => void
  aoNovaConsulta: () => void
  aoMudarSql: (id: string, texto: string) => void
  aoMudarBanco: (id: string, banco: string) => void
  aoExecutar: (id: string, sql?: string) => void
  aoCancelar: (id: string) => void
  aoExportar: (id: string) => void
}

const ALTURA_INICIAL = 300

export default function AreaTrabalho({
  abas,
  abaAtiva,
  tema,
  sessao,
  bancos,
  esquema,
  bancoPadrao,
  aoSelecionar,
  aoFechar,
  aoNovaConsulta,
  aoMudarSql,
  aoMudarBanco,
  aoExecutar,
  aoCancelar,
  aoExportar
}: Props): JSX.Element {
  const [alturaEditor, setAlturaEditor] = useState(ALTURA_INICIAL)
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

  const aba = abas.find((item) => item.id === abaAtiva) ?? null

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-fundo">
      <div className="flex h-9 shrink-0 items-stretch gap-px overflow-x-auto border-b border-borda bg-painel">
        {abas.map((item) => {
          const ativa = item.id === abaAtiva

          return (
            <div
              key={item.id}
              className={`group flex min-w-0 shrink-0 items-center gap-2 border-r border-borda px-3 text-xs transition ${
                ativa ? 'bg-fundo text-texto' : 'text-suave hover:bg-painel2'
              }`}
            >
              <button onClick={() => aoSelecionar(item.id)} className="flex min-w-0 items-center gap-1.5">
                {item.executando && <Loader2 size={11} className="animate-spin text-marca" />}
                <span className="max-w-[190px] truncate">{item.titulo}</span>
              </button>
              <button
                onClick={() => aoFechar(item.id)}
                className="rounded p-0.5 text-suave/60 opacity-0 transition hover:bg-painel2 hover:text-texto group-hover:opacity-100"
                title="Fechar aba"
              >
                <X size={11} />
              </button>
            </div>
          )
        })}

        <button
          onClick={aoNovaConsulta}
          className="flex shrink-0 items-center px-2.5 text-suave transition hover:bg-painel2 hover:text-texto"
          title="Nova consulta (Ctrl+T)"
        >
          +
        </button>
      </div>

      {!aba && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm text-suave">
            {sessao
              ? 'Abra uma nova consulta ou dê duplo clique em uma tabela na lateral.'
              : 'Conecte-se a um servidor para começar.'}
          </p>
          {sessao && (
            <div className="flex items-center gap-2 text-[11px] text-suave/70">
              <kbd className="rounded border border-borda bg-painel px-1.5 py-0.5 font-mono">Ctrl</kbd>
              <span>+</span>
              <kbd className="rounded border border-borda bg-painel px-1.5 py-0.5 font-mono">T</kbd>
              <span>nova consulta</span>
            </div>
          )}
        </div>
      )}

      {aba && (
        <>
          <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-2">
            <button
              onClick={() => aoExecutar(aba.id)}
              disabled={aba.executando || !sessao}
              className="flex items-center gap-1.5 rounded-md bg-marca px-2.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-50"
              title="Executar (Ctrl+Enter)"
            >
              {aba.executando ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
              Executar
            </button>

            {aba.executando && (
              <button
                onClick={() => aoCancelar(aba.id)}
                className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-xs text-suave transition hover:border-erro hover:text-erro"
                title="Cancelar consulta"
              >
                <Square size={11} /> Cancelar
              </button>
            )}

            <div className="ml-auto flex items-center gap-2">
              <label
                className="flex items-center gap-1.5 text-[11px] text-suave"
                title="Base usada para o autocomplete do editor"
              >
                <Database size={12} />
                <select
                  value={aba.banco ?? bancoPadrao ?? ''}
                  onChange={(evento) => aoMudarBanco(aba.id, evento.target.value)}
                  className="max-w-[170px] rounded border border-borda bg-fundo px-1.5 py-1 text-[11px] text-texto outline-none focus:border-marca"
                >
                  {!aba.banco && !bancoPadrao && <option value="">sem base</option>}
                  {bancos.map((banco) => (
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
                title="Exportar resultado como CSV"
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
            />
          </div>

          <div
            onMouseDown={(evento) => {
              inicio.current = { y: evento.clientY, altura: alturaEditor }
              document.body.style.cursor = 'row-resize'
            }}
            className="h-1 shrink-0 cursor-row-resize bg-borda/60 transition hover:bg-marca"
            title="Arraste para redimensionar"
          />

          <div className="min-h-0 flex-1 overflow-hidden">
            {aba.erro && (
              <div className="h-full overflow-auto bg-erro/5 p-4">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-erro">Erro</p>
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-erro/90">
                  {aba.erro}
                </pre>
              </div>
            )}

            {!aba.erro && aba.resultado && <GradeResultado resultado={aba.resultado} />}

            {!aba.erro && !aba.resultado && (
              <div className="flex h-full items-center justify-center text-xs text-suave/60">
                {aba.executando ? 'Executando…' : 'Execute a consulta para ver o resultado.'}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
