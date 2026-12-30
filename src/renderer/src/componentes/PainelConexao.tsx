import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import {
  AlertTriangle,
  FileInput,
  FolderOpen,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  Save,
  Square,
  Star,
  Unlink,
  X
} from 'lucide-react'
import type {
  EsquemaCompletacao,
  Favorito,
  FormatoExportacao,
  PedidoEdicao,
  ResultadoEdicao,
  RotinaCompletacao,
  ValorCelula
} from '@shared/tipos'
import type {
  ContextoEditor,
  ExecucaoResultado,
  OrigemExecucao
} from '../tipos-ui'
import { detectarTabelasConsulta, paginavel } from '@shared/sql'
import type { Tema } from '@shared/temas'
import type {
  AbaConsulta,
  ConexaoAberta,
  HistoricoOperacao
} from '../tipos-ui'
import { desembrulhar, formatarTempo, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import EditorSQL, { type EditorSQLHandle } from './EditorSQL'
import GradeResultado from './GradeResultado'
import ProgressoLote from './ProgressoLote'
import ResultadoTexto from './ResultadoTexto'
import HistoricoOperacoes from './HistoricoOperacoes'

interface Props {
  conexao: ConexaoAberta
  tema: Tema
  esquema: EsquemaCompletacao | null
  bancoPadrao?: string
  favoritos: Favorito[]
  aoSelecionarAba: (abaId: string) => void
  /** Reordena arrastando uma aba de consulta sobre outra. */
  aoMoverAba: (origemId: string, destinoId: string) => void
  aoFecharAba: (abaId: string) => void
  aoNovaConsulta: () => void
  aoAbrirArquivo: () => void
  aoSalvarArquivo: (abaId: string) => void
  aoAvisar: (tipo: 'erro' | 'info', texto: string) => void
  aoMudarSql: (abaId: string, texto: string) => void
  aoMudarBanco: (abaId: string, banco: string) => void
  aoExecutar: (
    abaId: string,
    sql: string,
    intervalo: OrigemExecucao,
    edicao?: boolean
  ) => void
  aoCancelar: (abaId: string) => void
  aoReexecutarResultado: (abaId: string) => void
  aoEditarRotina: (banco: string, nome: string) => void
  /** Handle do editor exposto ao App (duplo clique na árvore insere nele). */
  editorRef?: { current: EditorSQLHandle | null }
  /** Duplo clique em célula de grade somente leitura: insere no editor. */
  aoInserirNoEditor?: (texto: string) => void
  /** EXPLAIN visual da seleção/instrução do editor (não roda o resultado na grade). */
  aoExplain: (abaId: string, sql: string) => void
  historico: HistoricoOperacao[]
  aoLimparHistorico: () => void
  aoAbrirSqlHistorico: (sql: string, banco?: string) => void
  limiteResultados: number
  aoMudarLimite: (limite: number) => Promise<void>
  /** Alterna a exibição do resultado entre grade e texto. */
  aoMudarModoResultado: (abaId: string, modo: 'grade' | 'texto') => void
  /** Liga/desliga a paginação e navega entre páginas. */
  aoMudarPaginacao: (abaId: string, ativa: boolean) => void
  aoMudarPagina: (abaId: string, pagina: number) => void
  contexto: ContextoEditor
  aoMudarContexto: (contexto: ContextoEditor) => void
  aoAjustarZoom: (delta: number) => void
  aoReconectar: () => void
  aoFavoritar: () => void
  aoRenomearAba: (abaId: string, titulo: string) => void
  aoExportar: (
    formato: FormatoExportacao,
    colunas: string[],
    linhas: ValorCelula[][],
    nome: string
  ) => void
  aoAplicarEdicao: (
    abaId: string,
    pedido: Omit<PedidoEdicao, 'perfilId'>
  ) => Promise<ResultadoEdicao>
  linhasBreakpoint?: number[]
  aoAlternarBreakpoint?: (linha: number) => void
  mostrarBreakpoints?: boolean
  linhaDebug?: number | null
}

const ALTURA_INICIAL = 300
const botaoCancelar =
  'flex items-center gap-1.5 rounded-md border border-erro/50 px-2.5 py-1 text-[11px] text-erro transition hover:bg-erro/10'

const botaoRodape =
  'flex h-7 shrink-0 items-center justify-center rounded px-2 text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-default disabled:opacity-30'

/** Compara o SQL do editor com o do favorito sem depender do fim de linha. */
function mesmoSql(a: string, b: string): boolean {
  // Caminho quente (a cada tecla, para todas as abas): sem `\r`, a igualdade
  // normal já decide — nada de copiar os dois textos com `replace`.
  if (a === b) return true
  if (!a.includes('\r') && !b.includes('\r')) return false
  return a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')
}

export default function PainelConexao({
  conexao,
  tema,
  esquema,
  bancoPadrao,
  favoritos,
  aoSelecionarAba,
  aoMoverAba,
  aoFecharAba,
  aoNovaConsulta,
  aoAbrirArquivo,
  aoSalvarArquivo,
  aoAvisar,
  aoMudarSql,
  aoMudarBanco,
  aoExecutar,
  aoCancelar,
  aoReexecutarResultado,
  aoEditarRotina,
  editorRef: editorRefExterno,
  aoInserirNoEditor,
  aoExplain,
  historico,
  aoLimparHistorico,
  aoAbrirSqlHistorico,
  limiteResultados,
  aoMudarLimite,
  aoMudarModoResultado,
  aoMudarPaginacao,
  aoMudarPagina,
  contexto,
  aoMudarContexto,
  aoAjustarZoom,
  aoReconectar,
  aoFavoritar,
  aoRenomearAba,
  aoExportar,
  aoAplicarEdicao,
  linhasBreakpoint,
  aoAlternarBreakpoint,
  mostrarBreakpoints,
  linhaDebug
}: Props): JSX.Element {
  const { t } = useI18n()
  const editorRefInterno = useRef<EditorSQLHandle>(null)
  const editorRef = editorRefExterno ?? editorRefInterno
  const [alturaEditor, setAlturaEditor] = useState(ALTURA_INICIAL)
  const [editorExpandido, setEditorExpandido] = useState(false)
  const [resultadoExpandido, setResultadoExpandido] = useState(false)
  const [renomeando, setRenomeando] = useState<string | null>(null)
  const [tituloEdicao, setTituloEdicao] = useState('')
  const [abaArrastando, setAbaArrastando] = useState<string | null>(null)
  const [abaSobre, setAbaSobre] = useState<string | null>(null)
  const inicio = useRef<{ y: number; altura: number } | null>(null)

  async function inserirArquivo(): Promise<void> {
    try {
      const arquivo = await desembrulhar(window.ohMySql.arquivo.abrir())
      if (arquivo) editorRef.current?.inserir(arquivo.conteudo)
    } catch (falha) {
      aoAvisar('erro', mensagemDe(falha))
    }
  }

  useEffect(() => {
    // No máximo um setState por frame (ver BarraLateral): cada um
    // re-renderiza editor e grade.
    let quadro = 0
    let pendente: number | null = null

    function aplicarPendente(): void {
      quadro = 0
      if (pendente === null) return
      setAlturaEditor(pendente)
      pendente = null
    }

    function mover(evento: MouseEvent): void {
      if (!inicio.current) return
      const delta = evento.clientY - inicio.current.y
      pendente = Math.max(110, Math.min(window.innerHeight - 320, inicio.current.altura + delta))
      if (!quadro) quadro = window.requestAnimationFrame(aplicarPendente)
    }

    function soltar(): void {
      if (quadro) window.cancelAnimationFrame(quadro)
      aplicarPendente()
      inicio.current = null
      document.body.style.cursor = ''
    }

    window.addEventListener('mousemove', mover)
    window.addEventListener('mouseup', soltar)
    return () => {
      window.removeEventListener('mousemove', mover)
      window.removeEventListener('mouseup', soltar)
      if (quadro) window.cancelAnimationFrame(quadro)
    }
  }, [])

  const aba: AbaConsulta | null =
    conexao.abas.find((item) => item.id === conexao.abaAtiva) ?? conexao.abas[0] ?? null
  // Leitura atual para callbacks estáveis da grade (não podem depender de
  // `aba.sql`, que muda a cada tecla e invalidaria o memo da grade).
  const abaAtualRef = useRef(aba)
  abaAtualRef.current = aba

  const [rotinas, setRotinas] = useState<RotinaCompletacao[] | undefined>(undefined)
  const [parametrosRotinas, setParametrosRotinas] = useState<
    Record<string, string[]> | undefined
  >(undefined)

  // Procedures/functions do banco efetivo para completar CALL/chamadas no
  // editor. Os complementos já têm cache no processo principal (60 s), o
  // mesmo TTL do esquema de tabelas. Depende da sessão: no arranque/restauração
  // do workspace o painel monta antes de a conexão terminar de abrir e a
  // primeira leitura falha; quando a sessão chega, as rotinas são buscadas de
  // novo (sem isso, no Windows/remoto o autocomplete ficava sem as funções).
  const bancoEfetivoRotinas = aba?.banco ?? bancoPadrao
  const sessaoConexao = conexao.sessao
  useEffect(() => {
    if (!bancoEfetivoRotinas || !sessaoConexao) {
      setRotinas(undefined)
      setParametrosRotinas(undefined)
      return
    }
    let ativo = true
    void window.ohMySql.schema
      .complementos(conexao.id, bancoEfetivoRotinas)
      .then((resposta) => {
        if (!ativo || !resposta.ok) return
        setRotinas(
          resposta.dados
            .filter(
              (objeto) =>
                objeto.tipo === 'procedimento' || objeto.tipo === 'funcao'
            )
            .map((objeto) => ({
              nome: objeto.nome,
              tipo: objeto.tipo as 'procedimento' | 'funcao'
            }))
        )
      })
      .catch(() => undefined)
    void window.ohMySql.schema
      .parametrosRotinas(conexao.id, bancoEfetivoRotinas)
      .then((resposta) => {
        if (!ativo || !resposta.ok) return
        setParametrosRotinas(resposta.dados)
      })
      .catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [conexao.id, bancoEfetivoRotinas, sessaoConexao])
  const [resultadoAtivo, setResultadoAtivo] = useState(0)
  const abaResultadoAnterior = useRef<string | null>(null)

  const resultados = useMemo(
    () =>
      aba?.resultado?.resultados?.length
        ? aba.resultado.resultados
        : aba?.resultado
          ? [aba.resultado]
          : [],
    [aba?.resultado]
  )
  const multiplos = resultados.length > 1
  const indiceResultado = Math.min(
    resultadoAtivo,
    Math.max(0, resultados.length - 1)
  )
  const resultadoVisivel = resultados[indiceResultado] ?? aba?.resultado
  const modoResultado: 'grade' | 'texto' = aba?.modoResultado ?? 'grade'
  const origemVisivel: ExecucaoResultado | undefined =
    aba?.resultadosOrigem?.length === resultados.length
      ? aba.resultadosOrigem[indiceResultado]
      : undefined
  // Memoizado: o literal a cada render era uma prop nova para a grade,
  // impedindo o `memo` dela de bloquear re-renders por tecla no editor.
  const origemExecucao: ExecucaoResultado = useMemo(
    () =>
      origemVisivel ?? {
        sql: aba?.sqlResultado ?? '',
        linha: aba?.sqlLinha,
        inicio: aba?.sqlInicio,
        fim: aba?.sqlFim
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [origemVisivel, aba?.id, aba?.sqlResultado, aba?.sqlLinha, aba?.sqlInicio, aba?.sqlFim]
  )
  const podeLocalizar =
    origemExecucao.inicio !== undefined && origemExecucao.fim !== undefined

  useEffect(() => {
    if (abaResultadoAnterior.current !== (aba?.id ?? null)) {
      abaResultadoAnterior.current = aba?.id ?? null
      setResultadoAtivo(0)
      return
    }
    setResultadoAtivo((atual) =>
      Math.min(atual, Math.max(0, resultados.length - 1))
    )
  }, [aba?.id, resultados.length])

  // Estado da estrela da aba ativa: ligada quando o script veio de um
  // favorito e âmbar quando o texto atual difere do SQL salvo no favorito.
  const favorito = aba?.favoritoId
    ? favoritos.find((item) => item.id === aba.favoritoId)
    : undefined
  const favoritoModificado = Boolean(aba && favorito && !mesmoSql(aba.sql, favorito.sql))
  const rotuloEstrela = favorito
    ? favoritoModificado
      ? t('favorites.modified')
      : t('favorites.linked', { name: favorito.titulo })
    : t('favorites.save')

  // O seletor de edição só oferece as tabelas citadas no SQL que gerou o
  // resultado. O editor pode estar com outro texto enquanto a grade mostra a
  // consulta antiga, por isso usamos o SQL e o banco guardados na execução.
  const tabelasConsulta = useMemo(() => {
    if (!aba?.resultado || !aba.sqlResultado) return []

    const bancoBase = aba.bancoResultado ?? aba.banco ?? bancoPadrao ?? null

    return detectarTabelasConsulta(aba.sqlResultado, bancoBase).flatMap((tabela) => {
      const banco = tabela.banco ?? bancoBase
      return banco ? [{ banco, tabela: tabela.tabela }] : []
    })
  }, [aba?.resultado, aba?.sqlResultado, aba?.banco, aba?.bancoResultado, bancoPadrao])

  const localizarSql = useCallback((): void => {
    const abaAtual = abaAtualRef.current
    if (
      !abaAtual ||
      origemExecucao.inicio === undefined ||
      origemExecucao.fim === undefined
    ) {
      return
    }

    const trecho = abaAtual.sql.slice(origemExecucao.inicio, origemExecucao.fim)

    // Só localiza se o intervalo ainda corresponde à instrução executada.
    if (trecho.trim() !== origemExecucao.sql.trim()) return

    editorRef.current?.selecionar(origemExecucao.inicio, origemExecucao.fim)
  }, [origemExecucao])

  // Wrappers estáveis para a grade: só mudam quando a aba/título muda, não a
  // cada tecla — pré-requisito para o `memo` da GradeResultado.
  const abaIdAtual = aba?.id
  const abaTituloAtual = aba?.titulo
  const aoReexecutarGrade = useCallback((): void => {
    if (abaIdAtual) aoReexecutarResultado(abaIdAtual)
  }, [abaIdAtual, aoReexecutarResultado])
  const aoExportarGrade = useCallback(
    (formato: FormatoExportacao, colunas: string[], linhas: ValorCelula[][]): void => {
      if (abaIdAtual && abaTituloAtual) aoExportar(formato, colunas, linhas, abaTituloAtual)
    },
    [abaIdAtual, abaTituloAtual, aoExportar]
  )
  const aoAplicarEdicaoGrade = useCallback(
    (pedido: Omit<PedidoEdicao, 'perfilId'>) => {
      if (!abaIdAtual) throw new Error('aba ausente')
      return aoAplicarEdicao(abaIdAtual, pedido)
    },
    [abaIdAtual, aoAplicarEdicao]
  )
  const aoCancelarGrade = useCallback((): void => {
    if (abaIdAtual) aoCancelar(abaIdAtual)
  }, [abaIdAtual, aoCancelar])

  function confirmarRenomeio(): void {
    if (!renomeando) return

    const titulo = tituloEdicao.trim()
    if (titulo) aoRenomearAba(renomeando, titulo)
    setRenomeando(null)
  }

  function alternarEditorExpandido(): void {
    setResultadoExpandido(false)
    setEditorExpandido((valor) => !valor)
    window.requestAnimationFrame(() => editorRef.current?.focar())
  }

  function alternarResultadoExpandido(): void {
    setEditorExpandido(false)
    setResultadoExpandido((valor) => !valor)
  }

  return (
    <section
      data-editor-expandido={editorExpandido}
      className={
        editorExpandido
          ? 'fixed inset-0 z-40 flex min-h-0 min-w-0 flex-col bg-fundo'
          : 'flex min-h-0 min-w-0 flex-1 flex-col bg-fundo'
      }
    >
      <div
        className="flex h-8 shrink-0 items-stretch gap-px overflow-x-auto border-b border-borda bg-painel2/40"
        onDoubleClick={(evento) => {
          if (evento.target === evento.currentTarget) aoNovaConsulta()
        }}
      >
        {conexao.abas.map((item) => {
          const ativa = aba?.id === item.id
          const modificada =
            item.tipo === 'consulta' &&
            !mesmoSql(item.sql, item.sqlSalvo ?? item.sql)

          return (
            <div
              key={item.id}
              data-aba={item.id}
              data-ativa={ativa ? 'true' : 'false'}
              draggable={renomeando !== item.id}
              onDragStart={(evento) => {
                evento.dataTransfer.effectAllowed = 'move'
                evento.dataTransfer.setData('text/plain', item.id)
                setAbaArrastando(item.id)
              }}
              onDragOver={(evento) => {
                if (!abaArrastando || abaArrastando === item.id) return
                evento.preventDefault()
                evento.dataTransfer.dropEffect = 'move'
                setAbaSobre(item.id)
              }}
              onDragLeave={() =>
                setAbaSobre((atual) => (atual === item.id ? null : atual))
              }
              onDrop={(evento) => {
                evento.preventDefault()
                const origemId =
                  evento.dataTransfer.getData('text/plain') || abaArrastando
                if (origemId && origemId !== item.id) aoMoverAba(origemId, item.id)
                setAbaArrastando(null)
                setAbaSobre(null)
              }}
              onDragEnd={() => {
                setAbaArrastando(null)
                setAbaSobre(null)
              }}
              // Área clicável = aba inteira (o hover acende o div todo),
              // exceto fechar e o input de renomear; duplo clique no padding
              // renomeia como o duplo clique no texto.
              onClick={(evento) => {
                if (renomeando === item.id) return
                if ((evento.target as HTMLElement).closest('button, input')) return
                aoSelecionarAba(item.id)
              }}
              onDoubleClick={(evento) => {
                if (renomeando === item.id) return
                if ((evento.target as HTMLElement).closest('button, input')) return
                setRenomeando(item.id)
                setTituloEdicao(item.titulo)
              }}
              className={`group flex min-w-0 shrink-0 items-center gap-1.5 border-r border-borda px-2.5 text-[11.5px] transition ${
                ativa
                  ? 'bg-fundo text-texto shadow-[inset_0_-2px_0_0_var(--marca)]'
                  : 'text-suave hover:bg-painel2'
              } ${
                abaSobre === item.id
                  ? 'shadow-[inset_2px_0_0_0_var(--marca)]'
                  : ''
              } ${abaArrastando === item.id ? 'opacity-60' : ''}`}
            >
              {renomeando === item.id ? (
                <input
                  autoFocus
                  value={tituloEdicao}
                  onChange={(evento) => setTituloEdicao(evento.target.value)}
                  onBlur={confirmarRenomeio}
                  onKeyDown={(evento) => {
                    if (evento.key === 'Enter') {
                      evento.preventDefault()
                      confirmarRenomeio()
                    }
                    if (evento.key === 'Escape') {
                      evento.preventDefault()
                      setRenomeando(null)
                    }
                  }}
                  className="w-[130px] rounded border border-marca bg-fundo px-1 py-0.5 text-[11.5px] outline-none"
                />
              ) : (
                <button
                  onClick={() => aoSelecionarAba(item.id)}
                  onDoubleClick={() => {
                    setRenomeando(item.id)
                    setTituloEdicao(item.titulo)
                  }}
                  className="flex min-w-0 items-center gap-1.5"
                  data-tip={`${item.titulo}${modificada ? ` · ${t('tab.unsavedMark')}` : ''} — ${t('tab.rename')}`}
                >
                  {item.executando && <Loader2 size={10} className="animate-spin text-marca" />}
                  <span className="max-w-[180px] truncate">{item.titulo}</span>
                  {modificada && (
                    <span className="shrink-0 text-alerta" aria-label={t('tab.unsavedMark')}>
                      *
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={() => aoFecharAba(item.id)}
                className="rounded p-0.5 text-suave/60 opacity-0 transition hover:bg-painel hover:text-texto group-hover:opacity-100"
                data-tip={t('query.closeTab')}
                aria-label={t('query.closeTab')}
              >
                <X size={10} />
              </button>
            </div>
          )
        })}

        <button
          onClick={aoNovaConsulta}
          className="flex shrink-0 items-center gap-1 px-2.5 text-suave transition hover:bg-painel2 hover:text-texto"
          data-tip={t('query.newTab')}
          aria-label={t('query.newTab')}
        >
          <Plus size={12} />
        </button>

      </div>

      {conexao.estado !== 'conectada' && (
        <div
          className={`flex shrink-0 items-center gap-2 border-b px-3 py-2 text-[11px] ${
            conexao.estado === 'conectando'
              ? 'border-borda bg-painel text-suave'
              : 'border-erro/40 bg-erro/10 text-erro'
          }`}
        >
          {conexao.estado === 'conectando' ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Unlink size={12} />
          )}

          <span className="min-w-0 truncate">
            {conexao.estado === 'conectando'
              ? t('conn.connecting')
              : `${t('conn.closed')}${conexao.erro ? ` — ${conexao.erro}` : ''}`}
          </span>

          {conexao.estado === 'fechada' && (
            <button
              onClick={aoReconectar}
              className="ml-auto shrink-0 rounded border border-erro/40 px-2 py-0.5 transition hover:bg-erro/15"
            >
              {t('conn.reconnect')}
            </button>
          )}
        </div>
      )}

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

      {aba && aba.tipo === 'historico' && (
        <HistoricoOperacoes
          historico={historico}
          aoLimpar={aoLimparHistorico}
          aoAbrirSql={(item) => aoAbrirSqlHistorico(item.sql, item.banco)}
        />
      )}

      {conexao.perfil.producao && aba && aba.tipo !== 'historico' && (
        <div className="flex h-6 shrink-0 items-center gap-1.5 border-b border-erro/30 bg-erro/10 px-3 text-[10.5px] font-medium text-erro">
          <AlertTriangle size={11} className="shrink-0" />
          <span className="truncate">
            <strong>{conexao.perfil.nome}</strong> — {t('conn.productionWarning')}
          </span>
        </div>
      )}

      {aba && aba.tipo !== 'historico' && (
        <>
          <div
            className={`${resultadoExpandido ? 'hidden ' : ''}${
              editorExpandido ? 'min-h-0 flex-1' : 'min-h-0 shrink-0'
            }`}
            style={editorExpandido ? undefined : { height: alturaEditor }}
          >
            <EditorSQL
              key={aba.id}
              ref={editorRef}
              chavePosicao={aba.id}
              valor={aba.sql}
              tema={tema}
              banco={aba.banco ?? bancoPadrao}
              esquema={esquema}
              rotinas={rotinas}
              parametrosRotinas={parametrosRotinas}
              aoMudar={(texto) => aoMudarSql(aba.id, texto)}
              aoExecutar={(sql, intervalo, edicao) =>
                aoExecutar(aba.id, sql, intervalo, edicao)
              }
              aoMudarContexto={aoMudarContexto}
              aoAjustarZoom={aoAjustarZoom}
              aoSalvar={() => aoSalvarArquivo(aba.id)}
              aoExplain={(sql) => aoExplain(aba.id, sql)}
              aoEditarRotina={(nome, bancoRotina) => {
                const bancoAlvo = bancoRotina ?? aba.banco ?? bancoPadrao
                if (bancoAlvo) aoEditarRotina(bancoAlvo, nome)
              }}
              linhasBreakpoint={linhasBreakpoint}
              aoAlternarBreakpoint={aoAlternarBreakpoint}
              mostrarBreakpoints={mostrarBreakpoints}
              linhaDebug={linhaDebug}
              expandido={editorExpandido}
              aoAlternarExpandir={alternarEditorExpandido}
            />
          </div>

          <div
            data-rodape-editor="true"
            className={`${resultadoExpandido ? 'hidden ' : ''}flex h-8 shrink-0 items-center gap-0.5 border-t border-borda bg-painel px-1.5`}
            onDoubleClick={(evento) => {
              if (resultadoExpandido) return
              const alvo = evento.target as HTMLElement
              if (
                alvo.closest(
                  'button, input, select, textarea, a, [role="button"]'
                )
              ) {
                return
              }
              evento.preventDefault()
              alternarEditorExpandido()
            }}
          >
            <button
              onClick={aoFavoritar}
              disabled={!aba.sql.trim()}
              className={`${botaoRodape} relative ${
                favorito
                  ? favoritoModificado
                    ? 'text-alerta'
                    : 'text-marca'
                  : 'hover:text-marca'
              }`}
              data-tip={rotuloEstrela}
              aria-label={rotuloEstrela}
              aria-pressed={Boolean(favorito)}
              data-estrela={
                favorito ? (favoritoModificado ? 'modificado' : 'salvo') : 'vazia'
              }
            >
              <Star size={12} fill={favorito ? 'currentColor' : 'none'} />
              {favoritoModificado && (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-alerta" />
              )}
            </button>

            <button
              onClick={aoAbrirArquivo}
              disabled={!conexao.sessao}
              className={botaoRodape}
              data-tip={t('file.open')}
              aria-label={t('file.open')}
            >
              <FolderOpen size={12} />
            </button>

            <button
              onClick={() => aoSalvarArquivo(aba.id)}
              className={botaoRodape}
              data-tip={t('file.save')}
              aria-label={t('file.save')}
            >
              <Save size={12} />
            </button>

            <button
              onClick={() => void inserirArquivo()}
              className={botaoRodape}
              data-tip={t('file.insert')}
              aria-label={t('file.insert')}
            >
              <FileInput size={12} />
            </button>

            <button
              onClick={alternarEditorExpandido}
              className={`${botaoRodape} ml-auto`}
              data-tip={t(editorExpandido ? 'query.restoreEditor' : 'query.expandEditor')}
              aria-label={t(editorExpandido ? 'query.restoreEditor' : 'query.expandEditor')}
              aria-pressed={editorExpandido}
            >
              {editorExpandido ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            </button>
          </div>

          {!editorExpandido && !resultadoExpandido && (
            <div
              onMouseDown={(evento) => {
                inicio.current = { y: evento.clientY, altura: alturaEditor }
                document.body.style.cursor = 'row-resize'
              }}
              className="h-1 shrink-0 cursor-row-resize bg-borda/60 transition hover:bg-marca"
              data-tip={t('query.resize')}
              aria-label={t('query.resize')}
            />
          )}

          {(!editorExpandido || resultadoExpandido) && (
            <div
              data-resultado-expandido={resultadoExpandido}
              className={
                resultadoExpandido
                  ? 'fixed inset-0 z-40 flex min-h-0 flex-col bg-fundo'
                  : 'flex min-h-0 flex-1 flex-col overflow-hidden'
              }
            >
            {multiplos && !aba.erro && (
              <div
                className="flex h-8 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-2"
                data-resultados={resultados.length}
              >
                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-suave/60">
                  {t('query.resultSets', { n: resultados.length })}
                </span>
                <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
                  {resultados.map((item, indice) => {
                    const ativo = indice === indiceResultado
                    return (
                      <button
                        key={indice}
                        type="button"
                        data-resultado-aba={indice + 1}
                        aria-pressed={ativo}
                        onClick={() => setResultadoAtivo(indice)}
                        data-tip={t('query.resultSetHint', { n: indice + 1 })}
                        className={`flex h-6 shrink-0 items-center gap-1 rounded border px-2 text-[11px] transition ${
                          ativo
                            ? 'border-marca/40 bg-marca/10 text-texto'
                            : 'border-transparent text-suave hover:bg-painel2 hover:text-texto'
                        }`}
                      >
                        {t('query.resultSet', { n: indice + 1 })}
                        <span className="rounded bg-painel2 px-1 font-mono text-[9px] text-suave/70">
                          {item.linhas.length}
                          {item.truncado ? '+' : ''}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {aba.executando && aba.progressoLote && (
              <ProgressoLote progresso={aba.progressoLote} />
            )}
            {aba.errosExecucao && aba.errosExecucao.length > 0 && (
              <div className="shrink-0 border-b border-erro/30 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                <p className="font-semibold">
                  {t('query.batchSummary', {
                    ok:
                      (aba.resultado?.comandos ?? 0) -
                      aba.errosExecucao.length -
                      (aba.resultado?.restantes ?? 0),
                    total: aba.resultado?.comandos ?? 0,
                    falhas: aba.errosExecucao.length
                  })}
                  {(aba.resultado?.tempoMs ?? 0) > 0 && (
                    <span
                      data-lote-tempo-final
                      className="ml-1.5 font-normal text-erro/80"
                    >
                      ·{' '}
                      {t('query.batchTotalTime', {
                        tempo: formatarTempo(aba.resultado?.tempoMs ?? 0)
                      })}
                    </span>
                  )}
                </p>
                {!!aba.resultado?.restantes && (
                  <p className="mt-0.5">
                    {t('query.batchRemaining', { n: aba.resultado.restantes })}
                  </p>
                )}
                <ul
                  data-lote-erros-lista
                  className="mt-1 max-h-[min(40vh,18rem)] select-text space-y-0.5 overflow-y-auto pr-1 font-mono"
                >
                  {aba.errosExecucao.map((falha, indice) => (
                    <li
                      key={indice}
                      className="line-clamp-2 break-words"
                      title={`${falha.declaracao} — ${falha.mensagem}`}
                    >
                      {falha.linha !== undefined ? `L${falha.linha} — ` : ''}
                      {falha.declaracao} — {falha.mensagem}
                    </li>
                  ))}
                </ul>
              </div>
            )}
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

            {!aba.erro && resultadoVisivel && modoResultado === 'texto' && (
              <div className="h-full overflow-hidden">
                <ResultadoTexto
                  resultado={resultadoVisivel}
                  sql={origemExecucao.sql ?? aba.sqlResultado}
                  modo={modoResultado}
                  aoMudarModo={(modo) => aoMudarModoResultado(aba.id, modo)}
                  expandido={resultadoExpandido}
                  aoAlternarExpandir={alternarResultadoExpandido}
                />
              </div>
            )}

            {!aba.erro && resultadoVisivel && modoResultado !== 'texto' && (
              <GradeResultado
                key={`${aba.id}:${indiceResultado}`}
                resultado={resultadoVisivel}
                perfilId={conexao.id}
                tabelasConsulta={multiplos ? [] : tabelasConsulta}
                bancoPadrao={bancoPadrao}
                edicaoAutomatica={multiplos ? false : aba.edicaoAutomatica}
                execucao={origemExecucao}
                aoLocalizarSql={podeLocalizar ? localizarSql : undefined}
                aoReexecutar={aoReexecutarGrade}
                aoExportar={aoExportarGrade}
                aoInserirNoEditor={aoInserirNoEditor}
                aoAplicarEdicao={aoAplicarEdicaoGrade}
                limite={limiteResultados}
                aoMudarLimite={aoMudarLimite}
                executando={Boolean(aba.executando)}
                aoCancelar={aoCancelarGrade}
                motivoSomenteLeitura={
                  multiplos ? t('edition.multiReadOnly') : undefined
                }
                modo={modoResultado}
                aoMudarModo={(modo) => aoMudarModoResultado(aba.id, modo)}
                paginacao={aba.paginacao}
                paginavel={
                  !multiplos &&
                  Boolean(aba.sqlResultado) &&
                  paginavel(aba.sqlResultado ?? '')
                }
                aoMudarPaginacao={(ativa) => aoMudarPaginacao(aba.id, ativa)}
                aoMudarPagina={(pagina) => aoMudarPagina(aba.id, pagina)}
                expandido={resultadoExpandido}
                aoAlternarExpandir={alternarResultadoExpandido}
              />
            )}

            {!aba.erro && !aba.resultado && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-xs text-suave/60">
                {aba.executando ? (
                  <>
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin text-marca" />
                      {t('query.running')}
                    </span>
                    <button onClick={() => aoCancelar(aba.id)} className={botaoCancelar}>
                      <Square size={9} /> {t('query.cancel')}
                    </button>
                  </>
                ) : (
                  t('query.noneHint')
                )}
              </div>
            )}
            </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
