import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Braces,
  Bug,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleHelp,
  Columns3,
  CircleSlash2,
  Copy,
  Download,
  Eye,
  EyeOff,
  History,
  Layers,
  List,
  Loader2,
  Monitor,
  MousePointer2,
  Pause,
  Pencil,
  Play,
  Redo2,
  RefreshCw,
  Rows3,
  RotateCcw,
  Rewind,
  ScanSearch,
  Square,
  Target,
  X
} from 'lucide-react'
import {
  Fragment,
  type ReactNode,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type RefObject
} from 'react'
import type {
  AcaoDebug,
  BreakpointDebug,
  EstadoBinlog,
  EstadoDebug,
  FrameDebug,
  EventoTrace,
  ResultadoDebug
} from '@shared/tipos'
import {
  ddlPareceInstrumentada,
  funcaoComoProcedimento,
  gerarNomeTemporario,
  instrumentarProcedure,
  PARAMETRO_RETORNO_FUNCAO,
  type ParametroProcedure,
  type PontoInstrumentacao,
  type ProcedureInstrumentada,
  type TipoRotina,
  type TriggerConvertida
} from '@shared/instrumentador-procedure'
import { usePollDebug } from '../usePollDebug'
import { lerDmlTrigger, valorDefaultColuna } from '@shared/trigger-insert'
import {
  resultadoParaCsv,
  resultadoParaJson,
  resultadoParaTsv
} from '@shared/resultado-debug'
import type { Tema } from '@shared/temas'
import {
  acaoAtalhoDebug,
  atalhosDebug,
  type ModoAtalhosDebug
} from '@shared/atalhos-debug'
import { padroesCaixaPreta } from '@shared/blackbox'
import { lerVariaveis } from '@shared/variaveis'
import { dividirExpressoes } from '@shared/sql'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import { confirmar } from './ProvedorMensagem'
import DialogoConflitoRestauracao from './DialogoConflitoRestauracao'
import DialogoCompararResultados from './DialogoCompararResultados'
import DialogoAjuda from './DialogoAjuda'
import DialogoInspecionarValor from './DialogoInspecionarValor'
import EditorSQL from './EditorSQL'

interface Props {
  perfilId: string
  banco: string
  rotina: string
  tipo?: TipoRotina
  tema: Tema
  /** DDL da cópia temporária (modo editor); ausente no modo árvore. */
  ddlOriginal?: string
  /** Código original exibido no painel (sem o DROP do editor). */
  fonteExibicao?: string
  temporaria?: boolean
  rotuloOriginal?: string
  capturarExcecoes?: boolean
  breakpointsIniciais?: BreakpointDebug[]
  aoMudarBreakpoints?: (breakpoints: BreakpointDebug[]) => void
  aoFechar: () => void
}

function formatarValor(valor: string | null): string {
  if (valor === null) return 'NULL'
  if (valor.length > 160) return `${valor.slice(0, 157)}…`
  return valor
}

function finalizado(status: string | undefined): boolean {
  return status === 'done' || status === 'error' || status === 'cancelled'
}

/**
 * Copia pela ponte (processo principal) quando disponível: a janela de debug
 * costuma estar em segundo plano (Monitor/outra janela) e
 * `navigator.clipboard` exige foco na janela.
 */
async function copiarTexto(texto: string): Promise<void> {
  const ponte = window.ohMySql?.areaTransferencia?.escreverTexto
  if (ponte) {
    await ponte(texto)
    return
  }
  await navigator.clipboard.writeText(texto)
}

type AbaDock = 'locais' | 'breaks' | 'watch' | 'pilha' | 'trace' | 'cobertura'

interface EntradaConsoleDebug {
  id: number
  expressao: string
  resultado: string | null
  erro: string | null
}

const LIMITE_CONSOLE_DEBUG = 100
type LayoutDebug = 'abas' | 'colunas'

const CHAVE_LAYOUT_DEBUG = 'oh-my-sql:debug-layout'
const CHAVE_LARGURA_TIMELINE = 'oh-my-sql:debug-timeline-width'
const CHAVE_TIMELINE_RECOLHIDA = 'oh-my-sql:debug-timeline-collapsed'
const LARGURA_TIMELINE_PADRAO = 360
const LARGURA_TIMELINE_MINIMA = 260
const LARGURA_TIMELINE_MAXIMA = 720

function larguraMaximaTimeline(): number {
  return Math.max(
    LARGURA_TIMELINE_MINIMA,
    Math.min(
      LARGURA_TIMELINE_MAXIMA,
      Math.round((window.innerWidth || 1600) - 780)
    )
  )
}

function carregarLarguraTimeline(): number {
  try {
    const salvo = Number(window.localStorage.getItem(CHAVE_LARGURA_TIMELINE))
    if (Number.isFinite(salvo) && salvo > 0) {
      return Math.min(
        Math.max(salvo, LARGURA_TIMELINE_MINIMA),
        larguraMaximaTimeline()
      )
    }
  } catch {
    // localStorage pode estar indisponível.
  }
  return Math.min(LARGURA_TIMELINE_PADRAO, larguraMaximaTimeline())
}

function carregarTimelineRecolhida(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_TIMELINE_RECOLHIDA) === '1'
  } catch {
    return false
  }
}

function carregarLayoutDebug(): LayoutDebug {
  try {
    const salvo = window.localStorage.getItem(CHAVE_LAYOUT_DEBUG)
    if (salvo === 'abas' || salvo === 'colunas') return salvo
  } catch {
    // localStorage pode estar indisponível.
  }
  return (window.innerWidth || 1200) >= 1400 ? 'colunas' : 'abas'
}

const SEPARADOR_BREAKPOINT = '\u0000'
const PREFIXO_WATCHES = 'ohmy-sql:debug-watches:'
function carregarWatches(modulo: string): string[] {
  try {
    const bruto = window.localStorage.getItem(`${PREFIXO_WATCHES}${modulo}`)
    if (!bruto) return []
    const dados = JSON.parse(bruto) as unknown
    return Array.isArray(dados)
      ? dados.filter((valor): valor is string => typeof valor === 'string')
      : []
  } catch {
    return []
  }
}

const PREFIXO_HISTORICO = 'ohmy-sql:debug-history:'
const LIMITE_HISTORICO_AVALIACAO = 20

const CHAVE_BLACKBOX = 'oh-my-sql:debug-blackbox'

function carregarBlackbox(): string {
  try {
    return localStorage.getItem(CHAVE_BLACKBOX) ?? ''
  } catch {
    return ''
  }
}

function salvarBlackbox(texto: string): void {
  try {
    localStorage.setItem(CHAVE_BLACKBOX, texto)
  } catch {
    // Sem localStorage a lista vale só para esta execução.
  }
}

function carregarHistorico(modulo: string): string[] {
  try {
    const bruto = window.localStorage.getItem(`${PREFIXO_HISTORICO}${modulo}`)
    if (!bruto) return []
    const dados = JSON.parse(bruto) as unknown
    return Array.isArray(dados)
      ? dados
          .filter((valor): valor is string => typeof valor === 'string')
          .slice(0, LIMITE_HISTORICO_AVALIACAO)
      : []
  } catch {
    return []
  }
}

function salvarHistorico(modulo: string, lista: string[]): void {
  try {
    window.localStorage.setItem(
      `${PREFIXO_HISTORICO}${modulo}`,
      JSON.stringify(lista)
    )
  } catch {
    // localStorage indisponível; o histórico vale só para esta sessão.
  }
}

function chaveBreakpoint(modulo: string, linha: number): string {
  return `${modulo}${SEPARADOR_BREAKPOINT}${linha}`
}


type TipoTokenSql =
  | 'texto'
  | 'palavraChave'
  | 'string'
  | 'numero'
  | 'comentario'
  | 'funcao'
  | 'tipo'
  | 'identificador'
  | 'operador'

interface TokenSql {
  texto: string
  tipo: TipoTokenSql
  palavra?: string
}

const PALAVRAS_CHAVE = new Set([
  'ADD', 'ALTER', 'AND', 'AS', 'ASC', 'BEFORE', 'BEGIN', 'BETWEEN', 'BOTH',
  'BY', 'CALL', 'CASE', 'CHANGE', 'CHARACTER', 'CHECK', 'COLLATE', 'COLUMN',
  'COMMENT', 'COMMIT', 'CONDITION', 'CONSTRAINT', 'CONTAINS', 'CONTINUE',
  'CREATE', 'CURSOR', 'DATA', 'DECLARE', 'DEFAULT', 'DEFINER', 'DELETE',
  'DESC', 'DETERMINISTIC', 'DIAGNOSTICS', 'DISTINCT', 'DO', 'DROP', 'EACH',
  'ELSE', 'ELSEIF', 'END', 'ESCAPED', 'EVENT', 'EXISTS', 'EXIT', 'FETCH',
  'FOR', 'FOREIGN', 'FROM', 'FULLTEXT', 'FUNCTION', 'GET', 'GROUP', 'HANDLER',
  'HAVING', 'IF', 'IN', 'INDEX', 'INNER', 'INOUT', 'INSERT', 'INTO',
  'INVOKER', 'IS', 'ITERATE', 'JOIN', 'KEY', 'LANGUAGE', 'LEAVE', 'LEFT',
  'LIKE', 'LIMIT', 'LOOP', 'MATCH', 'MODIFIES', 'NOT', 'ON', 'OPEN', 'OR',
  'ORDER', 'OUT', 'OUTER', 'PRIMARY', 'PROCEDURE', 'READS', 'REFERENCES',
  'REPEAT', 'REPLACE', 'RESIGNAL', 'RETURN', 'RETURNS', 'RIGHT', 'ROLLBACK',
  'SECURITY', 'SELECT', 'SET', 'SIGNAL', 'SPATIAL', 'SQL', 'SQLSTATE',
  'START', 'TABLE', 'THEN', 'TO', 'TRANSACTION', 'TRIGGER', 'UNDO', 'UNION',
  'UNIQUE', 'UNTIL', 'UPDATE', 'USING', 'VALUES', 'VIEW', 'WHEN', 'WHERE',
  'WHILE', 'WITH'
])

const TIPOS_SQL_DEBUG = new Set([
  'BIGINT', 'BINARY', 'BIT', 'BLOB', 'BOOL', 'BOOLEAN', 'CHAR', 'DATE',
  'DATETIME', 'DECIMAL', 'DOUBLE', 'ENUM', 'FLOAT', 'GEOMETRY', 'INT',
  'INTEGER', 'JSON', 'LONGBLOB', 'LONGTEXT', 'MEDIUMBLOB', 'MEDIUMINT',
  'MEDIUMTEXT', 'NUMERIC', 'REAL', 'SMALLINT', 'TEXT', 'TIME', 'TIMESTAMP',
  'TINYBLOB', 'TINYINT', 'TINYTEXT', 'VARBINARY', 'VARCHAR', 'YEAR'
])

function proximoNaoEspaco(texto: string, indice: number): string {
  let i = indice
  while (i < texto.length && /\s/.test(texto[i])) i++
  return texto[i] ?? ''
}

function tokenizarLinhaSql(
  linha: string,
  comentarioAberto: boolean
): { tokens: TokenSql[]; comentarioAberto: boolean } {
  const tokens: TokenSql[] = []
  let i = 0
  let aberto = comentarioAberto

  const adicionar = (
    texto: string,
    tipo: TipoTokenSql,
    palavra?: string
  ): void => {
    if (texto) tokens.push({ texto, tipo, palavra })
  }

  while (i < linha.length) {
    if (aberto) {
      const fim = linha.indexOf('*/', i)
      if (fim === -1) {
        adicionar(linha.slice(i), 'comentario')
        return { tokens, comentarioAberto: true }
      }
      adicionar(linha.slice(i, fim + 2), 'comentario')
      i = fim + 2
      aberto = false
      continue
    }

    const atual = linha[i]

    if (atual === '-' && linha[i + 1] === '-') {
      adicionar(linha.slice(i), 'comentario')
      break
    }
    if (atual === '#') {
      adicionar(linha.slice(i), 'comentario')
      break
    }
    if (atual === '/' && linha[i + 1] === '*') {
      const fim = linha.indexOf('*/', i + 2)
      if (fim === -1) {
        adicionar(linha.slice(i), 'comentario')
        return { tokens, comentarioAberto: true }
      }
      adicionar(linha.slice(i, fim + 2), 'comentario')
      i = fim + 2
      continue
    }

    if (atual === "'" || atual === '"') {
      const inicio = i
      const aspas = atual
      i++
      while (i < linha.length) {
        if (linha[i] === '\\') {
          i += 2
          continue
        }
        if (linha[i] === aspas) {
          if (linha[i + 1] === aspas) {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      adicionar(linha.slice(inicio, i), 'string')
      continue
    }

    if (atual === '`') {
      const inicio = i
      i++
      while (i < linha.length) {
        if (linha[i] === '`') {
          if (linha[i + 1] === '`') {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      const texto = linha.slice(inicio, i)
      adicionar(
        texto,
        'identificador',
        texto.slice(1, -1).replace(/``/g, '`')
      )
      continue
    }

    if (atual === '@') {
      const inicio = i
      i++
      while (i < linha.length && /[A-Za-z0-9_$.]/.test(linha[i])) i++
      adicionar(linha.slice(inicio, i), 'identificador')
      continue
    }

    if (/[0-9]/.test(atual)) {
      const inicio = i
      while (i < linha.length && /[0-9A-Fa-fxX.]/.test(linha[i])) i++
      adicionar(linha.slice(inicio, i), 'numero')
      continue
    }

    if (/[A-Za-z_$]/.test(atual)) {
      const inicio = i
      while (i < linha.length && /[A-Za-z0-9_$]/.test(linha[i])) i++
      const palavra = linha.slice(inicio, i)
      const maiuscula = palavra.toUpperCase()
      const seguinte = proximoNaoEspaco(linha, i)

      if (maiuscula === 'NULL' || maiuscula === 'TRUE' || maiuscula === 'FALSE') {
        adicionar(palavra, 'numero')
      } else if (PALAVRAS_CHAVE.has(maiuscula)) {
        adicionar(palavra, 'palavraChave')
      } else if (TIPOS_SQL_DEBUG.has(maiuscula)) {
        adicionar(palavra, 'tipo')
      } else if (seguinte === '(') {
        adicionar(palavra, 'funcao')
      } else {
        adicionar(palavra, 'identificador', palavra)
      }
      continue
    }

    if (/\s/.test(atual)) {
      const inicio = i
      while (i < linha.length && /\s/.test(linha[i])) i++
      adicionar(linha.slice(inicio, i), 'texto')
      continue
    }

    const inicio = i
    while (i < linha.length) {
      const caractere = linha[i]
      if (/[A-Za-z0-9_$@'"`#\s]/.test(caractere)) break
      if (caractere === '-' && linha[i + 1] === '-') break
      if (caractere === '/' && linha[i + 1] === '*') break
      i++
    }
    if (i === inicio) i++
    adicionar(linha.slice(inicio, i), 'operador')
  }

  return { tokens, comentarioAberto: aberto }
}

function estiloToken(tipo: TipoTokenSql, tema: Tema): CSSProperties {
  switch (tipo) {
    case 'palavraChave':
      return { color: tema.editor.palavraChave }
    case 'string':
      return { color: tema.editor.textoString }
    case 'numero':
      return { color: tema.editor.numero }
    case 'comentario':
      return { color: tema.editor.comentario, fontStyle: 'italic' }
    case 'funcao':
      return { color: tema.editor.funcao }
    case 'tipo':
      return { color: tema.editor.tipo }
    case 'operador':
      return { color: tema.editor.operador }
    case 'identificador':
      return { color: tema.editor.variavel }
    default:
      return {}
  }
}

const LinhaCodigo = memo(function LinhaCodigo({
  tokens,
  tema,
  variaveis
}: {
  tokens: TokenSql[]
  tema: Tema
  variaveis: Record<string, string | null> | null
}): JSX.Element {
  return (
    <>
      {tokens.map((token, indice) => {
        const palavra = token.palavra
        const temValor =
          token.tipo === 'identificador' &&
          palavra !== undefined &&
          variaveis !== null &&
          Object.prototype.hasOwnProperty.call(variaveis, palavra)

        if (temValor) {
          const valor = variaveis?.[palavra] ?? null
          return (
            <span
              key={indice}
              data-tipo="variavel"
              data-variavel={palavra}
              className="cursor-help"
              style={{
                color: tema.editor.variavel,
                borderBottom: `1px dotted ${tema.editor.variavel}80`
              }}
              title={`${palavra} = ${formatarValor(valor)}`}
            >
              {token.texto}
            </span>
          )
        }

        return (
          <span
            key={indice}
            data-tipo={token.tipo}
            style={estiloToken(token.tipo, tema)}
          >
            {token.texto}
          </span>
        )
      })}
    </>
  )
})

function corEvento(evento: string): string {
  switch (evento) {
    case 'before':
      return 'bg-marca/15 text-marca'
    case 'after':
      return 'bg-suave/10 text-suave'
    case 'call':
      return 'bg-alerta/15 text-alerta'
    case 'error':
    case 'exception':
      return 'bg-erro/15 text-erro'
    default:
      return 'bg-ok/15 text-ok'
  }
}

function formatarTempoCobertura(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  if (ms < 1000) return '<1s'
  return `${Math.round(ms / 1000)}s`
}

function textoCobertura(
  texto: string,
  rotulos: Record<string, string>
): string {
  let saida = texto
  for (const [nome, rotulo] of Object.entries(rotulos)) {
    saida = saida.split(nome).join(rotulo)
  }
  return saida
}

function traduzirParametrosMock(
  expressao: string,
  rotulos: Record<string, string>
): string {
  let saida = expressao
  for (const [nome, rotulo] of Object.entries(rotulos)) {
    const ponto = rotulo.indexOf('.')
    if (ponto <= 0) continue
    const origem = rotulo.slice(0, ponto)
    const coluna = rotulo.slice(ponto + 1)
    const escapada = coluna.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const regex = new RegExp(`\\b${origem}\\.${escapada}\\b`, 'gi')
    saida = saida.replace(regex, nome)
  }
  return saida
}

export default function DialogoDebug({
  perfilId,
  banco,
  rotina,
  tipo = 'procedimento',
  tema,
  ddlOriginal,
  fonteExibicao,
  temporaria,
  rotuloOriginal,
  capturarExcecoes,
  breakpointsIniciais,
  aoMudarBreakpoints,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const moduloRaiz = `${banco}.${rotina}`
  const rotuloModulo = (modulo: string): string =>
    temporaria && modulo === moduloRaiz ? rotuloOriginal ?? modulo : modulo

  const [definicao, setDefinicao] = useState('')
  const [instrumentada, setInstrumentada] = useState<ProcedureInstrumentada | null>(
    null
  )
  const [preparando, setPreparando] = useState(true)
  const [iniciando, setIniciando] = useState(false)
  const [sessaoId, setSessaoId] = useState<string | null>(null)
  const [editandoCodigo, setEditandoCodigo] = useState(false)
  const [textoEdicao, setTextoEdicao] = useState('')
  const [estado, setEstado] = useState<EstadoDebug | null>(null)
  const [binlog, setBinlog] = useState<EstadoBinlog | null>(null)
  const [frameSelecionado, setFrameSelecionado] = useState<string | null>(null)
  const [eventos, setEventos] = useState<EventoTrace[]>([])
  const [eventoHistorico, setEventoHistorico] = useState<EventoTrace | null>(
    null
  )
  const [coberturaEventos, setCoberturaEventos] = useState<
    Map<string, { hits: number; tempoMs: number; inicio: number | null }>
  >(new Map())
  const [pontos, setPontos] = useState<PontoInstrumentacao[]>([])
  const [fontes, setFontes] = useState<Record<string, string>>({})
  const [moduloVisivel, setModuloVisivel] = useState(moduloRaiz)
  const moduloOriginal = temporaria
    ? `${banco}.${rotuloOriginal ?? rotina}`
    : moduloRaiz
  const [breakpoints, setBreakpoints] = useState<Map<string, BreakpointDebug>>(
    () => {
      const mapa = new Map<string, BreakpointDebug>()
      for (const ponto of breakpointsIniciais ?? []) {
        const modulo =
          ponto.modulo === moduloOriginal || ponto.modulo === moduloRaiz
            ? moduloRaiz
            : ponto.modulo
        mapa.set(chaveBreakpoint(modulo, ponto.linha), { ...ponto, modulo })
      }
      return mapa
    }
  )
  const [breakpointSelecionado, setBreakpointSelecionado] = useState<
    string | null
  >(null)
  const [condicaoBreakpoint, setCondicaoBreakpoint] = useState('')
  const [hitBreakpoint, setHitBreakpoint] = useState('')
  const [logBreakpoint, setLogBreakpoint] = useState('')
  const [ativoBreakpoint, setAtivoBreakpoint] = useState(true)
  const [temporarioBreakpoint, setTemporarioBreakpoint] = useState(false)
  const [valores, setValores] = useState<Record<string, string>>({})
  const [pararEmExcecao, setPararEmExcecao] = useState(false)
  const [comoProcedimento, setComoProcedimento] = useState(false)
  const [rotulosParametros, setRotulosParametros] = useState<
    Record<string, string>
  >({})
  const [triggerConvertida, setTriggerConvertida] =
    useState<TriggerConvertida | null>(null)
  const [dmlDados, setDmlDados] = useState('')
  const [mensagemDml, setMensagemDml] = useState<{
    tipo: 'ok' | 'erro' | 'alerta'
    texto: string
  } | null>(null)
  const [modoAtalhos, setModoAtalhos] = useState<ModoAtalhosDebug>('classico')
  const [mostrarInline, setMostrarInline] = useState(() => {
    try {
      return localStorage.getItem('oh-my-sql:debug-inline-values') !== '0'
    } catch {
      return true
    }
  })
  const [testeSql, setTesteSql] = useState('')
  const [linhaCursor, setLinhaCursor] = useState<{
    modulo: string
    linha: number
  } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [parando, setParando] = useState(false)
  const [reiniciando, setReiniciando] = useState(false)
  const [breakpointsMudos, setBreakpointsMudos] = useState(false)
  const [restaurandoManual, setRestaurandoManual] = useState(false)
  const [mensagemRestauracao, setMensagemRestauracao] = useState<string | null>(
    null
  )
  const [conflitoAberto, setConflitoAberto] = useState(false)
  const [conflitoResolvido, setConflitoResolvido] = useState(false)
  const [ajudaAberta, setAjudaAberta] = useState(false)
  const [valorInspecionado, setValorInspecionado] = useState<{
    titulo: string
    contexto?: string
    valor: string
  } | null>(null)
  const [mensagemPilha, setMensagemPilha] = useState<{
    texto: string
    erro: boolean
  } | null>(null)
  const conflitoMostradoRef = useRef<string | null>(null)

  useEffect(() => {
    const erro = estado?.erroRestauracao
    if (!erro) {
      setConflitoResolvido(false)
      conflitoMostradoRef.current = null
      return
    }

    if (conflitoMostradoRef.current === erro) return
    conflitoMostradoRef.current = erro
    setConflitoResolvido(false)
    setConflitoAberto(true)
  }, [estado?.erroRestauracao])

  const [filtroEventos, setFiltroEventos] = useState('')
  const [mensagemTrace, setMensagemTrace] = useState<string | null>(null)
  const [exportandoTrace, setExportandoTrace] = useState(false)
  const [manterAlteracoes, setManterAlteracoes] = useState(false)
  const [leituraNaoConfirmada, setLeituraNaoConfirmada] = useState(false)
  const leituraNaoConfirmadaRef = useRef(false)
  leituraNaoConfirmadaRef.current = leituraNaoConfirmada

  useEffect(() => {
    if (!estado || !['done', 'error', 'cancelled'].includes(estado.status)) return
    if (!leituraNaoConfirmada) return

    setLeituraNaoConfirmada(false)
    void window.ohMySql.debug
      .leituraNaoConfirmada(perfilId, false)
      .catch(() => undefined)
  }, [estado?.status, leituraNaoConfirmada, perfilId])

  useEffect(() => {
    return () => {
      if (!leituraNaoConfirmadaRef.current) return
      void window.ohMySql.debug
        .leituraNaoConfirmada(perfilId, false)
        .catch(() => undefined)
    }
  }, [perfilId])
  const [painelPrincipal, setPainelPrincipal] = useState<'codigo' | 'saida'>(
    'codigo'
  )
  const [mudados, setMudados] = useState<Set<string>>(new Set())
  const [watches, setWatches] = useState<string[]>(() =>
    carregarWatches(moduloRaiz)
  )
  const [novoWatch, setNovoWatch] = useState('')
  const [blackboxTexto, setBlackboxTexto] = useState(carregarBlackbox)
  const blackboxTimer = useRef<number | null>(null)
  const [expressao, setExpressao] = useState('')
  const [avaliando, setAvaliando] = useState(false)
  const [consoleDebug, setConsoleDebug] = useState<EntradaConsoleDebug[]>([])
  const proximaEntradaConsole = useRef(0)
  const listaConsoleRef = useRef<HTMLDivElement>(null)
  const [historicoAvaliacao, setHistoricoAvaliacao] = useState<string[]>(() =>
    carregarHistorico(moduloRaiz)
  )
  const [indiceHistorico, setIndiceHistorico] = useState(-1)
  const [variavelEditando, setVariavelEditando] = useState<string | null>(null)
  const [valorVariavel, setValorVariavel] = useState('')
  const [editandoVariavel, setEditandoVariavel] = useState(false)
  const [erroVariavel, setErroVariavel] = useState<string | null>(null)
  const [dadosAtivos, setDadosAtivos] = useState<Set<string>>(new Set())
  const [erroDado, setErroDado] = useState<string | null>(null)
  const [valoresWatches, setValoresWatches] = useState<
    Record<
      string,
      { valor: string | null; erro: string | null; avaliando: boolean }
    >
  >({})
  const [abaDock, setAbaDock] = useState<AbaDock>('locais')
  const [layoutDebug, setLayoutDebug] = useState<LayoutDebug>(carregarLayoutDebug)
  const [larguraTimeline, setLarguraTimeline] = useState(carregarLarguraTimeline)
  const [timelineRecolhida, setTimelineRecolhida] = useState(
    carregarTimelineRecolhida
  )
  const [redimensionandoTimeline, setRedimensionandoTimeline] = useState(false)
  const [coberturaRecolhida, setCoberturaRecolhida] = useState(false)

  const breakpointsRef = useRef(breakpoints)
  breakpointsRef.current = breakpoints

  const dialogoRef = useRef<HTMLDivElement | null>(null)
  const arrasteTimelineRef = useRef<{ x: number; largura: number } | null>(null)
  const ultimaAvaliacaoWatches = useRef('')
  const sessaoRef = useRef<string | null>(null)
  const enviarRef = useRef<(acao: AcaoDebug) => Promise<void>>(async () => undefined)
  const codigoRef = useRef<HTMLDivElement | null>(null)
  const eventosRef = useRef<HTMLDivElement | null>(null)
  const variaveisAnteriores = useRef<Record<string, string | null> | null>(null)

  useEffect(() => {
    sessaoRef.current = sessaoId
  }, [sessaoId])

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAVE_LAYOUT_DEBUG, layoutDebug)
    } catch {
      // localStorage pode estar indisponível.
    }
  }, [layoutDebug])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHAVE_LARGURA_TIMELINE,
        String(Math.round(larguraTimeline))
      )
    } catch {
      // localStorage pode estar indisponível.
    }
  }, [larguraTimeline])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHAVE_TIMELINE_RECOLHIDA,
        timelineRecolhida ? '1' : '0'
      )
    } catch {
      // localStorage pode estar indisponível.
    }
  }, [timelineRecolhida])

  useEffect(() => {
    const aoRedimensionar = (): void => {
      setLarguraTimeline((atual) => Math.min(atual, larguraMaximaTimeline()))
    }
    window.addEventListener('resize', aoRedimensionar)
    return () => window.removeEventListener('resize', aoRedimensionar)
  }, [])

  function iniciarArrasteTimeline(
    evento: React.PointerEvent<HTMLDivElement>
  ): void {
    if (evento.button !== 0) return
    evento.preventDefault()
    try {
      evento.currentTarget.setPointerCapture(evento.pointerId)
    } catch {
      // Ponteiro sintético/ambiente sem captura: o arraste continua.
    }
    arrasteTimelineRef.current = {
      x: evento.clientX,
      largura: larguraTimeline
    }
    setRedimensionandoTimeline(true)
  }

  function moverArrasteTimeline(
    evento: React.PointerEvent<HTMLDivElement>
  ): void {
    const arraste = arrasteTimelineRef.current
    if (!arraste) return
    const nova = Math.min(
      Math.max(
        arraste.largura + arraste.x - evento.clientX,
        LARGURA_TIMELINE_MINIMA
      ),
      larguraMaximaTimeline()
    )
    setLarguraTimeline(nova)
  }

  function finalizarArrasteTimeline(
    evento: React.PointerEvent<HTMLDivElement>
  ): void {
    if (!arrasteTimelineRef.current) return
    arrasteTimelineRef.current = null
    setRedimensionandoTimeline(false)
    try {
      evento.currentTarget.releasePointerCapture(evento.pointerId)
    } catch {
      // O ponteiro pode já ter sido liberado.
    }
  }

  useEffect(() => {
    window.ohMySql.debug.janelaStatus({
      rotulo: rotuloModulo(estado?.moduloAtual ?? moduloVisivel),
      status: estado?.status ?? 'idle',
      conexaoId: perfilId,
      banco,
      rotina: rotuloOriginal ?? rotina,
      tipo,
      modulo: estado?.moduloAtual ?? moduloVisivel,
      linhaAtual: estado?.linhaAtual ?? null
    })
  }, [
    banco,
    estado?.linhaAtual,
    estado?.moduloAtual,
    estado?.status,
    moduloVisivel,
    perfilId,
    rotina,
    rotuloOriginal,
    temporaria,
    tipo
  ])

  useEffect(() => {
    return () => {
      window.ohMySql.debug.janelaStatus(null)
    }
  }, [])

  useEffect(() => {
    let ativo = true

    async function preparar(): Promise<void> {
      setPreparando(true)
      setErro(null)
      setInstrumentada(null)
      setPontos([])
      setTriggerConvertida(null)

      try {
        // Limpa sessões órfãs/restaura rotinas antes de ler a definição: uma
        // sessão anterior que caiu pode ter deixado a rotina instrumentada.
        await desembrulhar(window.ohMySql.debug.preparar(perfilId))
        const texto =
          ddlOriginal ??
          (await desembrulhar(
            window.ohMySql.schema.definicao(perfilId, banco, tipo, rotina)
          ))
        if (!ativo) return
        if (ddlPareceInstrumentada(texto)) {
          throw new Error(t('debug.alreadyInstrumented'))
        }
        const fonte = fonteExibicao ?? texto
        const converter =
          (tipo === 'funcao' || tipo === 'trigger') && comoProcedimento
        let ddlPreparo = texto
        let rotulos: Record<string, string> = {}
        if (tipo === 'funcao' && comoProcedimento) {
          ddlPreparo = funcaoComoProcedimento(
            texto,
            banco,
            gerarNomeTemporario(rotina)
          )
        } else if (tipo === 'trigger' && comoProcedimento) {
          const convertida = await desembrulhar(
            window.ohMySql.debug.converterTrigger(perfilId, banco, rotina)
          )
          if (!ativo) return
          setTriggerConvertida(convertida)
          ddlPreparo = convertida.ddl
          rotulos = Object.fromEntries(
            convertida.parametros.map((parametro) => [
              parametro.nome,
              `${parametro.origem}.${parametro.coluna}`
            ])
          )
        }
        setRotulosParametros(rotulos)
        setDefinicao(texto)
        setFontes({ [moduloRaiz]: fonte })
        const dados = instrumentarProcedure(banco, rotina, ddlPreparo, {
          capturarExcecoes: capturarExcecoes === true,
          tipo: converter ? 'procedimento' : tipo
        })
        setInstrumentada(dados)
        setPontos(dados.pontos)
        setLinhaCursor({
          modulo: moduloRaiz,
          linha: dados.pontos[0]?.linha ?? 1
        })
      } catch (falha) {
        if (ativo) setErro(mensagemDe(falha))
      } finally {
        if (ativo) setPreparando(false)
      }
    }

    void preparar()
    return () => {
      ativo = false
    }
  }, [
    banco,
    capturarExcecoes,
    comoProcedimento,
    ddlOriginal,
    fonteExibicao,
    perfilId,
    rotina,
    t,
    tipo
  ])

  useEffect(() => {
    setDmlDados('')
    setMensagemDml(null)
  }, [banco, rotina])

  const moduloAnterior = useRef(moduloRaiz)

  useEffect(() => {
    const modulo = estado?.moduloAtual
    if (!modulo || !fontes[modulo]) return
    if (modulo === moduloAnterior.current) return
    moduloAnterior.current = modulo
    setModuloVisivel(modulo)
    setLinhaCursor({ modulo, linha: estado?.linhaAtual ?? 1 })
  }, [estado?.linhaAtual, estado?.moduloAtual, fontes])

  const pollDebug = usePollDebug(sessaoId, {
    aoEventos: (novos) => {
      setEventos((lista) => [...lista, ...novos].slice(-600))
      setCoberturaEventos((atual) => {
        const proximo = new Map(atual)
        for (const evento of novos) {
          if (evento.instrucao === null || evento.instrucao === undefined) continue
          const chave = `${evento.modulo}:${evento.instrucao}`
          const anterior = proximo.get(chave)
          const item = anterior
            ? { ...anterior }
            : { hits: 0, tempoMs: 0, inicio: null }
          if (evento.evento === 'before') {
            item.hits += 1
            item.inicio = Date.parse(evento.em)
          } else if (evento.evento === 'after' && item.inicio !== null) {
            const fimMs = Date.parse(evento.em)
            if (Number.isFinite(fimMs) && Number.isFinite(item.inicio)) {
              item.tempoMs += Math.max(0, fimMs - item.inicio)
            }
            item.inicio = null
          }
          proximo.set(chave, item)
        }
        return proximo
      })
    },
    aoModulosNovos: (novos) => {
      setPontos((lista) => {
        const existentes = new Set(lista.map((ponto) => `${ponto.modulo}:${ponto.id}`))
        const adicionais = novos
          .flatMap((modulo) => modulo.pontos)
          .filter((ponto) => !existentes.has(`${ponto.modulo}:${ponto.id}`))
        return adicionais.length > 0 ? [...lista, ...adicionais] : lista
      })
      setFontes((mapa) => {
        const atualizado = { ...mapa }
        for (const modulo of novos) atualizado[modulo.modulo] = modulo.fonte
        return atualizado
      })
    },
    aoEstado: setEstado,
    aoFinalizado: (id) => {
      // Libera a sessão no processo principal e volta ao botão Start; o
      // estado final (watcher/OUT) continua visível até iniciar de novo.
      window.ohMySql.debug.janelaSessao(null)
      void window.ohMySql.debug.encerrar(id).catch(() => undefined)
      setSessaoId(null)
    },
    aoErro: setErro
  })

  useEffect(() => {
    dialogoRef.current?.focus()
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `${PREFIXO_WATCHES}${moduloRaiz}`,
        JSON.stringify(watches)
      )
    } catch {
      // localStorage pode estar indisponível; os watches continuam em memória.
    }
  }, [moduloRaiz, watches])

  useEffect(() => {
    if (!sessaoId || estado?.status !== 'paused') return
    const expressoes = watches.filter(
      (nome) => !/^[A-Za-z0-9_$]+$/.test(nome)
    )
    if (expressoes.length === 0) return

    const chave = `${estado.frameAtual}:${estado.linhaAtual}:${estado.moduloAtual}:${expressoes.join(
      '\u0001'
    )}`
    if (ultimaAvaliacaoWatches.current === chave) return
    ultimaAvaliacaoWatches.current = chave

    let ativo = true
    setValoresWatches((atuais) => {
      const novo = { ...atuais }
      for (const expressao of expressoes) {
        novo[expressao] = {
          valor: novo[expressao]?.valor ?? null,
          erro: null,
          avaliando: true
        }
      }
      return novo
    })

    void (async () => {
      for (const expressao of expressoes) {
        try {
          const dados = await desembrulhar(
            window.ohMySql.debug.avaliar(
              sessaoId,
              traduzirParametrosMock(expressao, rotulosParametros)
            )
          )
          if (!ativo) return
          setValoresWatches((atuais) => ({
            ...atuais,
            [expressao]: {
              valor:
                dados.status === 'done' ? dados.resultado : null,
              erro:
                dados.status === 'error'
                  ? dados.erro ?? t('debug.watchFailed')
                  : null,
              avaliando: false
            }
          }))
        } catch (falha) {
          if (!ativo) return
          setValoresWatches((atuais) => ({
            ...atuais,
            [expressao]: {
              valor: null,
              erro: mensagemDe(falha),
              avaliando: false
            }
          }))
        }
      }
    })()

    return () => {
      ativo = false
    }
  }, [
    sessaoId,
    estado?.status,
    estado?.frameAtual,
    estado?.linhaAtual,
    estado?.moduloAtual,
    watches,
    t
  ])

  useEffect(() => {
    setFrameSelecionado(estado?.frameAtual ?? null)
  }, [estado?.frameAtual])

  const frameAtualId = estado?.frameAtual ?? null
  const frameNoAtual =
    frameSelecionado === null || frameSelecionado === frameAtualId
  const variaveisFrameSelecionado = frameSelecionado
    ? estado?.variaveisPorFrame?.[frameSelecionado] ?? null
    : null
  const variaveisVisiveis = frameNoAtual
    ? estado?.variaveis ?? null
    : variaveisFrameSelecionado

  const variaveisHistoricas = useMemo(
    () =>
      eventoHistorico ? lerVariaveis(eventoHistorico.variaveis) : null,
    [eventoHistorico]
  )
  const historicoAtivo = eventoHistorico !== null
  const variaveisExibidas = historicoAtivo
    ? variaveisHistoricas
    : variaveisVisiveis

  useEffect(() => {
    const caixa = codigoRef.current
    if (caixa && estado?.linhaAtual && estado.moduloAtual === moduloVisivel) {
      const alvo = caixa.querySelector<HTMLElement>(
        `[data-linha="${estado.linhaAtual}"]`
      )
      alvo?.scrollIntoView({ block: 'nearest' })
    }
  }, [estado?.linhaAtual, estado?.moduloAtual, moduloVisivel])

  useEffect(() => {
    return () => {
      const atual = sessaoRef.current
      if (atual) {
        window.ohMySql.debug.janelaSessao(null)
        void window.ohMySql.debug.encerrar(atual).catch(() => undefined)
      }
    }
  }, [])

  const fonteVisivel = fontes[moduloVisivel] ?? definicao
  const temDinamico = pontos.some((ponto) =>
    /^(PREPARE|EXECUTE|DEALLOCATE)\b/i.test(ponto.texto)
  )
  const linhasCodigo = useMemo(
    () => fonteVisivel.split('\n'),
    [fonteVisivel]
  )

  const linhasTokenizadas = useMemo(() => {
    let comentarioAberto = false
    return linhasCodigo.map((linha) => {
      const resultado = tokenizarLinhaSql(linha, comentarioAberto)
      comentarioAberto = resultado.comentarioAberto
      return resultado.tokens
    })
  }, [linhasCodigo])

  const pontosPorLinha = useMemo(() => {
    const mapa = new Map<number, PontoInstrumentacao>()
    for (const ponto of pontos) {
      if (ponto.modulo !== moduloVisivel) continue
      if (!mapa.has(ponto.linha)) mapa.set(ponto.linha, ponto)
    }
    return mapa
  }, [moduloVisivel, pontos])

  const pausado = estado?.status === 'paused'
  const atalhos = atalhosDebug(modoAtalhos)
  const temSaida = Boolean(
    estado && (estado.resultados.length > 0 || estado.avisos.length > 0)
  )
  const ativo = Boolean(sessaoId) && !finalizado(estado?.status)
  const encerrado = Boolean(estado) && finalizado(estado?.status)
  const converte =
    (tipo === 'funcao' || tipo === 'trigger') && comoProcedimento
  const precisaTeste = tipo === 'trigger' && !comoProcedimento
  const semPausa = !converte && (tipo === 'funcao' || tipo === 'trigger')
  const podePreencherDml =
    tipo === 'trigger' &&
    comoProcedimento &&
    Boolean(triggerConvertida) &&
    (triggerConvertida?.parametros.length ?? 0) > 0
  const placeholderDml =
    triggerConvertida?.evento === 'INSERT'
      ? "INSERT INTO tabela (coluna) VALUES ('valor');"
      : triggerConvertida?.evento === 'UPDATE'
        ? 'UPDATE tabela SET coluna = valor WHERE id = 1;'
        : 'DELETE FROM tabela WHERE id = 1;'
  const podeIniciar =
    !sessaoId &&
    Boolean(instrumentada) &&
    !preparando &&
    !iniciando &&
    (!precisaTeste || testeSql.trim().length > 0)
  const podeContinuar =
    Boolean(sessaoId) && pausado && !semPausa && !parando && !reiniciando
  const playAtivo = podeIniciar || podeContinuar

  const listaBreakpoints = useMemo(
    () =>
      [...breakpoints.values()]
        .filter((ponto) => ponto.modulo === moduloRaiz)
        .sort((a, b) => a.linha - b.linha),
    [breakpoints, moduloRaiz]
  )

  const eventosVisiveis = useMemo(() => {
    const termo = filtroEventos.trim().toLowerCase()
    if (!termo) return eventos
    return eventos.filter((evento) =>
      [evento.evento, evento.modulo, evento.mensagem ?? '', String(evento.linha ?? '')]
        .join(' ')
        .toLowerCase()
        .includes(termo)
    )
  }, [eventos, filtroEventos])

  const temposEventos = useMemo(() => {
    const tempos = new Map<number, string>()
    let anterior: number | null = null

    for (const evento of eventos) {
      const atual = Date.parse(evento.em.replace(' ', 'T'))
      if (!Number.isFinite(atual)) continue

      if (anterior !== null) {
        const delta = Math.max(0, atual - anterior)
        tempos.set(evento.id, delta < 1000 ? '<1s' : `+${Math.round(delta / 1000)}s`)
      }
      anterior = atual
    }

    return tempos
  }, [eventos])

  const cobertura = useMemo(() => {
    const modulos = new Map<
      string,
      Array<{ ponto: PontoInstrumentacao; hits: number; tempoMs: number }>
    >()
    for (const ponto of pontos) {
      const dados = coberturaEventos.get(`${ponto.modulo}:${ponto.id}`)
      const lista = modulos.get(ponto.modulo) ?? []
      lista.push({
        ponto,
        hits: dados?.hits ?? 0,
        tempoMs: dados?.tempoMs ?? 0
      })
      modulos.set(ponto.modulo, lista)
    }
    for (const lista of modulos.values()) {
      lista.sort(
        (a, b) => a.ponto.linha - b.ponto.linha || a.ponto.id - b.ponto.id
      )
    }
    return [...modulos.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [coberturaEventos, pontos])

  const totalPontos = pontos.length
  const pontosExecutados = cobertura.reduce(
    (total, [, lista]) =>
      total + lista.filter((item) => item.hits > 0).length,
    0
  )
  const pontosNaoExecutados = totalPontos - pontosExecutados

  function eventosExportaveis(): Array<EventoTrace & { delta: string | null }> {
    return eventos.map((evento) => ({
      ...evento,
      delta: temposEventos.get(evento.id) ?? null
    }))
  }

  async function copiarTrace(): Promise<void> {
    if (eventos.length === 0) return

    try {
      await copiarTexto(JSON.stringify(eventosExportaveis(), null, 2))
      setMensagemTrace(t('debug.traceCopied'))
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  async function exportarTrace(): Promise<void> {
    if (eventos.length === 0 || exportandoTrace) return

    setExportandoTrace(true)
    setMensagemTrace(null)

    try {
      const salvo = await desembrulhar(
        window.ohMySql.arquivo.salvar({
          conteudo: JSON.stringify(eventosExportaveis(), null, 2),
          nomeSugerido: `trace-${rotuloOriginal ?? rotina}.json`
        })
      )
      if (salvo) {
        setMensagemTrace(t('debug.traceExported', { name: salvo.nome }))
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExportandoTrace(false)
    }
  }

  const resumoBreakpoint = (ponto: BreakpointDebug): string => {
    const partes: string[] = []
    if (ponto.ativo === false) partes.push(t('debug.breakpointDisabled'))
    if (ponto.temporario) partes.push(t('debug.breakpointTemporaryShort'))
    if (ponto.condicao) partes.push(`if ${ponto.condicao}`)
    if (ponto.ignorarAte) partes.push(`hit ${ponto.ignorarAte}`)
    if (ponto.log) partes.push('log')
    return partes.join(' · ')
  }

  const pontoCursor = useMemo(() => {
    if (linhaCursor === null) return null
    const candidatos = pontos.filter(
      (ponto) => ponto.modulo === linhaCursor.modulo
    )
    return (
      candidatos.find((ponto) => ponto.linha >= linhaCursor.linha) ??
      candidatos[candidatos.length - 1] ??
      null
    )
  }, [linhaCursor, pontos])

  useEffect(() => {
    enviarRef.current = enviar
  })

  useEffect(() => {
    let ativo = true
    function ler(): void {
      void window.ohMySql.config
        .obter()
        .then((resposta) => {
          if (!ativo || !resposta.ok) return
          setModoAtalhos(
            resposta.dados.atalhosDebug === 'vs' ? 'vs' : 'classico'
          )
        })
        .catch(() => undefined)
    }
    ler()
    window.addEventListener('focus', ler)
    return () => {
      ativo = false
      window.removeEventListener('focus', ler)
    }
  }, [])

  useEffect(() => {
    if (!sessaoId || !pausado) return

    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.repeat) return

      // O painel é modal: durante a pausa os atalhos valem mesmo que o foco
      // ainda esteja no editor atrás dele. O preset vem das Configurações.
      const acao = acaoAtalhoDebug(evento, modoAtalhos)
      if (!acao) return

      evento.preventDefault()
      evento.stopImmediatePropagation()
      evento.stopPropagation()
      void enviarRef.current(acao)
    }

    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [modoAtalhos, pausado, pontoCursor, sessaoId])

  async function alternarLeitura(valor: boolean): Promise<void> {
    setLeituraNaoConfirmada(valor)
    try {
      await desembrulhar(
        window.ohMySql.debug.leituraNaoConfirmada(perfilId, valor)
      )
    } catch (falha) {
      setLeituraNaoConfirmada(!valor)
      setErro(mensagemDe(falha))
    }
  }

  async function iniciar(sobre?: {
    ddlEditado?: string
    valoresBase?: Record<string, string | null>
    valoresIniciais?: Record<string, string | null>
  }): Promise<string | null> {
    if (!instrumentada) return null

    setIniciando(true)
    setErro(null)
    setEstado(null)
    setFrameSelecionado(null)
    setEventos([])
    setCoberturaEventos(new Map())
    setMudados(new Set())
    setPainelPrincipal('codigo')
    setParando(false)
    setConsoleDebug([])
    proximaEntradaConsole.current = 0
    setEventoHistorico(null)
    setBinlog(null)
    variaveisAnteriores.current = null
    pollDebug.reiniciar()
    setConflitoAberto(false)
    setConflitoResolvido(false)
    conflitoMostradoRef.current = null
    let inicioConcluido: string | null = null

    try {
      const valoresIniciais: Record<string, string | null> = {}
      for (const parametro of instrumentada.parametros) {
        if (parametro.modo === 'OUT') continue
        const valor =
          sobre?.valoresBase?.[parametro.nome] ??
          valores[parametro.nome]?.trim()
        valoresIniciais[parametro.nome] =
          valor === undefined || valor === '' ? null : valor
      }

      const dados = await desembrulhar(
        window.ohMySql.debug.iniciar({
          perfilId,
          banco,
          rotina,
          ddlOriginal: sobre?.ddlEditado ?? definicao,
          ddlEditado: sobre?.ddlEditado,
          valoresIniciais: sobre?.valoresIniciais,
          temporaria: Boolean(temporaria),
          pararEmExcecao: pararEmExcecao && !breakpointsMudos,
          breakpoints: breakpointsMudos ? [] : [...breakpoints.values()],
          valores: valoresIniciais,
          rollback: !manterAlteracoes,
          capturarExcecoes: capturarExcecoes === true,
          tipo,
          comoProcedimento: converte,
          testeSql: precisaTeste ? testeSql.trim() : undefined,
          blackbox: padroesCaixaPreta(blackboxTexto)
        })
      )
      setPontos(dados.pontos)
      setFontes({
        ...dados.fontes,
        [moduloRaiz]: fonteExibicao ?? definicao
      })
      setModuloVisivel(moduloRaiz)
      setBinlog(dados.binlog ?? null)
      setSessaoId(dados.sessaoId)
      window.ohMySql.debug.janelaSessao(dados.sessaoId)
      inicioConcluido = dados.sessaoId
      const primeiro = dados.pontos.find(
        (ponto) => ponto.modulo === moduloRaiz
      )
      setLinhaCursor({ modulo: moduloRaiz, linha: primeiro?.linha ?? 1 })
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setIniciando(false)
    }
    return inicioConcluido
  }

  async function iniciarOuContinuar(): Promise<void> {
    if (!sessaoId) {
      await iniciar()
      return
    }
    if (pausado) await enviar('continue')
  }

  async function enviar(acao: AcaoDebug): Promise<void> {
    if (!sessaoId) return
    setEventoHistorico(null)

    try {
      await desembrulhar(
        window.ohMySql.debug.comando(
          sessaoId,
          acao,
          acao === 'run_cursor' ? (pontoCursor?.linha ?? undefined) : undefined,
          acao === 'run_cursor' ? (pontoCursor?.modulo ?? undefined) : undefined
        )
      )
      if (acao === 'stop') setParando(true)
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  function publicarBreakpoints(mapa: Map<string, BreakpointDebug>): void {
    aoMudarBreakpoints?.(
      [...mapa.values()]
        .filter((ponto) => ponto.modulo === moduloRaiz)
        .map((ponto) => ({ ...ponto, modulo: moduloOriginal }))
        .sort((a, b) => a.linha - b.linha)
    )
  }

  async function sincronizarBreakpoints(
    mapa: Map<string, BreakpointDebug>,
    mudo = breakpointsMudos
  ): Promise<void> {
    if (!sessaoId) return
    try {
      await desembrulhar(
        window.ohMySql.debug.breakpoints(
          sessaoId,
          mudo ? [] : [...mapa.values()]
        )
      )
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  function aplicarBreakpoints(mapa: Map<string, BreakpointDebug>): void {
    setBreakpoints(mapa)
    publicarBreakpoints(mapa)
    void sincronizarBreakpoints(mapa)
  }

  async function alternarBreakpoint(linha: number): Promise<void> {
    const chave = chaveBreakpoint(moduloVisivel, linha)
    const proximo = new Map(breakpoints)
    if (proximo.has(chave)) {
      proximo.delete(chave)
      if (breakpointSelecionado === chave) setBreakpointSelecionado(null)
    } else {
      proximo.set(chave, {
        modulo: moduloVisivel,
        linha,
        condicao: null,
        ignorarAte: null,
        log: null,
        ativo: true,
        temporario: false
      })
    }
    aplicarBreakpoints(proximo)
  }

  function selecionarBreakpoint(chave: string): void {
    const ponto = breakpoints.get(chave)
    if (!ponto) return
    setBreakpointSelecionado(chave)
    setAbaDock('breaks')
    setCondicaoBreakpoint(ponto.condicao ?? '')
    setHitBreakpoint(ponto.ignorarAte ? String(ponto.ignorarAte) : '')
    setLogBreakpoint(ponto.log ?? '')
    setAtivoBreakpoint(ponto.ativo !== false)
    setTemporarioBreakpoint(ponto.temporario === true)
  }

  function gravarBreakpointSelecionado(): void {
    if (!breakpointSelecionado) return
    const ponto = breakpoints.get(breakpointSelecionado)
    if (!ponto) return

    const ignorar = Number(hitBreakpoint)
    const proximo = new Map(breakpoints)
    proximo.set(breakpointSelecionado, {
      ...ponto,
      condicao: condicaoBreakpoint.trim() || null,
      ignorarAte:
        Number.isFinite(ignorar) && ignorar > 0 ? Math.trunc(ignorar) : null,
      log: logBreakpoint.trim() || null,
      ativo: ativoBreakpoint,
      temporario: temporarioBreakpoint
    })
    aplicarBreakpoints(proximo)
  }

  function removerBreakpointSelecionado(): void {
    if (!breakpointSelecionado) return
    const proximo = new Map(breakpoints)
    proximo.delete(breakpointSelecionado)
    setBreakpointSelecionado(null)
    aplicarBreakpoints(proximo)
  }

  function adicionarWatch(): void {
    const nome = novoWatch.trim()
    if (!nome) return
    setWatches((atuais) =>
      atuais.includes(nome) ? atuais : [...atuais, nome]
    )
    setNovoWatch('')
  }

  function alternarWatchVariavel(nome: string, rotulo?: string): void {
    const alvo = rotulo ?? nome
    setWatches((atuais) => {
      const existe =
        atuais.includes(nome) || (rotulo ? atuais.includes(rotulo) : false)
      if (existe) {
        return atuais.filter(
          (valor) => valor !== nome && valor !== rotulo
        )
      }
      return [...atuais, alvo]
    })
  }

  function removerWatch(nome: string): void {
    setWatches((atuais) => atuais.filter((valor) => valor !== nome))
  }

  function abrirEdicaoVariavel(nome: string): void {
    setVariavelEditando(nome)
    setValorVariavel('')
    setErroVariavel(null)
  }

  function cancelarEdicaoVariavel(): void {
    setVariavelEditando(null)
    setValorVariavel('')
    setErroVariavel(null)
  }

  async function aplicarEdicaoVariavel(): Promise<void> {
    if (!sessaoId || !variavelEditando || !valorVariavel.trim()) return
    setEditandoVariavel(true)
    setErroVariavel(null)
    try {
      const resultado = await desembrulhar(
        window.ohMySql.debug.editar(
          sessaoId,
          variavelEditando,
          valorVariavel.trim()
        )
      )
      if (resultado.status === 'done') {
        setVariavelEditando(null)
        setValorVariavel('')
      } else {
        setErroVariavel(
          resultado.erro ?? t('debug.editVariableFailed')
        )
      }
    } catch (falha) {
      setErroVariavel(mensagemDe(falha))
    } finally {
      setEditandoVariavel(false)
    }
  }

  async function alternarDado(nome: string): Promise<void> {
    if (!sessaoId) return
    const chave = `${moduloVisivel}:${nome}`
    const ativo = !dadosAtivos.has(chave)
    setErroDado(null)
    setDadosAtivos((atuais) => {
      const novo = new Set(atuais)
      if (ativo) novo.add(chave)
      else novo.delete(chave)
      return novo
    })
    try {
      await desembrulhar(
        window.ohMySql.debug.dado(sessaoId, moduloVisivel, nome, ativo)
      )
    } catch (falha) {
      setErroDado(mensagemDe(falha))
      setDadosAtivos((atuais) => {
        const novo = new Set(atuais)
        if (ativo) novo.delete(chave)
        else novo.add(chave)
        return novo
      })
    }
  }

  function registrarHistorico(texto: string): void {
    setHistoricoAvaliacao((lista) => {
      const novo = [
        texto,
        ...lista.filter((item) => item !== texto)
      ].slice(0, LIMITE_HISTORICO_AVALIACAO)
      salvarHistorico(moduloRaiz, novo)
      return novo
    })
    setIndiceHistorico(-1)
  }

  useEffect(() => {
    return () => {
      if (blackboxTimer.current !== null) {
        window.clearTimeout(blackboxTimer.current)
      }
    }
  }, [])

  function agendarBlackbox(texto: string): void {
    if (blackboxTimer.current !== null) {
      window.clearTimeout(blackboxTimer.current)
    }
    blackboxTimer.current = window.setTimeout(() => {
      blackboxTimer.current = null
      if (sessaoId) {
        void window.ohMySql.debug.blackbox(
          sessaoId,
          padroesCaixaPreta(texto)
        )
      }
    }, 300)
  }

  function alternarInline(): void {
    setMostrarInline((atual) => {
      const proximo = !atual
      try {
        localStorage.setItem(
          'oh-my-sql:debug-inline-values',
          proximo ? '1' : '0'
        )
      } catch {
        // localStorage indisponível: vale só nesta execução.
      }
      return proximo
    })
  }

  async function preencherComDml(): Promise<void> {
    if (!triggerConvertida) return

    const resultado = lerDmlTrigger(dmlDados)
    if (!resultado.ok) {
      setMensagemDml({ tipo: 'erro', texto: resultado.erro })
      return
    }

    const tipoEsperado = triggerConvertida.evento.toLowerCase()
    if (resultado.tipo !== tipoEsperado) {
      setMensagemDml({
        tipo: 'erro',
        texto: t('debug.dmlWrongType', { tipo: triggerConvertida.evento })
      })
      return
    }

    const esquemaTrigger = triggerConvertida.tabelaBanco ?? banco
    const esquemaDml = resultado.tabelaBanco ?? banco
    if (
      resultado.tabela.toLowerCase() !==
        triggerConvertida.tabela.toLowerCase() ||
      esquemaDml.toLowerCase() !== esquemaTrigger.toLowerCase()
    ) {
      const alvoNome = triggerConvertida.tabelaBanco
        ? `${triggerConvertida.tabelaBanco}.${triggerConvertida.tabela}`
        : triggerConvertida.tabela
      setMensagemDml({
        tipo: 'erro',
        texto: t('debug.dmlWrongTable', { tabela: alvoNome })
      })
      return
    }

    const novos = { ...valores }
    const preenchidos: string[] = []
    const defaults: string[] = []
    const naoPreenchidos: string[] = []
    const ignorados: string[] = []
    const errosSet: string[] = []
    const metaDe = (coluna: string) =>
      triggerConvertida.colunasTabela.find(
        (item) => item.nome.toLowerCase() === coluna.toLowerCase()
      )

    if (resultado.tipo === 'insert') {
      const usadas = new Set(
        triggerConvertida.parametros
          .filter((parametro) => parametro.origem === 'NEW')
          .map((parametro) => parametro.coluna.toLowerCase())
      )
      for (const coluna of resultado.colunas) {
        if (!usadas.has(coluna.toLowerCase())) ignorados.push(coluna)
      }

      for (const parametro of triggerConvertida.parametros) {
        if (parametro.origem !== 'NEW') continue
        const alvoParametro = `${parametro.origem}.${parametro.coluna}`
        const colunaLower = parametro.coluna.toLowerCase()
        const literal = Object.entries(resultado.valores).find(
          ([coluna]) => coluna.toLowerCase() === colunaLower
        )?.[1]
        if (literal !== undefined) {
          novos[parametro.nome] = literal
          preenchidos.push(alvoParametro)
          continue
        }

        const presente = resultado.colunas.some(
          (coluna) => coluna.toLowerCase() === colunaLower
        )
        if (presente) {
          novos[parametro.nome] = ''
          naoPreenchidos.push(alvoParametro)
          continue
        }

        const meta = metaDe(parametro.coluna)
        const padrao = meta
          ? valorDefaultColuna(meta)
          : { aplicado: false, valor: '' }
        if (padrao.aplicado) {
          novos[parametro.nome] = padrao.valor
          defaults.push(alvoParametro)
        } else {
          novos[parametro.nome] = ''
          naoPreenchidos.push(alvoParametro)
        }
      }
    } else {
      if (!resultado.where) {
        setMensagemDml({ tipo: 'erro', texto: t('debug.dmlWhereRequired') })
        return
      }

      const sets = resultado.tipo === 'update' ? resultado.sets : []
      let dados
      try {
        dados = await desembrulhar(
          window.ohMySql.debug.lerLinhaTrigger(
            perfilId,
            esquemaTrigger,
            triggerConvertida.tabela,
            resultado.where,
            sets
          )
        )
      } catch (falha) {
        setMensagemDml({ tipo: 'erro', texto: mensagemDe(falha) })
        return
      }

      if (!dados.linha) {
        setMensagemDml({ tipo: 'erro', texto: t('debug.dmlNoRow') })
        return
      }

      const linha = dados.linha
      const valorLinha = (
        coluna: string
      ): string | null | undefined => {
        const chave = Object.keys(linha).find(
          (item) => item.toLowerCase() === coluna.toLowerCase()
        )
        return chave === undefined ? undefined : linha[chave]
      }
      const setDaColuna = (coluna: string) =>
        sets.find(
          (item) => item.coluna.toLowerCase() === coluna.toLowerCase()
        )
      const novoDaColuna = (
        coluna: string
      ): string | null | undefined => {
        const chave = Object.keys(dados.novos).find(
          (item) => item.toLowerCase() === coluna.toLowerCase()
        )
        return chave === undefined ? undefined : dados.novos[chave]
      }

      for (const erro of dados.erros) {
        errosSet.push(erro.coluna)
      }

      for (const parametro of triggerConvertida.parametros) {
        const alvoParametro = `${parametro.origem}.${parametro.coluna}`
        const colunaLower = parametro.coluna.toLowerCase()

        if (parametro.origem === 'OLD') {
          const valor = valorLinha(parametro.coluna)
          if (valor !== undefined) {
            novos[parametro.nome] = valor ?? ''
            preenchidos.push(alvoParametro)
          } else {
            novos[parametro.nome] = ''
            naoPreenchidos.push(alvoParametro)
          }
          continue
        }

        if (resultado.tipo === 'delete') {
          novos[parametro.nome] = ''
          naoPreenchidos.push(alvoParametro)
          continue
        }

        const set = setDaColuna(parametro.coluna)
        if (!set) {
          const valor = valorLinha(parametro.coluna)
          if (valor !== undefined) {
            novos[parametro.nome] = valor ?? ''
            preenchidos.push(`${alvoParametro} (inalterado)`)
          } else {
            novos[parametro.nome] = ''
            naoPreenchidos.push(alvoParametro)
          }
          continue
        }

        if (set.expressao.trim().toUpperCase() === 'DEFAULT') {
          const meta = metaDe(parametro.coluna)
          const padrao = meta
            ? valorDefaultColuna(meta)
            : { aplicado: false, valor: '' }
          if (padrao.aplicado) {
            novos[parametro.nome] = padrao.valor
            defaults.push(alvoParametro)
          } else {
            novos[parametro.nome] = ''
            naoPreenchidos.push(alvoParametro)
          }
          continue
        }

        if (
          dados.erros.some(
            (erro) => erro.coluna.toLowerCase() === colunaLower
          )
        ) {
          novos[parametro.nome] = ''
          naoPreenchidos.push(alvoParametro)
          continue
        }

        const novo = novoDaColuna(parametro.coluna)
        if (novo !== undefined) {
          novos[parametro.nome] = novo ?? ''
          preenchidos.push(alvoParametro)
        } else {
          novos[parametro.nome] = ''
          naoPreenchidos.push(alvoParametro)
        }
      }
    }

    setValores(novos)
    const partes: string[] = []
    if (preenchidos.length > 0) {
      partes.push(
        t('debug.dmlFilled', {
          n: preenchidos.length,
          valores: preenchidos.join(', ')
        })
      )
    }
    if (defaults.length > 0) {
      partes.push(t('debug.dmlDefaults', { valores: defaults.join(', ') }))
    }
    if (naoPreenchidos.length > 0) {
      partes.push(
        t('debug.dmlNotFilled', { valores: naoPreenchidos.join(', ') })
      )
    }
    if (ignorados.length > 0) {
      partes.push(t('debug.dmlIgnored', { valores: ignorados.join(', ') }))
    }
    if (errosSet.length > 0) {
      partes.push(
        t('debug.dmlEvalErrors', { valores: errosSet.join(', ') })
      )
    }
    const algum = preenchidos.length + defaults.length > 0
    setMensagemDml({
      tipo: !algum
        ? 'erro'
        : naoPreenchidos.length > 0 || errosSet.length > 0
          ? 'alerta'
          : 'ok',
      texto: partes.join(' ') || t('debug.dmlNothing')
    })
  }

  function registrarConsole(
    texto: string,
    resultado: string | null,
    erro: string | null
  ): void {
    const id = ++proximaEntradaConsole.current
    setConsoleDebug((atuais) =>
      [...atuais, { id, expressao: texto, resultado, erro }].slice(
        -LIMITE_CONSOLE_DEBUG
      )
    )
  }

  async function avaliarUma(texto: string): Promise<boolean> {
    if (!sessaoId) return false

    if (
      /^[A-Za-z0-9_$]+$/.test(texto) &&
      variaveisVisiveis &&
      Object.prototype.hasOwnProperty.call(variaveisVisiveis, texto)
    ) {
      registrarConsole(texto, variaveisVisiveis[texto], null)
      return true
    }

    if (!frameNoAtual) {
      registrarConsole(texto, null, t('debug.evaluateCurrentFrameOnly'))
      return false
    }

    try {
      const resultado = await desembrulhar(
        window.ohMySql.debug.avaliar(
          sessaoId,
          traduzirParametrosMock(texto, rotulosParametros)
        )
      )
      registrarConsole(texto, resultado.resultado, resultado.erro)
      return !resultado.erro
    } catch (falha) {
      registrarConsole(texto, null, mensagemDe(falha))
      return false
    }
  }

  async function avaliar(): Promise<void> {
    const bruto = expressao.trim()
    if (!sessaoId || !pausado || !bruto || historicoAtivo) return

    const instrucoes = dividirExpressoes(bruto).map((item) => item.texto)
    if (instrucoes.length === 0) return

    registrarHistorico(bruto)
    setAvaliando(true)

    try {
      for (const texto of instrucoes) {
        if (!(await avaliarUma(texto))) break
      }
    } finally {
      setAvaliando(false)
    }
  }

  useEffect(() => {
    const lista = listaConsoleRef.current
    lista?.scrollTo({ top: lista.scrollHeight })
  }, [consoleDebug.length])

  async function pausear(): Promise<void> {
    if (!sessaoId || pausado) return
    setEventoHistorico(null)
    try {
      await desembrulhar(window.ohMySql.debug.comando(sessaoId, 'step'))
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  async function alternarMudoBreakpoints(): Promise<void> {
    const proximo = !breakpointsMudos
    setBreakpointsMudos(proximo)
    if (sessaoId) await sincronizarBreakpoints(breakpoints, proximo)
  }

  async function pararSessaoAtual(): Promise<void> {
    if (!sessaoId) return
    await window.ohMySql.debug.encerrar(sessaoId).catch(() => undefined)

    for (let i = 0; i < 100; i++) {
      const dados = await desembrulhar(
        window.ohMySql.debug.estado(sessaoId, 0)
      ).catch(() => null)
      if (!dados || finalizado(dados.status)) break
      await new Promise((resolver) => setTimeout(resolver, 100))
    }
    setSessaoId(null)
  }

  async function reiniciar(): Promise<void> {
    if (reiniciando || iniciando) return
    setReiniciando(true)

    try {
      await pararSessaoAtual()
      await iniciar()
    } finally {
      setReiniciando(false)
    }
  }

  // Edit-and-restart: o MySQL não troca o código de uma rotina em execução,
  // então a edição volta do início com os parâmetros no estado atual
  // (variáveis locais resetam). A definição do servidor é a restaurada no
  // fim da sessão, como sempre.
  async function reiniciarComEdicao(): Promise<void> {
    if (!pausado || !sessaoId || reiniciando || iniciando) return
    const texto = textoEdicao
    setEditandoCodigo(false)
    setReiniciando(true)

    try {
      const atuais = variaveisVisiveis ?? {}
      const valoresBase: Record<string, string | null> = {}
      for (const parametro of instrumentada?.parametros ?? []) {
        if (parametro.modo === 'OUT') continue
        valoresBase[parametro.nome] =
          atuais[parametro.nome] ?? valores[parametro.nome] ?? null
      }

      const converterFuncao =
        tipo === 'funcao' && comoProcedimento === true
      const ddlPreparo = converterFuncao
        ? funcaoComoProcedimento(texto, banco, gerarNomeTemporario(rotina))
        : texto
      setDefinicao(texto)
      setFontes({ [moduloRaiz]: texto })
      setRotulosParametros(
        converterFuncao ? {} : rotulosParametros
      )
      const dados = instrumentarProcedure(banco, rotina, ddlPreparo, {
        capturarExcecoes: capturarExcecoes === true,
        tipo: converterFuncao ? 'procedimento' : tipo
      })
      setInstrumentada(dados)
      setPontos(dados.pontos)

      await pararSessaoAtual()
      await iniciar({ ddlEditado: texto, valoresBase })
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setReiniciando(false)
    }
  }

  // Replay (step-back real): encerra a sessão atual e reexecuta do início
  // com parâmetros e locais do snapshot do evento, pausando na N-ésima
  // ocorrência da instrução do evento. Efeitos colaterais fora da sessão
  // (NOW(), RAND(), escritas de outra conexão) podem divergir.
  async function reexecutarAteEvento(): Promise<void> {
    const evento = eventoHistorico
    if (
      !evento ||
      evento.evento !== 'before' ||
      !pausado ||
      !sessaoId ||
      reiniciando ||
      iniciando
    ) {
      return
    }
    if (!(await confirmar(t('debug.rewindConfirm')))) return

    const snapshot = variaveisHistoricas ?? {}
    const ocorrencia = eventos.filter(
      (item) =>
        item.evento === 'before' &&
        item.modulo === evento.modulo &&
        item.instrucao === evento.instrucao &&
        item.id <= evento.id
    ).length
    const valoresBase: Record<string, string | null> = {}
    for (const parametro of instrumentada?.parametros ?? []) {
      if (parametro.modo === 'OUT') continue
      valoresBase[parametro.nome] =
        snapshot[parametro.nome] ?? valores[parametro.nome] ?? null
    }

    setEventoHistorico(null)
    setReiniciando(true)
    try {
      await pararSessaoAtual()
      const novaSessaoId = await iniciar({
        ddlEditado: definicao,
        valoresBase,
        valoresIniciais: snapshot
      })
      if (novaSessaoId && evento.linha != null) {
        await desembrulhar(
          window.ohMySql.debug.comando(
            novaSessaoId,
            'run_cursor',
            evento.linha,
            evento.modulo,
            ocorrencia > 0 ? ocorrencia : undefined
          )
        )
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setReiniciando(false)
    }
  }

  async function restaurarManual(pedirConfirmacao = true): Promise<void> {
    if (
      pedirConfirmacao &&
      !(await confirmar(t('debug.restoreManualConfirm'), { perigo: true }))
    ) {
      return
    }

    setRestaurandoManual(true)
    setErro(null)
    setMensagemRestauracao(null)

    try {
      await desembrulhar(
        window.ohMySql.debug.restaurar(perfilId, banco, rotina, tipo)
      )
      setConflitoResolvido(true)
      setConflitoAberto(false)
      setMensagemRestauracao(
        temporaria
          ? t('debug.temporaryDropped')
          : t('debug.restoreManualDone')
      )
    } catch (falha) {
      setConflitoAberto(false)
      setErro(mensagemDe(falha))
    } finally {
      setRestaurandoManual(false)
    }
  }

  async function fechar(): Promise<void> {
    if (ativo && !(await confirmar(t('debug.confirmClose')))) return
    if (sessaoId) {
      await window.ohMySql.debug.encerrar(sessaoId).catch(() => undefined)
      window.ohMySql.debug.janelaSessao(null)
    }
    aoFechar()
  }

  function atualizarValor(nome: string, valor: string): void {
    setValores((atuais) => ({ ...atuais, [nome]: valor }))
  }

  function selecionarLinha(linha: number): void {
    const ponto = pontosPorLinha.get(linha)
    setLinhaCursor({ modulo: moduloVisivel, linha: ponto?.linha ?? linha })
  }

  function selecionarEvento(evento: EventoTrace): void {
    setEventoHistorico(evento)
    if (evento.linha != null && fontes[evento.modulo]) {
      setModuloVisivel(evento.modulo)
      setLinhaCursor({ modulo: evento.modulo, linha: evento.linha })
    }
    setAbaDock('locais')
  }

  function voltarAoAtual(): void {
    setEventoHistorico(null)
  }

  function navegarEvento(delta: number): void {
    if (eventosVisiveis.length === 0) return
    const indice = eventoHistorico
      ? eventosVisiveis.findIndex((item) => item.id === eventoHistorico.id)
      : -1
    const proximo =
      indice === -1
        ? delta > 0
          ? 0
          : eventosVisiveis.length - 1
        : indice + delta
    if (proximo < 0 || proximo >= eventosVisiveis.length) return
    selecionarEvento(eventosVisiveis[proximo])
  }

  const parametros: ParametroProcedure[] = (
    instrumentada?.parametros ?? []
  ).filter((parametro) => parametro.nome !== PARAMETRO_RETORNO_FUNCAO)
  const retornoFuncao =
    tipo === 'funcao' && comoProcedimento
      ? (estado?.parametrosFinais?.[PARAMETRO_RETORNO_FUNCAO] ?? null)
      : null
  const frameAtual = estado?.frames.find((frame) => frame.id === estado.frameAtual)
  const dentroDeOutraRotina =
    Boolean(estado?.moduloAtual) && estado?.moduloAtual !== moduloRaiz

  const valoresInline = useMemo(() => {
    if (
      !mostrarInline ||
      !pausado ||
      historicoAtivo ||
      !estado ||
      estado.moduloAtual !== moduloVisivel ||
      !estado.linhaAtual ||
      !variaveisVisiveis
    ) {
      return []
    }
    const texto = linhasCodigo[estado.linhaAtual - 1] ?? ''
    if (!texto.trim()) return []

    const itens: Array<{ nome: string; rotulo: string; valor: string | null }> =
      []
    for (const [nome, valor] of Object.entries(variaveisVisiveis)) {
      if (nome === PARAMETRO_RETORNO_FUNCAO) continue
      const rotulo = rotulosParametros[nome] ?? nome
      const nomes = rotulo !== nome ? [nome, rotulo] : [nome]
      const encontrado = nomes.some((candidato) => {
        const escapado = candidato.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp(`\\b${escapado}\\b`, 'i').test(texto)
      })
      if (!encontrado) continue
      itens.push({ nome, rotulo, valor })
    }
    return itens
  }, [
    mostrarInline,
    pausado,
    historicoAtivo,
    estado,
    moduloVisivel,
    linhasCodigo,
    variaveisVisiveis,
    rotulosParametros
  ])

  useEffect(() => {
    const linha = estado?.linhaAtual
    if (
      estado?.status !== 'paused' ||
      estado.moduloAtual !== moduloRaiz ||
      linha === null ||
      linha === undefined
    ) {
      return
    }

    const chave = chaveBreakpoint(moduloRaiz, linha)
    const ponto = breakpointsRef.current.get(chave)
    if (!ponto?.temporario) return

    const proximo = new Map(breakpointsRef.current)
    proximo.delete(chave)
    setBreakpoints(proximo)
    publicarBreakpoints(proximo)
  }, [estado?.linhaAtual, estado?.moduloAtual, estado?.status])

  useEffect(() => {
    const atual = variaveisVisiveis
    if (!atual) {
      variaveisAnteriores.current = null
      setMudados(new Set())
      return
    }

    const novos = new Set<string>()
    if (variaveisAnteriores.current) {
      for (const chave of Object.keys(atual)) {
        if (variaveisAnteriores.current[chave] !== atual[chave]) novos.add(chave)
      }
    }
    variaveisAnteriores.current = atual
    setMudados(novos)
  }, [variaveisVisiveis])

  useEffect(() => {
    setDadosAtivos((atuais) => {
      const novos = new Set(
        (estado?.dados ?? [])
          .filter((dado) => dado.habilitado)
          .map((dado) => `${dado.modulo}:${dado.variavel}`)
      )
      if (
        novos.size === atuais.size &&
        [...novos].every((chave) => atuais.has(chave))
      ) {
        return atuais
      }
      return novos
    })
  }, [estado?.dados])

  useEffect(() => {
    const caixa = eventosRef.current
    if (caixa) caixa.scrollTop = caixa.scrollHeight
  }, [eventos.length])

  const barraDebug = (
    <>
          <IconeBarra
            rotulo={t('debug.restart')}
            ativo={Boolean(sessaoId) && !reiniciando}
            onClick={() => void reiniciar()}
          >
            {reiniciando ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RefreshCw size={13} />
            )}
          </IconeBarra>

          <IconeBarra
            rotulo={t('debug.stop')}
            atalho={atalhos.stop}
            ativo={ativo && !parando && !reiniciando}
            onClick={() => void enviar('stop')}
          >
            <Square size={12} className="fill-erro text-erro" />
          </IconeBarra>

          <span className="mx-0.5 h-4 w-px bg-borda" />

          <IconeBarra
            rotulo={sessaoId ? t('debug.continue') : t('debug.start')}
            atalho={sessaoId ? atalhos.continue : undefined}
            ativo={playAtivo && !parando && !reiniciando}
            onClick={() => void iniciarOuContinuar()}
          >
            {iniciando ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Play size={13} className="fill-ok text-ok" />
            )}
          </IconeBarra>

          <IconeBarra
            rotulo={t('debug.pause')}
            ativo={
              estado?.status === 'running' &&
              ativo &&
              !semPausa &&
              !parando &&
              !reiniciando
            }
            onClick={() => void pausear()}
          >
            <Pause size={13} />
          </IconeBarra>

          <span className="mx-0.5 h-4 w-px bg-borda" />

          <IconeBarra
            rotulo={t('debug.stepOver')}
            atalho={atalhos.stepOver}
            ativo={pausado && !parando && !reiniciando}
            onClick={() => void enviar('step_over')}
          >
            <Redo2 size={13} />
          </IconeBarra>

          <IconeBarra
            rotulo={t('debug.stepIn')}
            atalho={atalhos.stepIn}
            ativo={pausado && !parando && !reiniciando}
            onClick={() => void enviar('step')}
          >
            <ArrowDownToLine size={13} />
          </IconeBarra>

          <IconeBarra
            rotulo={t('debug.stepOut')}
            atalho={atalhos.stepOut}
            ativo={pausado && !parando && !reiniciando}
            onClick={() => void enviar('step_out')}
          >
            <ArrowUpFromLine size={13} />
          </IconeBarra>

          <span className="mx-0.5 h-4 w-px bg-borda" />

          <IconeBarra
            rotulo={
              pontoCursor
                ? t('debug.runToLine', { n: pontoCursor.linha })
                : t('debug.runCursor')
            }
            atalho={atalhos.runCursor}
            ativo={
              pausado && !parando && !reiniciando && Boolean(pontoCursor)
            }
            onClick={() => void enviar('run_cursor')}
          >
            <MousePointer2 size={13} />
          </IconeBarra>

          <IconeBarra
            rotulo={
              breakpointsMudos
                ? t('debug.unmuteBreakpoints')
                : t('debug.muteBreakpoints')
            }
            ativo={
              Boolean(instrumentada) && !preparando && !reiniciando
            }
            onClick={() => void alternarMudoBreakpoints()}
            className={breakpointsMudos ? 'text-erro' : ''}
          >
            <CircleSlash2 size={13} />
          </IconeBarra>

          <span className="mx-0.5 h-4 w-px bg-borda" />

          <IconeBarra
            rotulo={t('debug.focusMain')}
            ativo
            onClick={() => window.ohMySql.debug.focarPrincipal()}
          >
            <Monitor size={13} />
          </IconeBarra>
        
    </>
  )

  const secaoCodigo = (
    <PainelCodigo
      rotuloModulo={rotuloModulo}
      moduloVisivel={moduloVisivel}
      painelPrincipal={painelPrincipal}
      aoMudarPainelPrincipal={setPainelPrincipal}
      estado={estado}
      pausado={pausado}
      historicoAtivo={historicoAtivo}
      eventoHistorico={eventoHistorico}
      dentroDeOutraRotina={dentroDeOutraRotina}
      aoAlternarInline={alternarInline}
      mostrarInline={mostrarInline}
      temSaida={temSaida}
      temporaria={Boolean(temporaria)}
      preparando={preparando}
      codigoRef={codigoRef}
      linhasCodigo={linhasCodigo}
      linhasTokenizadas={linhasTokenizadas}
      pontosPorLinha={pontosPorLinha}
      breakpoints={breakpoints}
      pararEmExcecao={pararEmExcecao}
      pontoCursor={pontoCursor}
      aoSelecionarLinha={selecionarLinha}
      aoAlternarBreakpoint={(linha) => void alternarBreakpoint(linha)}
      breakpointsMudos={breakpointsMudos}
      tema={tema}
      variaveisVisiveis={variaveisVisiveis}
      valoresInline={valoresInline}
      aoInspecionar={(titulo, contexto, valor) =>
        setValorInspecionado({ titulo, contexto, valor })
      }
      barraDebug={barraDebug}
      aoEditarFonte={
        tipo === 'trigger'
          ? undefined
          : () => {
              setTextoEdicao(fontes[moduloRaiz] ?? definicao)
              setEditandoCodigo(true)
            }
      }
      editando={editandoCodigo}
      textoEdicao={textoEdicao}
      aoMudarTextoEdicao={setTextoEdicao}
      aoAplicarEdicao={() => void reiniciarComEdicao()}
      aoCancelarEdicao={() => setEditandoCodigo(false)}
    />
  )

  const secaoParametros = (
    <PainelParametros
      tipo={tipo}
      comoProcedimento={comoProcedimento}
      aoMudarComoProcedimento={setComoProcedimento}
      temSessao={Boolean(sessaoId)}
      preparando={preparando}
      iniciando={iniciando}
      podePreencherDml={podePreencherDml}
      dmlDados={dmlDados}
      aoMudarDml={(valor) => {
        setDmlDados(valor)
        setMensagemDml(null)
      }}
      placeholderDml={placeholderDml}
      aoPreencherDml={() => void preencherComDml()}
      mensagemDml={mensagemDml}
      semPausa={semPausa}
      temDinamico={temDinamico}
      parametros={parametros}
      rotulosParametros={rotulosParametros}
      parametrosFinais={estado?.parametrosFinais ?? null}
      encerrado={encerrado}
      valores={valores}
      atualizarValor={atualizarValor}
      retornoFuncao={retornoFuncao}
      pararEmExcecao={pararEmExcecao}
      aoMudarPararEmExcecao={setPararEmExcecao}
      capturarExcecoes={capturarExcecoes === true}
      manterAlteracoes={manterAlteracoes}
      aoMudarManterAlteracoes={setManterAlteracoes}
      binlog={binlog}
      leituraNaoConfirmada={leituraNaoConfirmada}
      aoAlternarLeitura={(valor) => void alternarLeitura(valor)}
      testeSql={testeSql}
      aoMudarTesteSql={setTesteSql}
    />
  )

  const secaoBreakpoints = (
    <PainelBreakpoints
      listaBreakpoints={listaBreakpoints}
      moduloRaiz={moduloRaiz}
      breakpointSelecionado={breakpointSelecionado}
      aoSelecionarBreakpoint={selecionarBreakpoint}
      breakpointsMudos={breakpointsMudos}
      resumoBreakpoint={resumoBreakpoint}
      condicaoBreakpoint={condicaoBreakpoint}
      aoMudarCondicao={setCondicaoBreakpoint}
      hitBreakpoint={hitBreakpoint}
      aoMudarHit={setHitBreakpoint}
      logBreakpoint={logBreakpoint}
      aoMudarLog={setLogBreakpoint}
      ativoBreakpoint={ativoBreakpoint}
      aoMudarAtivo={setAtivoBreakpoint}
      temporarioBreakpoint={temporarioBreakpoint}
      aoMudarTemporario={setTemporarioBreakpoint}
      semPausa={semPausa}
      aoGravarSelecionado={gravarBreakpointSelecionado}
      aoRemoverSelecionado={removerBreakpointSelecionado}
      blackboxTexto={blackboxTexto}
      aoMudarBlackbox={(texto) => {
        setBlackboxTexto(texto)
        salvarBlackbox(texto)
        agendarBlackbox(texto)
      }}
    />
  )

  // Handlers estáveis para o FragmentoVariavel memoizado: a lógica atual
  // fica nas refs (atualizadas a cada render), a identidade não muda.
  const inspecionarVariavelRef = useRef<
    (nome: string, rotulo: string, valor: string | null | undefined) => void
  >(() => {})
  inspecionarVariavelRef.current = (nome, rotulo, valor) =>
    setValorInspecionado({
      titulo: rotulo,
      contexto: moduloVisivel,
      valor: valor ?? 'NULL'
    })
  const inspecionarVariavel = useCallback(
    (nome: string, rotulo: string, valor: string | null | undefined) => {
      inspecionarVariavelRef.current(nome, rotulo, valor)
    },
    []
  )
  const editarVariavelRef = useRef<(nome: string) => void>(() => {})
  editarVariavelRef.current = (nome) => abrirEdicaoVariavel(nome)
  const editarVariavelEstavel = useCallback((nome: string) => {
    editarVariavelRef.current(nome)
  }, [])
  const alternarDadoRef = useRef<(nome: string) => void>(() => {})
  alternarDadoRef.current = (nome) => void alternarDado(nome)
  const alternarDadoEstavel = useCallback((nome: string) => {
    alternarDadoRef.current(nome)
  }, [])
  const alternarWatchRef = useRef<(nome: string, rotulo?: string) => void>(() => {})
  alternarWatchRef.current = (nome, rotulo) => alternarWatchVariavel(nome, rotulo)
  const alternarWatchEstavel = useCallback(
    (nome: string, rotulo?: string) => {
      alternarWatchRef.current(nome, rotulo)
    },
    []
  )

  const secaoLocais = (
    <PainelLocais
      historicoAtivo={historicoAtivo}
      frameNoAtual={frameNoAtual}
      ativo={ativo}
      variaveisVisiveis={variaveisVisiveis}
      variaveisExibidas={variaveisExibidas}
      mudados={mudados}
      watches={watches}
      dadosAtivos={dadosAtivos}
      moduloVisivel={moduloVisivel}
      rotulosParametros={rotulosParametros}
      pausado={pausado}
      semPausa={semPausa}
      variavelEditando={variavelEditando}
      valorVariavel={valorVariavel}
      aoMudarValorVariavel={setValorVariavel}
      editandoVariavel={editandoVariavel}
      aoAplicarEdicao={() => void aplicarEdicaoVariavel()}
      aoCancelarEdicao={cancelarEdicaoVariavel}
      erroVariavel={erroVariavel}
      erroDado={erroDado}
      aoInspecionar={inspecionarVariavel}
      aoEditar={editarVariavelEstavel}
      aoAlternarDado={alternarDadoEstavel}
      aoAlternarWatch={alternarWatchEstavel}
    />
  )

  const secaoWatches = (
    <PainelWatches
      watches={watches}
      historicoAtivo={historicoAtivo}
      novoWatch={novoWatch}
      aoMudarNovoWatch={setNovoWatch}
      aoAdicionar={adicionarWatch}
      aoRemover={removerWatch}
      valoresWatches={valoresWatches}
      variaveisVisiveis={variaveisVisiveis}
    />
  )

  const secaoAvaliacao = (
    <PainelAvaliacao
      expressao={expressao}
      aoMudarExpressao={(valor) => {
        setExpressao(valor)
        setIndiceHistorico(-1)
      }}
      aoDefinirExpressao={(valor, indice) => {
        setExpressao(valor)
        setIndiceHistorico(indice)
      }}
      historicoAvaliacao={historicoAvaliacao}
      indiceHistorico={indiceHistorico}
      aoAvaliar={() => void avaliar()}
      avaliando={avaliando}
      pausado={pausado}
      historicoAtivo={historicoAtivo}
      frameNoAtual={frameNoAtual}
      consoleDebug={consoleDebug}
      aoLimparConsole={() => setConsoleDebug([])}
      listaConsoleRef={listaConsoleRef}
      moduloVisivel={moduloVisivel}
      aoInspecionar={(titulo, contexto, valor) =>
        setValorInspecionado({ titulo, contexto, valor })
      }
    />
  )

  function dadosPilha(): Record<string, unknown> {
    return {
      rotina: `${rotuloModulo(moduloRaiz)}`,
      status: estado?.status ?? null,
      moduloAtual: estado?.moduloAtual ?? null,
      linhaAtual: estado?.linhaAtual ?? null,
      frameAtual: estado?.frameAtual ?? null,
      erro: estado?.erro ?? null,
      erroCodigo: estado?.erroCodigo ?? null,
      sqlState: estado?.erroSqlState ?? null,
      frames: (estado?.frames ?? []).map((frame) => ({
        id: frame.id,
        modulo: frame.modulo,
        rotulo: rotuloModulo(frame.modulo),
        profundidade: frame.profundidade,
        paiId: frame.paiId
      }))
    }
  }

  function textoPilha(): string {
    const dados = dadosPilha()
    const linhas = [
      `${t('debug.stack')} · ${dados.rotina}`,
      `${t('debug.statusLabel')}: ${dados.status ?? '—'}`,
      `${t('debug.currentLine', { n: estado?.linhaAtual ?? '—' })}`
    ]
    ;[...(estado?.frames ?? [])].reverse().forEach((frame, indice) => {
      linhas.push(
        `#${indice} ${rotuloModulo(frame.modulo)} (depth ${frame.profundidade})`
      )
    })
    if (estado?.erro) {
      linhas.push(
        `${t('debug.errorLabel')}: ${estado.erro}${
          estado.erroSqlState ? ` [${estado.erroSqlState}]` : ''
        }`
      )
    }
    return linhas.join('\n')
  }

  async function copiarPilha(): Promise<void> {
    if (!estado) return
    try {
      await copiarTexto(textoPilha())
      setMensagemPilha({ texto: t('debug.stackCopied'), erro: false })
      window.setTimeout(() => setMensagemPilha(null), 2500)
    } catch (falha) {
      setMensagemPilha({ texto: mensagemDe(falha), erro: true })
    }
  }

  async function exportarPilha(): Promise<void> {
    if (!estado) return
    try {
      const salvo = await desembrulhar(
        window.ohMySql.arquivo.salvar({
          conteudo: JSON.stringify(dadosPilha(), null, 2),
          nomeSugerido: 'stack.json'
        })
      )
      if (salvo) {
        setMensagemPilha({
          texto: t('debug.stackExported', { nome: salvo.nome }),
          erro: false
        })
        window.setTimeout(() => setMensagemPilha(null), 2500)
      }
    } catch (falha) {
      setMensagemPilha({ texto: mensagemDe(falha), erro: true })
    }
  }

  const secaoPilha = (
    <PainelPilha
      estado={estado}
      frameAtual={frameAtual}
      frameSelecionado={frameSelecionado}
      moduloVisivel={moduloVisivel}
      fontes={fontes}
      pontos={pontos}
      mensagemPilha={mensagemPilha}
      rotuloModulo={rotuloModulo}
      aoCopiar={() => void copiarPilha()}
      aoExportar={() => void exportarPilha()}
      aoSelecionarFrame={(frame) => {
        setEventoHistorico(null)
        setFrameSelecionado(frame.id)
        setModuloVisivel(frame.modulo)
        const primeiro = pontos.find((ponto) => ponto.modulo === frame.modulo)
        setLinhaCursor({ modulo: frame.modulo, linha: primeiro?.linha ?? 1 })
      }}
    />
  )

  const secaoCobertura = (
    <PainelCobertura
      totalPontos={totalPontos}
      pontosExecutados={pontosExecutados}
      pontosNaoExecutados={pontosNaoExecutados}
      cobertura={cobertura}
      rotulosParametros={rotulosParametros}
      rotuloModulo={rotuloModulo}
      podeRecolher={layoutDebug === 'colunas'}
      aoRecolher={() => setCoberturaRecolhida(true)}
    />
  )

  const secaoTrace = (
    <PainelTrace
      eventos={eventos}
      eventosVisiveis={eventosVisiveis}
      filtroEventos={filtroEventos}
      aoMudarFiltro={setFiltroEventos}
      historicoAtivo={historicoAtivo}
      aoNavegarEvento={navegarEvento}
      aoVoltarAtual={voltarAoAtual}
      podeRecolher={layoutDebug === 'colunas'}
      aoRecolher={() => setTimelineRecolhida(true)}
      aoCopiarTrace={() => void copiarTrace()}
      aoExportarTrace={() => void exportarTrace()}
      exportandoTrace={exportandoTrace}
      mensagemTrace={mensagemTrace}
      eventosRef={eventosRef}
      eventoHistoricoId={eventoHistorico?.id ?? null}
      aoSelecionarEvento={selecionarEvento}
      pausado={pausado}
      linhaAtual={estado?.linhaAtual ?? null}
      temposEventos={temposEventos}
      rotuloModulo={rotuloModulo}
      aoReposicionar={reexecutarAteEvento}
    />
  )


  const temAvisosRodape = Boolean(
    mensagemRestauracao ||
      estado?.erroRestauracao ||
      (encerrado && estado && !estado.restaurada) ||
      estado?.erro
  )

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-fundo">
      <div
        ref={dialogoRef}
        tabIndex={-1}
        onKeyDown={(evento) => {
          if (evento.key !== 'Escape') return
          evento.preventDefault()
          evento.stopPropagation()
          void fechar()
        }}
        className="flex h-full w-full flex-col overflow-hidden bg-painel outline-none"
        data-debug-tela
      >
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-2.5">
          <Bug size={16} className="shrink-0 text-marca" />
          <div
            className="min-w-0 flex-1"
            title={
              instrumentada
                ? t('debug.summary', {
                    n: instrumentada.instrucoes,
                    vars: instrumentada.variaveis.join(', ') || '—'
                  })
                : undefined
            }
          >
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 className="min-w-0 truncate text-sm font-semibold">
                {temporaria
                  ? t('debug.temporaryTitle', {
                      nome: rotuloOriginal ?? rotina
                    })
                  : `${t('debug.title')} · ${moduloRaiz}`}
              </h2>
              {temporaria && (
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span className="shrink-0 rounded bg-alerta/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-alerta">
                    {t('debug.temporaryBadge')}
                  </span>
                  <span className="shrink-0 text-[9px] text-alerta">·</span>
                  <span
                    className="truncate text-[9px] text-alerta"
                    title={t('debug.temporaryHint')}
                  >
                    {t('debug.temporaryHint')}
                  </span>
                </span>
              )}
            </div>
          </div>

          {binlog?.ligado && (
            <span
              data-binlog={binlog.suprimido ? 'off' : 'on'}
              className={`ml-2 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                binlog.suprimido
                  ? 'bg-ok/10 text-ok'
                  : 'bg-alerta/15 text-alerta'
              }`}
              title={
                binlog.suprimido
                  ? t('debug.binlogOffHint')
                  : `${t('debug.binlogOnHint')}${
                      binlog.erro ? ` ${binlog.erro}` : ''
                    }`
              }
            >
              {binlog.suprimido ? t('debug.binlogOff') : t('debug.binlogOn')}
            </span>
          )}

          {estado && (
            <span
              className={`ml-2 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                estado.status === 'paused'
                  ? 'bg-alerta/15 text-alerta'
                  : estado.status === 'running'
                    ? 'bg-marca/15 text-marca'
                    : estado.status === 'done'
                      ? 'bg-ok/15 text-ok'
                      : 'bg-erro/15 text-erro'
              }`}
            >
              {t(`debug.status.${estado.status}` as Parameters<typeof t>[0])}
            </span>
          )}

          {estado?.restaurada && (
            <span className="shrink-0 rounded bg-ok/10 px-1.5 py-0.5 text-[9px] text-ok">
              {temporaria ? t('debug.temporaryDropped') : t('debug.restored')}
            </span>
          )}
          {estado?.erroRestauracao && !conflitoResolvido && (
            <span className="shrink-0 rounded bg-erro/10 px-1.5 py-0.5 text-[9px] text-erro">
              {temporaria
                ? t('debug.temporaryDropFailed')
                : t('debug.restoreFailed')}
            </span>
          )}

          <button
            onClick={() =>
              setLayoutDebug((atual) =>
                atual === 'abas' ? 'colunas' : 'abas'
              )
            }
            className="ml-auto shrink-0 rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            title={
              layoutDebug === 'abas'
                ? t('debug.layoutColumns')
                : t('debug.layoutTabs')
            }
            aria-label={
              layoutDebug === 'abas'
                ? t('debug.layoutColumns')
                : t('debug.layoutTabs')
            }
          >
            {layoutDebug === 'abas' ? (
              <Columns3 size={16} />
            ) : (
              <Rows3 size={16} />
            )}
          </button>
          <button
            onClick={() => setAjudaAberta(true)}
            className="shrink-0 rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            title={t('help.screenOpen')}
            aria-label={t('help.screenOpen')}
          >
            <CircleHelp size={16} />
          </button>
          <button
            onClick={() => void fechar()}
            className="shrink-0 rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.close')}
          >
            <X size={16} />
          </button>
        </header>

        {erro && (
          <pre className="mx-4 mt-3 whitespace-pre-wrap rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
            {erro}
          </pre>
        )}

        <div className="flex min-h-0 flex-1 flex-col">
          {preparando ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 text-suave">
              <div className="grid size-14 place-items-center rounded-full bg-marca/10">
                <Bug size={24} className="animate-pulse text-marca" />
              </div>
              <span className="flex items-center gap-2 text-sm">
                <Loader2 size={14} className="animate-spin text-marca" />
                {t('debug.preparing')}
              </span>
            </div>
          ) : layoutDebug === 'abas' ? (
            <div className="flex min-h-0 flex-1 gap-2 p-2">
              {secaoCodigo}

              <aside className="flex w-[21rem] shrink-0 flex-col gap-2 overflow-hidden">
                <div className="flex shrink-0 flex-wrap items-center gap-0.5 rounded-lg border border-borda bg-fundo/40 p-0.5">
                  {([
                    ['locais', 'debug.tab.locals'],
                    ['breaks', 'debug.tab.breaks'],
                    ['watch', 'debug.tab.watch'],
                    ['pilha', 'debug.tab.stack'],
                    ['trace', 'debug.tab.trace'],
                    ['cobertura', 'debug.tab.coverage']
                  ] as const).map(([aba, chave]) => (
                    <button
                      key={aba}
                      type="button"
                      onClick={() => setAbaDock(aba)}
                      className={`flex-1 rounded px-1 py-1 text-[9px] font-semibold uppercase tracking-wide transition ${
                        abaDock === aba
                          ? 'bg-painel text-texto shadow-sm'
                          : 'text-suave hover:text-texto'
                      }`}
                    >
                      {t(chave)}
                      {aba === 'breaks' && listaBreakpoints.length > 0 && (
                        <span className="ml-1 font-mono text-[8px] opacity-70">
                          {listaBreakpoints.length}
                        </span>
                      )}
                      {aba === 'trace' && eventos.length > 0 && (
                        <span className="ml-1 font-mono text-[8px] opacity-70">
                          {eventosVisiveis.length}
                        </span>
                      )}
                      {aba === 'cobertura' && totalPontos > 0 && (
                        <span className="ml-1 font-mono text-[8px] opacity-70">
                          {pontosExecutados}/{totalPontos}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
                  {abaDock === 'locais' && (
                    <>
                      {secaoParametros}
                      {secaoLocais}
                    </>
                  )}
                  {abaDock === 'breaks' && secaoBreakpoints}
                  {abaDock === 'watch' && (
                    <>
                      {secaoWatches}
                      {secaoAvaliacao}
                    </>
                  )}
                  {abaDock === 'pilha' && secaoPilha}
                  {abaDock === 'trace' && secaoTrace}
                  {abaDock === 'cobertura' && secaoCobertura}
                </div>
              </aside>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 gap-2 p-2">
                <aside className="flex w-[18rem] shrink-0 flex-col gap-2 overflow-auto">
                  {secaoParametros}
                  {secaoBreakpoints}
                </aside>

                {secaoCodigo}

                <aside className="flex w-[20rem] shrink-0 flex-col gap-2 overflow-auto">
                  {secaoLocais}
                  {secaoWatches}
                  {secaoAvaliacao}
                  {secaoPilha}
                </aside>

                <aside
                    className={`flex min-h-0 shrink-0 flex-col ${
                      coberturaRecolhida && timelineRecolhida ? '-mx-2' : ''
                    }`}
                    style={{
                      width:
                        coberturaRecolhida && timelineRecolhida
                          ? 44
                          : larguraTimeline
                    }}
                  >
                    {coberturaRecolhida && timelineRecolhida ? (
                      <div
                        className="flex flex-col items-center gap-2"
                        data-coluna-recolhida="true"
                      >
                        <button
                          type="button"
                          data-coluna-cobertura="true"
                          onClick={() => setCoberturaRecolhida(false)}
                          title={t('debug.expandCoverage')}
                          aria-label={t('debug.expandCoverage')}
                          className="grid size-7 place-items-center rounded-lg border border-borda bg-painel text-suave transition hover:border-marca hover:text-texto"
                        >
                          <Target size={10} />
                        </button>
                        <button
                          type="button"
                          data-coluna-timeline="true"
                          onClick={() => setTimelineRecolhida(false)}
                          title={t('debug.expandTimeline')}
                          aria-label={t('debug.expandTimeline')}
                          className="grid size-7 place-items-center rounded-lg border border-borda bg-painel text-suave transition hover:border-marca hover:text-texto"
                        >
                          <List size={10} />
                        </button>
                      </div>
                    ) : (
                    <div
                      className={`relative flex min-h-0 flex-1 flex-col ${
                        redimensionandoTimeline ? 'select-none' : ''
                      }`}
                    >
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={t('debug.resizeTimeline')}
                        onPointerDown={iniciarArrasteTimeline}
                        onPointerMove={moverArrasteTimeline}
                        onPointerUp={finalizarArrasteTimeline}
                        onPointerCancel={finalizarArrasteTimeline}
                        className="group absolute -left-1.5 top-0 z-10 h-full w-2 cursor-col-resize touch-none"
                      >
                        <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-marca/60 opacity-0 transition group-hover:opacity-100" />
                      </div>
                      {coberturaRecolhida ? (
                        <button
                          type="button"
                          data-cobertura-recolhida="true"
                          onClick={() => setCoberturaRecolhida(false)}
                          className="mb-2 flex shrink-0 items-center gap-1.5 rounded-lg border border-borda bg-fundo/40 px-2.5 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider text-suave/80 transition hover:text-texto"
                          title={t('debug.expandCoverage')}
                          aria-label={t('debug.expandCoverage')}
                        >
                          <ChevronLeft size={11} className="text-marca" />
                          {t('debug.coverage')}
                          {totalPontos > 0 && (
                            <span className="font-mono text-[8px] font-normal normal-case opacity-70">
                              {pontosExecutados}/{totalPontos}
                            </span>
                          )}
                        </button>
                      ) : (
                        <div className="flex min-h-0 flex-1 flex-col">
                          {secaoCobertura}
                        </div>
                      )}
                      {timelineRecolhida ? (
                        <button
                          type="button"
                          data-timeline-recolhida="true"
                          onClick={() => setTimelineRecolhida(false)}
                          className="mt-2 flex shrink-0 items-center gap-1.5 rounded-lg border border-borda bg-fundo/40 px-2.5 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider text-suave/80 transition hover:text-texto"
                          title={t('debug.expandTimeline')}
                          aria-label={t('debug.expandTimeline')}
                        >
                          <ChevronLeft size={11} className="text-marca" />
                          {t('debug.events')}
                          <span className="font-mono text-[8px] font-normal normal-case opacity-70">
                            {eventos.length}
                          </span>
                        </button>
                      ) : (
                        <div className="flex min-h-0 flex-1 flex-col">
                          {secaoTrace}
                        </div>
                      )}
                    </div>
                    )}
                  </aside>
              </div>
            </div>
          )}
        </div>

        {temAvisosRodape && (
        <footer className="flex flex-wrap items-center gap-2 border-t border-borda bg-painel2/50 px-4 py-2.5">
          {mensagemRestauracao && (
            <span className="text-[10px] text-ok">{mensagemRestauracao}</span>
          )}

          {(estado?.erroRestauracao ||
            (encerrado && estado && !estado.restaurada)) && (
            <button
              onClick={() => void restaurarManual()}
              disabled={restaurandoManual}
              className="flex items-center gap-1.5 rounded-md border border-alerta/40 px-2.5 py-1.5 text-xs text-alerta transition hover:bg-alerta/10 disabled:opacity-40"
              title={t('debug.restoreManual')}
            >
              {restaurandoManual ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <RotateCcw size={11} />
              )}
              {t('debug.restoreManual')}
            </button>
          )}

          {estado?.erro && (
            <div className="flex min-w-0 flex-1 items-start gap-1.5 text-[10px] text-erro">
              <AlertTriangle size={11} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                {(estado.erroSqlState || estado.erroCodigo != null) && (
                  <p className="text-[9px] font-semibold uppercase tracking-wide">
                    {estado.erroSqlState &&
                      `${t('debug.sqlState')} ${estado.erroSqlState}`}
                    {estado.erroSqlState && estado.erroCodigo != null
                      ? ' · '
                      : ''}
                    {estado.erroCodigo != null &&
                      `${t('debug.errno')} ${estado.erroCodigo}`}
                  </p>
                )}
                <span className="line-clamp-2 break-words">{estado.erro}</span>
              </div>
            </div>
          )}
          {estado?.erroRestauracao && !conflitoResolvido && (
            <div className="flex min-w-0 flex-1 items-start gap-1.5 text-[10px] text-erro">
              <AlertTriangle size={11} className="mt-0.5 shrink-0" />
              <span className="line-clamp-2 break-words">
                {estado.erroRestauracao}
              </span>
            </div>
          )}

        </footer>
        )}
      </div>

      {ajudaAberta && (
        <DialogoAjuda
          telaInicial="debug"
          aoFechar={() => setAjudaAberta(false)}
        />
      )}

      {valorInspecionado && (
        <DialogoInspecionarValor
          titulo={valorInspecionado.titulo}
          contexto={valorInspecionado.contexto}
          valor={valorInspecionado.valor}
          aoFechar={() => setValorInspecionado(null)}
        />
      )}

      {conflitoAberto && estado?.erroRestauracao && (
        <DialogoConflitoRestauracao
          mensagem={estado.erroRestauracao}
          restaurando={restaurandoManual}
          aoManter={() => {
            setConflitoAberto(false)
            setConflitoResolvido(true)
            setMensagemRestauracao(t('debug.restoreConflictKept'))
          }}
          aoRestaurar={() => void restaurarManual(false)}
          aoCancelar={() => setConflitoAberto(false)}
        />
      )}
    </div>
  )
}

const SaidaDebug = memo(function SaidaDebug({
  estado
}: {
  estado: EstadoDebug
}): JSX.Element {
  const { t } = useI18n()
  const [mensagem, setMensagem] = useState<{
    texto: string
    erro: boolean
  } | null>(null)
  const [valorInspecionado, setValorInspecionado] = useState<{
    titulo: string
    contexto?: string
    valor: string
  } | null>(null)
  const [selecionados, setSelecionados] = useState<number[]>([])
  const [comparando, setComparando] = useState(false)

  useEffect(() => {
    if (!mensagem) return
    const timer = window.setTimeout(() => setMensagem(null), 2500)
    return () => window.clearTimeout(timer)
  }, [mensagem])

  useEffect(() => {
    setSelecionados((atuais) =>
      atuais.filter((indice) => indice < estado.resultados.length)
    )
    if (estado.resultados.length < 2) setComparando(false)
  }, [estado.resultados.length])

  function alternarSelecionado(indice: number): void {
    setSelecionados((atuais) => {
      if (atuais.includes(indice)) {
        return atuais.filter((item) => item !== indice)
      }
      return [...atuais, indice].slice(-2)
    })
  }

  async function copiarResultado(resultado: ResultadoDebug): Promise<void> {
    try {
      await copiarTexto(resultadoParaTsv(resultado))
      setMensagem({ texto: t('debug.resultCopied'), erro: false })
    } catch (falha) {
      setMensagem({ texto: mensagemDe(falha), erro: true })
    }
  }

  async function exportarResultado(
    resultado: ResultadoDebug,
    formato: 'csv' | 'json',
    indice: number
  ): Promise<void> {
    setMensagem(null)
    try {
      const salvo = await desembrulhar(
        window.ohMySql.arquivo.salvar({
          conteudo:
            formato === 'csv'
              ? resultadoParaCsv(resultado)
              : resultadoParaJson(resultado),
          nomeSugerido: `resultado-${indice}.${formato}`
        })
      )
      if (salvo) {
        setMensagem({
          texto: t('debug.resultExported', { name: salvo.nome }),
          erro: false
        })
      }
    } catch (falha) {
      setMensagem({ texto: mensagemDe(falha), erro: true })
    }
  }

  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
      {mensagem && (
        <p
          className={`rounded border px-2 py-1 text-[10px] ${
            mensagem.erro
              ? 'border-erro/40 bg-erro/10 text-erro'
              : 'border-ok/40 bg-ok/10 text-ok'
          }`}
        >
          {mensagem.texto}
        </p>
      )}

      {estado.resultados.length >= 2 && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-borda bg-painel2/30 px-2 py-1 text-[10px] text-suave">
          <span className="text-suave/70">{t('debug.compareHint')}</span>
          <span className="ml-auto font-mono text-[9px] text-suave/60">
            {selecionados.length}/2
          </span>
          <button
            type="button"
            onClick={() => setComparando(true)}
            disabled={selecionados.length !== 2}
            className="flex items-center gap-1 rounded border border-marca/40 bg-marca/10 px-2 py-0.5 text-[10px] text-marca transition hover:bg-marca/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Columns3 size={11} />
            {t('debug.compareResults')}
          </button>
        </div>
      )}
              {estado.avisos.length > 0 && (
                <div className="mb-2">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-alerta">
                    {t('debug.warnings')}
                  </p>
                  {estado.avisos.map((aviso, indice) => (
                    <p
                      key={indice}
                      className="whitespace-pre-wrap break-words font-mono text-[10px] text-alerta"
                    >
                      {aviso}
                    </p>
                  ))}
                </div>
              )}

              {estado.resultados.map((resultado, indice) => (
                <div
                  key={indice}
                  className="mb-2 last:mb-0"
                  data-resultado={indice + 1}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px] text-suave">
                    <input
                      type="checkbox"
                      checked={selecionados.includes(indice)}
                      onChange={() => alternarSelecionado(indice)}
                      aria-label={t('debug.compareSelect', { n: indice + 1 })}
                      className="size-3 accent-[var(--marca)]"
                    />
                    <span className="font-semibold uppercase tracking-wider">
                      {t('debug.resultSet', { n: indice + 1 })}
                    </span>
                    <span>
                      {t('debug.resultRows', { n: resultado.linhas.length })}
                    </span>
                    {resultado.truncado && (
                      <span className="text-alerta">
                        {t('debug.resultTruncated', { n: 200 })}
                      </span>
                    )}
                    <div className="ml-auto flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => void copiarResultado(resultado)}
                        className="rounded p-0.5 text-suave transition hover:text-texto"
                        title={t('debug.copyResult')}
                        aria-label={t('debug.copyResult')}
                      >
                        <Copy size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportarResultado(resultado, 'csv', indice + 1)
                        }
                        className="rounded p-0.5 text-suave transition hover:text-texto"
                        title={t('debug.exportResultCsv')}
                        aria-label={t('debug.exportResultCsv')}
                      >
                        <Download size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportarResultado(resultado, 'json', indice + 1)
                        }
                        className="rounded p-0.5 text-suave transition hover:text-texto"
                        title={t('debug.exportResultJson')}
                        aria-label={t('debug.exportResultJson')}
                      >
                        <Braces size={10} />
                      </button>
                    </div>
                  </div>
                  <div className="overflow-auto rounded border border-borda/60">
                    <table className="border-collapse font-mono text-[10px]">
                      <thead>
                        <tr>
                          {resultado.colunas.map((coluna, colunaIndice) => (
                            <th
                              key={`${coluna}:${colunaIndice}`}
                              className="whitespace-nowrap border-b border-borda/60 bg-painel2/50 px-2 py-1 text-left font-semibold text-suave"
                            >
                              {coluna}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {resultado.linhas.map((linha, linhaIndice) => (
                          <tr
                            key={linhaIndice}
                            className="odd:bg-painel/20"
                          >
                            {linha.map((valor, valorIndice) => (
                              <td
                                key={valorIndice}
                                className="border-b border-borda/30 p-0"
                              >
                                <button
                                  type="button"
                                  data-inspecionar-resultado={`${indice + 1}:${linhaIndice}:${valorIndice}`}
                                  onClick={() =>
                                    setValorInspecionado({
                                      titulo:
                                        resultado.colunas[valorIndice] ??
                                        `#${valorIndice + 1}`,
                                      contexto: `${t('debug.resultSet', {
                                        n: indice + 1
                                      })} · ${t('debug.resultRowLabel', {
                                        n: linhaIndice + 1
                                      })}`,
                                      valor
                                    })
                                  }
                                  title={t('debug.inspectValue')}
                                  className={`block max-w-[28rem] truncate whitespace-nowrap px-2 py-0.5 text-left transition hover:bg-marca/10 ${
                                    valor === 'NULL'
                                      ? 'text-suave/60'
                                      : 'text-texto'
                                  }`}
                                >
                                  {valor}
                                </button>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

      {valorInspecionado && (
        <DialogoInspecionarValor
          titulo={valorInspecionado.titulo}
          contexto={valorInspecionado.contexto}
          valor={valorInspecionado.valor}
          aoFechar={() => setValorInspecionado(null)}
        />
      )}

      {comparando && selecionados.length === 2 && (
        <DialogoCompararResultados
          resultados={[
            estado.resultados[selecionados[0]],
            estado.resultados[selecionados[1]]
          ]}
          rotulos={[
            t('debug.resultSet', { n: selecionados[0] + 1 }),
            t('debug.resultSet', { n: selecionados[1] + 1 })
          ]}
          aoFechar={() => setComparando(false)}
        />
      )}
    </div>
  )
})

// Handlers estáveis (assinaturas por nome) para o memo funcionar: as
// callbacks concretas são refs atualizadas a cada render no pai.
const FragmentoVariavel = memo(function FragmentoVariavel({
  nome,
  rotulo,
  rotuloParametro,
  valor,
  valorBruto,
  mudou,
  dadoAtivo,
  watchAtivo,
  podeEditar = false,
  podeDado = false,
  aoInspecionar,
  aoEditar,
  aoAlternarDado,
  aoAlternarWatch
}: {
  nome: string
  rotulo?: string
  rotuloParametro?: string
  valor: string
  valorBruto?: string | null
  mudou: boolean
  dadoAtivo?: boolean
  watchAtivo?: boolean
  podeEditar?: boolean
  podeDado?: boolean
  aoInspecionar: (nome: string, rotulo: string, valor: string | null | undefined) => void
  aoEditar: (nome: string) => void
  aoAlternarDado: (nome: string) => void
  aoAlternarWatch: (nome: string, rotuloParametro?: string) => void
}): JSX.Element {
  const { t } = useI18n()
  return (
    <>
      <span
        data-var-atual={nome}
        className={`truncate ${mudou ? 'text-alerta' : 'text-suave'}`}
      >
        {rotulo ?? nome}
      </span>
      <span
        className={`group flex min-w-0 items-center gap-1 ${
          mudou ? 'font-semibold text-alerta' : 'text-texto'
        }`}
      >
        <button
          type="button"
          data-valor-variavel={nome}
          onClick={podeEditar ? () => aoEditar(nome) : undefined}
          disabled={!podeEditar}
          title={podeEditar ? valor : undefined}
          className={`min-w-0 truncate text-left ${
            podeEditar ? 'cursor-pointer hover:text-marca' : 'cursor-default'
          }`}
        >
          {valor}
        </button>
        {podeEditar && (
          <Pencil
            size={8}
            className="shrink-0 text-suave/40 transition group-hover:text-marca"
          />
        )}
        <button
          type="button"
          data-inspecionar-variavel={nome}
          onClick={() => aoInspecionar(nome, rotulo ?? nome, valorBruto)}
          title={t('debug.inspectValue')}
          aria-label={`${t('debug.inspectValue')}: ${rotulo ?? nome}`}
          className="shrink-0 rounded p-px text-suave/40 transition hover:text-marca"
        >
          <ScanSearch size={9} />
        </button>
        {podeDado && (
          <button
            type="button"
            data-dado-variavel={nome}
            onClick={() => aoAlternarDado(nome)}
            title={
              dadoAtivo
                ? t('debug.dataBreakpointRemove')
                : t('debug.dataBreakpointAdd')
            }
            className={`shrink-0 rounded p-px transition ${
              dadoAtivo
                ? 'text-erro'
                : 'text-suave/40 hover:text-erro'
            }`}
          >
            <Activity size={9} />
          </button>
        )}
        <button
          type="button"
          data-watch-variavel={nome}
          onClick={() => aoAlternarWatch(nome, rotuloParametro)}
          title={watchAtivo ? t('debug.watchRemove') : t('debug.watchAdd')}
          aria-label={
            watchAtivo ? t('debug.watchRemove') : t('debug.watchAdd')
          }
          className={`shrink-0 rounded p-px transition ${
            watchAtivo ? 'text-marca' : 'text-suave/40 hover:text-marca'
          }`}
        >
          <Eye size={9} />
        </button>
        {mudou && <span className="ml-1 text-[8px]">●</span>}
      </span>
    </>
  )
})

function IconeBarra({
  rotulo,
  atalho,
  ativo,
  onClick,
  className,
  children
}: {
  rotulo: string
  atalho?: string
  ativo: boolean
  onClick: () => void
  className?: string
  children: JSX.Element
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!ativo}
      title={atalho ? `${rotulo} (${atalho})` : rotulo}
      aria-label={rotulo}
      className={`grid size-7 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-default disabled:opacity-30 ${className ?? ''}`}
    >
      {children}
    </button>
  )
}

function PainelPilha({
  estado,
  frameAtual,
  frameSelecionado,
  moduloVisivel,
  fontes,
  pontos,
  mensagemPilha,
  rotuloModulo,
  aoCopiar,
  aoExportar,
  aoSelecionarFrame
}: {
  estado: EstadoDebug | null
  frameAtual: FrameDebug | undefined
  frameSelecionado: string | null
  moduloVisivel: string
  fontes: Record<string, string>
  pontos: PontoInstrumentacao[]
  mensagemPilha: { texto: string; erro: boolean } | null
  rotuloModulo: (modulo: string) => string
  aoCopiar: () => void
  aoExportar: () => void
  aoSelecionarFrame: (frame: FrameDebug) => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="rounded-lg border border-borda bg-fundo/40 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Layers size={11} className="text-marca" />
              {t('debug.stack')}
              <div className="ml-auto flex items-center gap-0.5">
                {frameAtual && (
                  <span className="mr-0.5 font-mono text-[8px] font-normal normal-case text-suave/60">
                    {t('debug.depth', { n: frameAtual.profundidade })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={aoCopiar}
                  disabled={!estado}
                  className="rounded p-0.5 text-suave transition hover:text-texto disabled:opacity-40"
                  title={t('debug.copyStack')}
                  aria-label={t('debug.copyStack')}
                >
                  <Copy size={10} />
                </button>
                <button
                  type="button"
                  onClick={aoExportar}
                  disabled={!estado}
                  className="rounded p-0.5 text-suave transition hover:text-texto disabled:opacity-40"
                  title={t('debug.exportStack')}
                  aria-label={t('debug.exportStack')}
                >
                  <Download size={10} />
                </button>
              </div>
            </div>

            {mensagemPilha && (
              <p
                className={`mb-1 break-words text-[9px] ${
                  mensagemPilha.erro ? 'text-erro' : 'text-ok'
                }`}
              >
                {mensagemPilha.texto}
              </p>
            )}

            {estado && estado.frames.length > 0 ? (
              <div className="space-y-0.5">
                {[...estado.frames].reverse().map((frame) => {
                  const atual = frame.id === estado.frameAtual
                  const selecionado = frame.id === frameSelecionado
                  const visto = frame.modulo === moduloVisivel
                  const temFonte = Boolean(fontes[frame.modulo])
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      onClick={() => temFonte && aoSelecionarFrame(frame)}
                      className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left font-mono text-[9px] ${
                        atual
                          ? 'bg-alerta/10 text-alerta'
                          : selecionado
                            ? 'bg-marca/10 text-texto'
                            : visto
                              ? 'bg-marca/5 text-texto'
                              : 'text-suave hover:text-texto'
                      } ${temFonte ? 'cursor-pointer' : 'cursor-default'}`}
                      style={{ paddingLeft: `${frame.profundidade * 8 + 4}px` }}
                      title={rotuloModulo(frame.modulo)}
                    >
                      {atual ? (
                        <ChevronRight size={9} />
                      ) : (
                        <Circle size={5} className="opacity-40" />
                      )}
                      <span className="truncate">
                        {rotuloModulo(frame.modulo)}
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="text-[10px] text-suave/70">{t('debug.noStack')}</p>
            )}
          </section>
  )
}

function PainelCobertura({
  totalPontos,
  pontosExecutados,
  pontosNaoExecutados,
  cobertura,
  rotulosParametros,
  rotuloModulo,
  podeRecolher,
  aoRecolher
}: {
  totalPontos: number
  pontosExecutados: number
  pontosNaoExecutados: number
  cobertura: Array<
    [string, Array<{ ponto: PontoInstrumentacao; hits: number; tempoMs: number }>]
  >
  rotulosParametros: Record<string, string>
  rotuloModulo: (modulo: string) => string
  podeRecolher?: boolean
  aoRecolher?: () => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="flex min-h-0 flex-1 flex-col rounded-lg border border-borda bg-fundo/40">
            <div className="flex items-center gap-1.5 border-b border-borda/60 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Target size={11} className="text-marca" />
              {t('debug.coverage')}
              {totalPontos > 0 && (
                <span className="ml-auto font-mono text-[9px] font-normal normal-case text-suave/60">
                  {t('debug.coverageSummary', {
                    executados: pontosExecutados,
                    total: totalPontos
                  })}
                </span>
              )}
              {podeRecolher && (
                <button
                  type="button"
                  onClick={aoRecolher}
                  className={`shrink-0 rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto ${totalPontos > 0 ? '' : 'ml-auto'}`}
                  title={t('debug.collapseCoverage')}
                  aria-label={t('debug.collapseCoverage')}
                >
                  <ChevronRight size={11} />
                </button>
              )}
            </div>

            {totalPontos > 0 && (
              <div className="px-2.5 pt-1.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-borda/50">
                  <div
                    className="h-full rounded-full bg-ok transition-all"
                    style={{
                      width: `${(pontosExecutados / totalPontos) * 100}%`
                    }}
                  />
                </div>
                {pontosNaoExecutados > 0 && (
                  <p className="mt-1 text-[9px] text-alerta">
                    {t('debug.coverageNotExecuted', {
                      n: pontosNaoExecutados
                    })}
                  </p>
                )}
                <p className="mt-0.5 text-[8px] leading-snug text-suave/50">
                  {t('debug.coverageTimeHint')}
                </p>
              </div>
            )}

            <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
              {totalPontos === 0 ? (
                <p className="text-[10px] text-suave/70">
                  {t('debug.noCoverage')}
                </p>
              ) : (
                cobertura.map(([modulo, lista]) => (
                  <div key={modulo}>
                    <p
                      className="mb-0.5 truncate text-[9px] font-semibold uppercase tracking-wide text-suave/60"
                      title={modulo}
                    >
                      {rotuloModulo(modulo)}
                    </p>
                    <div className="space-y-0.5">
                      {lista.map(({ ponto, hits, tempoMs }) => (
                        <div
                          key={`${ponto.modulo}:${ponto.id}`}
                          data-cobertura-ponto={`${ponto.modulo}:${ponto.id}`}
                          className={`flex items-center gap-1.5 rounded px-1 py-0.5 font-mono text-[9px] ${
                            hits > 0
                              ? 'bg-ok/5 text-texto'
                              : 'bg-painel/30 text-suave/60'
                          }`}
                          title={ponto.texto}
                        >
                          <span className="w-8 shrink-0 text-right text-suave/70">
                            L{ponto.linha}
                          </span>
                          <span
                            className={`min-w-0 flex-1 truncate ${
                              hits > 0 ? 'text-texto' : 'text-suave/50'
                            }`}
                          >
                            {textoCobertura(
                              ponto.texto.trim(),
                              rotulosParametros
                            ) || ponto.tipo}
                          </span>
                          <span
                            className="w-8 shrink-0 text-right tabular-nums"
                            title={t('debug.coverageHits')}
                          >
                            {hits}
                          </span>
                          <span
                            className="w-10 shrink-0 text-right tabular-nums text-suave/60"
                            title={t('debug.coverageTime')}
                          >
                            {formatarTempoCobertura(tempoMs)}
                          </span>
                          <span
                            className={`w-3 shrink-0 text-center ${
                              hits > 0 ? 'text-ok' : 'text-suave/30'
                            }`}
                            title={
                              hits > 0
                                ? t('debug.covered')
                                : t('debug.notCovered')
                            }
                          >
                            {hits > 0 ? '●' : '○'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
  )
}

function PainelTrace({
  eventos,
  eventosVisiveis,
  filtroEventos,
  aoMudarFiltro,
  historicoAtivo,
  aoNavegarEvento,
  aoVoltarAtual,
  podeRecolher,
  aoRecolher,
  aoCopiarTrace,
  aoExportarTrace,
  exportandoTrace,
  mensagemTrace,
  eventosRef,
  eventoHistoricoId,
  aoSelecionarEvento,
  pausado,
  linhaAtual,
  temposEventos,
  rotuloModulo,
  aoReposicionar
}: {
  eventos: EventoTrace[]
  eventosVisiveis: EventoTrace[]
  filtroEventos: string
  aoMudarFiltro: (valor: string) => void
  historicoAtivo: boolean
  aoNavegarEvento: (delta: number) => void
  aoVoltarAtual: () => void
  podeRecolher: boolean
  aoRecolher: () => void
  aoCopiarTrace: () => void
  aoExportarTrace: () => void
  exportandoTrace: boolean
  mensagemTrace: string | null
  eventosRef: RefObject<HTMLDivElement | null>
  eventoHistoricoId: number | null
  aoSelecionarEvento: (evento: EventoTrace) => void
  pausado: boolean
  linhaAtual: number | null
  temposEventos: Map<number, string>
  rotuloModulo: (modulo: string) => string
  aoReposicionar?: () => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="flex min-h-0 flex-1 flex-col rounded-lg border border-borda bg-fundo/40">
            <div className="flex items-center gap-1 border-b border-borda/60">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
                {t('debug.events')}
                <span className="ml-auto font-mono text-[9px] font-normal normal-case text-suave/60">
                  {eventosVisiveis.length}
                  {filtroEventos ? `/${eventos.length}` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => aoNavegarEvento(-1)}
                disabled={eventosVisiveis.length === 0}
                className="shrink-0 rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-30"
                title={t('debug.previousEvent')}
                aria-label={t('debug.previousEvent')}
              >
                <ChevronUp size={11} />
              </button>
              <button
                type="button"
                onClick={() => aoNavegarEvento(1)}
                disabled={eventosVisiveis.length === 0}
                className="shrink-0 rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-30"
                title={t('debug.nextEvent')}
                aria-label={t('debug.nextEvent')}
              >
                <ChevronDown size={11} />
              </button>
              {historicoAtivo && aoReposicionar && (
                <button
                  type="button"
                  data-rewind-evento="true"
                  onClick={aoReposicionar}
                  disabled={!pausado}
                  className="shrink-0 rounded p-1 text-marca transition hover:bg-marca/10 disabled:opacity-30"
                  title={t('debug.rewindToEvent')}
                  aria-label={t('debug.rewindToEvent')}
                >
                  <Rewind size={11} />
                </button>
              )}
              {historicoAtivo && (
                <button
                  type="button"
                  data-voltar-atual="true"
                  onClick={aoVoltarAtual}
                  className="shrink-0 rounded p-1 text-marca transition hover:bg-marca/10"
                  title={t('debug.backToCurrent')}
                  aria-label={t('debug.backToCurrent')}
                >
                  <X size={11} />
                </button>
              )}
              {podeRecolher && (
                <button
                  type="button"
                  onClick={aoRecolher}
                  className="mr-1 shrink-0 rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto"
                  title={t('debug.collapseTimeline')}
                  aria-label={t('debug.collapseTimeline')}
                >
                  <ChevronRight size={11} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 border-b border-borda/40 px-1.5 py-1">
                <input
                  value={filtroEventos}
                  onChange={(evento) => aoMudarFiltro(evento.target.value)}
                  placeholder={t('debug.filterEvents')}
                  className="min-w-0 flex-1 rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[9px] text-texto outline-none placeholder:text-suave/50 focus:border-marca"
                />
                {filtroEventos && (
                  <button
                    type="button"
                    onClick={() => aoMudarFiltro('')}
                    className="rounded p-0.5 text-suave hover:text-texto"
                    aria-label={t('debug.clearFilter')}
                    title={t('debug.clearFilter')}
                  >
                    <X size={10} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={aoCopiarTrace}
                  disabled={eventos.length === 0}
                  className="rounded p-0.5 text-suave transition hover:text-texto disabled:opacity-40"
                  title={t('debug.copyTrace')}
                  aria-label={t('debug.copyTrace')}
                >
                  <Copy size={10} />
                </button>
                <button
                  type="button"
                  onClick={aoExportarTrace}
                  disabled={eventos.length === 0 || exportandoTrace}
                  className="rounded p-0.5 text-suave transition hover:text-texto disabled:opacity-40"
                  title={t('debug.exportTrace')}
                  aria-label={t('debug.exportTrace')}
                >
                  {exportandoTrace ? (
                    <Loader2 size={10} className="animate-spin" />
                  ) : (
                    <Download size={10} />
                  )}
                </button>
            </div>

            {mensagemTrace && (
              <p className="border-b border-borda/40 px-2 py-0.5 text-[9px] text-ok">
                {mensagemTrace}
              </p>
            )}

            <div
                ref={eventosRef}
                className="min-h-0 flex-1 space-y-0.5 overflow-auto p-1.5"
              >
                {eventos.length === 0 ? (
                  <p className="px-1 py-0.5 text-[10px] text-suave/70">
                    {t('debug.noEvents')}
                  </p>
                ) : eventosVisiveis.length === 0 ? (
                  <p className="px-1 py-0.5 text-[10px] text-suave/70">
                    {t('debug.noMatchingEvents')}
                  </p>
                ) : (
                  eventosVisiveis.map((evento) => (
                    <div
                      key={evento.id}
                      data-evento={evento.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={eventoHistoricoId === evento.id}
                      onClick={() => aoSelecionarEvento(evento)}
                      onKeyDown={(tecla) => {
                        if (tecla.key !== 'Enter' && tecla.key !== ' ') return
                        tecla.preventDefault()
                        aoSelecionarEvento(evento)
                      }}
                      className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[9px] leading-relaxed transition ${
                        eventoHistoricoId === evento.id
                          ? 'bg-marca/15 ring-1 ring-marca/40'
                          : pausado &&
                              linhaAtual === evento.linha &&
                              evento.evento === 'before'
                            ? 'bg-alerta/10 hover:bg-alerta/15'
                            : 'bg-painel/40 hover:bg-painel2'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1 py-px text-[8px] font-semibold uppercase ${corEvento(
                            evento.evento
                          )}`}
                        >
                          {evento.evento}
                        </span>
                        {(evento.sqlState || evento.erroCodigo != null) && (
                          <span className="shrink-0 rounded bg-erro/10 px-1 py-px text-[8px] text-erro">
                            {evento.sqlState &&
                              `${t('debug.sqlState')} ${evento.sqlState}`}
                            {evento.sqlState && evento.erroCodigo != null
                              ? ' · '
                              : ''}
                            {evento.erroCodigo != null &&
                              `${t('debug.errno')} ${evento.erroCodigo}`}
                          </span>
                        )}
                        <span className="text-suave/80">L{evento.linha ?? '—'}</span>
                        <span className="truncate text-suave/50">
                          {rotuloModulo(evento.modulo)}
                        </span>
                        {temposEventos.get(evento.id) && (
                          <span
                            className="ml-auto shrink-0 text-suave/45"
                            title={evento.em}
                          >
                            {temposEventos.get(evento.id)}
                          </span>
                        )}
                        {evento.linhas !== null && evento.linhas !== undefined && (
                          <span
                            className={`${
                              temposEventos.get(evento.id) ? '' : 'ml-auto'
                            } shrink-0 text-suave/60`}
                          >
                            {t('history.rows', { n: evento.linhas })}
                          </span>
                        )}
                      </div>
                      {evento.mensagem && (
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-[9px] text-erro">
                          {evento.mensagem}
                        </p>
                      )}
                    </div>
                  ))
                )}
            </div>
          </section>
  )
}

function PainelWatches({
  watches,
  historicoAtivo,
  novoWatch,
  aoMudarNovoWatch,
  aoAdicionar,
  aoRemover,
  valoresWatches,
  variaveisVisiveis
}: {
  watches: string[]
  historicoAtivo: boolean
  novoWatch: string
  aoMudarNovoWatch: (valor: string) => void
  aoAdicionar: () => void
  aoRemover: (nome: string) => void
  valoresWatches: Record<
    string,
    { valor: string | null; erro: string | null; avaliando: boolean }
  >
  variaveisVisiveis: Record<string, string | null> | null
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="rounded-lg border border-borda bg-fundo/40 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Eye size={11} className="text-marca" />
              {t('debug.watches')}
              <span className="ml-auto font-mono text-[9px] font-normal normal-case text-suave/60">
                {watches.length}
              </span>
            </div>

            {historicoAtivo && (
              <p className="mb-1 text-[9px] text-marca/80">
                {t('debug.historicalWatchLive')}
              </p>
            )}

            <form
              className="mb-1.5 flex gap-1"
              onSubmit={(evento) => {
                evento.preventDefault()
                aoAdicionar()
              }}
            >
              <input
                value={novoWatch}
                onChange={(evento) => aoMudarNovoWatch(evento.target.value)}
                placeholder={t('debug.addWatch')}
                className="min-w-0 flex-1 rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca"
              />
              <button
                type="submit"
                disabled={!novoWatch.trim()}
                className="rounded border border-borda px-2 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                title={t('debug.watches')}
              >
                +
              </button>
            </form>

            {watches.length === 0 ? (
              <p className="text-[9px] text-suave/60">{t('debug.watchHint')}</p>
            ) : (
              <div className="space-y-0.5">
                {watches.map((nome) => {
                  const simples = /^[A-Za-z0-9_$]+$/.test(nome)
                  const valorExpressao = valoresWatches[nome]
                  const temValor = simples
                    ? variaveisVisiveis
                      ? Object.prototype.hasOwnProperty.call(
                          variaveisVisiveis,
                          nome
                        )
                      : false
                    : Boolean(valorExpressao)
                  const textoValor = simples
                    ? temValor
                      ? formatarValor(variaveisVisiveis?.[nome] ?? null)
                      : t('debug.outOfScope')
                    : valorExpressao?.avaliando
                      ? '…'
                      : valorExpressao?.erro
                        ? valorExpressao.erro
                        : formatarValor(valorExpressao?.valor ?? null)
                  return (
                    <div
                      key={nome}
                      data-watch={nome}
                      className="flex items-center gap-1.5 font-mono text-[10px]"
                    >
                      <span
                        className="min-w-0 flex-1 truncate text-suave"
                        title={nome}
                      >
                        {nome}
                      </span>
                      <span
                        className={`min-w-0 flex-1 truncate text-right ${
                          valorExpressao?.erro
                            ? 'text-erro'
                            : temValor
                              ? 'text-texto'
                              : 'text-suave/50'
                        }`}
                        title={textoValor}
                      >
                        {textoValor}
                      </span>
                      <button
                        type="button"
                        onClick={() => aoRemover(nome)}
                        className="rounded p-0.5 text-suave/50 transition hover:text-erro"
                        title={t('debug.removeWatch')}
                      >
                        <X size={9} />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
  )
}

function PainelAvaliacao({
  expressao,
  aoMudarExpressao,
  aoDefinirExpressao,
  historicoAvaliacao,
  indiceHistorico,
  aoAvaliar,
  avaliando,
  pausado,
  historicoAtivo,
  frameNoAtual,
  consoleDebug,
  aoLimparConsole,
  listaConsoleRef,
  moduloVisivel,
  aoInspecionar
}: {
  expressao: string
  aoMudarExpressao: (valor: string) => void
  aoDefinirExpressao: (valor: string, indice: number) => void
  historicoAvaliacao: string[]
  indiceHistorico: number
  aoAvaliar: () => void
  avaliando: boolean
  pausado: boolean
  historicoAtivo: boolean
  frameNoAtual: boolean
  consoleDebug: EntradaConsoleDebug[]
  aoLimparConsole: () => void
  listaConsoleRef: RefObject<HTMLDivElement | null>
  moduloVisivel: string
  aoInspecionar: (titulo: string, contexto: string, valor: string) => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="rounded-lg border border-borda bg-fundo/40 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Braces size={11} className="text-marca" />
              {t('debug.immediate')}
            </div>

            <form
              className="flex items-start gap-1"
              onSubmit={(evento) => {
                evento.preventDefault()
                aoAvaliar()
              }}
            >
              <textarea
                data-avaliacao-input="true"
                rows={2}
                value={expressao}
                onChange={(evento) => aoMudarExpressao(evento.target.value)}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter' && !evento.shiftKey) {
                    evento.preventDefault()
                    aoAvaliar()
                    return
                  }
                  if (historicoAvaliacao.length === 0) return
                  const alvo = evento.currentTarget
                  if (
                    evento.key === 'ArrowUp' &&
                    alvo.selectionStart === 0 &&
                    alvo.selectionEnd === 0
                  ) {
                    evento.preventDefault()
                    const proximo = Math.min(
                      historicoAvaliacao.length - 1,
                      indiceHistorico + 1
                    )
                    aoDefinirExpressao(historicoAvaliacao[proximo], proximo)
                  } else if (
                    evento.key === 'ArrowDown' &&
                    indiceHistorico >= 0 &&
                    alvo.selectionStart === alvo.value.length &&
                    alvo.selectionEnd === alvo.value.length
                  ) {
                    evento.preventDefault()
                    const proximo = indiceHistorico - 1
                    aoDefinirExpressao(
                      proximo >= 0 ? historicoAvaliacao[proximo] : '',
                      proximo
                    )
                  }
                }}
                placeholder={t('debug.evaluatePlaceholderMulti')}
                disabled={!pausado || avaliando || historicoAtivo}
                className="min-h-[2.25rem] min-w-0 flex-1 resize-none rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!pausado || avaliando || historicoAtivo || !expressao.trim()}
                className="rounded border border-borda px-2 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                title={t('debug.evaluate')}
              >
                {avaliando ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  '='
                )}
              </button>
            </form>

            {historicoAtivo ? (
              <p className="mt-1 text-[9px] text-marca/80">
                {t('debug.historicalNoEval')}
              </p>
            ) : pausado && frameNoAtual ? (
              <p className="mt-1 text-[9px] text-suave/60">
                {t('debug.evaluateMultiHint')}
              </p>
            ) : null}

            {!pausado ? (
              <p className="mt-1 text-[9px] text-suave/60">
                {t('debug.evaluateHint')}
              </p>
            ) : !frameNoAtual ? (
              <p className="mt-1 text-[9px] text-alerta">
                {t('debug.evaluateCurrentFrameOnly')}
              </p>
            ) : null}

            <div className="mt-1.5 border-t border-borda/50 pt-1">
              <div className="flex items-center gap-1.5 text-[8px] font-semibold uppercase tracking-wide text-suave/70">
                <span>{t('debug.consoleLog')}</span>
                <span className="rounded bg-painel2 px-1 font-mono text-[8px]">
                  {consoleDebug.length}
                </span>
                {consoleDebug.length > 0 && (
                  <button
                    type="button"
                    onClick={aoLimparConsole}
                    title={t('debug.consoleClear')}
                    className="ml-auto rounded px-1 text-[8px] normal-case text-suave transition hover:text-erro"
                  >
                    {t('debug.clearHistory')}
                  </button>
                )}
              </div>
              {consoleDebug.length === 0 ? (
                <p className="mt-0.5 text-[9px] text-suave/60">
                  {t('debug.consoleEmpty')}
                </p>
              ) : (
                <div
                  ref={listaConsoleRef}
                  data-console="true"
                  className="mt-0.5 max-h-40 space-y-1 overflow-auto"
                >
                  {consoleDebug.map((entrada) => (
                    <div
                      key={entrada.id}
                      data-console-entrada={entrada.id}
                      className="border-l border-borda/50 pl-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => aoMudarExpressao(entrada.expressao)}
                        title={entrada.expressao}
                        className="flex w-full items-center gap-1 truncate text-left font-mono text-[9px] text-suave transition hover:text-texto"
                      >
                        <span className="shrink-0 text-marca">›</span>
                        <span className="truncate">{entrada.expressao}</span>
                      </button>
                      <div className="flex items-start gap-1 pl-2 font-mono text-[10px]">
                        {entrada.erro ? (
                          <span className="min-w-0 flex-1 break-words text-erro">
                            {entrada.erro}
                          </span>
                        ) : (
                          <>
                            <span className="min-w-0 flex-1 break-words text-texto">
                              {entrada.resultado === null
                                ? 'NULL'
                                : formatarValor(entrada.resultado)}
                            </span>
                            <button
                              type="button"
                              data-inspecionar-avaliacao="true"
                              onClick={() =>
                                aoInspecionar(
                                  entrada.expressao,
                                  moduloVisivel,
                                  entrada.resultado ?? 'NULL'
                                )
                              }
                              title={t('debug.inspectValue')}
                              aria-label={t('debug.inspectValue')}
                              className="shrink-0 rounded p-px text-suave/50 transition hover:text-marca"
                            >
                              <ScanSearch size={10} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
  )
}

function PainelLocais({
  historicoAtivo,
  frameNoAtual,
  ativo,
  variaveisVisiveis,
  variaveisExibidas,
  mudados,
  watches,
  dadosAtivos,
  moduloVisivel,
  rotulosParametros,
  pausado,
  semPausa,
  variavelEditando,
  valorVariavel,
  aoMudarValorVariavel,
  editandoVariavel,
  aoAplicarEdicao,
  aoCancelarEdicao,
  erroVariavel,
  erroDado,
  aoInspecionar,
  aoEditar,
  aoAlternarDado,
  aoAlternarWatch
}: {
  historicoAtivo: boolean
  frameNoAtual: boolean
  ativo: boolean
  variaveisVisiveis: Record<string, string | null> | null
  variaveisExibidas: Record<string, string | null> | null
  mudados: Set<string>
  watches: string[]
  dadosAtivos: Set<string>
  moduloVisivel: string
  rotulosParametros: Record<string, string>
  pausado: boolean
  semPausa: boolean
  variavelEditando: string | null
  valorVariavel: string
  aoMudarValorVariavel: (valor: string) => void
  editandoVariavel: boolean
  aoAplicarEdicao: () => void
  aoCancelarEdicao: () => void
  erroVariavel: string | null
  erroDado: string | null
  aoInspecionar: (nome: string, rotulo: string, valor: string | null | undefined) => void
  aoEditar: (nome: string) => void
  aoAlternarDado: (nome: string) => void
  aoAlternarWatch: (nome: string, rotuloParametro?: string) => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="rounded-lg border border-borda bg-fundo/40 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Eye size={11} className="text-marca" />
              {t('debug.watch')}
              {historicoAtivo ? (
                <span className="ml-auto inline-flex items-center gap-1 text-[8px] font-normal normal-case text-marca">
                  <History size={9} />
                  {t('debug.historical')}
                </span>
              ) : !frameNoAtual ? (
                <span className="ml-auto text-[8px] font-normal normal-case text-alerta">
                  {t('debug.selectedFrame')}
                </span>
              ) : ativo && variaveisVisiveis ? (
                <span className="ml-auto inline-flex items-center gap-1 text-[8px] font-normal normal-case text-ok">
                  <span className="size-1.5 animate-pulse rounded-full bg-ok" />
                  {t('debug.live')}
                </span>
              ) : null}
            </div>

            {historicoAtivo && !variaveisExibidas ? (
              <p className="text-[10px] text-suave/70">
                {t('debug.eventNoVariables')}
              </p>
            ) : !variaveisExibidas ? (
              <p className="text-[10px] text-suave/70">{t('debug.noWatch')}</p>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-x-2 gap-y-0.5 font-mono text-[10px]">
                {Object.entries(variaveisExibidas)
                  .filter(([nome]) => nome !== PARAMETRO_RETORNO_FUNCAO)
                  .map(([nome, valor]) => (
                  <FragmentoVariavel
                    key={nome}
                    nome={nome}
                    rotulo={rotulosParametros[nome] ?? nome}
                    rotuloParametro={rotulosParametros[nome]}
                    valor={formatarValor(valor)}
                    valorBruto={valor}
                    mudou={!historicoAtivo && mudados.has(nome)}
                    watchAtivo={
                      watches.includes(rotulosParametros[nome] ?? nome) ||
                      watches.includes(nome)
                    }
                    podeEditar={
                      !historicoAtivo && pausado && !semPausa && frameNoAtual
                    }
                    podeDado={
                      !historicoAtivo && pausado && !semPausa && frameNoAtual
                    }
                    aoInspecionar={aoInspecionar}
                    aoEditar={aoEditar}
                    aoAlternarDado={aoAlternarDado}
                    aoAlternarWatch={aoAlternarWatch}
                    dadoAtivo={dadosAtivos.has(`${moduloVisivel}:${nome}`)}
                  />
                  ))}
              </div>
            )}

            {!historicoAtivo && pausado && !semPausa && frameNoAtual && (
              <p className="mt-1 text-[9px] text-suave/60">
                {t('debug.dataBreakpointHint')}
              </p>
            )}
            {historicoAtivo && (
              <p className="mt-1 text-[9px] text-marca/80">
                {t('debug.historicalHint')}
              </p>
            )}
            {erroDado && (
              <p className="mt-0.5 break-words text-[9px] text-erro">
                {erroDado}
              </p>
            )}

            {!historicoAtivo && pausado && !semPausa && variavelEditando && (
              <form
                className="mt-1.5 border-t border-borda/50 pt-1.5"
                onSubmit={(evento) => {
                  evento.preventDefault()
                  aoAplicarEdicao()
                }}
              >
                <div className="flex items-center gap-1">
                  <span className="shrink-0 font-mono text-[10px] text-suave">
                    {rotulosParametros[variavelEditando] ?? variavelEditando} =
                  </span>
                  <input
                    autoFocus
                    data-edicao-variavel={variavelEditando}
                    value={valorVariavel}
                    onChange={(evento) => aoMudarValorVariavel(evento.target.value)}
                    disabled={editandoVariavel}
                    placeholder={t('debug.editVariablePlaceholder')}
                    className="min-w-0 flex-1 rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={editandoVariavel || !valorVariavel.trim()}
                    className="rounded border border-borda px-2 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                    title={t('debug.applyEdit')}
                  >
                    {editandoVariavel ? (
                      <Loader2 size={10} className="animate-spin" />
                    ) : (
                      '='
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={aoCancelarEdicao}
                    className="rounded p-1 text-suave transition hover:text-erro"
                    title={t('debug.cancel')}
                  >
                    <X size={11} />
                  </button>
                </div>
                <p className="mt-0.5 text-[9px] text-suave/60">
                  {t('debug.editVariableHint')}
                </p>
                {erroVariavel && (
                  <p className="mt-0.5 break-words text-[9px] text-erro">
                    {erroVariavel}
                  </p>
                )}
              </form>
            )}
          </section>
  )
}

function PainelParametros({
  tipo,
  comoProcedimento,
  aoMudarComoProcedimento,
  temSessao,
  preparando,
  iniciando,
  podePreencherDml,
  dmlDados,
  aoMudarDml,
  placeholderDml,
  aoPreencherDml,
  mensagemDml,
  semPausa,
  temDinamico,
  parametros,
  rotulosParametros,
  parametrosFinais,
  encerrado,
  valores,
  atualizarValor,
  retornoFuncao,
  pararEmExcecao,
  aoMudarPararEmExcecao,
  capturarExcecoes,
  manterAlteracoes,
  aoMudarManterAlteracoes,
  binlog,
  leituraNaoConfirmada,
  aoAlternarLeitura,
  testeSql,
  aoMudarTesteSql
}: {
  tipo: TipoRotina
  comoProcedimento: boolean
  aoMudarComoProcedimento: (valor: boolean) => void
  temSessao: boolean
  preparando: boolean
  iniciando: boolean
  podePreencherDml: boolean
  dmlDados: string
  aoMudarDml: (valor: string) => void
  placeholderDml: string
  aoPreencherDml: () => void
  mensagemDml: { tipo: 'ok' | 'erro' | 'alerta'; texto: string } | null
  semPausa: boolean
  temDinamico: boolean
  parametros: ParametroProcedure[]
  rotulosParametros: Record<string, string>
  parametrosFinais: EstadoDebug['parametrosFinais']
  encerrado: boolean
  valores: Record<string, string>
  atualizarValor: (nome: string, valor: string) => void
  retornoFuncao: string | null
  pararEmExcecao: boolean
  aoMudarPararEmExcecao: (valor: boolean) => void
  capturarExcecoes: boolean
  manterAlteracoes: boolean
  aoMudarManterAlteracoes: (valor: boolean) => void
  binlog: EstadoBinlog | null
  leituraNaoConfirmada: boolean
  aoAlternarLeitura: (valor: boolean) => void
  testeSql: string
  aoMudarTesteSql: (valor: string) => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="rounded-lg border border-borda bg-fundo/40 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Layers size={11} className="text-marca" />
              {t('debug.parameters')}
            </div>

            {(tipo === 'funcao' || tipo === 'trigger') && (
              <label className="mb-1.5 flex cursor-pointer items-start gap-1.5 rounded border border-borda bg-painel2/30 px-1.5 py-1 text-[10px] leading-snug text-suave">
                <input
                  type="checkbox"
                  checked={comoProcedimento}
                  disabled={temSessao || preparando || iniciando}
                  onChange={(evento) =>
                    aoMudarComoProcedimento(evento.target.checked)
                  }
                  className="mt-0.5"
                />
                <span className="min-w-0">
                  <span className="block font-medium text-texto">
                    {t(
                      tipo === 'trigger'
                        ? 'debug.triggerAsProcedure'
                        : 'debug.functionAsProcedure'
                    )}
                  </span>
                  <span className="block text-[9px] text-suave">
                    {t(
                      tipo === 'trigger'
                        ? 'debug.triggerAsProcedureHint'
                        : 'debug.functionAsProcedureHint'
                    )}
                  </span>
                </span>
              </label>
            )}
            {tipo === 'trigger' && comoProcedimento && (
              <p className="mb-1.5 rounded border border-marca/40 bg-marca/10 px-1.5 py-1 text-[9px] leading-snug text-suave">
                {t('debug.triggerParametersHint')}
              </p>
            )}
            {podePreencherDml && (
              <div className="mb-2 rounded border border-borda bg-painel2/30 p-1.5">
                <label className="mb-1 block text-[9px] font-medium uppercase tracking-wide text-suave">
                  {t('debug.dmlFill')}
                </label>
                <textarea
                  value={dmlDados}
                  onChange={(evento) => aoMudarDml(evento.target.value)}
                  rows={3}
                  disabled={temSessao}
                  placeholder={placeholderDml}
                  className="w-full resize-y rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca disabled:opacity-60"
                />
                <div className="mt-1 flex items-start gap-1.5">
                  <button
                    type="button"
                    onClick={aoPreencherDml}
                    disabled={temSessao || dmlDados.trim() === ''}
                    className="shrink-0 rounded border border-marca/40 bg-marca/10 px-2 py-0.5 text-[10px] text-marca transition hover:bg-marca/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t('debug.dmlFillButton')}
                  </button>
                  <span className="text-[9px] leading-snug text-suave/60">
                    {t('debug.dmlFillHint')}
                  </span>
                </div>
                {mensagemDml && (
                  <p
                    className={`mt-1 break-words text-[9px] ${
                      mensagemDml.tipo === 'ok'
                        ? 'text-ok'
                        : mensagemDml.tipo === 'alerta'
                          ? 'text-alerta'
                          : 'text-erro'
                    }`}
                  >
                    {mensagemDml.texto}
                  </p>
                )}
              </div>
            )}
            {semPausa && (
              <p className="mb-1.5 rounded border border-alerta/40 bg-alerta/10 px-1.5 py-1 text-[9px] leading-snug text-alerta">
                {t('debug.traceOnlyHint')}
              </p>
            )}
            {temDinamico && (
              <p className="mb-1.5 rounded border border-alerta/40 bg-alerta/10 px-1.5 py-1 text-[9px] leading-snug text-alerta">
                {t('debug.dynamicHint')}
              </p>
            )}

            {parametros.length === 0 ? (
              <p className="text-[10px] text-suave/70">
                {t('debug.noParameters')}
              </p>
            ) : (
              <div className="space-y-1.5">
                {parametros.map((parametro) => {
                  const final =
                    parametrosFinais?.[parametro.nome] ?? null
                  return (
                    <label
                      key={parametro.nome}
                      data-parametro={parametro.nome}
                      className="flex items-center gap-2 text-[10px]"
                    >
                      <span
                        className="w-24 shrink-0 truncate font-mono text-texto"
                        title={rotulosParametros[parametro.nome] ?? parametro.nome}
                      >
                        {rotulosParametros[parametro.nome] ?? parametro.nome}
                        <span className="ml-1 text-[8px] uppercase text-suave/60">
                          {parametro.modo}
                        </span>
                      </span>
                      {parametro.modo === 'OUT' ? (
                        <span className="min-w-0 flex-1 truncate rounded border border-borda/60 bg-painel2/40 px-1.5 py-1 font-mono text-suave">
                          {encerrado ? formatarValor(final) : parametro.tipo}
                        </span>
                      ) : (
                        <input
                          value={valores[parametro.nome] ?? ''}
                          onChange={(evento) =>
                            atualizarValor(parametro.nome, evento.target.value)
                          }
                          disabled={temSessao}
                          placeholder={`${parametro.tipo}${parametro.modo === 'INOUT' ? ` · ${t('debug.inoutHint')}` : ''}`}
                          className="min-w-0 flex-1 rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca disabled:opacity-60"
                        />
                      )}
                    </label>
                  )
                })}
                {!temSessao && (
                  <p className="text-[9px] text-suave/60">{t('debug.paramHint')}</p>
                )}
                {encerrado &&
                  parametrosFinais &&
                  parametros.some((parametro) => parametro.modo !== 'IN') && (
                    <div className="mt-1 border-t border-borda/50 pt-1.5">
                      <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-wider text-suave/70">
                        {t('debug.outValues')}
                      </p>
                      {Object.entries(parametrosFinais ?? {})
                        .filter(
                          ([nome]) =>
                            parametros.find(
                              (parametro) => parametro.nome === nome
                            )?.modo !== 'IN'
                        )
                        .map(([nome, valor]) => (
                          <p key={nome} className="truncate font-mono text-[9px]">
                            <span className="text-suave">{nome} = </span>
                            <span className="text-texto">
                              {formatarValor(valor)}
                            </span>
                          </p>
                        ))}
                    </div>
                  )}
              </div>
            )}
            {tipo === 'funcao' && comoProcedimento && (
              <div className="mt-1.5 flex items-center gap-2 text-[10px]">
                <span className="w-24 shrink-0 truncate text-suave">
                  {t('debug.returnValue')}
                </span>
                <span
                  data-retorno="true"
                  className="min-w-0 flex-1 truncate rounded border border-borda/60 bg-painel2/40 px-1.5 py-1 font-mono text-suave"
                >
                  {encerrado
                    ? formatarValor(retornoFuncao)
                    : t('debug.returnValuePending')}
                </span>
              </div>
            )}
            <label
              className="mt-1.5 flex items-center gap-1.5 text-[9px] text-suave"
              title={
                semPausa
                  ? t('debug.traceOnlyHint')
                  : capturarExcecoes
                    ? t('debug.breakOnSignalHint')
                    : t('debug.breakOnSignalUnsupported')
              }
            >
              <input
                type="checkbox"
                checked={pararEmExcecao}
                onChange={(evento) =>
                  aoMudarPararEmExcecao(evento.target.checked)
                }
                disabled={temSessao || !capturarExcecoes || semPausa}
                className="size-3 accent-[var(--marca)]"
              />
              {t('debug.breakOnSignal')}
            </label>
            {!capturarExcecoes && (
              <p className="text-[9px] text-suave/60">
                {t('debug.breakOnSignalUnsupported')}
              </p>
            )}

            <label
              className="flex items-start gap-1.5 text-[9px] text-alerta"
              title={t('debug.noRollbackHint')}
            >
              <input
                type="checkbox"
                checked={manterAlteracoes}
                onChange={(evento) =>
                  aoMudarManterAlteracoes(evento.target.checked)
                }
                disabled={temSessao}
                className="mt-px size-3 shrink-0 accent-[var(--alerta)]"
              />
              <span>{t('debug.noRollback')}</span>
            </label>
            {manterAlteracoes && binlog?.ligado && binlog.suprimido && (
              <p className="text-[9px] text-alerta">
                {t('debug.binlogKeptWarning')}
              </p>
            )}

            <label
              className="flex items-start gap-1.5 text-[9px] text-marca"
              title={t('debug.readUncommittedHint')}
            >
              <input
                type="checkbox"
                checked={leituraNaoConfirmada}
                onChange={(evento) =>
                  aoAlternarLeitura(evento.target.checked)
                }
                disabled={encerrado}
                className="mt-px size-3 shrink-0 accent-[var(--marca)]"
              />
              <span>{t('debug.readUncommitted')}</span>
            </label>

            {tipo === 'trigger' && !comoProcedimento && (
              <div className="space-y-1">
                <label className="block text-[9px] font-medium uppercase tracking-wide text-suave">
                  {t('debug.testSql')}
                </label>
                <textarea
                  value={testeSql}
                  onChange={(evento) => aoMudarTesteSql(evento.target.value)}
                  disabled={temSessao}
                  rows={3}
                  placeholder={t('debug.testSqlPlaceholder')}
                  className="w-full resize-y rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca disabled:opacity-60"
                />
                <p className="text-[9px] text-suave/60">
                  {t('debug.testSqlHint')}
                </p>
              </div>
            )}
          </section>
  )
}

function PainelBreakpoints({
  listaBreakpoints,
  moduloRaiz,
  breakpointSelecionado,
  aoSelecionarBreakpoint,
  breakpointsMudos,
  resumoBreakpoint,
  condicaoBreakpoint,
  aoMudarCondicao,
  hitBreakpoint,
  aoMudarHit,
  logBreakpoint,
  aoMudarLog,
  ativoBreakpoint,
  aoMudarAtivo,
  temporarioBreakpoint,
  aoMudarTemporario,
  semPausa,
  aoGravarSelecionado,
  aoRemoverSelecionado,
  blackboxTexto,
  aoMudarBlackbox
}: {
  listaBreakpoints: BreakpointDebug[]
  moduloRaiz: string
  breakpointSelecionado: string | null
  aoSelecionarBreakpoint: (chave: string) => void
  breakpointsMudos: boolean
  resumoBreakpoint: (ponto: BreakpointDebug) => string
  condicaoBreakpoint: string
  aoMudarCondicao: (valor: string) => void
  hitBreakpoint: string
  aoMudarHit: (valor: string) => void
  logBreakpoint: string
  aoMudarLog: (valor: string) => void
  ativoBreakpoint: boolean
  aoMudarAtivo: (valor: boolean) => void
  temporarioBreakpoint: boolean
  aoMudarTemporario: (valor: boolean) => void
  semPausa: boolean
  aoGravarSelecionado: () => void
  aoRemoverSelecionado: () => void
  blackboxTexto: string
  aoMudarBlackbox: (texto: string) => void
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="rounded-lg border border-borda bg-fundo/40 p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              <Circle size={9} className="text-erro" />
              {t('debug.breakpoints')}
              <span className="ml-auto font-mono text-[9px] font-normal normal-case text-suave/60">
                {listaBreakpoints.length}
              </span>
            </div>

            {listaBreakpoints.length === 0 ? (
              <p className="text-[9px] text-suave/60">
                {t('debug.breakpointsEmpty')}
              </p>
            ) : (
              <div className="space-y-0.5">
                {listaBreakpoints.map((ponto) => {
                  const chave = chaveBreakpoint(moduloRaiz, ponto.linha)
                  const selecionado = breakpointSelecionado === chave
                  return (
                    <button
                      key={chave}
                      type="button"
                      onClick={() => aoSelecionarBreakpoint(chave)}
                      className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left font-mono text-[10px] ${
                        selecionado
                          ? 'bg-marca/10 text-texto'
                          : 'text-suave hover:text-texto'
                      }`}
                    >
                      <span
                        className={`size-2 shrink-0 rounded-full bg-erro ${
                          breakpointsMudos || ponto.ativo === false
                            ? 'opacity-40'
                            : ''
                        }`}
                      />
                      <span className="w-7 shrink-0 text-suave">
                        L{ponto.linha}
                      </span>
                      <span className="truncate">
                        {resumoBreakpoint(ponto) || t('debug.breakpointEvery')}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {breakpointSelecionado && (
              <form
                className="mt-1.5 space-y-1 border-t border-borda/50 pt-1.5"
                onSubmit={(evento) => {
                  evento.preventDefault()
                  aoGravarSelecionado()
                }}
              >
                <input
                  value={condicaoBreakpoint}
                  onChange={(evento) =>
                    aoMudarCondicao(evento.target.value)
                  }
                  placeholder={t('debug.breakpointConditionPlaceholder')}
                  disabled={semPausa}
                  title={
                    semPausa ? t('debug.traceOnlyCondition') : undefined
                  }
                  className="w-full rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca disabled:opacity-60"
                />
                <div className="flex gap-1">
                  <input
                    type="number"
                    min={1}
                    value={hitBreakpoint}
                    onChange={(evento) =>
                      aoMudarHit(evento.target.value)
                    }
                    placeholder={t('debug.breakpointHitPlaceholder')}
                    className="w-24 rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca"
                  />
                  <input
                    value={logBreakpoint}
                    onChange={(evento) =>
                      aoMudarLog(evento.target.value)
                    }
                    placeholder={t('debug.breakpointLogPlaceholder')}
                    className="min-w-0 flex-1 rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[9px] text-suave">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={ativoBreakpoint}
                      onChange={(evento) =>
                        aoMudarAtivo(evento.target.checked)
                      }
                      className="size-3 accent-[var(--marca)]"
                    />
                    {t('debug.breakpointEnabled')}
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={temporarioBreakpoint}
                      onChange={(evento) =>
                        aoMudarTemporario(evento.target.checked)
                      }
                      className="size-3 accent-[var(--marca)]"
                    />
                    {t('debug.breakpointTemporary')}
                  </label>
                </div>
                <p className="text-[9px] text-suave/60">
                  {t('debug.breakpointLogHint')}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="submit"
                    className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto"
                  >
                    {t('debug.breakpointApply')}
                  </button>
                  <button
                    type="button"
                    onClick={aoRemoverSelecionado}
                    className="rounded border border-erro/40 px-2 py-1 text-[10px] text-erro transition hover:bg-erro/10"
                  >
                    {t('debug.breakpointRemove')}
                  </button>
                </div>
                <p className="text-[9px] text-suave/60">
                  {t('debug.breakpointHint')}
                </p>
              </form>
            )}

            <div className="mt-1.5 border-t border-borda/50 pt-1.5">
              <div className="mb-1 flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wide text-suave/70">
                <CircleSlash2 size={10} className="text-suave/70" />
                {t('debug.blackbox')}
              </div>
              <textarea
                data-blackbox="true"
                rows={3}
                value={blackboxTexto}
                onChange={(evento) => aoMudarBlackbox(evento.target.value)}
                placeholder={t('debug.blackboxPlaceholder')}
                className="w-full resize-none rounded border border-borda bg-painel px-1.5 py-1 font-mono text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca"
              />
              <p className="mt-0.5 text-[9px] text-suave/60">
                {t('debug.blackboxHint')}
              </p>
            </div>
          </section>
  )
}

function PainelCodigo({
  rotuloModulo,
  moduloVisivel,
  painelPrincipal,
  aoMudarPainelPrincipal,
  estado,
  pausado,
  historicoAtivo,
  eventoHistorico,
  dentroDeOutraRotina,
  aoAlternarInline,
  mostrarInline,
  temSaida,
  temporaria,
  preparando,
  codigoRef,
  linhasCodigo,
  linhasTokenizadas,
  pontosPorLinha,
  breakpoints,
  pararEmExcecao,
  pontoCursor,
  aoSelecionarLinha,
  aoAlternarBreakpoint,
  breakpointsMudos,
  tema,
  variaveisVisiveis,
  valoresInline,
  aoInspecionar,
  aoEditarFonte,
  editando,
  textoEdicao,
  aoMudarTextoEdicao,
  aoAplicarEdicao,
  aoCancelarEdicao,
  barraDebug
}: {
  rotuloModulo: (modulo: string) => string
  moduloVisivel: string
  painelPrincipal: 'codigo' | 'saida'
  aoMudarPainelPrincipal: (painel: 'codigo' | 'saida') => void
  estado: EstadoDebug | null
  pausado: boolean
  historicoAtivo: boolean
  eventoHistorico: EventoTrace | null
  dentroDeOutraRotina: boolean
  aoAlternarInline: () => void
  mostrarInline: boolean
  temSaida: boolean
  temporaria: boolean
  preparando: boolean
  codigoRef: RefObject<HTMLDivElement | null>
  linhasCodigo: string[]
  linhasTokenizadas: TokenSql[][]
  pontosPorLinha: Map<number, PontoInstrumentacao>
  breakpoints: Map<string, BreakpointDebug>
  pararEmExcecao: boolean
  pontoCursor: PontoInstrumentacao | null
  aoSelecionarLinha: (linha: number) => void
  aoAlternarBreakpoint: (linha: number) => void
  breakpointsMudos: boolean
  tema: Tema
  variaveisVisiveis: Record<string, string | null> | null
  valoresInline: Array<{ nome: string; rotulo: string; valor: string | null }>
  aoInspecionar: (titulo: string, contexto: string, valor: string) => void
  aoEditarFonte?: () => void
  /** Edição do código no próprio painel (substitui o antigo modal). */
  editando?: boolean
  textoEdicao?: string
  aoMudarTextoEdicao?: (texto: string) => void
  aoAplicarEdicao?: () => void
  aoCancelarEdicao?: () => void
  barraDebug?: ReactNode
}): JSX.Element {
  const { t } = useI18n()
  return (
<section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-borda bg-fundo/40">
          <div className="flex items-center gap-2 border-b border-borda/70 px-3 py-1.5 text-[10px] text-suave">
            <Braces size={12} className="text-marca" />
            <span className="font-semibold uppercase tracking-wider">
              {t('debug.source')}
            </span>
            <span className="truncate font-mono text-[9px] text-suave/60">
              {rotuloModulo(moduloVisivel)}
            </span>
            {painelPrincipal === 'codigo' &&
              estado?.linhaAtual !== null &&
              estado?.linhaAtual !== undefined && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono ${
                  pausado ? 'bg-alerta/15 text-alerta' : 'bg-painel2 text-suave'
                }`}
              >
                {t('debug.currentLine', { n: estado.linhaAtual })}
              </span>
            )}
            {historicoAtivo && eventoHistorico?.linha != null && (
              <span className="rounded bg-marca/15 px-1.5 py-0.5 font-mono text-marca">
                {t('debug.historicalLine', { n: eventoHistorico.linha })}
              </span>
            )}
            {dentroDeOutraRotina && painelPrincipal === 'codigo' && (
              <span className="ml-2 rounded bg-alerta/10 px-1.5 py-0.5 text-alerta">
                {t('debug.insideRoutine', {
                  nome: rotuloModulo(estado?.moduloAtual ?? '')
                })}
              </span>
            )}
            {editando ? (
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={aoCancelarEdicao}
                  className="rounded border border-borda px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-suave transition hover:text-texto"
                >
                  {t('debug.cancel')}
                </button>
                <button
                  type="button"
                  data-edit-aplicar="true"
                  onClick={aoAplicarEdicao}
                  className="rounded bg-marca px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[var(--texto-marca)] transition hover:bg-marca-forte"
                >
                  {t('debug.editRestartAction')}
                </button>
              </div>
            ) : (
              aoEditarFonte && (
                <button
                  type="button"
                  onClick={aoEditarFonte}
                  disabled={!pausado}
                  title={t('debug.editRestartTitle')}
                  className="ml-auto flex items-center gap-1 rounded border border-borda bg-painel/60 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-suave transition hover:text-texto disabled:cursor-default disabled:opacity-40"
                >
                  <Pencil size={11} />
                  {t('debug.editRestart')}
                </button>
              )
            )}
            <button
              type="button"
              onClick={aoAlternarInline}
              data-inline-toggle="true"
              aria-pressed={mostrarInline}
              title={
                mostrarInline ? t('debug.inlineHide') : t('debug.inlineShow')
              }
              className={`${aoEditarFonte ? '' : 'ml-auto '}flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition ${
                mostrarInline
                  ? 'border-marca/40 bg-marca/10 text-marca'
                  : 'border-borda bg-painel/60 text-suave hover:text-texto'
              }`}
            >
              {mostrarInline ? <Eye size={11} /> : <EyeOff size={11} />}
              {t('debug.inline')}
            </button>
            {temSaida && (
              <div className="ml-0.5 flex items-center gap-0.5 rounded border border-borda bg-painel/60 p-0.5">
                <button
                  type="button"
                  onClick={() => aoMudarPainelPrincipal('codigo')}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition ${
                    painelPrincipal === 'codigo'
                      ? 'bg-painel text-texto shadow-sm'
                      : 'text-suave hover:text-texto'
                  }`}
                >
                  {t('debug.source')}
                </button>
                <button
                  type="button"
                  onClick={() => aoMudarPainelPrincipal('saida')}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide transition ${
                    painelPrincipal === 'saida'
                      ? 'bg-painel text-texto shadow-sm'
                      : 'text-suave hover:text-texto'
                  }`}
                >
                  {t('debug.output')}
                  <span className="ml-1 font-mono text-[8px] opacity-70">
                    {estado!.resultados.length + estado!.avisos.length}
                  </span>
                </button>
              </div>

            )}
          </div>

          {temporaria && (
            <div className="flex items-start gap-1.5 border-b border-alerta/40 bg-alerta/10 px-3 py-1.5 text-[9px] leading-snug text-alerta">
              <AlertTriangle size={11} className="mt-px shrink-0" />
              <span>{t('debug.temporaryBanner')}</span>
            </div>
          )}

          {painelPrincipal === 'saida' && estado ? (
            <SaidaDebug estado={estado} />
          ) : editando ? (
            <div className="min-h-0 flex-1" data-edit-inline="true">
              <EditorSQL
                valor={textoEdicao ?? ''}
                tema={tema}
                aoMudar={(texto) => aoMudarTextoEdicao?.(texto)}
                aoExecutar={() => undefined}
              />
            </div>
          ) : (
          <div
            ref={codigoRef}
            className="min-h-0 flex-1 overflow-auto font-mono text-[11px] leading-[1.55]"
          >
            {preparando ? (
              <p className="flex items-center gap-2 p-3 text-suave">
                <Loader2 size={13} className="animate-spin text-marca" />
                {t('debug.preparing')}
              </p>
            ) : (
              linhasCodigo.map((texto, indice) => {
                const numero = indice + 1
                const ponto = pontosPorLinha.get(numero)
                const chavePonto = chaveBreakpoint(moduloVisivel, numero)
                const marcado = breakpoints.has(chavePonto)
                const detalheBreakpoint = breakpoints.get(chavePonto)
                const sinal =
                  pararEmExcecao && ponto?.tipo === 'signal'
                const atual =
                  pausado &&
                  estado?.moduloAtual === moduloVisivel &&
                  estado.linhaAtual === numero
                const cursor =
                  pontoCursor?.modulo === moduloVisivel &&
                  pontoCursor.linha === numero

                return (
                  <Fragment key={numero}>
                  <div
                    data-linha={numero}
                    className={`group flex min-w-max items-start ${
                      atual
                        ? 'bg-alerta/15'
                        : cursor
                          ? 'bg-marca/10'
                          : 'hover:bg-painel2/60'
                    }`}
                    onClick={() => aoSelecionarLinha(numero)}
                  >
                    <button
                      onClick={(evento) => {
                        evento.stopPropagation()
                        if (ponto) aoAlternarBreakpoint(numero)
                        else aoSelecionarLinha(numero)
                      }}
                      className="sticky left-0 flex w-9 shrink-0 items-center justify-end gap-1 bg-painel/80 px-1.5 py-[1px] tabular-nums text-suave/60 hover:text-texto"
                      title={
                        sinal
                          ? t('debug.signalLine', { n: numero })
                          : ponto
                            ? t('debug.breakpointLine', { n: numero })
                            : t('debug.cursorHint')
                      }
                    >
                      {atual && (
                        <span
                          data-linha-atual="true"
                          aria-hidden="true"
                          className="shrink-0"
                          style={{
                            width: 0,
                            height: 0,
                            borderTop: '6px solid transparent',
                            borderBottom: '6px solid transparent',
                            borderLeft: '9px solid #FFCC00'
                          }}
                        />
                      )}
                      {marcado ? (
                        <span
                          data-breakpoint="true"
                          className={`size-2.5 rounded-full bg-erro shadow-[0_0_0_2px_var(--painel)] ${
                            breakpointsMudos ||
                            detalheBreakpoint?.ativo === false
                              ? 'opacity-40'
                              : ''
                          }`}
                        />
                      ) : sinal ? (
                        <span className="size-1.5 rounded-full border border-alerta/70 bg-alerta/25" />
                      ) : ponto ? (
                        <span className="size-1.5 rounded-full border border-suave/30 group-hover:border-erro/60" />
                      ) : null}
                      <span className="w-4 text-right">{numero}</span>
                    </button>
                    <pre
                      className={`px-2 py-[1px] ${
                        atual ? 'font-semibold text-texto' : 'text-texto/90'
                      }`}
                    >
                      {linhasTokenizadas[indice].length === 0 ? (
                        ' '
                      ) : (
                        <LinhaCodigo
                          tokens={linhasTokenizadas[indice]}
                          tema={tema}
                          variaveis={variaveisVisiveis}
                        />
                      )}
                    </pre>
                  </div>
                  {atual && mostrarInline && valoresInline.length > 0 && (
                    <div
                      data-inline-values="true"
                      className="sticky left-0 flex w-full flex-wrap items-center gap-1 border-y border-marca/20 bg-marca/5 px-10 py-0.5 font-mono text-[9px] text-marca"
                    >
                      {valoresInline.slice(0, 6).map((item) => (
                        <button
                          type="button"
                          key={item.nome}
                          data-inline-var={item.nome}
                          onClick={() =>
                            aoInspecionar(
                              item.rotulo,
                              moduloVisivel,
                              item.valor ?? 'NULL'
                            )
                          }
                          className="flex min-w-0 max-w-[18rem] items-center gap-1 rounded bg-marca/10 px-1 py-px text-left transition hover:bg-marca/20"
                          title={`${item.rotulo} = ${item.valor ?? 'NULL'}`}
                        >
                          <span className="shrink-0 font-semibold">
                            {item.rotulo}
                          </span>
                          <span className="text-suave">=</span>
                          <span className="truncate">
                            {item.valor === null
                              ? 'NULL'
                              : formatarValor(item.valor)}
                          </span>
                        </button>
                      ))}
                      {valoresInline.length > 6 && (
                        <span className="text-suave/60">
                          +{valoresInline.length - 6}
                        </span>
                      )}
                    </div>
                  )}
                  </Fragment>
                )
              })
            )}
          </div>
          )}
            {barraDebug && (
              <div className="flex shrink-0 justify-center p-2">
                <div className="flex items-center gap-0.5 rounded-lg border border-borda bg-painel px-1 py-0.5 shadow-sm">
                  {barraDebug}
                </div>
              </div>
            )}
        </section>
  )
}

