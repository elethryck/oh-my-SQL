import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX
} from 'react'
import { FileDown } from 'lucide-react'
import type {
  EsquemaCompletacao,
  Favorito,
  PastaFavorito,
  FormatoExportacao,
  ValorCelula,
  BreakpointDebug,
  ObjetoBanco,
  PedidoEdicao,
  PedidoJanelaDebug,
  PastaConexao,
  Perfil,
  PerfilPublico,
  Preferencias,
  ResultadoEdicao,
  EncaminhamentoAtivo,
  SessaoInfo,
  StatusJanelaDebug,
  SshConfig,
  SshConfigPublico,
  TipoObjeto,
  WorkspaceSalvo
} from '@shared/tipos'
import { FONTES_EDITOR, FONTES_INTERFACE, TAMANHO_EDITOR, TAMANHO_INTERFACE } from '@shared/fontes'
import {
  formatarTamanhoArquivo,
  LIMITE_ARQUIVO_EDITOR_BYTES,
  LIMITE_ARQUIVO_EDITOR_MB
} from '@shared/arquivo'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { desembrulhar, mensagemDe } from './lib/api'
import type {
  AbaConsulta,
  Aviso,
  ConexaoAberta,
  ContextoEditor,
  HistoricoOperacao,
  OpcoesDesignerTabela,
  OrigemExecucao,
  RevisaoArvore,
  EstadoConexao,
  ExecucaoResultado
} from './tipos-ui'
import {
  adicionarLimite,
  adicionarPaginacao,
  alteraEventScheduler,
  analisarDumpSql,
  bancoDoDdl,
  bancoDoUse,
  contemDdl,
  ehDefinicao,
  instrucoesDestrutivas,
  scriptSomenteLeitura,
  temCodigo,
  tipoDoDdl
} from '@shared/sql'
import { DivisorSql } from '@shared/divisor'
import { basesDoPerfil } from '@shared/bancos'
import { opcoesTunel, resolverEncaminhamentos } from '@shared/tunel'
import { avaliarGuardaDebug } from '@shared/debug-guard'
import { suportaSignal } from '@shared/sql-versao'
import { moverItem } from '@shared/lista'
import { montarAbasSalvas } from '@shared/abas-conexao'
import { aplicarEventoProgressoLote } from '@shared/progresso-lote'
import { aplicarTema, normalizarIdTema, TEMA_PADRAO, TEMAS_NATIVOS, temaPorId } from './temas'
import { modeloCriacao, modeloTriggerTabela } from '@shared/modelos-sql'
import {
  extrairProcedureDeSql,
  gerarNomeTemporario,
  renomearProcedure,
  type TipoRotina
} from '@shared/instrumentador-procedure'
import type { ChaveI18n } from '@shared/i18n'
import {
  comandoExclusao,
  schemaDoSistema,
  type AlvoExclusao
} from '@shared/exclusao-arvore'
import { useI18n } from './i18n'
import BarraConexoes from './componentes/BarraConexoes'
import Dica from './componentes/Dica'
import BarraLateral from './componentes/BarraLateral'
import BarraSuperior from './componentes/BarraSuperior'
import PainelConexao from './componentes/PainelConexao'
import StatusBar from './componentes/StatusBar'
import BarraDebug from './componentes/BarraDebug'
import DialogoFavorito from './componentes/DialogoFavorito'
import TelaConexoes from './componentes/TelaConexoes'
import TelaFavoritos from './componentes/TelaFavoritos'
import TelaConfiguracoes from './componentes/TelaConfiguracoes'
import TelaInicial from './componentes/TelaInicial'
import DialogoCriarBanco from './componentes/DialogoCriarBanco'
import DialogoAtualizacao from './componentes/DialogoAtualizacao'
import DialogoNovidades from './componentes/DialogoNovidades'
import DialogoExplain from './componentes/DialogoExplain'
import type { EditorSQLHandle } from './componentes/EditorSQL'
import {
  converterParaExplain,
  parseExplainJson,
  parseExplainTabular,
  type NoExplain
} from '@shared/explain'
import DialogoBackup from './componentes/DialogoBackup'
import type { TelaAjudaId } from './ajuda-telas'
import DialogoTunel from './componentes/DialogoTunel'
import DockTuneis, { type TunelAtivo } from './componentes/DockTuneis'
import DialogoSenha from './componentes/DialogoSenha'
import DialogoFecharAbas from './componentes/DialogoFecharAbas'
import DialogoExcluirObjeto from './componentes/DialogoExcluirObjeto'
import { confirmar } from './componentes/ProvedorMensagem'
import DialogoConfirmarDebug from './componentes/DialogoConfirmarDebug'
import DialogoConfirmarPerigoso from './componentes/DialogoConfirmarPerigoso'
import ModalPerfil from './componentes/ModalPerfil'

// Diálogos grandes e pouco abertos no arranque: fora do bundle inicial
// (chunk só carrega no primeiro uso; parse não pesa na abertura do app).
const DialogoDesignerTabela = lazy(() => import('./componentes/DialogoDesignerTabela'))
const DialogoCopiarBanco = lazy(() => import('./componentes/DialogoCopiarBanco'))
const DialogoDumpBanco = lazy(() => import('./componentes/DialogoDumpBanco'))
const DialogoDiagnosticoBanco = lazy(() => import('./componentes/DialogoDiagnosticoBanco'))
const DialogoFlushServidor = lazy(() => import('./componentes/DialogoFlushServidor'))
const DialogoProcessos = lazy(() => import('./componentes/DialogoProcessos'))
const GerenciadorUsuarios = lazy(() => import('./componentes/GerenciadorUsuarios'))
const DialogoImportarSql = lazy(() => import('./componentes/DialogoImportarSql'))
const DialogoImportarCsv = lazy(() => import('./componentes/DialogoImportarCsv'))
const DialogoAjuda = lazy(() => import('./componentes/DialogoAjuda'))
const DialogoEditorTema = lazy(() => import('./componentes/DialogoEditorTema'))

let sequencia = 0
let sequenciaConexao = 0
const novoId = (): string => `aba-${Date.now()}-${sequencia++}`
const novoIdConexao = (): string =>
  `conexao-${Date.now()}-${sequenciaConexao++}`

/** Próximo número livre para uma consulta, considerando as abas da conexão. */
function proximoNumeroConsulta(abas: AbaConsulta[]): number {
  const numeros = abas
    .filter((aba) => aba.tipo === 'consulta')
    .map((aba) => Number(/(\d+)\s*$/.exec(aba.titulo)?.[1] ?? 0))

  return Math.max(0, ...numeros) + 1
}

const ESQUEMAS_SISTEMA = new Set(['information_schema', 'performance_schema', 'mysql', 'sys'])
const LIMITE_HISTORICO = 500

/** Linha (1-based) da posição informada no texto. */
function linhaDaPosicao(texto: string, posicao: number): number {
  const limite = Math.max(0, Math.min(posicao, texto.length))
  let linha = 1

  for (let i = 0; i < limite; i++) {
    if (texto[i] === '\n') linha++
  }

  return linha
}

/**
 * Origens de cada instrução do texto executado, na ordem do script. Mantém
 * entradas nulas para trechos sem código para o índice do mysql2 continuar
 * alinhado; o consumidor cai na origem da seleção quando não houver.
 */
function origensDasInstrucoes(
  sql: string,
  deslocamento: number,
  documento: string
): Array<ExecucaoResultado | null> {
  // Usa o mesmo divisor do main (DELIMITER + BEGIN...END), senão os índices
  // das instruções e as linhas dos erros saem deslocados em scripts com
  // procedures/triggers quebrados em blocos por DELIMITER.
  const divisor = new DivisorSql()
  const lista = divisor.adicionar(sql)
  const restante = divisor.finalizar()
  if (restante) lista.push({ tipo: 'sql', valor: restante })

  const origens: Array<ExecucaoResultado | null> = []
  let cursor = 0
  for (const comando of lista) {
    if (comando.tipo !== 'sql') continue
    const texto = comando.valor
    const posicao = sql.indexOf(texto, cursor)
    if (posicao < 0) {
      origens.push(null)
      continue
    }
    const inicioRel = posicao
    const fimRel = posicao + texto.length
    cursor = fimRel
    if (!temCodigo(texto)) {
      origens.push(null)
      continue
    }
    const inicioAbs = deslocamento + inicioRel
    origens.push({
      sql: texto,
      inicio: inicioAbs,
      fim: deslocamento + fimRel,
      linha: linhaDaPosicao(documento, inicioAbs)
    })
  }
  return origens
}

/** Executa tarefas em paralelo com limite de concorrência. */
async function emParalelo<T>(
  itens: T[],
  limite: number,
  tarefa: (item: T) => Promise<unknown>
): Promise<void> {
  let indice = 0

  const trabalhadores = Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (indice < itens.length) {
      const atual = itens[indice]
      indice += 1
      await tarefa(atual)
    }
  })

  await Promise.all(trabalhadores)
}

/** Perfil que precisa de senha digitada nesta sessão (não há senha salva). */
function precisaSenha(perfil: PerfilPublico): boolean {
  return perfil.salvarSenha === false && !perfil.temSenha
}

/** Compara SQL sem depender do fim de linha (CRLF × LF). */
function mesmoSql(a: string, b: string): boolean {
  return a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')
}

/** Aba de script com conteúdo diferente do último save/abertura. */
/**
 * Aba de edição aberta antes de `bancoFixo`: o script começa com o
 * cabeçalho `-- Edit: banco.objeto` (ou `-- Editar:`) gerado por
 * `abrirEdicao`. Serve para prender essas abas ao restaurar.
 */
function ehAbaDeEdicaoLegada(sql: string): boolean {
  return /^\s*--\s*(?:edit|editar)\s*:/i.test(sql)
}

function abaModificada(aba: AbaConsulta): boolean {
  return (
    aba.tipo === 'consulta' &&
    !mesmoSql(aba.sql, aba.sqlSalvo ?? aba.sql)
  )
}

/** Bancos que o perfil quer exibir; vazio = todos os acessíveis. */
function bancosDoPerfilVisiveis(
  perfil: PerfilPublico,
  servidor: string[]
): string[] {
  const bases = basesDoPerfil(perfil.base)
  return bases.length > 0 ? bases.filter((base) => servidor.includes(base)) : servidor
}

/** Primeiro banco da lista do perfil que existe no servidor. */
function bancoInicialDoPerfil(
  perfil: PerfilPublico,
  bancos: string[]
): string | null {
  const bases = basesDoPerfil(perfil.base)
  return (
    bases.find((base) => bancos.includes(base)) ??
    bancos.find((banco) => !ESQUEMAS_SISTEMA.has(banco.toLowerCase())) ??
    bancos[0] ??
    null
  )
}

function sshPublicoDe(
  ssh: SshConfig,
  original?: SshConfigPublico
): SshConfigPublico {
  return {
    host: ssh.host,
    porta: ssh.porta,
    usuario: ssh.usuario,
    autenticacao: ssh.autenticacao,
    chaveNome: ssh.chaveNome,
    temSenha: Boolean(ssh.senha) || Boolean(original?.temSenha),
    temChave: Boolean(ssh.chaveCaminho) || Boolean(original?.temChave),
    temPassphrase: Boolean(ssh.passphrase) || Boolean(original?.temPassphrase),
    jump: ssh.jump ? sshPublicoDe(ssh.jump, original?.jump) : undefined
  }
}

const PREFERENCIAS_PADRAO: Preferencias = {
  salvarWorkspace: true,
  restaurarWorkspace: true,
  confirmarSaida: false,
  fonteInterface: FONTES_INTERFACE[0].valor,
  tamanhoInterface: TAMANHO_INTERFACE.padrao,
  fonteEditor: FONTES_EDITOR[0].valor,
  tamanhoEditor: TAMANHO_EDITOR.padrao,
  limiteResultados: 500,
  conexoesLateral: false,
  atalhosDebug: 'classico',
  coresPersonalizadas: [],
  dumpOpcoes: {
    modo: 'ambos',
    insercoes: 'bulk',
    incluirUse: true,
    incluirDrop: true,
    fkChecks: true,
    ignorarDefiner: false,
    converterBlobHex: false,
    incluirVersao: true,
    usarMaxPacket: true,
    maxPacketMb: '64'
  },
  ultimasPastas: {}
}

const CHAVE_BREAKPOINTS = 'oh-my-sql:debug-breakpoints'

function moduloDaChaveBreakpoint(chave: string): string {
  const primeiro = chave.indexOf(':')
  if (primeiro === -1) return ''
  const resto = chave.slice(primeiro + 1)
  const segundo = resto.indexOf(':')
  if (segundo === -1) return resto
  return `${resto.slice(0, segundo)}.${resto.slice(segundo + 1)}`
}

function normalizarBreakpoint(
  valor: unknown,
  chave: string
): BreakpointDebug | null {
  if (!valor || typeof valor !== 'object') return null
  const item = valor as Record<string, unknown>
  const linha = Math.trunc(Number(item.linha))
  if (!Number.isFinite(linha) || linha <= 0) return null
  return {
    modulo:
      typeof item.modulo === 'string' && item.modulo
        ? item.modulo
        : moduloDaChaveBreakpoint(chave),
    linha,
    condicao:
      typeof item.condicao === 'string' && item.condicao.trim()
        ? item.condicao
        : null,
    ignorarAte:
      typeof item.ignorarAte === 'number' && item.ignorarAte > 0
        ? Math.trunc(item.ignorarAte)
        : null,
    log:
      typeof item.log === 'string' && item.log.trim() ? item.log : null,
    ativo: item.ativo === false ? false : true,
    temporario: item.temporario === true
  }
}

function carregarBreakpoints(): Record<string, BreakpointDebug[]> {
  try {
    const bruto = localStorage.getItem(CHAVE_BREAKPOINTS)
    if (!bruto) return {}
    const dados = JSON.parse(bruto) as unknown
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return {}
    const mapa: Record<string, BreakpointDebug[]> = {}
    for (const [chave, valor] of Object.entries(dados as Record<string, unknown>)) {
      if (!Array.isArray(valor)) continue
      const lista: BreakpointDebug[] = []
      for (const item of valor) {
        if (typeof item === 'number') {
          const linha = Math.trunc(item)
          if (linha > 0) {
            lista.push({
              modulo: moduloDaChaveBreakpoint(chave),
              linha
            })
          }
          continue
        }
        const breakpoint = normalizarBreakpoint(item, chave)
        if (breakpoint) lista.push(breakpoint)
      }
      mapa[chave] = lista
    }
    return mapa
  } catch {
    return {}
  }
}

export default function App(): JSX.Element {
  const { t } = useI18n()

  const [idTema, setIdTema] = useState<string>(() =>
    normalizarIdTema(localStorage.getItem('oh-my-sql:tema') ?? localStorage.getItem('quadro:tema'))
  )
  const [temasImportados, setTemasImportados] = useState<Tema[]>([])
  const [temasEncontrados, setTemasEncontrados] = useState<TemaEncontrado[]>([])
  const [perfis, setPerfis] = useState<PerfilPublico[]>([])
  const [conexoes, setConexoes] = useState<ConexaoAberta[]>([])
  const [historicos, setHistoricos] = useState<Record<string, HistoricoOperacao[]>>({})
  const [conexaoAtivaId, setConexaoAtivaId] = useState<string | null>(null)
  const [esquemas, setEsquemas] = useState<Record<string, EsquemaCompletacao>>({})
  /** Versão da recarga de metadados por conexão (reconexão/recarga manual). */
  const [revisaoMetadados, setRevisaoMetadados] = useState<Record<string, number>>({})
  /** Versão só do `event_scheduler` (SET GLOBAL pelo editor). */
  const [revisaoEventScheduler, setRevisaoEventScheduler] = useState<
    Record<string, number>
  >({})
  const [revisaoArvore, setRevisaoArvore] = useState<RevisaoArvore | null>(null)
  const [telaConexoes, setTelaConexoes] = useState(false)
  const [telaConfiguracoes, setTelaConfiguracoes] = useState(false)
  const [telaAjuda, setTelaAjuda] = useState<TelaAjudaId | null>(null)
  const [novidadesAberto, setNovidadesAberto] = useState(false)
  const [explainEstado, setExplainEstado] = useState<{
    carregando: boolean
    erro: string | null
    arvore: NoExplain | null
    consultaExplicada: string | null
    avisoTexto: string | null
    tabular: boolean
  } | null>(null)
  const [editorTemaAberto, setEditorTemaAberto] = useState(false)
  const [editorTemaBase, setEditorTemaBase] = useState<Tema | null>(null)
  const [temaPrevia, setTemaPrevia] = useState<Tema | null>(null)
  const [backupModo, setBackupModo] = useState<'exportar' | 'importar' | null>(null)
  const [telaFavoritos, setTelaFavoritos] = useState(false)
  const [favoritos, setFavoritos] = useState<Favorito[]>([])
  const [pastasFavoritos, setPastasFavoritos] = useState<PastaFavorito[]>([])
  const [pastasConexoes, setPastasConexoes] = useState<PastaConexao[]>([])
  const [debugJanelaStatus, setDebugJanelaStatus] =
    useState<StatusJanelaDebug | null>(null)
  const [abrindoDebug, setAbrindoDebug] = useState(false)
  const [debugConfirmacao, setDebugConfirmacao] = useState<{
    pedido: Omit<PedidoJanelaDebug, 'tema'>
    conexao: ConexaoAberta
    remotos: string[]
    producao: boolean
    chave: string
  } | null>(null)
  const hostsDebugConfirmados = useRef<Set<string>>(new Set())
  const debugConexaoId =
    debugJanelaStatus?.conexaoId ?? debugJanelaStatus?.perfilId ?? null
  const debugTravado = Boolean(
    debugConexaoId &&
      debugJanelaStatus &&
      !['done', 'error', 'cancelled'].includes(debugJanelaStatus.status)
  )
  const [breakpointsPorRotina, setBreakpointsPorRotina] = useState<
    Record<string, BreakpointDebug[]>
  >(() => carregarBreakpoints())
  const [gerenciadorUsuarios, setGerenciadorUsuarios] = useState<{
    perfilId: string
    nome: string
  } | null>(null)
  const [dialogoFavorito, setDialogoFavorito] = useState<{
    aberto: boolean
    favoritoId?: string
    titulo: string
    observacoes: string
    pastaId: string | null
    sql: string
    conexaoId?: string
    abaId?: string
  }>({ aberto: false, titulo: '', observacoes: '', pastaId: null, sql: '' })
  const [senhaPendente, setSenhaPendente] = useState<{
    perfil: PerfilPublico
    conexaoIds?: string[]
  } | null>(null)
  /** Execução destrutiva aguardando confirmação em conexão de produção. */
  const [confirmacaoPerigosa, setConfirmacaoPerigosa] = useState<{
    perfilId: string
    abaId: string
    sql: string
    destrutivas: string[]
    origem?: OrigemExecucao
    edicao: boolean
    banco: string
  } | null>(null)
  const [dumpBanco, setDumpBanco] = useState<{ perfilId: string; banco: string } | null>(null)
  const [diagnosticoBanco, setDiagnosticoBanco] = useState<{
    conexaoId: string
    banco: string
    tabela?: string
  } | null>(null)
  const [flushServidor, setFlushServidor] = useState<{
    conexaoId: string
    banco?: string
    nome: string
  } | null>(null)
  const [processosAberto, setProcessosAberto] = useState<{
    conexaoId: string
    nome: string
    threadId?: number
  } | null>(null)
  const [copiarBanco, setCopiarBanco] = useState<{ perfilId: string; banco: string } | null>(null)
  const [criarBancoDialog, setCriarBancoDialog] = useState<{
    perfilId: string
    nome: string
  } | null>(null)
  const [importarSql, setImportarSql] = useState(false)
  const [importarCsv, setImportarCsv] = useState(false)
  const [exclusao, setExclusao] = useState<AlvoExclusao | null>(null)
  const [excluindo, setExcluindo] = useState(false)
  const [designerTabela, setDesignerTabela] = useState<{
    perfilId: string
    banco: string
    tabela?: string
    opcoes?: OpcoesDesignerTabela
    charsetPadrao?: string
  } | null>(null)
  const [preferencias, setPreferencias] = useState<Preferencias>(PREFERENCIAS_PADRAO)
  const [prefsCarregadas, setPrefsCarregadas] = useState(false)
  const [modal, setModal] = useState<{
    aberto: boolean
    perfil?: PerfilPublico
    pastaInicial?: string
  }>({ aberto: false })
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [avisoExpandido, setAvisoExpandido] = useState(false)
  const [tuneisAtivos, setTuneisAtivos] = useState<
    Record<string, { host: string; porta: number }>
  >({})
  const [tuneisErros, setTuneisErros] = useState<Record<string, string>>({})
  const [tuneisDetalhes, setTuneisDetalhes] = useState<
    Record<
      string,
      {
        ativos: EncaminhamentoAtivo[]
        erros: Array<{ id: string; mensagem: string }>
      }
    >
  >({})
  const [tunelDialogo, setTunelDialogo] = useState<string | null>(null)
  /** Abas com alterações aguardando o usuário decidir salvar antes de fechar. */
  const [fechamentoPendente, setFechamentoPendente] = useState<{
    conexaoId: string
    abaIds: string[]
    fecharConexao: boolean
  } | null>(null)
  const [salvandoFechamento, setSalvandoFechamento] = useState(false)
  /** perfilId → data das abas guardadas com a conexão (selo na aba). */
  const [abasSalvasResumo, setAbasSalvasResumo] = useState<Record<string, string>>({})
  const [pronto, setPronto] = useState(false)
  const [arrastandoArquivo, setArrastandoArquivo] = useState(false)
  const [contexto, setContexto] = useState<ContextoEditor>({
    selecao: '',
    declaracao: '',
    inicio: 0,
    fim: 0
  })

  const conexoesRef = useRef<ConexaoAberta[]>([])
  /** EditorSQL da aba ativa (o duplo clique na árvore insere nele). */
  const editorAtivoRef = useRef<EditorSQLHandle | null>(null)
  /**
   * Cópia recém-duplicada ainda não confirmada (formulário aberto): salvar
   * ou conectar a mantém; cancelar descarta (ver fecharModalPerfil).
   */
  const copiaPendenteRef = useRef<string | null>(null)
  const conexaoAtivaRef = useRef<string | null>(null)
  const avisoTimer = useRef<number | null>(null)
  /** Token por aba: descarta resultados/erros de uma execução já substituída. */
  const execucoes = useRef(new Map<string, number>())
  /** Abas cuja execução foi cancelada pelo usuário (não mostrar erro). */
  const canceladas = useRef(new Set<string>())

  const iniciarExecucao = (perfilId: string, abaId: string): number => {
    const chave = `${perfilId}:${abaId}`
    const token = (execucoes.current.get(chave) ?? 0) + 1
    execucoes.current.set(chave, token)
    canceladas.current.delete(chave)
    return token
  }

  const execucaoAtual = (perfilId: string, abaId: string, token: number): boolean =>
    (execucoes.current.get(`${perfilId}:${abaId}`) ?? 0) === token

  conexoesRef.current = conexoes
  conexaoAtivaRef.current = conexaoAtivaId

  const avisar = useCallback(
    (tipo: Aviso['tipo'], texto: string, detalhes?: string[]) => {
      setAviso({ tipo, texto, detalhes })
      setAvisoExpandido(false)
      if (avisoTimer.current) window.clearTimeout(avisoTimer.current)
      avisoTimer.current = window.setTimeout(
        () => setAviso(null),
        detalhes?.length ? 15000 : 7000
      )
    },
    []
  )

  // Histórico persistente por PERFIL (historico.json no processo principal):
  // `perfilId` aqui é o id da instância (conexao.id) — resolve-se o perfil.
  const perfilIdDe = useCallback((conexaoId: string): string => {
    return (
      conexoesRef.current.find((item) => item.id === conexaoId)?.perfil.id ??
      conexaoId
    )
  }, [])

  const registrarHistorico = useCallback(
    (conexaoId: string, entrada: Omit<HistoricoOperacao, 'id' | 'em'>) => {
      const perfilId = perfilIdDe(conexaoId)
      const item: HistoricoOperacao = {
        id: novoId(),
        em: new Date().toISOString(),
        ...entrada
      }

      setHistoricos((atual) => {
        const lista = atual[perfilId] ?? []
        return {
          ...atual,
          [perfilId]: [item, ...lista].slice(0, LIMITE_HISTORICO)
        }
      })
      void window.ohMySql.historico
        .anexar(perfilId, item)
        .catch(() => undefined)
    },
    [perfilIdDe]
  )


  /*
   * A sessão caiu (túnel fechado, rede, servidor): marca a aba como fechada,
   * descarta execuções pendentes, limpa a árvore e o dock de túneis. Sem isso,
   * a interface continuaria mostrando "conectada" e os botões habilitados.
   */
  useEffect(() => {
    return window.ohMySql.conexoes.aoPerder(({ conexaoId, erro }) => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (!conexao) return

      for (const aba of conexao.abas) {
        const chave = `${conexaoId}:${aba.id}`
        execucoes.current.set(chave, (execucoes.current.get(chave) ?? 0) + 1)
      }

      setConexoes((lista) =>
        lista.map((item) =>
          item.id === conexaoId
            ? {
                ...item,
                sessao: null,
                estado: 'fechada',
                erro,
                abas: item.abas.map((aba) => ({ ...aba, executando: false }))
              }
            : item
        )
      )

      setEsquemas((atual) => {
        const prefixo = `${conexaoId}:`
        const proximo = { ...atual }
        let mudou = false

        for (const chave of Object.keys(proximo)) {
          if (!chave.startsWith(prefixo)) continue
          delete proximo[chave]
          mudou = true
        }

        return mudou ? proximo : atual
      })

      setTuneisAtivos((atual) => {
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })
      setTuneisDetalhes((atual) => {
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })

      setTuneisErros((atual) => {
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })

      avisar('erro', t('conn.lost', { name: conexao.perfil.nome }))
    })
  }, [avisar, t])

  const tema = temaPrevia ?? temaPorId(idTema, temasImportados)

  useEffect(() => {
    aplicarTema(tema)
    // Durante a prévia do editor não grava o id provisório.
    if (!temaPrevia) localStorage.setItem('oh-my-sql:tema', tema.id)
  }, [tema, temaPrevia])

  /*
   * O tamanho da interface é aplicado como escala do webContents: quase todo o
   * texto usa classes rem (text-xs, text-sm), que não herdam do font-size do
   * body. O editor compensa a escala para manter o tamanho escolhido nele.
   */
  useEffect(() => {
    const fator = Math.min(1.8, Math.max(0.7, preferencias.tamanhoInterface / 13))
    const raiz = document.documentElement

    raiz.style.setProperty('--fonte-ui', preferencias.fonteInterface)
    raiz.style.setProperty('--fonte-editor', preferencias.fonteEditor)
    raiz.style.setProperty('--tamanho-editor', `${preferencias.tamanhoEditor / fator}px`)

    window.ohMySql.app.zoom(preferencias.tamanhoInterface)
  }, [preferencias])

  // Menu Ajuda → O que há de novo? (o main avisa a janela principal).
  useEffect(() => {
    return window.ohMySql.atualizacoes.aoAbrirNovidades(() =>
      setNovidadesAberto(true)
    )
  }, [])

  // Primeira abertura depois de atualizar: mostra as notas da versão uma
  // vez (a versão vista fica no config.json); instalação nova também vê.
  useEffect(() => {
    let ativo = true
    void (async () => {
      const [config, novidades] = await Promise.all([
        window.ohMySql.config.obter().catch(() => null),
        window.ohMySql.atualizacoes.novidades().catch(() => null)
      ])
      if (!ativo || !novidades?.ok || !novidades.dados) return
      const versao = novidades.dados.versao
      if (config?.ok && config.dados.versaoNovidadesVista === versao) return
      setNovidadesAberto(true)
      void window.ohMySql.config
        .definir({ versaoNovidadesVista: versao })
        .catch(() => undefined)
    })()
    return () => {
      ativo = false
    }
  }, [])

  // Preferências vivem no config.json do processo principal (gravação síncrona).
  useEffect(() => {
    if (!prefsCarregadas) return
    // versaoNovidadesVista fica fora do round-trip: o snapshot carregado no
    // arranque traz a versão antiga e regravaria por cima do registro que o
    // efeito de novidades acabou de gravar, reabrindo o diálogo a cada
    // lançamento. Sem o campo, o processo principal preserva o atual.
    const resto = { ...preferencias }
    delete resto.versaoNovidadesVista
    void window.ohMySql.config.definir(resto)
  }, [preferencias, prefsCarregadas])

  /* ------------------------------- perfis e temas ------------------------------- */

  const recarregarPerfis = useCallback(async (): Promise<PerfilPublico[]> => {
    try {
      const [lista, pastas] = await Promise.all([
        desembrulhar(window.ohMySql.perfis.listar()),
        desembrulhar(window.ohMySql.perfis.pastas())
      ])
      setPerfis(lista)
      setPastasConexoes(pastas)
      return lista
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
      return []
    }
  }, [avisar])

  const recarregarFavoritos = useCallback(async () => {
    try {
      const [favoritos, pastas] = await Promise.all([
        desembrulhar(window.ohMySql.favoritos.listar()),
        desembrulhar(window.ohMySql.favoritos.pastas())
      ])
      setFavoritos(favoritos)
      setPastasFavoritos(pastas)
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [avisar])

  const recarregarTemas = useCallback(async () => {
    try {
      const disponiveis = await desembrulhar(window.ohMySql.temas.listar())
      setTemasImportados(disponiveis.importados)
      setTemasEncontrados(disponiveis.encontrados)
    } catch (falha) {
      console.error('Falha ao listar temas:', falha)
    }
  }, [])

  /** Reflete na interface o túnel que o processo principal abriu (ou tentou). */
  const aplicarTunelDaSessao = useCallback(
    (conexaoId: string, sessao: SessaoInfo): void => {
      setTuneisDetalhes((atual) => ({
        ...atual,
        [conexaoId]: {
          ativos: sessao.encaminhamentosAtivos ?? [],
          erros: sessao.encaminhamentosErros ?? []
        }
      }))
      if (sessao.encaminhamentoLocal) {
        setTuneisAtivos((atual) => ({
          ...atual,
          [conexaoId]: sessao.encaminhamentoLocal!
        }))
        setTuneisErros((atual) => {
          if (!(conexaoId in atual)) return atual
          const proximo = { ...atual }
          delete proximo[conexaoId]
          return proximo
        })
        avisar(
          'info',
          t('ssh.tunnelReady', {
            host: sessao.encaminhamentoLocal.host,
            porta: sessao.encaminhamentoLocal.porta
          })
        )
        return
      }

      setTuneisAtivos((atual) => {
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })
      setTuneisErros((atual) => {
        if (sessao.encaminhamentoErro) {
          return { ...atual, [conexaoId]: sessao.encaminhamentoErro }
        }
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })
      if (sessao.encaminhamentoErro) {
        avisar(
          'alerta',
          t('ssh.tunnelAutoFailed', { motivo: sessao.encaminhamentoErro })
        )
      }
    },
    [avisar, t]
  )

  /**
   * Duplica uma conexão salva (cópia feita no processo principal, com os
   * segredos) e já abre o formulário da cópia para ajustar o que muda.
   */
  const duplicarConexao = useCallback(
    async (perfil: PerfilPublico): Promise<void> => {
      try {
        const nova = await desembrulhar(window.ohMySql.perfis.duplicar(perfil.id))
        await recarregarPerfis()
        copiaPendenteRef.current = nova.id
        setModal({ aberto: true, perfil: nova })
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, recarregarPerfis]
  )

  /**
   * Fechar o formulário pelo Cancelar/X/Esc: se era uma cópia recém-
   * duplicada ainda não salva, descarta a cópia em vez de mantê-la na
   * lista. Salvar/conectar fecham por outro caminho e limpam a pendência.
   */
  const fecharModalPerfil = useCallback((): void => {
    const pendente = copiaPendenteRef.current
    copiaPendenteRef.current = null
    setModal({ aberto: false })
    if (pendente) {
      void window.ohMySql.perfis
        .remover(pendente)
        .then(() => recarregarPerfis())
        .catch(() => undefined)
    }
  }, [recarregarPerfis])

  const conectarPerfil = useCallback(
    async (
      perfil: PerfilPublico,
      conexaoId: string,
      senha?: string
    ): Promise<boolean> => {
      const alterar = (mudanca: (conexao: ConexaoAberta) => ConexaoAberta): void => {
        setConexoes((lista) =>
          lista.map((conexao) => (conexao.id === conexaoId ? mudanca(conexao) : conexao))
        )
      }

      if (!senha && precisaSenha(perfil)) {
        alterar((conexao) => ({
          ...conexao,
          sessao: null,
          estado: 'fechada',
          erro: t('form.passwordRequired')
        }))
        return false
      }

      alterar((conexao) => ({ ...conexao, estado: 'conectando', erro: undefined }))

      try {
        const sessao = await desembrulhar(
          window.ohMySql.conexoes.abrir({ ...perfil, senha }, conexaoId)
        )
        const todos = await desembrulhar(
          window.ohMySql.schema.bancos(conexaoId)
        )
        const bancos = bancosDoPerfilVisiveis(perfil, todos)
        const inicial = bancoInicialDoPerfil(perfil, bancos)

        alterar((conexao) => {
          const selecionado =
            conexao.bancoSelecionado && bancos.includes(conexao.bancoSelecionado)
              ? conexao.bancoSelecionado
              : inicial
          return {
            ...conexao,
            perfil,
            sessao,
            bancos,
            estado: 'conectada',
            erro: undefined,
            bancoSelecionado: selecionado,
            // Aba restaurada com banco que não existe mais no servidor (ex.:
            // workspace/teste antigo): cai para o selecionado em vez de
            // falhar 1049 a cada execução.
            abas: conexao.abas.map((aba) =>
              aba.banco && !aba.bancoFixo && !bancos.includes(aba.banco)
                ? { ...aba, banco: selecionado ?? undefined }
                : aba
            )
          }
        })

        setEsquemas((atual) => {
          const prefixo = `${conexaoId}:`
          const proximo = { ...atual }
          let mudou = false

          for (const chave of Object.keys(proximo)) {
            if (!chave.startsWith(prefixo)) continue
            delete proximo[chave]
            mudou = true
          }

          return mudou ? proximo : atual
        })
        setRevisaoMetadados((atual) => ({
          ...atual,
          [conexaoId]: (atual[conexaoId] ?? 0) + 1
        }))

        aplicarTunelDaSessao(conexaoId, sessao)

        return true
      } catch (falha) {
        alterar((conexao) => ({
          ...conexao,
          sessao: null,
          estado: 'fechada',
          erro: mensagemDe(falha)
        }))
        return false
      }
    },
    [aplicarTunelDaSessao, avisar, t]
  )

  const restaurarWorkspace = useCallback(
    async (
      lista: PerfilPublico[],
      estado: WorkspaceSalvo | null,
      apenasUltima = false
    ): Promise<string | null> => {
      if (lista.length === 0 || !estado || estado.conexoes.length === 0) return null

      try {
        let conexoesSalvas = estado.conexoes
        let indiceAtivo = estado.conexaoAtiva ?? 0
        let tituloRestaurado: string | null = null

        if (apenasUltima) {
          const conexao = conexoesSalvas[indiceAtivo]
          const aba = conexao?.abas[conexao.abaAtiva] ?? conexao?.abas[0]

          if (!conexao || !aba) return null

          conexoesSalvas = [{ ...conexao, abas: [aba], abaAtiva: 0 }]
          indiceAtivo = 0
          tituloRestaurado = aba.titulo
        }

        // As abas entram na tela imediatamente, todas como "conectando".
        const iniciais: ConexaoAberta[] = []
        const ativaSalva = conexoesSalvas[indiceAtivo]
        let ativaConstruida: ConexaoAberta | null = null

        for (const salva of conexoesSalvas) {
          const perfil = lista.find((item) => item.id === salva.perfilId)
          if (!perfil) continue

          const abas: AbaConsulta[] = salva.abas.map((aba) => ({
            id: novoId(),
            tipo: aba.tipo,
            titulo: aba.titulo,
            sql: aba.sql,
            sqlSalvo: aba.sql,
            banco: aba.banco,
            bancoFixo: aba.bancoFixo ?? ehAbaDeEdicaoLegada(aba.sql),
            tabela: aba.tabela,
            arquivo: aba.arquivo,
            favoritoId: aba.favoritoId,
            executando: false
          }))

          const conexao: ConexaoAberta = {
            id: novoIdConexao(),
            perfil,
            sessao: null,
            estado: 'conectando',
            bancos: [],
            bancoSelecionado: salva.bancoSelecionado,
            abas,
            abaAtiva: abas[salva.abaAtiva]?.id ?? abas[0]?.id ?? null
          }

          iniciais.push(conexao)
          if (salva === ativaSalva) ativaConstruida = conexao
        }

        if (iniciais.length === 0) return null

        // Se o perfil da conexão ativa não existe mais, cai na primeira que
        // abriu — o índice antigo não vale mais depois dos perfis ausentes.
        const ativa = ativaConstruida ?? iniciais[0]
        const prioridade = [ativa, ...iniciais.filter((conexao) => conexao !== ativa)]

        setConexoes(iniciais)
        setConexaoAtivaId(ativa.id)

        // Conecta em segundo plano: a ativa primeiro, até 4 em paralelo.
        void emParalelo(prioridade, 4, (conexao) =>
          conectarPerfil(conexao.perfil, conexao.id)
        )

        return tituloRestaurado
      } catch (falha) {
        console.error('Falha ao restaurar o workspace:', falha)
        return null
      }
    },
    [conectarPerfil]
  )

  const jaRestaurou = useRef(false)

  useEffect(() => {
    void (async () => {
      const lista = await recarregarPerfis()

      const config = await desembrulhar(window.ohMySql.config.obter()).catch(() => null)
      if (config) setPreferencias(config)
      setPrefsCarregadas(true)

      const resumoAbas = await desembrulhar(window.ohMySql.abasConexao.resumo()).catch(
        () => null
      )
      if (resumoAbas) setAbasSalvasResumo(resumoAbas)

      if (!jaRestaurou.current) {
        jaRestaurou.current = true

        const carregado = await desembrulhar(window.ohMySql.workspace.carregar()).catch(
          () => null
        )
        const estado = carregado?.workspace ?? null

        if (config?.restaurarWorkspace !== false) {
          await restaurarWorkspace(lista, estado)
        } else if (carregado?.fechamentoAbrupto && estado) {
          const titulo = await restaurarWorkspace(lista, estado, true)
          if (titulo !== null) avisar('info', t('workspace.recovered', { name: titulo }))
        }
      }

      setPronto(true)
      window.ohMySql.app.pronto()
    })()

    void recarregarTemas()
    void recarregarFavoritos()
  }, [avisar, recarregarFavoritos, recarregarPerfis, recarregarTemas, restaurarWorkspace, t])

  /* --------------------------------- conexões --------------------------------- */

  const reordenarConexao = useCallback(
    (origemId: string, destinoId: string) => {
      setConexoes((lista) => {
        const origem = lista.findIndex((conexao) => conexao.id === origemId)
        const destino = lista.findIndex((conexao) => conexao.id === destinoId)
        if (origem < 0 || destino < 0) return lista
        return moverItem(lista, origem, destino)
      })
    },
    []
  )

  const reordenarAba = useCallback(
    (conexaoId: string, origemId: string, destinoId: string) => {
      setConexoes((lista) =>
        lista.map((conexao) => {
          if (conexao.id !== conexaoId) return conexao
          const origem = conexao.abas.findIndex((aba) => aba.id === origemId)
          const destino = conexao.abas.findIndex((aba) => aba.id === destinoId)
          if (origem < 0 || destino < 0) return conexao
          return { ...conexao, abas: moverItem(conexao.abas, origem, destino) }
        })
      )
    },
    []
  )

  const atualizarConexao = useCallback(
    (conexaoId: string, mudanca: (conexao: ConexaoAberta) => ConexaoAberta) => {
      setConexoes((lista) => {
        let mudou = false
        const proxima = lista.map((conexao) => {
          if (conexao.id !== conexaoId) return conexao
          const alterada = mudanca(conexao)
          if (alterada !== conexao) mudou = true
          return alterada
        })
        // Sem mudança real, manter a referência faz o React ignorar o render.
        return mudou ? proxima : lista
      })
    },
    []
  )

  /**
   * Muda o banco da conexão e propaga para as abas de consulta: o banco da
   * aba é retrato do momento em que ela abriu (arquivo, nova consulta) e a
   * execução o prefere ao selecionado — sem propagar, trocar de banco na
   * árvore marcava o novo mas executava no antigo. Abas de objeto (dados,
   * edição de rotina via tabela) ficam presas ao próprio banco.
   */
  const aplicarBancoConexao = useCallback(
    (conexaoId: string, banco: string): void => {
      atualizarConexao(conexaoId, (conexao) => {
        const abasConsultaNoBanco = conexao.abas.every(
          (aba) =>
            aba.tipo !== 'consulta' || aba.bancoFixo === true || aba.banco === banco
        )
        if (conexao.bancoSelecionado === banco && abasConsultaNoBanco) return conexao
        return {
          ...conexao,
          bancoSelecionado: banco,
          abas: conexao.abas.map((aba) =>
            aba.tipo === 'consulta' && aba.bancoFixo !== true
              ? aba.banco === banco
                ? aba
                : // O erro era do contexto anterior (ex.: 1049 de banco
                  // dropado): com o banco novo, ele não descreve mais a aba.
                  { ...aba, banco, erro: undefined }
              : aba
          )
        }
      })
    },
    [atualizarConexao]
  )

  const atualizarAba = useCallback(
    (perfilId: string, abaId: string, mudanca: Partial<AbaConsulta>) => {
      atualizarConexao(perfilId, (conexao) => {
        const aba = conexao.abas.find((item) => item.id === abaId)
        if (!aba) return conexao
        if (Object.keys(mudanca).every((chave) => Object.is(aba[chave as keyof AbaConsulta], mudanca[chave as keyof AbaConsulta]))) {
          return conexao
        }
        return {
          ...conexao,
          abas: conexao.abas.map((item) => (item.id === abaId ? { ...item, ...mudanca } : item))
        }
      })
    },
    [atualizarConexao]
  )

  // Progresso ao vivo de execuções em lote: só aceita eventos da execução
  // atual da aba (token em `execucoes`) enquanto ela está executando.
  useEffect(() => {
    return window.ohMySql.consulta.aoProgressoLote((evento) => {
      if (!evento.abaId) return
      const chave = `${evento.perfilId}:${evento.abaId}`
      const tokenAtual = execucoes.current.get(chave)
      if (
        evento.execucaoId !== undefined &&
        evento.execucaoId !== String(tokenAtual)
      ) {
        return
      }
      const conexao = conexoesRef.current.find(
        (item) => item.id === evento.perfilId
      )
      const aba = conexao?.abas.find((item) => item.id === evento.abaId)
      if (!aba?.executando) return
      atualizarAba(evento.perfilId, evento.abaId, {
        progressoLote: aplicarEventoProgressoLote(
          aba.progressoLote,
          evento,
          performance.now()
        )
      })
    })
  }, [atualizarAba])

  const conectarSessao = useCallback(
    async (
      perfil: PerfilPublico,
      senha?: string,
      ssh?: SshConfig,
      sshAtivo?: boolean
    ): Promise<void> => {
      const conexaoId = novoIdConexao()
      const pedido: Perfil = { ...perfil, senha, ssh, sshAtivo }
      const sessao: SessaoInfo = await desembrulhar(
        window.ohMySql.conexoes.abrir(pedido, conexaoId)
      )
      const todos = await desembrulhar(window.ohMySql.schema.bancos(conexaoId))
      const bancos = bancosDoPerfilVisiveis(perfil, todos)
      const inicial = bancoInicialDoPerfil(perfil, bancos)

      // Abas guardadas com esta conexão voltam quando ela é aberta de novo —
      // a menos que outra instância do mesmo perfil já esteja aberta (aí o
      // snapshot é dela, não desta abertura). A restauração do workspace não
      // passa por aqui, então não há duplicação com ela.
      const jaAberta = conexoesRef.current.some(
        (conexao) => conexao.perfil.id === perfil.id
      )
      const guardadas = jaAberta
        ? null
        : await desembrulhar(window.ohMySql.abasConexao.obter(perfil.id)).catch(() => null)

      let abas: AbaConsulta[]
      let abaAtiva: string
      let bancoSelecionado = inicial
      if (guardadas && guardadas.abas.length > 0) {
        abas = guardadas.abas.map((aba) => ({
          id: novoId(),
          tipo: aba.tipo,
          titulo: aba.titulo,
          sql: aba.sql,
          sqlSalvo: aba.sql,
          banco: aba.banco,
          bancoFixo: aba.bancoFixo ?? ehAbaDeEdicaoLegada(aba.sql),
          tabela: aba.tabela,
          arquivo: aba.arquivo,
          favoritoId: aba.favoritoId,
          executando: false
        }))
        abaAtiva = abas[guardadas.abaAtiva]?.id ?? abas[0].id
        if (guardadas.bancoSelecionado && bancos.includes(guardadas.bancoSelecionado)) {
          bancoSelecionado = guardadas.bancoSelecionado
        }
      } else {
        const aba: AbaConsulta = {
          id: novoId(),
          tipo: 'consulta',
          titulo: t('query.name', { n: 1 }),
          sql: '',
          sqlSalvo: '',
          executando: false
        }
        abas = [aba]
        abaAtiva = aba.id
      }

      setConexoes((lista) => [
        ...lista,
        {
          id: conexaoId,
          perfil,
          sessao,
          estado: 'conectada',
          bancos,
          bancoSelecionado,
          abas,
          abaAtiva
        }
      ])
      setConexaoAtivaId(conexaoId)
      aplicarTunelDaSessao(conexaoId, sessao)
    },
    [aplicarTunelDaSessao, t]
  )

  const abrirConexao = useCallback(
    async (perfil: PerfilPublico): Promise<boolean> => {
      // Sempre cria uma nova aba/sessão, mesmo que o perfil já esteja aberto.
      if (precisaSenha(perfil)) {
        setSenhaPendente({ perfil })
        return false
      }

      try {
        await conectarSessao(perfil)
        return true
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
        return false
      }
    },
    [avisar, conectarSessao]
  )

  const fecharConexaoAgora = useCallback(
    async (conexaoId: string) => {
      await desembrulhar(window.ohMySql.conexoes.fechar(conexaoId)).catch(() => undefined)

      setConexoes((lista) => {
        const restante = lista.filter((conexao) => conexao.id !== conexaoId)

        if (conexaoAtivaRef.current === conexaoId) {
          setConexaoAtivaId(restante.at(-1)?.id ?? null)
        }

        return restante
      })

      setHistoricos((atual) => {
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })
    },
    []
  )

  /** Fecha a conexão; com alterações pendentes, pergunta antes. `forcar`
   * ignora a pergunta (remoção do perfil, descarte de workspace). */
  const fecharConexao = useCallback(
    async (conexaoId: string, forcar = false) => {
      if (debugTravado && debugConexaoId === conexaoId) {
        avisar('alerta', t('debug.lockConnection'))
        return
      }

      if (!forcar) {
        const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
        const sujas = conexao?.abas.filter(abaModificada) ?? []

        if (sujas.length > 0) {
          setFechamentoPendente({
            conexaoId,
            abaIds: sujas.map((aba) => aba.id),
            fecharConexao: true
          })
          return
        }
      }

      await fecharConexaoAgora(conexaoId)
    },
    [
      avisar,
      debugConexaoId,
      debugTravado,
      fecharConexaoAgora,
      t
    ]
  )

  /**
   * Grava as abas atuais da conexão com o perfil, fora do workspace: ao
   * reabrir o perfil elas voltam, mesmo com o workspace descartado. Devolve
   * false quando não há o que guardar (só histórico/vazio).
   */
  const salvarAbasDaConexao = useCallback(
    async (conexaoId: string): Promise<boolean> => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (!conexao) return false

      const snapshot = montarAbasSalvas(
        conexao.abas,
        conexao.bancoSelecionado,
        conexao.abaAtiva
      )
      if (!snapshot || snapshot.abas.length === 0) {
        avisar('alerta', t('tab.noTabsToSave'))
        return false
      }

      try {
        const salvo = await desembrulhar(
          window.ohMySql.abasConexao.salvar(conexao.perfil.id, snapshot)
        )
        setAbasSalvasResumo((atual) => ({ ...atual, [conexao.perfil.id]: salvo.salvoEm }))
        return true
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
        return false
      }
    },
    [avisar, t]
  )

  const esquecerAbasDaConexao = useCallback(
    async (conexaoId: string): Promise<void> => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (!conexao) return

      try {
        await desembrulhar(window.ohMySql.abasConexao.limpar(conexao.perfil.id))
        setAbasSalvasResumo((atual) => {
          const proximo = { ...atual }
          delete proximo[conexao.perfil.id]
          return proximo
        })
        avisar('info', t('tab.forgotSaved'))
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, t]
  )

  const abrirHistorico = useCallback(() => {
    const alvo = conexaoAtivaRef.current
    if (!alvo) return

    setConexoes((lista) =>
      lista.map((conexao) => {
        if (conexao.id !== alvo) return conexao

        const existente = conexao.abas.find((aba) => aba.tipo === 'historico')
        if (existente) return { ...conexao, abaAtiva: existente.id }

        const aba: AbaConsulta = {
          id: novoId(),
          tipo: 'historico',
          titulo: t('history.title'),
          sql: '',
          executando: false
        }

        return {
          ...conexao,
          abas: [...conexao.abas, aba],
          abaAtiva: aba.id
        }
      })
    )
  }, [t])

  const limparHistorico = useCallback(
    (conexaoId: string) => {
      const perfilId = perfilIdDe(conexaoId)
      setHistoricos((atual) => ({ ...atual, [perfilId]: [] }))
      void window.ohMySql.historico
        .limpar(perfilId)
        .catch(() => undefined)
      avisar('info', t('history.cleared'))
    },
    [avisar, perfilIdDe, t]
  )

  /** Reabre o SQL de uma entrada do histórico numa aba de consulta nova. */
  const abrirSqlDoHistorico = useCallback(
    (sql: string, banco?: string): void => {
      const ativa = conexaoAtivaRef.current
      if (!ativa) return
      const conexao = conexoesRef.current.find((item) => item.id === ativa)
      if (!conexao) return

      const aba: AbaConsulta = {
        id: novoId(),
        tipo: 'consulta',
        titulo: t('query.name', { n: proximoNumeroConsulta(conexao.abas) }),
        sql,
        sqlSalvo: sql,
        banco:
          banco && conexao.bancos.includes(banco)
            ? banco
            : (conexao.bancoSelecionado ?? undefined),
        executando: false
      }
      setConexoes((lista) =>
        lista.map((item) =>
          item.id === ativa
            ? { ...item, abas: [...item.abas, aba], abaAtiva: aba.id }
            : item
        )
      )
    },
    [t]
  )

  /**
   * Duplo clique na árvore: insere o nome no editor ativo; sem editor
   * montado (aba de histórico/dados), abre uma consulta nova com o texto.
   */
  const inserirTextoNoEditor = useCallback(
    (texto: string): void => {
      if (editorAtivoRef.current) {
        editorAtivoRef.current.inserir(texto)
        editorAtivoRef.current.focar()
        return
      }
      abrirSqlDoHistorico(texto)
    },
    [abrirSqlDoHistorico]
  )

  const podeSelecionarBanco = useCallback(
    (conexaoId: string, banco?: string): boolean => {
      if (!(debugTravado && debugConexaoId === conexaoId)) return true

      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (banco === undefined || conexao?.bancoSelecionado === banco) return true

      avisar('alerta', t('debug.lockDatabase'))
      return false
    },
    [avisar, debugConexaoId, debugTravado, t]
  )

  const selecionarBanco = useCallback(
    (banco: string) => {
      const ativa = conexaoAtivaRef.current
      if (!ativa) return
      if (!podeSelecionarBanco(ativa, banco)) return

      aplicarBancoConexao(ativa, banco)
    },
    [aplicarBancoConexao, podeSelecionarBanco]
  )

  const reconectar = useCallback(
    async (conexaoId: string) => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (!conexao) return

      if (debugTravado && debugConexaoId === conexaoId) {
        avisar('alerta', t('debug.lockConnection'))
        return
      }

      if (precisaSenha(conexao.perfil)) {
        setSenhaPendente({ perfil: conexao.perfil, conexaoIds: [conexao.id] })
        return
      }

      const conectou = await conectarPerfil(conexao.perfil, conexao.id)
      if (!conectou) {
        avisar('erro', t('toast.restoreFailed', { names: conexao.perfil.nome }))
      }
    },
    [avisar, conectarPerfil, debugConexaoId, debugTravado, t]
  )

  const limparEsquema = useCallback((perfilId: string): void => {
    setEsquemas((atual) => {
      const prefixo = `${perfilId}:`
      const proximo = { ...atual }
      let mudou = false

      for (const chave of Object.keys(proximo)) {
        if (!chave.startsWith(prefixo)) continue
        delete proximo[chave]
        mudou = true
      }

      return mudou ? proximo : atual
    })
  }, [])

  const recarregarBancos = useCallback(async () => {
    const ativa = conexoesRef.current.find(
      (conexao) => conexao.id === conexaoAtivaRef.current
    )
    if (!ativa?.sessao) return

    try {
      const todos = await desembrulhar(window.ohMySql.schema.bancos(ativa.id))
      const bancos = bancosDoPerfilVisiveis(ativa.perfil, todos)
      const inicial = bancoInicialDoPerfil(ativa.perfil, bancos)

      atualizarConexao(ativa.id, (conexao) => ({
        ...conexao,
        bancos,
        bancoSelecionado:
          conexao.bancoSelecionado && bancos.includes(conexao.bancoSelecionado)
            ? conexao.bancoSelecionado
            : inicial
      }))
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [atualizarConexao, avisar])

  /* ---------------------------------- abas ----------------------------------- */

  const novaConsulta = useCallback((perfilId?: string) => {
    const alvo = perfilId ?? conexaoAtivaRef.current
    if (!alvo) return

    setConexoes((lista) =>
      lista.map((conexao) => {
        if (conexao.id !== alvo) return conexao

        const aba: AbaConsulta = {
          id: novoId(),
          tipo: 'consulta',
          titulo: t('query.name', { n: proximoNumeroConsulta(conexao.abas) }),
          sql: '',
          sqlSalvo: '',
          executando: false
        }

        return { ...conexao, abas: [...conexao.abas, aba], abaAtiva: aba.id }
      })
    )
  }, [t])

  const fecharAbaAgora = useCallback((conexaoId: string, abaId: string) => {
    canceladas.current.delete(`${conexaoId}:${abaId}`)
    void window.ohMySql.consulta.fecharAba(conexaoId, abaId).catch(() => undefined)

    setConexoes((lista) =>
      lista.map((conexao) => {
        if (conexao.id !== conexaoId) return conexao

        const indice = conexao.abas.findIndex((aba) => aba.id === abaId)
        const restante = conexao.abas.filter((aba) => aba.id !== abaId)
        const proxima =
          conexao.abaAtiva === abaId
            ? (restante[Math.min(indice, restante.length - 1)]?.id ?? null)
            : conexao.abaAtiva

        return { ...conexao, abas: restante, abaAtiva: proxima }
      })
    )
  }, [])

  /** Fecha a aba; se houver alterações, deixa o usuário salvar/descartar. */
  const fecharAba = useCallback(
    (conexaoId: string, abaId: string) => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      const aba = conexao?.abas.find((item) => item.id === abaId)
      if (!conexao || !aba) return

      if (abaModificada(aba)) {
        setFechamentoPendente({
          conexaoId,
          abaIds: [abaId],
          fecharConexao: false
        })
        return
      }

      fecharAbaAgora(conexaoId, abaId)
    },
    [fecharAbaAgora]
  )

  /**
   * Destino de um texto novo (favorito, arquivo aberto ou arrastado): a aba
   * ativa de consulta **vazia** é reutilizada; ocupada ou de histórico, abre
   * nova aba — o script em andamento nunca é sobrescrito.
   */
  const abrirTextoEmAba = useCallback(
    (
      conexaoId: string,
      dados: {
        titulo: string
        sql: string
        arquivo?: string
        favoritoId?: string
        banco?: string
      },
      permitirReuso = true
    ): void => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (!conexao) return

      const aba = conexao.abas.find((item) => item.id === conexao.abaAtiva)
      if (permitirReuso && aba?.tipo === 'consulta' && !aba.sql.trim()) {
        atualizarAba(conexaoId, aba.id, {
          titulo: dados.titulo,
          sql: dados.sql,
          sqlSalvo: dados.sql,
          arquivo: dados.arquivo,
          favoritoId: dados.favoritoId
        })
        return
      }

      const nova: AbaConsulta = {
        id: novoId(),
        tipo: 'consulta',
        titulo: dados.titulo,
        sql: dados.sql,
        sqlSalvo: dados.sql,
        banco: dados.banco,
        arquivo: dados.arquivo,
        favoritoId: dados.favoritoId,
        executando: false
      }
      setConexoes((lista) =>
        lista.map((item) =>
          item.id === conexaoId
            ? { ...item, abas: [...item.abas, nova], abaAtiva: nova.id }
            : item
        )
      )
    },
    [atualizarAba]
  )

  /** Arquivos .sql soltos na janela: cada um vira aba (a 1ª pode reusar a vazia). */
  const abrirArquivosSoltos = useCallback(
    async (lista: FileList | null): Promise<void> => {
      if (!lista || lista.length === 0) return
      const conexao = conexoesRef.current.find(
        (item) => item.id === conexaoAtivaRef.current
      )
      if (!conexao?.sessao) {
        avisar('erro', t('file.needConnection'))
        return
      }

      const arquivos = [...lista].filter((arquivo) => /\.sql$/i.test(arquivo.name))
      if (arquivos.length === 0) {
        avisar('erro', t('file.dropOnlySql'))
        return
      }

      let reutilizou = false
      for (const arquivo of arquivos) {
        try {
          if (arquivo.size > LIMITE_ARQUIVO_EDITOR_BYTES) {
            const abrirMesmo = await confirmar(
              t('file.tooLarge', {
                name: arquivo.name,
                size: formatarTamanhoArquivo(arquivo.size),
                limit: `${LIMITE_ARQUIVO_EDITOR_MB} MB`
              }),
              {
                titulo: t('file.tooLargeTitle'),
                confirmar: t('file.tooLargeOpenAnyway'),
                cancelar: t('form.cancel'),
                tipo: 'warning',
                perigo: true
              }
            )
            if (!abrirMesmo) continue
          }
          const conteudo = (await arquivo.text()).replace(/^\uFEFF/, '')
          abrirTextoEmAba(
            conexao.id,
            {
              titulo: arquivo.name,
              sql: conteudo,
              arquivo: (arquivo as File & { path?: string }).path,
              banco: conexao.bancoSelecionado ?? undefined
            },
            !reutilizou
          )
          reutilizou = true
        } catch (falha) {
          avisar('erro', mensagemDe(falha))
        }
      }
    },
    [abrirTextoEmAba, avisar, t]
  )

  // Arrastar arquivo para dentro da janela abre aba(s) .sql. O drop é
  // capturado na janela (vence o drop de texto do editor); arrastar texto
  // comum segue para o editor normalmente.
  useEffect(() => {
    let profundidade = 0
    const temArquivos = (evento: DragEvent): boolean =>
      Array.from(evento.dataTransfer?.types ?? []).includes('Files')

    function aoEntrar(evento: DragEvent): void {
      if (!temArquivos(evento)) return
      profundidade++
      setArrastandoArquivo(true)
    }

    function aoSobre(evento: DragEvent): void {
      if (!temArquivos(evento)) return
      evento.preventDefault()
      if (evento.dataTransfer) evento.dataTransfer.dropEffect = 'copy'
    }

    function aoSair(evento: DragEvent): void {
      if (!temArquivos(evento)) return
      profundidade = Math.max(0, profundidade - 1)
      if (profundidade === 0) setArrastandoArquivo(false)
    }

    function aoLargar(evento: DragEvent): void {
      if (!temArquivos(evento)) return
      evento.preventDefault()
      evento.stopPropagation()
      profundidade = 0
      setArrastandoArquivo(false)
      void abrirArquivosSoltos(evento.dataTransfer?.files ?? null)
    }

    window.addEventListener('dragenter', aoEntrar)
    window.addEventListener('dragover', aoSobre)
    window.addEventListener('dragleave', aoSair)
    window.addEventListener('drop', aoLargar, true)
    return () => {
      window.removeEventListener('dragenter', aoEntrar)
      window.removeEventListener('dragover', aoSobre)
      window.removeEventListener('dragleave', aoSair)
      window.removeEventListener('drop', aoLargar, true)
    }
  }, [abrirArquivosSoltos])

  const abrirArquivoSql = useCallback(async (): Promise<void> => {
    const conexao = conexoesRef.current.find(
      (item) => item.id === conexaoAtivaRef.current
    )
    if (!conexao?.sessao) {
      avisar('erro', t('file.needConnection'))
      return
    }

    try {
      const arquivo = await desembrulhar(window.ohMySql.arquivo.abrir())
      if (!arquivo) return

      abrirTextoEmAba(conexao.id, {
        titulo: arquivo.nome,
        sql: arquivo.conteudo,
        arquivo: arquivo.caminho,
        banco: conexao.bancoSelecionado ?? undefined
      })
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [abrirTextoEmAba, avisar, t])

  const salvarArquivoAba = useCallback(
    async (conexaoId: string, abaId: string): Promise<boolean> => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      const aba = conexao?.abas.find((item) => item.id === abaId)
      if (!conexao || !aba) return false

      try {
        const salvo = await desembrulhar(
          window.ohMySql.arquivo.salvar({
            conteudo: aba.sql,
            caminho: aba.arquivo,
            nomeSugerido: /\.sql$/i.test(aba.titulo) ? aba.titulo : 'consulta.sql'
          })
        )
        if (!salvo) return false

        // Salvar em arquivo passa a ser o destino da aba; o título acompanha o
        // nome escolhido, mesmo que a aba ainda se chamasse "Query N".
        atualizarAba(conexaoId, abaId, {
          arquivo: salvo.caminho,
          titulo: salvo.nome,
          sqlSalvo: aba.sql
        })
        avisar('info', t('file.saved', { name: salvo.nome }))
        return true
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
        return false
      }
    },
    [atualizarAba, avisar, t]
  )

  const salvarAba = useCallback(
    async (conexaoId: string, abaId: string): Promise<boolean> => {
      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      const aba = conexao?.abas.find((item) => item.id === abaId)
      if (!conexao || !aba) return false

      if (!aba.arquivo && aba.favoritoId) {
        try {
          const favorito = await desembrulhar(
            window.ohMySql.favoritos.atualizarSql(aba.favoritoId, aba.sql)
          )

          if (favorito) {
            atualizarAba(conexaoId, abaId, { sqlSalvo: aba.sql })
            await recarregarFavoritos()
            avisar('info', t('favorites.saved'))
            return true
          }

          atualizarAba(conexaoId, abaId, { favoritoId: undefined })
        } catch (falha) {
          avisar('erro', mensagemDe(falha))
          return false
        }
      }

      return salvarArquivoAba(conexaoId, abaId)
    },
    [atualizarAba, avisar, recarregarFavoritos, salvarArquivoAba, t]
  )

  /** Salva (quando pedido) e conclui o fechamento de abas/conexão pendente. */
  const concluirFechamento = useCallback(
    async (salvar: boolean): Promise<void> => {
      const pendente = fechamentoPendente
      if (!pendente || salvandoFechamento) return

      if (salvar) {
        setSalvandoFechamento(true)
        try {
          for (const abaId of pendente.abaIds) {
            const salvou = await salvarAba(pendente.conexaoId, abaId)
            if (!salvou) return
          }
        } finally {
          setSalvandoFechamento(false)
        }
      }

      setFechamentoPendente(null)

      if (pendente.fecharConexao) {
        await fecharConexaoAgora(pendente.conexaoId)
        return
      }

      for (const abaId of pendente.abaIds) {
        fecharAbaAgora(pendente.conexaoId, abaId)
      }
    },
    [
      fechamentoPendente,
      fecharAbaAgora,
      fecharConexaoAgora,
      salvarAba,
      salvandoFechamento
    ]
  )

  /** Salva as abas na conexão (sem gravar arquivo) e fecha a conexão. */
  const concluirFechamentoNaConexao = useCallback(async (): Promise<void> => {
    const pendente = fechamentoPendente
    if (!pendente?.fecharConexao || salvandoFechamento) return

    setSalvandoFechamento(true)
    try {
      const salvou = await salvarAbasDaConexao(pendente.conexaoId)
      if (!salvou) return
    } finally {
      setSalvandoFechamento(false)
    }

    setFechamentoPendente(null)
    avisar('info', t('tab.savedToConnection'))
    await fecharConexaoAgora(pendente.conexaoId)
  }, [
    avisar,
    fechamentoPendente,
    fecharConexaoAgora,
    salvarAbasDaConexao,
    salvandoFechamento,
    t
  ])

  /** A sessão já teve alguma conexão aberta? (ver guarda de workspace vazio) */
  const jaTeveConexao = useRef(false)

  const montarWorkspaceAtual = useCallback((): WorkspaceSalvo => {
    const indiceAtivo = conexoes.findIndex((conexao) => conexao.id === conexaoAtivaId)

    return {
      versao: 1,
      conexaoAtiva: conexoes.length === 0 ? null : Math.max(0, indiceAtivo),
      conexoes: conexoes.map((conexao) => {
        // O histórico é de sessão; não entra no workspace nem é restaurado.
        const abas = conexao.abas.filter((aba) => aba.tipo !== 'historico')

        return {
          perfilId: conexao.perfil.id,
          bancoSelecionado: conexao.bancoSelecionado,
          abaAtiva: Math.max(0, abas.findIndex((aba) => aba.id === conexao.abaAtiva)),
          abas: abas.map((aba) => ({
            tipo: aba.tipo as 'consulta' | 'dados',
            titulo: aba.titulo,
            sql: aba.sql,
            banco: aba.banco,
            bancoFixo: aba.bancoFixo,
            tabela: aba.tabela,
            arquivo: aba.arquivo,
            favoritoId: aba.favoritoId
          }))
        }
      })
    }
  }, [conexaoAtivaId, conexoes])

  // Identidade estável: a versão acima muda a cada tecla (dep `conexoes`),
  // o que reinscrevia efeitos/listeners. Este wrapper lê sempre o snapshot
  // mais recente através da ref.
  const montarWorkspaceRef = useRef(montarWorkspaceAtual)
  montarWorkspaceRef.current = montarWorkspaceAtual
  const montarWorkspace = useCallback((): WorkspaceSalvo => montarWorkspaceRef.current(), [])

  // Grava o snapshot atual a cada execução, independentemente das preferências
  // de workspace: é a proteção contra queda de energia/travamento.
  useEffect(() => {
    if (conexoes.length > 0) jaTeveConexao.current = true
  }, [conexoes])

  /**
   * Salvar um workspace sem conexões só faz sentido se esta sessão teve
   * conexões e o usuário as fechou. Antes disso (restauração em andamento,
   * reload, crash) gravar vazio apagaria o arquivo do usuário.
   */
  const podeSalvarVazio = useCallback(
    () => conexoes.length > 0 || jaTeveConexao.current,
    [conexoes]
  )

  const protegerWorkspace = useCallback(() => {
    window.ohMySql.workspace.salvar(montarWorkspace())
  }, [montarWorkspace])

  const executarAba = useCallback(
    async (
      perfilId: string,
      abaId: string,
      sqlInformado?: string,
      origem?: OrigemExecucao,
      edicao = false,
      registrar = true,
      confirmado = false
    ) => {
      const conexao = conexoesRef.current.find((item) => item.id === perfilId)
      const aba = conexao?.abas.find((item) => item.id === abaId)
      const sql = (sqlInformado ?? aba?.sql ?? '').trim()

      if (!conexao?.sessao || !sql) return

      // Produção: instrução destrutiva só roda depois de confirmar no diálogo
      // (a recarga pós-edição da grade não passa por aqui — registrar=false).
      if (!confirmado && registrar && conexao.perfil.producao) {
        const destrutivas = instrucoesDestrutivas(sql)
        if (destrutivas.length > 0) {
          setConfirmacaoPerigosa({
            perfilId,
            abaId,
            sql,
            destrutivas,
            origem,
            edicao,
            banco: aba?.banco ?? conexao.bancoSelecionado ?? ''
          })
          return
        }
      }

      // Guarda o intervalo do texto realmente executado (sem espaços nas
      // pontas) para conseguir localizá-lo no editor depois.
      let sqlInicio: number | undefined
      let sqlFim: number | undefined
      let sqlLinha: number | undefined

      if (origem && aba) {
        const bruto = aba.sql.slice(origem.inicio, origem.fim)
        const inicioAjustado = origem.inicio + (bruto.length - bruto.trimStart().length)
        const fimAjustado = origem.fim - (bruto.length - bruto.trimEnd().length)

        sqlInicio = Math.min(origem.fim, inicioAjustado)
        sqlFim = Math.max(sqlInicio, fimAjustado)
        sqlLinha = linhaDaPosicao(aba.sql, sqlInicio)
      }

      const origensComando = origensDasInstrucoes(
        sql,
        sqlInicio ?? 0,
        aba?.sql ?? sql
      )
      const origemPadrao: ExecucaoResultado = {
        sql,
        inicio: sqlInicio,
        fim: sqlFim,
        linha: sqlLinha
      }

      protegerWorkspace()
      const token = iniciarExecucao(perfilId, abaId)
      atualizarAba(perfilId, abaId, {
        executando: true,
        resultado: undefined,
        resultadosOrigem: undefined,
        erro: undefined,
        errosExecucao: undefined,
        progressoLote: undefined
      })

      const bancosDaConexao = conexao.bancoSelecionado
      const banco = aba?.banco ?? bancosDaConexao ?? undefined
      // Paginação: a página 1 é o estado de uma execução nova; a recarga e as
      // setas usam `reexecutarComPaginacao` (preserva a página).
      const paginacaoBase = aba?.paginacao
        ? { ...aba.paginacao, pagina: 1 }
        : undefined
      const sqlPaginado = paginacaoBase
        ? adicionarPaginacao(
            sql,
            paginacaoBase.tamanho + 1,
            0
          )
        : null
      const sqlParaExecutar = sqlPaginado ?? sql
      const limitePedido = sqlPaginado ? 0 : preferencias.limiteResultados

      const ddl = contemDdl(sql)
      const mexeScheduler = alteraEventScheduler(sql)
      // Scripts colados também passam pelo executor seguro quando há DDL.
      // Scripts com DELIMITER não são reconhecidos por contemDdl, então a
      // diretiva também força o caminho seguro.
      const scriptSeguro = ddl || /^\s*delimiter\b/im.test(sql)
      const inicioExecucao = performance.now()

      try {
        const resultado = scriptSeguro
          ? await desembrulhar(
              window.ohMySql.consulta.executarScriptSeguro({
                perfilId,
                abaId,
                sql: sqlParaExecutar,
                limite: limitePedido,
                banco,
                execucaoId: String(token)
              })
            )
          : await desembrulhar(
              window.ohMySql.consulta.executar({
                perfilId,
                abaId,
                sql: sqlParaExecutar,
                limite: limitePedido,
                banco,
                execucaoId: String(token)
              })
            )
        if (!execucaoAtual(perfilId, abaId, token)) return
        if (canceladas.current.delete(`${perfilId}:${abaId}`)) {
          atualizarAba(perfilId, abaId, {
            executando: false,
            progressoLote: undefined
          })
          return
        }

        let resultadoFinal = resultado
        let paginacaoFinal = paginacaoBase
        if (paginacaoBase) {
          if (sqlPaginado && !resultado.resultados?.length) {
            const temProxima = resultado.linhas.length > paginacaoBase.tamanho
            resultadoFinal = {
              ...resultado,
              linhas: resultado.linhas.slice(0, paginacaoBase.tamanho),
              truncado: temProxima
            }
            paginacaoFinal = { ...paginacaoBase, temProxima }
          } else {
            // A instrução deixou de ser paginável: volta ao modo normal.
            paginacaoFinal = undefined
          }
        }

        const resultadosDoComando = resultadoFinal.resultados?.length
          ? resultadoFinal.resultados
          : [resultadoFinal]
        const origensResultado = resultadosDoComando.map((item, indice) => {
          const indiceOrigem = item.indiceComando ?? indice
          // Um CALL pode devolver vários conjuntos; o índice da parte pode
          // passar do número de instruções. Cai na última origem conhecida
          // antes de voltar para o começo da seleção.
          const origemComando =
            origensComando[indiceOrigem] ??
            origensComando[
              Math.min(indiceOrigem, origensComando.length - 1)
            ] ??
            origensComando[0] ??
            origemPadrao
          return origemComando
        })
        const totalLinhas = resultadoFinal.resultados?.length
          ? resultadoFinal.resultados.reduce(
              (soma, item) => soma + item.linhas.length,
              0
            )
          : resultadoFinal.linhas.length

        const errosExecucao = resultadoFinal.erros?.map((erroItem) => {
          const origemErro =
            origensComando[erroItem.indice] ??
            origensComando[Math.min(erroItem.indice, origensComando.length - 1)] ??
            origensComando[0] ??
            origemPadrao
          return {
            linha: origemErro.linha,
            declaracao: erroItem.declaracao,
            mensagem: erroItem.mensagem
          }
        })

        atualizarAba(perfilId, abaId, {
          executando: false,
          resultado: resultadoFinal,
          resultadosOrigem: origensResultado,
          errosExecucao,
          sqlResultado: sql,
          sqlInicio,
          sqlFim,
          sqlLinha,
          edicaoAutomatica: edicao,
          bancoResultado: banco,
          // SHOW CREATE: a definição é texto (uma linha na grade era ilegível).
          // Nas demais execuções mantém a escolha da aba (grade por padrão).
          modoResultado: ehDefinicao(sql) ? 'texto' : aba?.modoResultado,
          paginacao: paginacaoFinal,
          progressoLote: undefined
        })

        // `USE banco` muda o contexto da conexão: a árvore e a aba acompanham
        // (antes o banco executado mudava no servidor e a árvore ficava no
        // anterior; a próxima consulta voltava para o banco velho).
        const bancoUso = bancoDoUse(sql)
        if (bancoUso && podeSelecionarBanco(perfilId, bancoUso)) {
          const atual = conexoesRef.current.find((item) => item.id === perfilId)
          const nomeReal = atual?.bancos.find(
            (nome) => nome.toLowerCase() === bancoUso.toLowerCase()
          )
          if (nomeReal) {
            aplicarBancoConexao(perfilId, nomeReal)
          }
        }

        if (mexeScheduler) {
          setRevisaoEventScheduler((atual) => ({
            ...atual,
            [perfilId]: (atual[perfilId] ?? 0) + 1
          }))
        }

        if (registrar) {
          registrarHistorico(perfilId, {
            origem: 'editor',
            banco,
            sql,
            sucesso: !resultadoFinal.erros?.length,
            tempoMs:
              resultadoFinal.tempoMs ||
              Math.max(1, Math.round(performance.now() - inicioExecucao)),
            linhas: resultadoFinal.linhasAfetadas ?? totalLinhas,
            aviso:
              resultadoFinal.aviso ??
              (resultadoFinal.erros?.length
                ? t('query.batchSummary', {
                    ok:
                      resultadoFinal.comandos -
                      resultadoFinal.erros.length -
                      (resultadoFinal.restantes ?? 0),
                    total: resultadoFinal.comandos,
                    falhas: resultadoFinal.erros.length
                  })
                : undefined)
          })
        }
      } catch (falha) {
        if (execucaoAtual(perfilId, abaId, token)) {
          const cancelada = canceladas.current.delete(`${perfilId}:${abaId}`)
          atualizarAba(
            perfilId,
            abaId,
            cancelada
              ? { executando: false, progressoLote: undefined }
              : {
                  executando: false,
                  erro: mensagemDe(falha),
                  progressoLote: undefined
                }
          )

          if (!cancelada) {
            const morto = /Unknown database '([^']+)'/i.exec(mensagemDe(falha))?.[1]
            if (morto) {
              void (async () => {
                try {
                  const lista = await desembrulhar(
                    window.ohMySql.schema.bancos(perfilId)
                  )
                  const atual = conexoesRef.current.find(
                    (item) => item.id === perfilId
                  )
                  const selecao =
                    atual?.bancoSelecionado &&
                    atual.bancoSelecionado !== morto &&
                    lista.includes(atual.bancoSelecionado)
                      ? atual.bancoSelecionado
                      : null
                  atualizarConexao(perfilId, (conexao) => ({
                    ...conexao,
                    bancos: lista,
                    bancoSelecionado: selecao,
                    abas: conexao.abas.map((aba) =>
                      aba.banco === morto && !aba.bancoFixo
                        ? { ...aba, banco: selecao ?? undefined }
                        : aba
                    )
                  }))
                  if (selecao) {
                    setRevisaoArvore((revisao) => ({
                      perfilId,
                      banco: selecao,
                      versao: (revisao?.versao ?? 0) + 1
                    }))
                  }
                } catch {
                  // O erro original já está na aba; a lista se recupera
                  // no próximo reload.
                }
              })()
            }
          }

          if (registrar && !cancelada) {
            registrarHistorico(perfilId, {
              origem: 'editor',
              banco,
              sql,
              sucesso: false,
              tempoMs: Math.max(
                1,
                Math.round(performance.now() - inicioExecucao)
              ),
              erro: mensagemDe(falha)
            })
          }
        }
      } finally {
        // CREATE/DROP/ALTER/RENAME mudam a lista de objetos; recarrega a base
        // afetada e invalida o cache de autocomplete.
        if (ddl) {
          const analiseBanco = analisarDumpSql(sql)
          const criados = analiseBanco.bancosCriados
          const apagados = analiseBanco.bancosApagados

          if (criados.length > 0 || apagados.length > 0) {
            // CREATE/DROP DATABASE muda a lista de bancos da conexão:
            // relê a lista (e limpa a seleção se o banco sumiu), senão o nó
            // criado não aparece e o dropado fica pedindo leitura até o
            // erro 1049 grudar na árvore. O esquema em cache dos dois sai.
            setEsquemas((atual) => {
              const proximo = { ...atual }
              let mudou = false
              for (const nomeBanco of [...criados, ...apagados]) {
                const chave = `${perfilId}:${nomeBanco}`
                if (chave in proximo) {
                  delete proximo[chave]
                  mudou = true
                }
              }
              return mudou ? proximo : atual
            })
            void (async () => {
              try {
                const lista = await desembrulhar(
                  window.ohMySql.schema.bancos(perfilId)
                )
                atualizarConexao(perfilId, (atual) => ({
                  ...atual,
                  bancos: lista,
                  bancoSelecionado:
                    atual.bancoSelecionado &&
                    lista.includes(atual.bancoSelecionado)
                      ? atual.bancoSelecionado
                      : null
                }))
              } catch {
                // A árvore se recupera no próximo recarregar manual.
              }
            })()
          }

          const bancoDdl = bancoDoDdl(sql, banco ?? conexao.bancoSelecionado ?? null)
          const tipo = tipoDoDdl(sql) ?? undefined
          // DROP DATABASE: revisar o banco apagado é pedir leitura dele
          // (erro grudado); revisa o contexto que sobrou.
          const bancoRevisao =
            bancoDdl && apagados.includes(bancoDdl)
              ? (banco ?? conexao.bancoSelecionado ?? null)
              : bancoDdl

          if (bancoRevisao && !apagados.includes(bancoRevisao)) {
            setRevisaoArvore((atual) => ({
              perfilId,
              banco: bancoRevisao,
              tipo,
              versao: (atual?.versao ?? 0) + 1
            }))

            setEsquemas((atual) => {
              const chave = `${perfilId}:${bancoRevisao}`
              if (!(chave in atual)) return atual
              const proximo = { ...atual }
              delete proximo[chave]
              return proximo
            })
          }
        }
      }
    },
    [
      atualizarAba,
      atualizarConexao,
      preferencias.limiteResultados,
      protegerWorkspace,
      registrarHistorico
    ]
  )

  /**
   * Reexecuta o SQL que gerou o resultado atual, mantendo a origem
   * (linha/seleção) e o modo de edição da grade. Usado pelo reload da grade.
   */
  const mudarModoResultado = useCallback(
    (abaId: string, modo: 'grade' | 'texto') => {
      const perfilId = conexaoAtivaRef.current
      if (!perfilId) return
      atualizarAba(perfilId, abaId, { modoResultado: modo })
    },
    [atualizarAba]
  )

  /**
   * Reexecuta o SQL do resultado (recarga, troca de página/limite ou ligar a
   * paginação), preservando a página e cortando a linha extra que detecta a
   * próxima.
   */
  const reexecutarComPaginacao = useCallback(
    async (
      perfilId: string,
      abaId: string,
      mudanca: Partial<AbaConsulta> = {}
    ): Promise<void> => {
      const conexao = conexoesRef.current.find((item) => item.id === perfilId)
      const aba = conexao?.abas.find((item) => item.id === abaId)
      if (!conexao?.sessao || !aba?.sqlResultado) return

      const proxima = { ...aba, ...mudanca }
      const paginacao = proxima.paginacao
      const sqlPaginado = paginacao
        ? adicionarPaginacao(
            aba.sqlResultado,
            paginacao.tamanho + 1,
            (Math.max(1, paginacao.pagina) - 1) * paginacao.tamanho
          )
        : null
      const ajuste: Partial<AbaConsulta> = { ...mudanca }
      if (paginacao && !sqlPaginado) ajuste.paginacao = undefined

      const token = iniciarExecucao(perfilId, abaId)
      atualizarAba(perfilId, abaId, {
        ...ajuste,
        executando: true,
        resultado: undefined,
        resultadosOrigem: undefined,
        erro: undefined,
        errosExecucao: undefined,
        progressoLote: undefined
      })

      try {
        const resultado = await desembrulhar(
          window.ohMySql.consulta.executar({
            perfilId,
            abaId,
            sql: sqlPaginado ?? aba.sqlResultado,
            limite: sqlPaginado ? 0 : preferencias.limiteResultados,
            banco:
              aba.bancoResultado ?? aba.banco ?? conexao.bancoSelecionado ?? undefined,
            execucaoId: String(token)
          })
        )

        if (!execucaoAtual(perfilId, abaId, token)) return

        if (sqlPaginado && paginacao) {
          const temProxima = resultado.linhas.length > paginacao.tamanho
          atualizarAba(perfilId, abaId, {
            executando: false,
            resultado: {
              ...resultado,
              linhas: resultado.linhas.slice(0, paginacao.tamanho),
              truncado: temProxima
            },
            paginacao: { ...paginacao, pagina: Math.max(1, paginacao.pagina), temProxima },
            progressoLote: undefined
          })
        } else {
          atualizarAba(perfilId, abaId, {
            executando: false,
            resultado,
            progressoLote: undefined
          })
        }
      } catch (falha) {
        if (execucaoAtual(perfilId, abaId, token)) {
          atualizarAba(perfilId, abaId, {
            executando: false,
            erro: mensagemDe(falha),
            progressoLote: undefined
          })
        }
      }
    },
    [atualizarAba, preferencias.limiteResultados]
  )

  const reexecutarResultado = useCallback(
    async (perfilId: string, abaId: string): Promise<void> => {
      await reexecutarComPaginacao(perfilId, abaId)
    },
    [reexecutarComPaginacao]
  )

  /** Liga/desliga a paginação do resultado e reexecuta a partir da página 1. */
  const alternarPaginacao = useCallback(
    async (abaId: string, ativa: boolean): Promise<void> => {
      const perfilId = conexaoAtivaRef.current
      if (!perfilId) return
      const tamanho =
        preferencias.limiteResultados > 0 ? preferencias.limiteResultados : 500
      await reexecutarComPaginacao(perfilId, abaId, {
        paginacao: ativa ? { pagina: 1, tamanho } : undefined
      })
    },
    [preferencias.limiteResultados, reexecutarComPaginacao]
  )

  const mudarPagina = useCallback(
    async (abaId: string, pagina: number): Promise<void> => {
      const perfilId = conexaoAtivaRef.current
      if (!perfilId) return
      const aba = conexoesRef.current
        .find((item) => item.id === perfilId)
        ?.abas.find((item) => item.id === abaId)
      if (!aba?.paginacao || pagina < 1) return
      await reexecutarComPaginacao(perfilId, abaId, {
        paginacao: { ...aba.paginacao, pagina }
      })
    },
    [reexecutarComPaginacao]
  )

  /**
   * Reexecuta o SQL que gerou o resultado atual só para aplicar outro limite de
   * linhas, mantendo a origem (linha/seleção) e o modo de edição da grade.
   */
  const reexecutarComLimite = useCallback(
    async (perfilId: string, abaId: string, limite: number) => {
      const conexao = conexoesRef.current.find((item) => item.id === perfilId)
      const aba = conexao?.abas.find((item) => item.id === abaId)

      if (!conexao?.sessao || !aba?.sqlResultado) return

      // Com paginação, o campo "Linhas" vira o tamanho da página.
      if (aba.paginacao) {
        await reexecutarComPaginacao(perfilId, abaId, {
          paginacao: {
            ...aba.paginacao,
            tamanho: limite > 0 ? limite : aba.paginacao.tamanho,
            pagina: 1
          }
        })
        return
      }

      if (
        !adicionarLimite(aba.sqlResultado, 1) &&
        !scriptSomenteLeitura(aba.sqlResultado)
      ) {
        return
      }

      const token = iniciarExecucao(perfilId, abaId)
      atualizarAba(perfilId, abaId, {
        executando: true,
        resultado: undefined,
        resultadosOrigem: undefined,
        erro: undefined,
        errosExecucao: undefined,
        progressoLote: undefined
      })

      try {
        const resultado = await desembrulhar(
          window.ohMySql.consulta.executar({
            perfilId,
            abaId,
            sql: aba.sqlResultado,
            limite,
            banco: aba.bancoResultado ?? aba.banco ?? conexao.bancoSelecionado ?? undefined,
            execucaoId: String(token)
          })
        )

        if (!execucaoAtual(perfilId, abaId, token)) return
        atualizarAba(perfilId, abaId, {
          executando: false,
          resultado,
          progressoLote: undefined
        })
      } catch (falha) {
        if (execucaoAtual(perfilId, abaId, token)) {
          atualizarAba(perfilId, abaId, {
            executando: false,
            erro: mensagemDe(falha),
            progressoLote: undefined
          })
        }
      }
    },
    [atualizarAba, reexecutarComPaginacao]
  )

  const mudarLimiteResultados = useCallback(
    async (limite: number): Promise<void> => {
      const normalizado = Math.max(0, Math.floor(limite))
      setPreferencias((atual) =>
        atual.limiteResultados === normalizado
          ? atual
          : { ...atual, limiteResultados: normalizado }
      )

      const conexao = conexoesRef.current.find(
        (item) => item.id === conexaoAtivaRef.current
      )
      const aba = conexao?.abas.find((item) => item.id === conexao.abaAtiva)
      if (!conexao || !aba) return

      await reexecutarComLimite(conexao.id, aba.id, normalizado)
    },
    [reexecutarComLimite]
  )

  const ajustarZoomInterface = useCallback((delta: number): void => {
    setPreferencias((atual) => {
      const tamanho = Math.max(
        TAMANHO_INTERFACE.minimo,
        Math.min(TAMANHO_INTERFACE.maximo, atual.tamanhoInterface + delta)
      )
      return tamanho === atual.tamanhoInterface
        ? atual
        : { ...atual, tamanhoInterface: tamanho }
    })
  }, [])

  const ajustarZoomEditor = useCallback((delta: number): void => {
    setPreferencias((atual) => {
      const tamanho = Math.max(
        TAMANHO_EDITOR.minimo,
        Math.min(TAMANHO_EDITOR.maximo, atual.tamanhoEditor + delta)
      )
      return tamanho === atual.tamanhoEditor
        ? atual
        : { ...atual, tamanhoEditor: tamanho }
    })
  }, [])

  const abrirTabela = useCallback(
    (banco: string, tabela: string) => {
      const alvo = conexaoAtivaRef.current
      if (!alvo || !conexoesRef.current.find((c) => c.id === alvo)?.sessao) return
      if (!podeSelecionarBanco(alvo, banco)) return

      const aba: AbaConsulta = {
        id: novoId(),
        tipo: 'dados',
        titulo: `${banco}.${tabela}`,
        sql: `SELECT *\n  FROM \`${banco}\`.\`${tabela}\`;`,
        banco,
        tabela,
        executando: false
      }

      setConexoes((lista) =>
        lista.map((conexao) =>
          conexao.id === alvo
            ? {
                ...conexao,
                bancoSelecionado: banco,
                abas: [...conexao.abas, aba],
                abaAtiva: aba.id
              }
            : conexao
        )
      )

      void executarAba(alvo, aba.id, aba.sql, { inicio: 0, fim: aba.sql.length }, true)
    },
    [executarAba, podeSelecionarBanco]
  )

  const abrirDefinicao = useCallback(
    (banco: string, objeto: ObjetoBanco) => {
      const alvo = conexaoAtivaRef.current
      if (!alvo || !conexoesRef.current.find((c) => c.id === alvo)?.sessao) return
      if (!podeSelecionarBanco(alvo, banco)) return

      const verbo: Record<TipoObjeto, string> = {
        tabela: 'TABLE',
        view: 'VIEW',
        procedimento: 'PROCEDURE',
        funcao: 'FUNCTION',
        trigger: 'TRIGGER',
        evento: 'EVENT'
      }

      const sql = `SHOW CREATE ${verbo[objeto.tipo]} \`${banco}\`.\`${objeto.nome}\`;`
      const aba: AbaConsulta = {
        id: novoId(),
        tipo: 'consulta',
        titulo: `${banco}.${objeto.nome}`,
        sql,
        sqlSalvo: sql,
        banco,
        executando: false
      }

      setConexoes((lista) =>
        lista.map((conexao) =>
          conexao.id === alvo
            ? {
                ...conexao,
                bancoSelecionado: banco,
                abas: [...conexao.abas, aba],
                abaAtiva: aba.id
              }
            : conexao
        )
      )

      void executarAba(alvo, aba.id, sql, { inicio: 0, fim: sql.length })
    },
    [executarAba, podeSelecionarBanco]
  )

  const criarObjeto = useCallback(
    (banco: string, tipo: TipoObjeto, tabela?: string) => {
      const alvo = conexaoAtivaRef.current
      if (!alvo) return
      if (!podeSelecionarBanco(alvo, banco)) return

      const rotulo: Record<TipoObjeto, ChaveI18n> = {
        tabela: 'ctx.createTable',
        view: 'ctx.createView',
        procedimento: 'ctx.createProcedure',
        funcao: 'ctx.createFunction',
        trigger: 'ctx.createTrigger',
        evento: 'ctx.createEvent'
      }

      const sql =
        tipo === 'trigger' && tabela
          ? modeloTriggerTabela(banco, tabela)
          : modeloCriacao(
              tipo,
              banco,
              conexoesRef.current.find((item) => item.id === alvo)?.sessao
                ?.caracteres === 'utf8'
                ? 'utf8'
                : 'utf8mb4'
            )
      const contexto = tipo === 'trigger' && tabela ? `${banco}.${tabela}` : banco
      const aba: AbaConsulta = {
        id: novoId(),
        tipo: 'consulta',
        titulo: `${t(rotulo[tipo])} · ${contexto}`,
        sql,
        sqlSalvo: sql,
        banco,
        executando: false
      }

      setConexoes((lista) =>
        lista.map((conexao) =>
          conexao.id === alvo
            ? {
                ...conexao,
                bancoSelecionado: banco,
                abas: [...conexao.abas, aba],
                abaAtiva: aba.id
              }
            : conexao
        )
      )
    },
    [podeSelecionarBanco, t]
  )

  const abrirEdicao = useCallback(
    async (banco: string, objeto: ObjetoBanco, conexaoId?: string) => {
      const alvo = conexaoId ?? conexaoAtivaRef.current
      if (!alvo || !conexoesRef.current.find((c) => c.id === alvo)?.sessao) return
      if (!podeSelecionarBanco(alvo, banco)) return

      try {
        const definicao = await desembrulhar(
          window.ohMySql.schema.definicao(alvo, banco, objeto.tipo, objeto.nome)
        )

        const verbo: Record<TipoObjeto, string> = {
          tabela: 'TABLE',
          view: 'VIEW',
          procedimento: 'PROCEDURE',
          funcao: 'FUNCTION',
          trigger: 'TRIGGER',
          evento: 'EVENT'
        }

        const texto = definicao.trim().replace(/;+$/, '')
        const cabecalho = `-- ${t('ctx.edit')}: ${banco}.${objeto.nome}\n`

        const script =
          objeto.tipo === 'view'
            ? `${cabecalho}${texto.replace(/^CREATE\s+(?!OR\s+REPLACE)/i, 'CREATE OR REPLACE ')};`
            : `${cabecalho}DROP ${verbo[objeto.tipo]} IF EXISTS \`${banco}\`.\`${objeto.nome}\`;\n\n${texto};`

        const aba: AbaConsulta = {
          id: novoId(),
          tipo: 'consulta',
          titulo: `${t('ctx.edit')} · ${banco}.${objeto.nome}`,
          sql: script,
          sqlSalvo: script,
          banco,
          // O CREATE do script é sem qualificador: trocar de banco na
          // árvore não pode mover a execução para outro schema.
          bancoFixo: true,
          executando: false
        }

        setConexoes((lista) =>
          lista.map((conexao) =>
            conexao.id === alvo
              ? {
                  ...conexao,
                  bancoSelecionado: banco,
                  abas: [...conexao.abas, aba],
                  abaAtiva: aba.id
                }
              : conexao
          )
        )
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, podeSelecionarBanco, t]
  )

  /** Aba do editor que já contém a rotina (fonte editável, com gutter). */
  const abaDaRotina = useCallback(
    (
      conexao: ConexaoAberta,
      banco: string,
      rotina: string
    ): AbaConsulta | undefined => {
      const comFonte = conexao.abas.find((aba) => {
        if (aba.tipo !== 'consulta') return false
        const procedure = extrairProcedureDeSql(aba.sql)
        if (!procedure || procedure.nome !== rotina) return false
        return (procedure.banco ?? aba.banco ?? '') === banco
      })
      if (comFonte) return comFonte
      // Aba de edição já aberta (título "Editar · banco.rotina"): evita duplicar
      // a cada clique no Monitor; uma aba SHOW CREATE não serve (sem gutter).
      const tituloEdicao = `${t('ctx.edit')} · ${banco}.${rotina}`
      return conexao.abas.find(
        (aba) => aba.tipo === 'consulta' && aba.titulo === tituloEdicao
      )
    },
    [t]
  )

  /**
   * Monitor da janela de debug: ativa a conexão e cai direto na aba da rotina,
   * na linha pausada. Se a rotina ainda não tem aba (debug aberto pela árvore),
   * abre a aba de edição automaticamente.
   */
  const voltarAoEditorDebug = useCallback(
    async (status: StatusJanelaDebug): Promise<void> => {
      const conexaoId = status.conexaoId ?? status.perfilId
      if (!conexaoId) return

      setConexaoAtivaId(conexaoId)
      if (!status.banco || !status.rotina) return

      const conexao = conexoesRef.current.find((item) => item.id === conexaoId)
      if (!conexao) return

      const existente = abaDaRotina(conexao, status.banco, status.rotina)
      if (existente) {
        setConexoes((lista) =>
          lista.map((item) =>
            item.id === conexaoId ? { ...item, abaAtiva: existente.id } : item
          )
        )
        return
      }

      if (!conexao.sessao) return
      await abrirEdicao(
        status.banco,
        { nome: status.rotina, tipo: (status.tipo ?? 'procedimento') as TipoObjeto },
        conexaoId
      )
    },
    [abaDaRotina, abrirEdicao]
  )

  const voltarAoEditorRef = useRef(voltarAoEditorDebug)
  voltarAoEditorRef.current = voltarAoEditorDebug

  /**
   * Ctrl+clique em uma chamada de rotina: localiza a função/procedure no banco
   * atual e abre a aba de edição somente quando o usuário tem privilégio.
   */
  const abrirRotina = useCallback(
    async (perfilId: string, banco: string, nome: string): Promise<void> => {
      try {
        const rotina = await desembrulhar(
          window.ohMySql.schema.rotina(perfilId, banco, nome)
        )
        if (!rotina) return

        if (!rotina.permiteEditar) {
          avisar('erro', t('editor.noRoutinePermission', { name: rotina.nome }))
          return
        }

        await abrirEdicao(banco, { nome: rotina.nome, tipo: rotina.tipo })
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [abrirEdicao, avisar, t]
  )

  const novaConsultaEm = useCallback(
    (banco: string) => {
      const alvo = conexaoAtivaRef.current
      if (!alvo) return
      if (!podeSelecionarBanco(alvo, banco)) return

      setConexoes((lista) =>
        lista.map((conexao) => {
          if (conexao.id !== alvo) return conexao

          const aba: AbaConsulta = {
            id: novoId(),
            tipo: 'consulta',
            titulo: t('query.name', { n: proximoNumeroConsulta(conexao.abas) }),
            sql: '',
            sqlSalvo: '',
            banco,
            executando: false
          }

          return {
            ...conexao,
            bancoSelecionado: banco,
            abas: [...conexao.abas, aba],
            abaAtiva: aba.id
          }
        })
      )
    },
    [podeSelecionarBanco, t]
  )

  const cancelarAba = useCallback(
    async (perfilId: string, abaId: string) => {
      // Libera o loading na hora; o KILL da conexão da aba pode levar alguns
      // segundos quando a rede caiu. As demais abas não são afetadas.
      canceladas.current.add(`${perfilId}:${abaId}`)
      atualizarAba(perfilId, abaId, {
        executando: false,
        progressoLote: undefined
      })

      try {
        await desembrulhar(
          window.ohMySql.consulta.cancelar(perfilId, abaId)
        )
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [atualizarAba, avisar]
  )

  /* -------------------------------- perfis ---------------------------------- */

  const salvarPerfil = useCallback(
    async (perfil: Perfil, conectar = true) => {
      const salvo = await desembrulhar(window.ohMySql.perfis.salvar(perfil))
      copiaPendenteRef.current = null

      await recarregarPerfis()
      setModal({ aberto: false })
      setTelaConexoes(false)

      const abertas = conexoesRef.current.filter(
        (conexao) => conexao.perfil.id === salvo.id
      )

      // Só salvar (sem conectar): atualiza o retrato do perfil nas abas
      // abertas e encerra — sessão, árvore e abas ficam como estão.
      if (!conectar) {
        for (const conexao of abertas) {
          atualizarConexao(conexao.id, (atual) => ({ ...atual, perfil: salvo }))
        }
        return
      }

      if (abertas.length === 0) {
        // Ao salvar uma conexão nova, já abre a aba dela.
        await abrirConexao(salvo)
        return
      }

      for (const conexao of abertas) {
        atualizarConexao(conexao.id, (atual) => ({ ...atual, perfil: salvo }))
      }

      if (precisaSenha(salvo)) {
        setSenhaPendente({
          perfil: salvo,
          conexaoIds: abertas.map((conexao) => conexao.id)
        })
        return
      }

      await Promise.all(
        abertas.map((conexao) => conectarPerfil(salvo, conexao.id))
      )
    },
    [abrirConexao, atualizarConexao, conectarPerfil, recarregarPerfis]
  )

  const conectarDoFormulario = useCallback(
    async (perfil: Perfil) => {
      copiaPendenteRef.current = null
      const idPerfil = perfil.id || novoIdConexao()
      const atual = perfis.find((item) => item.id === perfil.id)
      const publico: PerfilPublico = {
        id: idPerfil,
        nome: perfil.nome,
        host: perfil.host,
        porta: perfil.porta,
        usuario: perfil.usuario,
        base: perfil.base,
        ssl: perfil.ssl,
        senhaAntiga: perfil.senhaAntiga,
        cor: perfil.cor,
        salvarSenha: perfil.salvarSenha !== false,
        temSenha: Boolean(perfil.senha) || Boolean(atual?.temSenha),
        ssh: perfil.ssh ? sshPublicoDe(perfil.ssh, atual?.ssh) : undefined
      }

      await conectarSessao(publico, perfil.senha, perfil.ssh, perfil.sshAtivo)
      setModal({ aberto: false })
      setTelaConexoes(false)
    },
    [conectarSessao, perfis]
  )

  const conectarComSenha = useCallback(
    async (senha: string, salvar: boolean) => {
      const pendente = senhaPendente
      if (!pendente) return

      let alvo = pendente.perfil

      if (salvar) {
        alvo = await desembrulhar(
          window.ohMySql.perfis.salvar({ ...alvo, senha, salvarSenha: true })
        )
      }

      if (pendente.conexaoIds?.length) {
        await Promise.all(
          pendente.conexaoIds.map((conexaoId) =>
            conectarPerfil(alvo, conexaoId, senha)
          )
        )
      } else {
        await conectarSessao(alvo, senha)
      }

      // A senha digitada fica na memória do processo principal; relista para
      // refletir temSenha=true nesta sessão.
      const lista = await recarregarPerfis()
      const atualizado = lista.find((perfil) => perfil.id === alvo.id)

      if (atualizado && pendente.conexaoIds) {
        for (const conexaoId of pendente.conexaoIds) {
          atualizarConexao(conexaoId, (conexao) => ({
            ...conexao,
            perfil: atualizado
          }))
        }
      }

      setSenhaPendente(null)
      setTelaConexoes(false)
    },
    [
      atualizarConexao,
      conectarPerfil,
      conectarSessao,
      recarregarPerfis,
      senhaPendente
    ]
  )

  const removerPerfil = useCallback(
    async (perfil: PerfilPublico) => {
      const confirmado = await confirmar(
        t('confirm.removeConnection', { name: perfil.nome }),
        { perigo: true }
      )
      if (!confirmado) return

      try {
        for (const conexao of conexoesRef.current.filter(
          (item) => item.perfil.id === perfil.id
        )) {
          await fecharConexao(conexao.id, true)
        }

        await desembrulhar(window.ohMySql.perfis.remover(perfil.id))
        await recarregarPerfis()
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, fecharConexao, recarregarPerfis]
  )

  const importarTemaDeArquivo = useCallback(async () => {
    try {
      const temaImportado = await desembrulhar(window.ohMySql.temas.importarArquivo())
      if (!temaImportado) return

      await recarregarTemas()
      setIdTema(temaImportado.id)
      avisar('info', t('toast.themeImported', { name: temaImportado.nome }))
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [avisar, recarregarTemas])

  const carregarTemaEncontrado = useCallback(
    async (encontrado: TemaEncontrado) => {
      try {
        const temaImportado = await desembrulhar(
          window.ohMySql.temas.carregar(encontrado.caminho, encontrado.nome)
        )
        await recarregarTemas()
        setIdTema(temaImportado.id)
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, recarregarTemas]
  )

  const removerTema = useCallback(
    async (id: string) => {
      try {
        await desembrulhar(window.ohMySql.temas.remover(id))
        if (id === idTema) setIdTema(TEMA_PADRAO)
        await recarregarTemas()
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, idTema, recarregarTemas]
  )

  const abrirEditorTema = useCallback(
    (id?: string) => {
      const todos = [...TEMAS_NATIVOS, ...temasImportados]
      const base = (id ? todos.find((item) => item.id === id) : null) ?? tema

      // Fecha Configurações para a prévia não ficar atrás do fundo escuro do
      // modal; o editor abre como painel lateral e o app continua visível.
      setTelaConfiguracoes(false)
      setEditorTemaBase(base)
      setTemaPrevia(base)
      setEditorTemaAberto(true)
    },
    [tema, temasImportados]
  )

  const fecharEditorTema = useCallback(() => {
    setEditorTemaAberto(false)
    setEditorTemaBase(null)
    setTemaPrevia(null)
  }, [])

  const salvarTemaPersonalizado = useCallback(
    async (entrada: Tema) => {
      const salvo = await desembrulhar(window.ohMySql.temas.salvar(entrada))
      await recarregarTemas()
      setTemaPrevia(null)
      setIdTema(salvo.id)
      setEditorTemaAberto(false)
      setEditorTemaBase(null)
      avisar('info', t('theme.saved', { name: salvo.nome }))
    },
    [avisar, recarregarTemas, t]
  )

  /* -------------------------------- derivados -------------------------------- */

  // Estado exibido na lista de conexões: um perfil pode ter mais de uma aba.
  // Prioriza uma sessão conectada sobre "conectando" e "fechada".
  const estadosConexoes = useMemo(() => {
    const mapa: Record<string, EstadoConexao> = {}

    for (const conexao of conexoes) {
      const id = conexao.perfil.id
      const atual = mapa[id]
      if (
        !atual ||
        (atual === 'fechada' && conexao.estado !== 'fechada') ||
        (atual === 'conectando' && conexao.estado === 'conectada')
      ) {
        mapa[id] = conexao.estado
      }
    }

    return mapa
  }, [conexoes])

  const conexaoAtiva = conexoes.find((conexao) => conexao.id === conexaoAtivaId) ?? null
  const rotuloConexao = useCallback(
    (conexao: ConexaoAberta): string => {
      const iguais = conexoes.filter(
        (item) => item.perfil.id === conexao.perfil.id
      )
      if (iguais.length < 2) return conexao.perfil.nome
      return `${conexao.perfil.nome} (${iguais.findIndex((item) => item.id === conexao.id) + 1})`
    },
    [conexoes]
  )

  useEffect(() => {
    setTuneisAtivos((atual) => {
      const proximo = { ...atual }
      let mudou = false

      for (const id of Object.keys(proximo)) {
        if (!conexoes.some((conexao) => conexao.id === id && conexao.sessao)) {
          delete proximo[id]
          mudou = true
        }
      }

      return mudou ? proximo : atual
    })

    setTuneisErros((atual) => {
      const proximo = { ...atual }
      let mudou = false

      for (const id of Object.keys(proximo)) {
        if (!conexoes.some((conexao) => conexao.id === id && conexao.sessao)) {
          delete proximo[id]
          mudou = true
        }
      }

      return mudou ? proximo : atual
    })
    setTuneisDetalhes((atual) => {
      const proximo = { ...atual }
      let mudou = false
      for (const id of Object.keys(proximo)) {
        if (!conexoes.some((conexao) => conexao.id === id && conexao.sessao)) {
          delete proximo[id]
          mudou = true
        }
      }
      return mudou ? proximo : atual
    })

    if (tunelDialogo && !conexoes.some((conexao) => conexao.id === tunelDialogo)) {
      setTunelDialogo(null)
    }
  }, [conexoes, tunelDialogo])

  const abrirTunel = useCallback((conexaoId: string) => {
    setConexaoAtivaId(conexaoId)
    setTunelDialogo(conexaoId)
  }, [])

  /** Liga/desliga um encaminhamento pré-cadastrado pelo diálogo do túnel. */
  const alternarEncaminhamentoRegistrado = useCallback(
    async (conexaoId: string, id: string, ligar: boolean): Promise<void> => {
      if (ligar) {
        const ativo = await desembrulhar(
          window.ohMySql.ssh.iniciarEncaminhamentoRegistrado(conexaoId, id)
        )
        setTuneisDetalhes((atual) => {
          const anterior = atual[conexaoId] ?? { ativos: [], erros: [] }
          return {
            ...atual,
            [conexaoId]: {
              ativos: [
                ...anterior.ativos.filter((item) => item.id !== id),
                ativo
              ],
              erros: anterior.erros.filter((item) => item.id !== id)
            }
          }
        })
        if (ativo.tipo === 'L') {
          setTuneisAtivos((atual) =>
            atual[conexaoId]
              ? atual
              : {
                  ...atual,
                  [conexaoId]: { host: ativo.escutaHost, porta: ativo.portaEscuta }
                }
          )
        }
      } else {
        await desembrulhar(
          window.ohMySql.ssh.pararEncaminhamentoRegistrado(conexaoId, id)
        )
        setTuneisDetalhes((atual) => {
          const anterior = atual[conexaoId] ?? { ativos: [], erros: [] }
          return {
            ...atual,
            [conexaoId]: {
              ...anterior,
              ativos: anterior.ativos.filter((item) => item.id !== id)
            }
          }
        })
        setTuneisAtivos((atual) => {
          const endpoint = atual[conexaoId]
          const desligado = tuneisDetalhes[conexaoId]?.ativos.find(
            (item) => item.id === id
          )
          if (
            !endpoint ||
            !desligado ||
            desligado.tipo !== 'L' ||
            endpoint.host !== desligado.escutaHost ||
            endpoint.porta !== desligado.portaEscuta
          ) {
            // Sem match não mexe; o próximo ligar repõe pelo caminho feliz.
            if (id !== '__exposicao__') return atual
          }
          const proximo = { ...atual }
          delete proximo[conexaoId]
          return proximo
        })
      }
    },
    [tuneisDetalhes],
  )

  const mudarTunel = useCallback(
    (
      conexaoId: string,
      endpoint: { host: string; porta: number } | null,
      detalhe?: EncaminhamentoAtivo | null
    ) => {
      // O túnel manual também entra nos detalhes: sem isso o dock mostrava
      // o destino do perfil (fallback) em vez do destino escolhido.
      if (detalhe !== undefined) {
        setTuneisDetalhes((atual) => {
          const anterior = atual[conexaoId] ?? { ativos: [], erros: [] }
          return {
            ...atual,
            [conexaoId]: {
              ...anterior,
              ativos: detalhe
                ? [
                    ...anterior.ativos.filter((item) => item.id !== detalhe.id),
                    detalhe
                  ]
                : anterior.ativos.filter((item) => item.id !== '__exposicao__')
            }
          }
        })
      }
      setTuneisAtivos((atual) => {
        const proximo = { ...atual }
        if (endpoint) proximo[conexaoId] = endpoint
        else delete proximo[conexaoId]
        return proximo
      })

      setTuneisErros((atual) => {
        if (!(conexaoId in atual)) return atual
        const proximo = { ...atual }
        delete proximo[conexaoId]
        return proximo
      })
    },
    [],
  )

  const tuneisAtivosLista: TunelAtivo[] = [
    ...Object.entries(tuneisAtivos).flatMap(([conexaoId, endpoint]) => {
      const conexao = conexoes.find((item) => item.id === conexaoId)
      if (!conexao?.sessao) return []
      const correspondente = tuneisDetalhes[conexaoId]?.ativos.find(
        (item) =>
          item.tipo === 'L' &&
          item.escutaHost === endpoint.host &&
          item.portaEscuta === endpoint.porta
      )
      return [
        {
          conexaoId,
          nome: rotuloConexao(conexao),
          host: endpoint.host,
          porta: endpoint.porta,
          tipo: 'L' as const,
          destinoHost: correspondente?.destinoHost ?? conexao.perfil.host,
          destinoPorta: correspondente?.destinoPorta ?? conexao.perfil.porta
        }
      ]
    }),
    // Encaminhamentos registrados além do legado (inclui `-R`, sem endpoint
    // local), sem repetir o endpoint que o item legado já mostra: o
    // primeiro -L registrado é o mesmo dos dois mapas.
    ...Object.entries(tuneisDetalhes).flatMap(([conexaoId, detalhes]) => {
      const conexao = conexoes.find((item) => item.id === conexaoId)
      if (!conexao?.sessao) return []
      const legado = tuneisAtivos[conexaoId]
      return detalhes.ativos
        .filter((item) => item.id !== '__exposicao__')
        .filter(
          (item) =>
            !(
              item.tipo === 'L' &&
              legado &&
              legado.host === item.escutaHost &&
              legado.porta === item.portaEscuta
            )
        )
        .map((item) => ({
          conexaoId,
          nome: `${rotuloConexao(conexao)} -${item.tipo}`,
          host: item.escutaHost,
          porta: item.portaEscuta,
          tipo: item.tipo,
          destinoHost: item.destinoHost,
          destinoPorta: item.destinoPorta
        }))
    })
  ]

  const conexaoTunel = tunelDialogo
    ? (conexoes.find((conexao) => conexao.id === tunelDialogo) ?? null)
    : null

  const fechamentoTitulos = fechamentoPendente
    ? (conexoes
        .find((conexao) => conexao.id === fechamentoPendente.conexaoId)
        ?.abas.filter((aba) => fechamentoPendente.abaIds.includes(aba.id))
        .map((aba) => aba.titulo) ?? [])
    : []

  const abaAtiva = conexaoAtiva?.abas.find((aba) => aba.id === conexaoAtiva.abaAtiva) ?? null
  const conexaoCopiarOrigem = copiarBanco
    ? (conexoes.find((conexao) => conexao.id === copiarBanco.perfilId) ?? null)
    : null

  const bancoPadrao =
    conexaoAtiva?.bancoSelecionado ??
    conexaoAtiva?.sessao?.bancoAtual ??
    conexaoAtiva?.bancos.find((banco) => !ESQUEMAS_SISTEMA.has(banco.toLowerCase())) ??
    conexaoAtiva?.bancos[0]

  const bancoAtivo = abaAtiva?.banco ?? bancoPadrao
  const chaveEsquema = conexaoAtiva && bancoAtivo ? `${conexaoAtiva.id}:${bancoAtivo}` : null
  const esquema = chaveEsquema ? (esquemas[chaveEsquema] ?? null) : null

  const bancosPrefetch = conexaoAtiva
    ? [
        ...new Set(
          [bancoAtivo, ...conexaoAtiva.abas.map((aba) => aba.banco)]
            .filter((nome): nome is string => Boolean(nome))
            .filter((nome) => !ESQUEMAS_SISTEMA.has(nome.toLowerCase()))
        )
      ]
    : []
  const chavePrefetch = bancosPrefetch.join('\u0000')

  // Aquece os objetos das bases em uso para que expandir na árvore seja rápido.
  useEffect(() => {
    if (!conexaoAtiva?.sessao || !chavePrefetch) return

    const perfilId = conexaoAtiva.id
    const bancos = chavePrefetch.split('\u0000')
    const timer = window.setTimeout(() => {
      void window.ohMySql.schema.prefetch(perfilId, bancos)
    }, 350)

    return () => window.clearTimeout(timer)
  }, [conexaoAtiva?.id, conexaoAtiva?.sessao, chavePrefetch])

  useEffect(() => {
    if (!conexaoAtiva?.sessao || !bancoAtivo || !chaveEsquema || esquemas[chaveEsquema]) return

    let cancelado = false
    const perfilId = conexaoAtiva.id

    void window.ohMySql.schema.completacao(perfilId, bancoAtivo).then((resposta) => {
      if (cancelado || !resposta.ok) return
      setEsquemas((atual) => ({ ...atual, [chaveEsquema]: resposta.dados }))
    })

    return () => {
      cancelado = true
    }
  }, [conexaoAtiva, bancoAtivo, chaveEsquema, esquemas])

  /* -------------------------------- workspace --------------------------------- */


  // Grava com atraso curto para não escrever a cada tecla digitada. O timer
  // reinicia a cada mudança de `conexoes`, mas `montarWorkspace` é estável
  // (lê o snapshot pela ref), então nada reinscreve listeners por tecla.
  useEffect(() => {
    if (!pronto || !preferencias.salvarWorkspace) return

    const timer = window.setTimeout(() => {
      if (!podeSalvarVazio()) return
      window.ohMySql.workspace.salvar(montarWorkspace())
    }, 700)

    return () => window.clearTimeout(timer)
  }, [conexoes, conexaoAtivaId, montarWorkspace, podeSalvarVazio, preferencias.salvarWorkspace, pronto])

  // Última gravação ao fechar a janela, caso o atraso acima não tenha rodado.
  useEffect(() => {
    if (!pronto || !preferencias.salvarWorkspace) return

    const salvarAgora = (): void => {
      if (!podeSalvarVazio()) return
      window.ohMySql.workspace.salvarAgora(montarWorkspace())
    }
    window.addEventListener('beforeunload', salvarAgora)

    return () => window.removeEventListener('beforeunload', salvarAgora)
  }, [montarWorkspace, podeSalvarVazio, preferencias.salvarWorkspace, pronto])

  const limparWorkspaceSalvo = useCallback(async () => {
    if (!(await confirmar(t('settings.clearWorkspaceConfirm'), { perigo: true }))) {
      return
    }

    try {
      const conexoesAtuais = conexoesRef.current

      await Promise.all(
        conexoesAtuais.map((conexao) =>
          desembrulhar(window.ohMySql.conexoes.fechar(conexao.id)).catch(
            () => undefined
          )
        )
      )

      setConexoes([])
      setConexaoAtivaId(null)
      setHistoricos({})
      setEsquemas({})
      setRevisaoMetadados({})
      setRevisaoEventScheduler({})
      setRevisaoArvore(null)
      setTuneisAtivos({})
      setTuneisErros({})
      setTuneisDetalhes({})
      setContexto({ selecao: '', declaracao: '', inicio: 0, fim: 0 })
      execucoes.current.clear()
      canceladas.current.clear()

      await desembrulhar(window.ohMySql.workspace.limpar())
      setTelaConfiguracoes(false)
      avisar('info', t('settings.cleared'))
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [avisar, t])

  const executarAtivo = useCallback(
    (modo: 'contexto' | 'script', edicao = false) => {
      const conexao = conexoesRef.current.find(
        (item) => item.id === conexaoAtivaRef.current
      )
      const aba = conexao?.abas.find((item) => item.id === conexao.abaAtiva)
      if (!conexao?.sessao || !aba) {
        if (conexao && conexao.estado !== 'conectada') {
          avisar('erro', t('conn.reconnectToRun'))
        }
        return
      }

      const texto =
        modo === 'script' ? aba.sql : contexto.selecao || contexto.declaracao || aba.sql

      const origem: OrigemExecucao =
        modo === 'script' || (!contexto.selecao && !contexto.declaracao)
          ? { inicio: 0, fim: aba.sql.length }
          : { inicio: contexto.inicio, fim: contexto.fim }

      void executarAba(conexao.id, aba.id, texto, origem, edicao)
    },
    [avisar, contexto, executarAba, t]
  )

  // O contexto pertence à aba; trocar de aba zera o rótulo do botão.
  useEffect(() => {
    setContexto({ selecao: '', declaracao: '', inicio: 0, fim: 0 })
  }, [conexaoAtivaId, abaAtiva?.id])

  /* -------------------------------- favoritos -------------------------------- */

  const abrirFavoritos = useCallback(() => {
    void recarregarFavoritos()
    setTelaFavoritos(true)
  }, [recarregarFavoritos])

  const fecharDialogoFavorito = useCallback(() => {
    setDialogoFavorito({
      aberto: false,
      titulo: '',
      observacoes: '',
      pastaId: null,
      sql: ''
    })
  }, [])

  const abrirDialogoFavorito = useCallback(() => {
    const conexao = conexoesRef.current.find((item) => item.id === conexaoAtivaRef.current)
    const aba = conexao?.abas.find((item) => item.id === conexao.abaAtiva)
    if (!conexao || !aba || !aba.sql.trim()) return

    const favorito = aba.favoritoId
      ? favoritos.find((item) => item.id === aba.favoritoId)
      : undefined

    setDialogoFavorito({
      aberto: true,
      favoritoId: favorito?.id,
      titulo: favorito?.titulo ?? aba.titulo,
      observacoes: favorito?.observacoes ?? '',
      pastaId: favorito?.pastaId ?? null,
      sql: aba.sql,
      conexaoId: conexao.id,
      abaId: aba.id
    })
  }, [favoritos])

  const salvarFavorito = useCallback(
    async (titulo: string, observacoes: string, pastaId: string | null) => {
      const salvo = await desembrulhar(
        window.ohMySql.favoritos.salvar({
          id: dialogoFavorito.favoritoId,
          titulo,
          observacoes,
          sql: dialogoFavorito.sql,
          pastaId
        })
      )

      if (dialogoFavorito.conexaoId && dialogoFavorito.abaId) {
        atualizarAba(dialogoFavorito.conexaoId, dialogoFavorito.abaId, {
          favoritoId: salvo.id,
          sqlSalvo: dialogoFavorito.sql
        })
      }

      fecharDialogoFavorito()
      await recarregarFavoritos()
      avisar('info', t('favorites.saved'))
    },
    [
      atualizarAba,
      avisar,
      dialogoFavorito.abaId,
      dialogoFavorito.conexaoId,
      dialogoFavorito.favoritoId,
      dialogoFavorito.sql,
      fecharDialogoFavorito,
      recarregarFavoritos,
      t
    ]
  )

  const excluirFavoritoDoDialogo = useCallback(async (): Promise<void> => {
    const id = dialogoFavorito.favoritoId
    if (!id) return

    const registro = favoritos.find((item) => item.id === id)
    const nome = registro?.titulo ?? dialogoFavorito.titulo
    if (
      !(await confirmar(t('favorites.confirmDelete', { name: nome }), {
        perigo: true
      }))
    ) {
      return
    }

    await desembrulhar(window.ohMySql.favoritos.remover(id))

    if (dialogoFavorito.conexaoId && dialogoFavorito.abaId) {
      atualizarAba(dialogoFavorito.conexaoId, dialogoFavorito.abaId, {
        favoritoId: undefined
      })
    }

    fecharDialogoFavorito()
    await recarregarFavoritos()
  }, [
    atualizarAba,
    dialogoFavorito,
    favoritos,
    fecharDialogoFavorito,
    recarregarFavoritos,
    t
  ])

  const salvarPastaFavorito = useCallback(
    async (nome: string, id?: string, cor?: string): Promise<void> => {
      await desembrulhar(
        window.ohMySql.favoritos.salvarPasta({ nome, id, cor })
      )
      await recarregarFavoritos()
    },
    [recarregarFavoritos]
  )

  const criarPastaFavorito = useCallback(
    async (nome: string): Promise<PastaFavorito> => {
      const pasta = await desembrulhar(
        window.ohMySql.favoritos.salvarPasta({ nome })
      )
      await recarregarFavoritos()
      return pasta
    },
    [recarregarFavoritos]
  )

  const removerPastaFavorito = useCallback(
    async (id: string): Promise<void> => {
      await desembrulhar(window.ohMySql.favoritos.removerPasta(id))
      await recarregarFavoritos()
    },
    [recarregarFavoritos]
  )

  const moverFavorito = useCallback(
    async (favoritoId: string, pastaId: string | null): Promise<void> => {
      await desembrulhar(window.ohMySql.favoritos.mover(favoritoId, pastaId))
      await recarregarFavoritos()
    },
    [recarregarFavoritos]
  )

  const salvarPastaConexao = useCallback(
    async (nome: string, id?: string, cor?: string): Promise<PastaConexao> => {
      const pasta = await desembrulhar(
        window.ohMySql.perfis.salvarPasta({ nome, id, cor })
      )
      await recarregarPerfis()
      return pasta
    },
    [recarregarPerfis]
  )

  const removerPastaConexao = useCallback(
    async (id: string): Promise<void> => {
      await desembrulhar(window.ohMySql.perfis.removerPasta(id))
      await recarregarPerfis()
    },
    [recarregarPerfis]
  )

  const moverConexao = useCallback(
    async (perfilId: string, pastaId: string | null): Promise<void> => {
      await desembrulhar(window.ohMySql.perfis.mover(perfilId, pastaId))
      await recarregarPerfis()
    },
    [recarregarPerfis]
  )

  const removerFavorito = useCallback(
    async (favorito: Favorito) => {
      if (
        !(await confirmar(t('favorites.confirmDelete', { name: favorito.titulo }), {
          perigo: true
        }))
      ) {
        return
      }

      try {
        await desembrulhar(window.ohMySql.favoritos.remover(favorito.id))
        await recarregarFavoritos()
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, recarregarFavoritos, t]
  )

  const carregarFavorito = useCallback(
    (favorito: Favorito) => {
      const conexao = conexoesRef.current.find(
        (item) => item.id === conexaoAtivaRef.current
      )

      if (!conexao) {
        avisar('erro', t('favorites.needConnection'))
        return
      }

      abrirTextoEmAba(conexao.id, {
        titulo: favorito.titulo,
        sql: favorito.sql,
        favoritoId: favorito.id
      })
      setTelaFavoritos(false)
    },
    [abrirTextoEmAba, avisar, t]
  )

  /* --------------------------------- edição ---------------------------------- */

  const aplicarEdicao = useCallback(
    async (
      perfilId: string,
      abaId: string,
      pedido: Omit<PedidoEdicao, 'perfilId'>
    ): Promise<ResultadoEdicao> => {
      const inicioEdicao = performance.now()
      let aplicado: ResultadoEdicao

      try {
        aplicado = await desembrulhar(
          window.ohMySql.edicao.aplicar({ perfilId, ...pedido })
        )
      } catch (falha) {
        registrarHistorico(perfilId, {
          origem: 'edicao',
          banco: pedido.banco,
          sql: t('history.inlineEdit', {
            table: `${pedido.banco}.${pedido.tabela}`,
            updated: 0,
            inserted: 0,
            deleted: 0
          }),
          sucesso: false,
          tempoMs: Math.max(1, Math.round(performance.now() - inicioEdicao)),
          erro: mensagemDe(falha)
        })
        throw falha
      }

      registrarHistorico(perfilId, {
        origem: 'edicao',
        banco: pedido.banco,
        sql:
          aplicado.comandos?.join(';\n') ??
          t('history.inlineEdit', {
            table: `${pedido.banco}.${pedido.tabela}`,
            updated: aplicado.atualizadas,
            inserted: aplicado.inseridas,
            deleted: aplicado.excluidas
          }),
        comandos: aplicado.comandos,
        sucesso: true,
        tempoMs: Math.max(1, Math.round(performance.now() - inicioEdicao)),
        linhas: aplicado.atualizadas + aplicado.inseridas + aplicado.excluidas,
        avisos: aplicado.avisos
      })

      const conexao = conexoesRef.current.find((item) => item.id === perfilId)
      const aba = conexao?.abas.find((item) => item.id === abaId)
      const sql = aba?.sqlResultado ?? aba?.sql

      if (sql && aba) {
        await executarAba(
          perfilId,
          abaId,
          sql,
          {
            inicio: aba.sqlInicio ?? 0,
            fim: aba.sqlFim ?? aba.sql.length
          },
          aba.edicaoAutomatica ?? false,
          false
        )
      }

      const avisos = aplicado.avisos ?? []

      if (avisos.length > 0) {
        avisar(
          'alerta',
          t(
            avisos.length === 1
              ? 'edition.savedWarningsOne'
              : 'edition.savedWarningsMany',
            {
              updated: aplicado.atualizadas,
              inserted: aplicado.inseridas,
              deleted: aplicado.excluidas,
              n: avisos.length
            }
          ),
          avisos
        )
      } else {
        avisar(
          'info',
          t('edition.saved', {
            updated: aplicado.atualizadas,
            inserted: aplicado.inseridas,
            deleted: aplicado.excluidas
          })
        )
      }

      return aplicado
    },
    [avisar, executarAba, registrarHistorico, t]
  )

  /* ------------------------------- designer ---------------------------------- */

  const tabelaAplicada = useCallback(
    (perfilId: string, banco: string, tabela: string) => {
      setRevisaoArvore((atual) => ({
        perfilId,
        banco,
        versao: (atual?.versao ?? 0) + 1
      }))

      setEsquemas((atual) => {
        const chave = `${perfilId}:${banco}`
        if (!(chave in atual)) return atual
        const proximo = { ...atual }
        delete proximo[chave]
        return proximo
      })

      setConexoes((lista) =>
        lista.map((conexao) =>
          conexao.id === perfilId
            ? { ...conexao, bancoSelecionado: banco }
            : conexao
        )
      )

      setDesignerTabela(null)
      avisar('info', t('designer.applied', { name: tabela }))
    },
    [avisar, t]
  )

  const confirmarExclusao = useCallback(async () => {
    if (!exclusao || schemaDoSistema(exclusao.banco)) return
    const perfilId = conexaoAtivaRef.current
    if (!perfilId) return

    setExcluindo(true)

    try {
      await desembrulhar(
        window.ohMySql.consulta.executar({
          perfilId,
          sql: comandoExclusao(exclusao),
          banco: exclusao.tipo === 'banco' ? undefined : exclusao.banco
        })
      )

      if (exclusao.tipo === 'banco') {
        // O banco apagado sai da lista da conexão e da seleção; revisar o nó
        // dele pediria leitura de um schema inexistente (erro 1049 grudado).
        setEsquemas((atual) => {
          const chave = `${perfilId}:${exclusao.banco}`
          if (!(chave in atual)) return atual
          const proximo = { ...atual }
          delete proximo[chave]
          return proximo
        })

        try {
          const todos = await desembrulhar(
            window.ohMySql.schema.bancos(perfilId)
          )
          const atual = conexoesRef.current.find((item) => item.id === perfilId)
          const bancos = atual
            ? bancosDoPerfilVisiveis(atual.perfil, todos)
            : todos
          const inicial = atual
            ? bancoInicialDoPerfil(atual.perfil, bancos)
            : (bancos[0] ?? null)

          atualizarConexao(perfilId, (conexao) => ({
            ...conexao,
            bancos,
            bancoSelecionado:
              conexao.bancoSelecionado &&
              bancos.includes(conexao.bancoSelecionado)
                ? conexao.bancoSelecionado
                : inicial
          }))
        } catch {
          // A árvore se atualiza no próximo recarregar manual.
        }
      } else {
        setRevisaoArvore((atual) => ({
          perfilId,
          banco: exclusao.banco,
          versao: (atual?.versao ?? 0) + 1
        }))

        setEsquemas((atual) => {
          const chave = `${perfilId}:${exclusao.banco}`
          if (!(chave in atual)) return atual
          const proximo = { ...atual }
          delete proximo[chave]
          return proximo
        })
      }

      avisar('info', t('ctx.objectDeleted', { name: exclusao.nome }))
      setExclusao(null)
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    } finally {
      setExcluindo(false)
    }
  }, [atualizarConexao, avisar, exclusao, t])

  /* ------------------------------ banco: ações ------------------------------- */

  const bancoCriado = useCallback(
    async (perfilId: string, nome: string) => {
      try {
        const bancos = await desembrulhar(window.ohMySql.schema.bancos(perfilId))
        atualizarConexao(perfilId, (conexao) => ({
          ...conexao,
          bancos,
          bancoSelecionado: nome
        }))
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }

      setCriarBancoDialog(null)
      avisar('info', t('createDb.created', { name: nome }))
    },
    [atualizarConexao, avisar, t]
  )

  const importacaoConcluida = useCallback(
    async (perfilId: string, banco?: string) => {
      try {
        const bancos = await desembrulhar(window.ohMySql.schema.bancos(perfilId))
        atualizarConexao(perfilId, (conexao) => ({ ...conexao, bancos }))
      } catch {
        // A importação já terminou; a lista de bancos pode ser atualizada depois.
      }

      if (banco) {
        setRevisaoArvore((atual) => ({
          perfilId,
          banco,
          versao: (atual?.versao ?? 0) + 1
        }))

        setEsquemas((atual) => {
          const chave = `${perfilId}:${banco}`
          if (!(chave in atual)) return atual
          const proximo = { ...atual }
          delete proximo[chave]
          return proximo
        })
      }
    },
    [atualizarConexao]
  )

  /* -------------------------------- exportação ------------------------------- */

  const exportarGrade = useCallback(
    async (formato: FormatoExportacao, colunas: string[], linhas: ValorCelula[][], nome: string) => {
      try {
        const caminho = await desembrulhar(
          window.ohMySql.exportar.grade({
            formato,
            colunas,
            linhas,
            nomeSugerido: nome
          })
        )

        if (caminho) avisar('info', t('toast.exported', { path: caminho }))
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, t]
  )

  /* -------------------------------- atalhos ---------------------------------- */

  const ajudaContextual = useCallback((): TelaAjudaId => {
    if (telaConfiguracoes) return 'configuracoes'
    if (telaConexoes) return 'conexoes'
    if (telaFavoritos) return 'favoritos'
    if (editorTemaAberto) return 'tema'
    if (designerTabela) return 'designer'
    if (importarSql || importarCsv) return 'importar'
    if (backupModo) return 'backup'
    if (flushServidor) return 'flush'
    if (processosAberto) return 'processos'
    if (conexaoAtiva) return 'editor'
    return 'inicio'
  }, [
    backupModo,
    conexaoAtiva,
    designerTabela,
    editorTemaAberto,
    flushServidor,
    processosAberto,
    importarCsv,
    importarSql,
    telaConexoes,
    telaConfiguracoes,
    telaFavoritos
  ])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      // Ctrl+Shift+E/Ctrl+F1 é do EXPLAIN visual no editor; F1 puro é a ajuda.
      if (evento.key === 'F1' && !evento.ctrlKey && !evento.metaKey) {
        evento.preventDefault()
        setTelaAjuda((valor) => (valor ? null : ajudaContextual()))
        return
      }

      if (evento.key === 'F9' || evento.key === 'F8') {
        const alvo = evento.target as HTMLElement | null
        if (alvo?.closest('.cm-editor')) return

        evento.preventDefault()
        if (evento.ctrlKey || evento.metaKey || evento.altKey) return
        executarAtivo(evento.shiftKey ? 'script' : 'contexto', evento.key === 'F8')
        return
      }

      if (!(evento.ctrlKey || evento.metaKey)) return

      const tecla = evento.key.toLowerCase()

      if (tecla === 'k') {
        evento.preventDefault()
        setTelaConexoes((valor) => !valor)
        return
      }

      if (tecla === 't') {
        evento.preventDefault()
        novaConsulta()
        return
      }

      if (tecla === 'w') {
        const ativa = conexoesRef.current.find(
          (conexao) => conexao.id === conexaoAtivaRef.current
        )
        if (ativa?.abaAtiva) {
          evento.preventDefault()
          fecharAba(ativa.id, ativa.abaAtiva)
        }
      }
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [ajudaContextual, executarAtivo, fecharAba, novaConsulta])

  const temSelecao = contexto.selecao.trim().length > 0
  const temDeclaracao = contexto.declaracao.trim().length > 0

  useEffect(() => {
    try {
      localStorage.setItem(
        CHAVE_BREAKPOINTS,
        JSON.stringify(breakpointsPorRotina)
      )
    } catch {
      // localStorage indisponível: breakpoints valem só nesta execução.
    }
  }, [breakpointsPorRotina])

  // A janela de debug pode editar breakpoints; além do localStorage, o main
  // encaminha as mudanças por IPC (funciona também com origens file://).
  useEffect(() => {
    function aoMudar(evento: StorageEvent): void {
      if (evento.key !== CHAVE_BREAKPOINTS) return
      setBreakpointsPorRotina(carregarBreakpoints())
    }
    const cancelar = window.ohMySql.debug.aoBreakpointsJanela(
      ({ chave, breakpoints }) =>
        setBreakpointsPorRotina((mapa) => ({
          ...mapa,
          [chave]: breakpoints
        }))
    )
    window.addEventListener('storage', aoMudar)
    return () => {
      cancelar()
      window.removeEventListener('storage', aoMudar)
    }
  }, [])

  useEffect(() => {
    let ativo = true
    const cancelar = window.ohMySql.debug.aoStatusJanela((status) => {
      if (ativo) setDebugJanelaStatus(status)
    })
    const cancelarMostrada = window.ohMySql.debug.aoJanelaMostrada(() => {
      if (ativo) setAbrindoDebug(false)
    })
    const cancelarVoltar = window.ohMySql.debug.aoVoltarPrincipal((status) => {
      if (ativo) void voltarAoEditorRef.current(status)
    })
    void (async () => {
      try {
        const resposta = await window.ohMySql.debug.statusJanela()
        if (ativo && resposta.ok) setDebugJanelaStatus(resposta.dados)
      } catch {
        // Sem status até a janela de debug avisar.
      }
    })()
    return () => {
      ativo = false
      cancelar()
      cancelarMostrada()
      cancelarVoltar()
    }
  }, [])

  useEffect(() => {
    if (!abrindoDebug) return
    const prazo = window.setTimeout(() => setAbrindoDebug(false), 8000)
    return () => window.clearTimeout(prazo)
  }, [abrindoDebug])

  const rotuloExecutar = temSelecao
    ? t('query.runSelection')
    : temDeclaracao
      ? t('query.runStatement')
      : t('query.execute')

  const procedureDaAba = useMemo(() => {
    const sql = abaAtiva?.sql ?? ''
    // Tokenizar o documento inteiro a cada tecla só para o botão de debug é
    // caro em scripts grandes; sem um CREATE de rotina/evento, nem começa.
    // Falsos positivos (string/comentário) apenas seguem para a tokenização.
    if (!/\bcreate\b[\s\S]{0,200}?\b(?:procedure|function|trigger|event)\b/i.test(sql)) {
      return null
    }
    return extrairProcedureDeSql(sql)
  }, [abaAtiva?.sql])
  const podeDepurarSql = Boolean(
    conexaoAtiva?.sessao &&
      bancoAtivo &&
      abaAtiva?.tipo === 'consulta' &&
      procedureDaAba
  )
  const debugEmSessao = Boolean(
    debugJanelaStatus &&
      !['done', 'error', 'cancelled'].includes(debugJanelaStatus.status)
  )

  const abrirJanelaDebugAgora = useCallback(
    (pedido: Omit<PedidoJanelaDebug, 'tema'>) => {
      setAbrindoDebug(true)
      void (async () => {
        try {
          const resposta = await window.ohMySql.debug.abrirJanela({
            ...pedido,
            tema
          })
          if (!resposta.ok) avisar('erro', resposta.erro)
          if (!resposta.ok) setAbrindoDebug(false)
        } catch (falha) {
          setAbrindoDebug(false)
          avisar('erro', mensagemDe(falha))
        }
      })()
    },
    [avisar, tema]
  )

  const abrirJanelaDebug = useCallback(
    (pedido: Omit<PedidoJanelaDebug, 'tema'>) => {
      // Sessão única: qualquer entrada (barra, árvore, atalho) passa por aqui.
      if (debugEmSessao) {
        avisar('alerta', t('debug.sessionActive'))
        return
      }

      const conexao = conexoesRef.current.find(
        (item) => item.id === pedido.perfilId
      )
      const guarda = avaliarGuardaDebug(
        conexao?.perfil,
        hostsDebugConfirmados.current
      )

      if (conexao && guarda.precisa) {
        setDebugConfirmacao({
          pedido,
          conexao,
          remotos: guarda.remotos,
          producao: guarda.producao,
          chave: guarda.chave
        })
        return
      }

      abrirJanelaDebugAgora(pedido)
    },
    [abrirJanelaDebugAgora, avisar, debugEmSessao, t]
  )

  const confirmarDebugRemoto = useCallback(() => {
    const pendente = debugConfirmacao
    if (!pendente) return

    if (debugEmSessao) {
      setDebugConfirmacao(null)
      avisar('alerta', t('debug.sessionActive'))
      return
    }

    hostsDebugConfirmados.current.add(pendente.chave)
    setDebugConfirmacao(null)
    abrirJanelaDebugAgora(pendente.pedido)
  }, [abrirJanelaDebugAgora, avisar, debugConfirmacao, debugEmSessao, t])

  const abaTipo = abaAtiva?.tipo
  const abaBanco = abaAtiva?.banco
  const rotinaAba = useMemo(() => {
    if (abaTipo !== 'consulta' || !procedureDaAba) return null
    return {
      banco: procedureDaAba.banco ?? abaBanco ?? bancoAtivo ?? '',
      nome: procedureDaAba.nome,
      inicioLinha: procedureDaAba.inicioLinha
    }
  }, [abaTipo, abaBanco, bancoAtivo, procedureDaAba])

  const chaveRotinaAba = rotinaAba
    ? `${conexaoAtiva?.perfil.id ?? ''}:${rotinaAba.banco}:${rotinaAba.nome}`
    : null
  const breakpointsRotinaAba = useMemo(
    () => (chaveRotinaAba ? breakpointsPorRotina[chaveRotinaAba] ?? [] : []),
    [breakpointsPorRotina, chaveRotinaAba]
  )
  // Memoizado: array novo a cada render fazia o EditorSQL reconfigurar o
  // gutter do CodeMirror (2 transações) a cada tecla digitada.
  const breakpointsEditor = useMemo(
    () =>
      rotinaAba
        ? breakpointsRotinaAba.map(
            (breakpoint) => breakpoint.linha + rotinaAba.inicioLinha - 1
          )
        : [],
    [breakpointsRotinaAba, rotinaAba]
  )

  const linhaDebugAba = useMemo(() => {
    if (!rotinaAba || !debugJanelaStatus) return null
    if (debugJanelaStatus.status !== 'paused') return null
    if (debugJanelaStatus.conexaoId !== conexaoAtivaId) return null
    if (debugJanelaStatus.banco !== rotinaAba.banco) return null
    if (debugJanelaStatus.rotina !== rotinaAba.nome) return null
    if (!debugJanelaStatus.linhaAtual) return null
    return debugJanelaStatus.linhaAtual + rotinaAba.inicioLinha - 1
  }, [conexaoAtivaId, debugJanelaStatus, rotinaAba])

  const alternarBreakpointAba = useCallback(
    (linhaEditor: number) => {
      if (!rotinaAba || !chaveRotinaAba) return
      const linha = linhaEditor - (rotinaAba.inicioLinha - 1)
      if (linha < 1) return

      setBreakpointsPorRotina((mapa) => {
        const atuais = mapa[chaveRotinaAba] ?? []
        const existente = atuais.some((item) => item.linha === linha)
        const proximos = existente
          ? atuais.filter((item) => item.linha !== linha)
          : [
              ...atuais,
              {
                modulo: `${rotinaAba.banco}.${rotinaAba.nome}`,
                linha,
                ativo: true,
                temporario: false
              }
            ].sort((a, b) => a.linha - b.linha)
        return { ...mapa, [chaveRotinaAba]: proximos }
      })
    },
    [chaveRotinaAba, rotinaAba]
  )

  const depurarAbaAtiva = useCallback(() => {
    if (
      !conexaoAtiva?.sessao ||
      !bancoAtivo ||
      !abaAtiva ||
      abaAtiva.tipo !== 'consulta' ||
      !procedureDaAba
    ) {
      avisar('erro', t('debug.noProcedure'))
      return
    }

    const banco = procedureDaAba.banco ?? abaAtiva.banco ?? bancoAtivo
    const tipo = procedureDaAba.tipo
    const temporaria = tipo === 'procedimento' || tipo === 'funcao'
    const rotina = temporaria
      ? gerarNomeTemporario(procedureDaAba.nome)
      : procedureDaAba.nome
    const chave = `${conexaoAtiva.perfil.id}:${banco}:${procedureDaAba.nome}`
    abrirJanelaDebug({
      perfilId: conexaoAtiva.id,
      banco,
      rotina,
      tipo,
      ddlOriginal: temporaria
        ? renomearProcedure(procedureDaAba.ddl, rotina, tipo)
        : procedureDaAba.ddl,
      fonteExibicao: procedureDaAba.ddl,
      temporaria,
      rotuloOriginal: procedureDaAba.nome,
      capturarExcecoes: suportaSignal(conexaoAtiva.sessao.versao),
      chaveBreakpoints: chave,
      breakpoints: breakpointsPorRotina[chave] ?? []
    })
  }, [
    abaAtiva,
    abrirJanelaDebug,
    avisar,
    bancoAtivo,
    breakpointsPorRotina,
    conexaoAtiva,
    procedureDaAba,
    t
  ])

  /* -------- callbacks estáveis para Painel/BarraLateral serem memoizáveis -------- */
  // Os wrappers abaixo dependem só do id primitivo da conexão ativa (e leem o
  // estado mais recente via refs onde precisam da sessão), então a identidade
  // deles sobrevive às teclas digitadas — ao contrário dos lambdas inline que
  // capturavam o objeto `conexaoAtiva`, novo a cada tecla.
  const idAtivo = conexaoAtivaId
  const abrirConexoes = useCallback((): void => setTelaConexoes(true), [])
  const selecionarAbaEstavel = useCallback(
    (abaId: string): void => {
      if (!idAtivo) return
      atualizarConexao(idAtivo, (conexao) =>
        conexao.abaAtiva === abaId ? conexao : { ...conexao, abaAtiva: abaId }
      )
    },
    [atualizarConexao, idAtivo]
  )
  const moverAbaEstavel = useCallback(
    (origemId: string, destinoId: string): void => {
      if (idAtivo) reordenarAba(idAtivo, origemId, destinoId)
    },
    [idAtivo, reordenarAba]
  )
  const fecharAbaEstavel = useCallback(
    (abaId: string): void => {
      if (idAtivo) void fecharAba(idAtivo, abaId)
    },
    [fecharAba, idAtivo]
  )
  const novaConsultaEstavel = useCallback((): void => {
    if (idAtivo) novaConsulta(idAtivo)
  }, [idAtivo, novaConsulta])
  const abrirArquivoEstavel = useCallback((): void => {
    void abrirArquivoSql()
  }, [abrirArquivoSql])
  const salvarArquivoEstavel = useCallback(
    (abaId: string): void => {
      if (idAtivo) void salvarAba(idAtivo, abaId)
    },
    [idAtivo, salvarAba]
  )
  const mudarSqlEstavel = useCallback(
    (abaId: string, texto: string): void => {
      if (idAtivo) atualizarAba(idAtivo, abaId, { sql: texto })
    },
    [atualizarAba, idAtivo]
  )
  const mudarBancoEstavel = useCallback(
    (abaId: string, banco: string): void => {
      if (idAtivo) atualizarAba(idAtivo, abaId, { banco })
    },
    [atualizarAba, idAtivo]
  )
  const executarEstavel = useCallback(
    (abaId: string, sql: string, intervalo: OrigemExecucao, edicao?: boolean): void => {
      if (idAtivo) void executarAba(idAtivo, abaId, sql, intervalo, edicao)
    },
    [executarAba, idAtivo]
  )
  const cancelarEstavel = useCallback(
    (abaId: string): void => {
      if (idAtivo) void cancelarAba(idAtivo, abaId)
    },
    [cancelarAba, idAtivo]
  )
  const reexecutarEstavel = useCallback(
    (abaId: string): void => {
      if (idAtivo) void reexecutarResultado(idAtivo, abaId)
    },
    [idAtivo, reexecutarResultado]
  )
  const editarRotinaEstavel = useCallback(
    (banco: string, nome: string): void => {
      if (idAtivo) void abrirRotina(idAtivo, banco, nome)
    },
    [abrirRotina, idAtivo]
  )
  /**
   * EXPLAIN visual: converte UPDATE/DELETE/INSERT…SELECT num SELECT
   * equivalente (o original não executa) e lê o plano — JSON no 5.6+,
   * tabular como reserva. Roda direto pela conexão da aba, sem sujar
   * o resultado da grade nem o histórico.
   */
  const explicarEstavel = useCallback(
    (abaId: string, sqlInformado: string): void => {
      void (async () => {
        const ativa = conexaoAtivaRef.current
        const conexao = conexoesRef.current.find((item) => item.id === ativa)
        const aba = conexao?.abas.find((item) => item.id === abaId)
        if (!conexao?.sessao || !aba) {
          setExplainEstado({
            carregando: false,
            erro: t('conn.reconnectToRun'),
            arvore: null,
            consultaExplicada: null,
            avisoTexto: null,
            tabular: false
          })
          return
        }
        const conversao = converterParaExplain(sqlInformado)
        if (!conversao) {
          setExplainEstado({
            carregando: false,
            erro: t('explain.unsupported'),
            arvore: null,
            consultaExplicada: null,
            avisoTexto: null,
            tabular: false
          })
          return
        }
        // EXPLAIN nativo primeiro: no servidor moderno o plano do
        // UPDATE/DELETE difere do SELECT convertido em casos-limite (ex.:
        // WHERE impossível por leitura de tabela const só aparece no
        // SELECT). Servidor antigo (5.1) recusa e cai para o convertido.
        const original = sqlInformado.trim().replace(/;+\s*$/, '')
        const tentativas: Array<{ sql: string; convertido: boolean }> =
          conversao.convertida
            ? [
                { sql: original, convertido: false },
                { sql: conversao.consulta, convertido: true }
              ]
            : [{ sql: conversao.consulta, convertido: false }]
        setExplainEstado({
          carregando: true,
          erro: null,
          arvore: null,
          consultaExplicada: null,
          avisoTexto: null,
          tabular: false
        })
        const banco = aba.banco ?? conexao.bancoSelecionado ?? undefined
        const executar = (sql: string): Promise<import('@shared/tipos').ResultadoConsulta> =>
          desembrulhar(
            window.ohMySql.consulta.executar({
              perfilId: conexao.id,
              abaId,
              sql,
              limite: 0,
              banco
            })
          )
        let arvore: NoExplain | null = null
        let convertidoUsado = false
        let tabularUsado = false
        let ultimoErro: unknown = null
        for (const tentativa of tentativas) {
          try {
            const resultado = await executar(
              `EXPLAIN FORMAT=JSON ${tentativa.sql}`
            )
            const texto = resultado.linhas[0]?.[0]
            const achada =
              typeof texto === 'string' ? parseExplainJson(texto) : null
            if (!achada) throw new Error('explain-json')
            arvore = achada
            convertidoUsado = tentativa.convertido
            break
          } catch (falha) {
            ultimoErro = falha
          }
        }
        if (!arvore) {
          for (const tentativa of tentativas) {
            try {
              const resultado = await executar(`EXPLAIN ${tentativa.sql}`)
              const colunas = resultado.colunas.map((item) => item.nome)
              const linhas = resultado.linhas.map((linha) =>
                linha.map((valor) => (valor === null ? null : String(valor)))
              )
              const nos = parseExplainTabular(colunas, linhas)
              arvore =
                nos.length === 1
                  ? nos[0]
                  : { rotulo: 'Explain', severidade: 'neutra', detalhes: [], filhos: nos }
              convertidoUsado = tentativa.convertido
              tabularUsado = true
              break
            } catch (falha) {
              ultimoErro = falha
            }
          }
        }
        if (!arvore) {
          setExplainEstado({
            carregando: false,
            erro: mensagemDe(ultimoErro ?? new Error('explain')),
            arvore: null,
            consultaExplicada: null,
            avisoTexto: null,
            tabular: false
          })
          return
        }
        setExplainEstado({
          carregando: false,
          erro: null,
          arvore,
          consultaExplicada: convertidoUsado ? conversao.consulta : null,
          avisoTexto:
            conversao.convertida && !convertidoUsado ? t('explain.native') : null,
          tabular: tabularUsado
        })
      })()
    },
    [t]
  )

  // Ctrl+Shift+E fora do editor (foco na grade/árvore/botão): explica o contexto
  // lembrado do editor ativo, como o F9 global. Dentro do editor, o
  // keydown do CodeMirror trata e interrompe a propagação.
  useEffect(() => {
    function aoTeclarExplain(evento: KeyboardEvent): void {
      const atalhoExplain =
        (evento.key === 'F1' && (evento.ctrlKey || evento.metaKey)) ||
        (evento.shiftKey &&
          (evento.ctrlKey || evento.metaKey) &&
          evento.key.toLowerCase() === 'e')
      if (!atalhoExplain) return
      const alvo = evento.target as HTMLElement | null
      if (alvo?.closest('.cm-editor')) return
      const conexao = conexoesRef.current.find(
        (item) => item.id === conexaoAtivaRef.current
      )
      const aba = conexao?.abas.find((item) => item.id === conexao.abaAtiva)
      if (!aba || aba.tipo !== 'consulta') return
      evento.preventDefault()
      explicarEstavel(aba.id, contexto.selecao || contexto.declaracao || aba.sql)
    }
    window.addEventListener('keydown', aoTeclarExplain)
    return () => window.removeEventListener('keydown', aoTeclarExplain)
  }, [contexto, explicarEstavel])

  const limparHistoricoEstavel = useCallback((): void => {
    if (idAtivo) limparHistorico(idAtivo)
  }, [idAtivo, limparHistorico])
  const reconectarAtivoEstavel = useCallback((): void => {
    if (idAtivo) void reconectar(idAtivo)
  }, [idAtivo, reconectar])
  const renomearAbaEstavel = useCallback(
    (abaId: string, titulo: string): void => {
      if (idAtivo) atualizarAba(idAtivo, abaId, { titulo })
    },
    [atualizarAba, idAtivo]
  )
  const aplicarEdicaoEstavel = useCallback(
    (abaId: string, pedido: Omit<PedidoEdicao, 'perfilId'>) => {
      if (!idAtivo) throw new Error('conexão ausente')
      return aplicarEdicao(idAtivo, abaId, pedido)
    },
    [aplicarEdicao, idAtivo]
  )
  // Carrega o histórico persistido do perfil da conexão ativa (uma vez).
  const perfilAtivoId = conexaoAtiva?.perfil.id
  useEffect(() => {
    if (!perfilAtivoId || historicos[perfilAtivoId] !== undefined) return
    let ativo = true
    void window.ohMySql.historico
      .listar(perfilAtivoId)
      .then((resposta) => {
        if (!ativo || !resposta.ok) return
        setHistoricos((atual) =>
          atual[perfilAtivoId] !== undefined
            ? atual
            : { ...atual, [perfilAtivoId]: resposta.dados }
        )
      })
      .catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [perfilAtivoId, historicos])

  const historicoAtivo = useMemo(
    () => (perfilAtivoId ? historicos[perfilAtivoId] : undefined) ?? [],
    [historicos, perfilAtivoId]
  )
  const editarObjetoEstavel = useCallback(
    (banco: string, objeto: ObjetoBanco): void => {
      void abrirEdicao(banco, objeto)
    },
    [abrirEdicao]
  )
  const depurarObjetoEstavel = useCallback(
    (banco: string, objeto: ObjetoBanco): void => {
      if (!idAtivo) return
      const ativa = conexoesRef.current.find((item) => item.id === idAtivo)
      if (!ativa?.sessao) return
      if (!['procedimento', 'funcao', 'trigger', 'evento'].includes(objeto.tipo)) return
      const tipo = objeto.tipo as TipoRotina
      const chave = `${ativa.perfil.id}:${banco}:${objeto.nome}`
      abrirJanelaDebug({
        perfilId: ativa.id,
        banco,
        rotina: objeto.nome,
        tipo,
        capturarExcecoes: suportaSignal(ativa.sessao.versao),
        chaveBreakpoints: chave,
        breakpoints: breakpointsPorRotina[chave] ?? []
      })
    },
    [abrirJanelaDebug, breakpointsPorRotina, idAtivo]
  )
  const recarregarBancosEstavel = useCallback((): void => {
    void recarregarBancos()
  }, [recarregarBancos])
  const dumpBancoEstavel = useCallback(
    (banco: string): void => {
      if (idAtivo) setDumpBanco({ perfilId: idAtivo, banco })
    },
    [idAtivo]
  )
  const copiarBancoEstavel = useCallback(
    (banco: string): void => {
      if (idAtivo) setCopiarBanco({ perfilId: idAtivo, banco })
    },
    [idAtivo]
  )
  const diagnosticarBancoEstavel = useCallback(
    (banco: string, tabela?: string): void => {
      if (!idAtivo) return
      setDiagnosticoBanco(
        tabela
          ? { conexaoId: idAtivo, banco, tabela }
          : { conexaoId: idAtivo, banco }
      )
    },
    [idAtivo]
  )
  const abrirFlushServidorEstavel = useCallback(
    (banco?: string): void => {
      if (!idAtivo) return
      const ativa = conexoesRef.current.find((item) => item.id === idAtivo)
      if (!ativa?.sessao) return
      setFlushServidor({
        conexaoId: idAtivo,
        banco,
        nome: ativa.perfil.nome
      })
    },
    [idAtivo]
  )
  const abrirProcessosEstavel = useCallback((): void => {
    if (!idAtivo) return
    const ativa = conexoesRef.current.find((item) => item.id === idAtivo)
    if (!ativa?.sessao) return
    setProcessosAberto({
      conexaoId: idAtivo,
      nome: ativa.perfil.nome,
      threadId: ativa.sessao.threadId
    })
  }, [idAtivo])
  const criarTabelaEstavel = useCallback(
    (banco: string): void => {
      if (!idAtivo) return
      const ativa = conexoesRef.current.find((item) => item.id === idAtivo)
      if (!ativa?.sessao) return
      setDesignerTabela({
        perfilId: idAtivo,
        banco,
        charsetPadrao: ativa.sessao.caracteres === 'utf8' ? 'utf8' : 'utf8mb4'
      })
    },
    [idAtivo]
  )
  const editarTabelaEstavel = useCallback(
    (banco: string, tabela: string, opcoes?: OpcoesDesignerTabela): void => {
      if (!idAtivo) return
      if (!conexoesRef.current.find((item) => item.id === idAtivo)?.sessao) return
      setDesignerTabela({ perfilId: idAtivo, banco, tabela, opcoes })
    },
    [idAtivo]
  )

  /* --------------------------------- render ---------------------------------- */

  const abasConexoes =
    conexoes.length > 0 ? (
      <BarraConexoes
        variante={preferencias.conexoesLateral ? 'lateral' : 'barra'}
        conexoes={conexoes}
        ativa={conexaoAtivaId}
        aoSelecionar={setConexaoAtivaId}
        aoMover={reordenarConexao}
        aoEditar={(conexao) => {
          copiaPendenteRef.current = null
          setModal({ aberto: true, perfil: conexao.perfil })
        }}
        aoFechar={(perfilId) => void fecharConexao(perfilId)}
        aoAbrirTela={() => setTelaConexoes(true)}
        aoAbrirTunel={abrirTunel}
        aoAvisar={avisar}
        aoSalvarAbas={(conexaoId) =>
          void salvarAbasDaConexao(conexaoId).then((salvou) => {
            if (salvou) avisar('info', t('tab.savedToConnection'))
          })
        }
        aoEsquecerAbas={(conexaoId) => void esquecerAbasDaConexao(conexaoId)}
        abasSalvas={abasSalvasResumo}
        tuneis={tuneisAtivos}
        tuneisErros={tuneisErros}
        debugConexaoId={debugConexaoId}
        debugTravado={debugTravado}
      />
    ) : null

  return (
    <div className="flex h-full flex-col">
      <BarraSuperior
        rotuloExecutar={rotuloExecutar}
        podeExecutar={Boolean(
          conexaoAtiva?.estado === 'conectada' &&
            abaAtiva &&
            abaAtiva.tipo !== 'historico'
        )}
        executando={abaAtiva?.executando ?? false}
        aoConexoes={() => setTelaConexoes(true)}
        aoFavoritos={abrirFavoritos}
        aoHistorico={conexaoAtiva ? abrirHistorico : undefined}
        aoConfiguracoes={() => setTelaConfiguracoes(true)}
        aoAjuda={() => setTelaAjuda(ajudaContextual())}
        aoExecutar={() => executarAtivo('contexto')}
        aoExecutarScript={() => executarAtivo('script')}
        aoDepurar={depurarAbaAtiva}
        podeDepurar={podeDepurarSql && !debugEmSessao}
        debugAtivo={debugEmSessao}
        abrindoDebug={abrindoDebug}
        aoCancelar={() => {
          if (!conexaoAtiva || !abaAtiva) return
          void cancelarAba(conexaoAtiva.id, abaAtiva.id)
        }}
        tema={tema}
        temasImportados={temasImportados}
        temasEncontrados={temasEncontrados}
        aoEscolherTema={setIdTema}
        aoImportarTema={() => void importarTemaDeArquivo()}
        aoCarregarTemaEncontrado={(encontrado) => void carregarTemaEncontrado(encontrado)}
        aoRemoverTema={(id) => void removerTema(id)}
        aoEditarTema={abrirEditorTema}
        podeGerenciar={Boolean(conexaoAtiva?.sessao)}
        temBanco={Boolean(bancoAtivo)}
        aoCriarBanco={() => {
          if (!conexaoAtiva?.sessao) return
          setCriarBancoDialog({
            perfilId: conexaoAtiva.id,
            nome: conexaoAtiva.perfil.nome
          })
        }}
        aoBackup={() => {
          if (!conexaoAtiva?.sessao || !bancoAtivo) return
          setDumpBanco({ perfilId: conexaoAtiva.id, banco: bancoAtivo })
        }}
        aoImportar={() => {
          if (!conexoes.some((conexao) => conexao.sessao)) return
          setImportarSql(true)
        }}
        aoImportarCsv={() => {
          if (!conexoes.some((conexao) => conexao.sessao)) return
          setImportarCsv(true)
        }}
        aoCopiarBanco={() => {
          if (!conexaoAtiva?.sessao || !bancoAtivo) return
          setCopiarBanco({ perfilId: conexaoAtiva.id, banco: bancoAtivo })
        }}
        aoUsuarios={() => {
          if (!conexaoAtiva?.sessao) return
          setGerenciadorUsuarios({
            perfilId: conexaoAtiva.id,
            nome: rotuloConexao(conexaoAtiva)
          })
        }}
        aoFlush={() => abrirFlushServidorEstavel(bancoAtivo ?? undefined)}
        aoProcessos={abrirProcessosEstavel}
      />

      {debugJanelaStatus && (
        <BarraDebug
          status={debugJanelaStatus}
          travado={debugTravado}
          aoAbrir={() => window.ohMySql.debug.focarJanela()}
        />
      )}

      <div className="flex min-h-0 flex-1">
        {preferencias.conexoesLateral && abasConexoes}
        <BarraLateral
          conexao={conexaoAtiva}
          bloqueioBanco={debugTravado && debugConexaoId === conexaoAtiva?.id}
          debugAtivo={debugEmSessao}
          aoAbrirTabela={abrirTabela}
          aoSelecionarBanco={selecionarBanco}
          aoAbrirDefinicao={abrirDefinicao}
          aoEditarObjeto={editarObjetoEstavel}
          aoDepurarObjeto={depurarObjetoEstavel}
          aoRecarregarBancos={recarregarBancosEstavel}
          revisaoMetadados={revisaoMetadados}
          revisaoEventScheduler={revisaoEventScheduler}
          aoLimparEsquema={limparEsquema}
          aoAjustarZoom={ajustarZoomInterface}
          aoAbrirConexoes={abrirConexoes}
          aoCriar={criarObjeto}
          aoNovaConsultaEm={novaConsultaEm}
          aoDumpBanco={dumpBancoEstavel}
          aoCopiarBanco={copiarBancoEstavel}
          aoDiagnosticarBanco={diagnosticarBancoEstavel}
          aoFlushServidor={abrirFlushServidorEstavel}
          aoInserirNoEditor={inserirTextoNoEditor}
          aoCriarTabela={criarTabelaEstavel}
          aoEditarTabela={editarTabelaEstavel}
          aoSolicitarExclusao={setExclusao}
          aoReconectar={reconectarAtivoEstavel}
          revisaoArvore={revisaoArvore}
        />

        <div className="flex min-w-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
          {!preferencias.conexoesLateral && abasConexoes}

          {conexaoAtiva ? (
            <PainelConexao
              conexao={conexaoAtiva}
              tema={tema}
              esquema={esquema}
              bancoPadrao={bancoPadrao}
              favoritos={favoritos}
              aoSelecionarAba={selecionarAbaEstavel}
              aoMoverAba={moverAbaEstavel}
              aoFecharAba={fecharAbaEstavel}
              aoNovaConsulta={novaConsultaEstavel}
              aoAbrirArquivo={abrirArquivoEstavel}
              aoSalvarArquivo={salvarArquivoEstavel}
              aoAvisar={avisar}
              aoMudarSql={mudarSqlEstavel}
              aoMudarBanco={mudarBancoEstavel}
              aoExecutar={executarEstavel}
              aoCancelar={cancelarEstavel}
              aoReexecutarResultado={reexecutarEstavel}
              aoEditarRotina={editarRotinaEstavel}
              editorRef={editorAtivoRef}
              aoInserirNoEditor={inserirTextoNoEditor}
              aoExplain={explicarEstavel}
              historico={historicoAtivo}
              aoLimparHistorico={limparHistoricoEstavel}
              aoAbrirSqlHistorico={abrirSqlDoHistorico}
              limiteResultados={preferencias.limiteResultados}
              aoMudarLimite={mudarLimiteResultados}
              aoMudarModoResultado={mudarModoResultado}
              aoMudarPaginacao={(abaId, ativa) =>
                void alternarPaginacao(abaId, ativa)
              }
              aoMudarPagina={(abaId, pagina) => void mudarPagina(abaId, pagina)}
              contexto={contexto}
              aoMudarContexto={setContexto}
              aoAjustarZoom={ajustarZoomEditor}
              aoReconectar={reconectarAtivoEstavel}
              aoFavoritar={abrirDialogoFavorito}
              aoRenomearAba={renomearAbaEstavel}
              aoExportar={exportarGrade}
              aoAplicarEdicao={aplicarEdicaoEstavel}
              linhasBreakpoint={breakpointsEditor}
              aoAlternarBreakpoint={alternarBreakpointAba}
              mostrarBreakpoints={Boolean(rotinaAba)}
              linhaDebug={linhaDebugAba}
            />
          ) : (
            <TelaInicial
            aoAbrirConexoes={() => setTelaConexoes(true)}
            aoAjuda={() => setTelaAjuda('inicio')}
          />
          )}
          </div>

          {tuneisAtivosLista.length > 0 && (
            <DockTuneis
              tuneis={tuneisAtivosLista}
              aoSelecionar={setConexaoAtivaId}
              aoAbrir={abrirTunel}
              aoAvisar={avisar}
            />
          )}
        </div>
      </div>

      <StatusBar
        conexao={conexaoAtiva}
        totalConexoes={conexoes.length}
        debug={debugJanelaStatus}
        travado={debugTravado}
        aoFocarDebug={() => window.ohMySql.debug.focarJanela()}
      />

      {conexaoTunel && (
        <DialogoTunel
          key={conexaoTunel.id}
          conexaoId={conexaoTunel.id}
          perfilId={conexaoTunel.perfil.id}
          padrao={opcoesTunel(conexaoTunel.perfil.ssh)}
          destinoPadrao={{
            host: conexaoTunel.perfil.host,
            porta: conexaoTunel.perfil.porta
          }}
          erroInicial={tuneisErros[conexaoTunel.id]}
          registrados={resolverEncaminhamentos(conexaoTunel.perfil.ssh, {
            host: conexaoTunel.perfil.host,
            porta: conexaoTunel.perfil.porta
          })}
          ativosRegistrados={tuneisDetalhes[conexaoTunel.id]?.ativos ?? []}
          errosRegistrados={tuneisDetalhes[conexaoTunel.id]?.erros ?? []}
          aoAlternarRegistrado={(id, ligar) =>
            alternarEncaminhamentoRegistrado(conexaoTunel.id, id, ligar)
          }
          aoFechar={() => setTunelDialogo(null)}
          aoMudar={(endpoint, detalhe) =>
            mudarTunel(conexaoTunel.id, endpoint, detalhe)
          }
        />
      )}

      {fechamentoPendente && (
        <DialogoFecharAbas
          titulos={fechamentoTitulos}
          salvando={salvandoFechamento}
          aoCancelar={() => {
            if (!salvandoFechamento) setFechamentoPendente(null)
          }}
          aoDescartar={() => void concluirFechamento(false)}
          aoSalvar={() => void concluirFechamento(true)}
          aoSalvarNaConexao={
            fechamentoPendente.fecharConexao
              ? () => void concluirFechamentoNaConexao()
              : undefined
          }
        />
      )}

      {debugConfirmacao && (
        <DialogoConfirmarDebug
          conexao={debugConfirmacao.conexao.perfil.nome}
          banco={debugConfirmacao.pedido.banco}
          rotina={
            debugConfirmacao.pedido.rotuloOriginal ??
            debugConfirmacao.pedido.rotina
          }
          remotos={debugConfirmacao.remotos}
          producao={debugConfirmacao.producao}
          aoCancelar={() => setDebugConfirmacao(null)}
          aoConfirmar={confirmarDebugRemoto}
        />
      )}

      {confirmacaoPerigosa && (
        <DialogoConfirmarPerigoso
          conexao={
            conexoes.find((item) => item.id === confirmacaoPerigosa.perfilId)?.perfil
              .nome ?? ''
          }
          banco={confirmacaoPerigosa.banco}
          sql={confirmacaoPerigosa.sql}
          destrutivas={confirmacaoPerigosa.destrutivas}
          aoCancelar={() => setConfirmacaoPerigosa(null)}
          aoConfirmar={() => {
            const pendente = confirmacaoPerigosa
            setConfirmacaoPerigosa(null)
            void executarAba(
              pendente.perfilId,
              pendente.abaId,
              pendente.sql,
              pendente.origem,
              pendente.edicao,
              true,
              true
            )
          }}
        />
      )}

      {telaConexoes && (
        <TelaConexoes
          perfis={perfis}
          pastas={pastasConexoes}
          abertas={estadosConexoes}
          aoAbrir={abrirConexao}
          aoEditar={(perfil) => {
            copiaPendenteRef.current = null
            setModal({ aberto: true, perfil })
          }}
          aoDuplicar={(perfil) => void duplicarConexao(perfil)}
          aoRemover={(perfil) => void removerPerfil(perfil)}
          aoSalvarPasta={salvarPastaConexao}
          aoRemoverPasta={removerPastaConexao}
          aoMover={moverConexao}
          coresPersonalizadas={preferencias.coresPersonalizadas}
          aoMudarCoresPersonalizadas={(cores) =>
            setPreferencias((atual) => ({
              ...atual,
              coresPersonalizadas: cores
            }))
          }
          aoNova={(pastaId) => {
            copiaPendenteRef.current = null
            setTelaConexoes(false)
            setModal({ aberto: true, pastaInicial: pastaId })
          }}
          aoAjudaTela={() => setTelaAjuda('conexoes')}
          aoFechar={() => setTelaConexoes(false)}
        />
      )}

      {telaFavoritos && (
        <TelaFavoritos
          favoritos={favoritos}
          pastas={pastasFavoritos}
          podeCarregar={conexoes.some((conexao) => conexao.id === conexaoAtivaId)}
          aoCarregar={(favorito) => carregarFavorito(favorito)}
          aoRemover={(favorito) => void removerFavorito(favorito)}
          aoSalvarPasta={salvarPastaFavorito}
          aoRemoverPasta={removerPastaFavorito}
          aoMoverFavorito={moverFavorito}
          coresPersonalizadas={preferencias.coresPersonalizadas}
          aoMudarCoresPersonalizadas={(cores) =>
            setPreferencias((atual) => ({
              ...atual,
              coresPersonalizadas: cores
            }))
          }
          aoAjudaTela={() => setTelaAjuda('favoritos')}
          aoFechar={() => setTelaFavoritos(false)}
        />
      )}

      {dialogoFavorito.aberto && (
        <DialogoFavorito
          tituloInicial={dialogoFavorito.titulo}
          observacoesIniciais={dialogoFavorito.observacoes}
          pastaInicial={dialogoFavorito.pastaId}
          sql={dialogoFavorito.sql}
          pastas={pastasFavoritos}
          editando={Boolean(dialogoFavorito.favoritoId)}
          aoSalvar={salvarFavorito}
          aoCriarPasta={criarPastaFavorito}
          aoExcluir={
            dialogoFavorito.favoritoId ? excluirFavoritoDoDialogo : undefined
          }
          aoFechar={fecharDialogoFavorito}
        />
      )}

      {telaConfiguracoes && (
        <TelaConfiguracoes
          preferencias={preferencias}
          aoMudarPreferencias={setPreferencias}
          aoLimparWorkspace={() => void limparWorkspaceSalvo()}
          aoExportarBackup={() => setBackupModo('exportar')}
          aoImportarBackup={() => setBackupModo('importar')}
          aoEditarTema={abrirEditorTema}
          aoAjudaTela={() => setTelaAjuda('configuracoes')}
          aoNovidades={() => setNovidadesAberto(true)}
          aoFechar={() => setTelaConfiguracoes(false)}
        />
      )}

      {backupModo && (
        <DialogoBackup
          modo={backupModo}
          aoFechar={() => setBackupModo(null)}
        />
      )}

      {editorTemaAberto && editorTemaBase && (
        <Suspense fallback={null}>
        <DialogoEditorTema
          temaInicial={editorTemaBase}
          temas={[...TEMAS_NATIVOS, ...temasImportados]}
          aoMudarPrevia={setTemaPrevia}
          aoSalvar={salvarTemaPersonalizado}
          aoFechar={fecharEditorTema}
          coresPersonalizadas={preferencias.coresPersonalizadas}
          aoMudarCoresPersonalizadas={(cores) =>
            setPreferencias((atual) => ({
              ...atual,
              coresPersonalizadas: cores
            }))
          }
        />
        </Suspense>
      )}

      {telaAjuda && (
        <Suspense fallback={null}>
        <DialogoAjuda
          telaInicial={telaAjuda}
          aoFechar={() => setTelaAjuda(null)}
        />
        </Suspense>
      )}

      {designerTabela && (
        <Suspense fallback={null}>
        <DialogoDesignerTabela
          perfilId={designerTabela.perfilId}
          banco={designerTabela.banco}
          tabela={designerTabela.tabela}
          opcoes={designerTabela.opcoes}
          charsetPadrao={designerTabela.charsetPadrao}
          versaoServidor={
            conexoes.find(
              (conexao) => conexao.perfil.id === designerTabela.perfilId
            )?.sessao?.versao
          }
          aoConcluir={(tabela) =>
            tabelaAplicada(designerTabela.perfilId, designerTabela.banco, tabela)
          }
          aoFechar={() => setDesignerTabela(null)}
        />
        </Suspense>
      )}

      {criarBancoDialog && (
        <DialogoCriarBanco
          perfilId={criarBancoDialog.perfilId}
          nomeConexao={criarBancoDialog.nome}
          aoCriar={(nome) => bancoCriado(criarBancoDialog.perfilId, nome)}
          aoFechar={() => setCriarBancoDialog(null)}
        />
      )}

      {importarSql && (
        <Suspense fallback={null}>
        <DialogoImportarSql
          conexoes={conexoes
            .filter((conexao) => conexao.sessao)
            .map((conexao) => ({
              perfilId: conexao.id,
              nome: rotuloConexao(conexao)
            }))}
          perfilInicial={conexaoAtivaId ?? undefined}
          aoConcluir={(perfilId, banco) => void importacaoConcluida(perfilId, banco)}
          aoFechar={() => setImportarSql(false)}
        />
        </Suspense>
      )}

      {importarCsv && (
        <Suspense fallback={null}>
          <DialogoImportarCsv
            conexoes={conexoes
              .filter((conexao) => conexao.sessao)
              .map((conexao) => ({
                perfilId: conexao.id,
                nome: rotuloConexao(conexao)
              }))}
            perfilInicial={conexaoAtivaId ?? undefined}
            bancoInicial={bancoAtivo}
            aoConcluir={(perfilId, banco, tabela) => {
              void importacaoConcluida(perfilId, banco)
              if (perfilId === conexaoAtivaId) abrirTabela(banco, tabela)
            }}
            aoFechar={() => setImportarCsv(false)}
          />
        </Suspense>
      )}

      {gerenciadorUsuarios && (
        <Suspense fallback={null}>
          <GerenciadorUsuarios
            perfilId={gerenciadorUsuarios.perfilId}
            nomeConexao={gerenciadorUsuarios.nome}
            aoFechar={() => setGerenciadorUsuarios(null)}
          />
        </Suspense>
      )}

      {copiarBanco && (
        <Suspense fallback={null}>
        <DialogoCopiarBanco
          perfilOrigem={copiarBanco.perfilId}
          bancoOrigem={copiarBanco.banco}
          nomeOrigem={
            conexaoCopiarOrigem ? rotuloConexao(conexaoCopiarOrigem) : ''
          }
          conexoes={conexoes
            .filter((conexao) => conexao.sessao)
            .map((conexao) => ({
              perfilId: conexao.id,
              nome: rotuloConexao(conexao)
            }))}
          aoFechar={() => setCopiarBanco(null)}
        />
        </Suspense>
      )}

      {dumpBanco && (
        <Suspense fallback={null}>
        <DialogoDumpBanco
          perfilId={dumpBanco.perfilId}
          banco={dumpBanco.banco}
          aoFechar={() => setDumpBanco(null)}
        />
        </Suspense>
      )}

      {diagnosticoBanco && (
        <Suspense fallback={null}>
          <DialogoDiagnosticoBanco
            conexaoId={diagnosticoBanco.conexaoId}
            banco={diagnosticoBanco.banco}
            tabelaInicial={diagnosticoBanco.tabela}
            nomeConexao={
              (() => {
                const conexao = conexoes.find(
                  (item) => item.id === diagnosticoBanco.conexaoId
                )
                return conexao ? rotuloConexao(conexao) : ''
              })()
            }
            producao={
              conexoes.find(
                (item) => item.id === diagnosticoBanco.conexaoId
              )?.perfil.producao === true
            }
            aoFechar={() => setDiagnosticoBanco(null)}
          />
        </Suspense>
      )}

      {flushServidor && (
        <Suspense fallback={null}>
          <DialogoFlushServidor
            conexaoId={flushServidor.conexaoId}
            banco={flushServidor.banco}
            nomeConexao={flushServidor.nome}
            producao={
              conexoes.find(
                (item) => item.id === flushServidor.conexaoId
              )?.perfil.producao === true
            }
            aoFechar={() => setFlushServidor(null)}
          />
        </Suspense>
      )}

      {processosAberto && (
        <Suspense fallback={null}>
          <DialogoProcessos
            conexaoId={processosAberto.conexaoId}
            nomeConexao={processosAberto.nome}
            threadIdAtual={processosAberto.threadId}
            producao={
              conexoes.find(
                (item) => item.id === processosAberto.conexaoId
              )?.perfil.producao === true
            }
            aoFechar={() => setProcessosAberto(null)}
          />
        </Suspense>
      )}

      {exclusao && (
        <DialogoExcluirObjeto
          alvo={exclusao}
          comando={comandoExclusao(exclusao)}
          executando={excluindo}
          aoFechar={() => setExclusao(null)}
          aoConfirmar={() => void confirmarExclusao()}
        />
      )}

      <DialogoAtualizacao aoNovidades={() => setNovidadesAberto(true)} />

      <DialogoNovidades
        aberto={novidadesAberto}
        aoFechar={() => setNovidadesAberto(false)}
      />

      {explainEstado && (
        <DialogoExplain
          aoFechar={() => setExplainEstado(null)}
          carregando={explainEstado.carregando}
          erro={explainEstado.erro}
          arvore={explainEstado.arvore}
          consultaExplicada={explainEstado.consultaExplicada}
          avisoTexto={explainEstado.avisoTexto}
          tabular={explainEstado.tabular}
        />
      )}

      {senhaPendente && (
        <DialogoSenha
          perfil={senhaPendente.perfil}
          aoConectar={conectarComSenha}
          aoFechar={() => setSenhaPendente(null)}
        />
      )}

      {modal.aberto && (
        <ModalPerfil
          perfil={modal.perfil}
          pastas={pastasConexoes}
          pastaInicial={modal.pastaInicial}
          aoSalvarPasta={salvarPastaConexao}
          coresPersonalizadas={preferencias.coresPersonalizadas}
          aoMudarCoresPersonalizadas={(cores) =>
            setPreferencias((atual) => ({
              ...atual,
              coresPersonalizadas: cores
            }))
          }
          aoSalvar={salvarPerfil}
          aoConectar={conectarDoFormulario}
          aoFechar={fecharModalPerfil}
        />
      )}

      {arrastandoArquivo && (
        <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center border-2 border-dashed border-marca bg-fundo/70">
          <span className="flex items-center gap-2 rounded-lg border border-borda bg-painel px-4 py-2.5 text-sm font-medium text-texto shadow-xl">
            <FileDown size={16} className="text-marca" />
            {t('window.dropSql')}
          </span>
        </div>
      )}

      <Dica />

      {aviso && (
        <div
          className={`fixed bottom-9 right-4 z-50 max-w-md rounded-lg border px-3.5 py-2.5 text-xs shadow-xl ${
            aviso.tipo === 'erro'
              ? 'border-erro/40 bg-painel text-erro'
              : aviso.tipo === 'alerta'
                ? 'border-alerta/40 bg-painel text-alerta'
                : 'border-ok/40 bg-painel text-texto'
          }`}
        >
          <div className="flex items-start gap-2">
            <button
              type="button"
              disabled={!aviso.detalhes?.length}
              onClick={() => {
                if (!aviso.detalhes?.length) return
                if (avisoTimer.current) {
                  window.clearTimeout(avisoTimer.current)
                  avisoTimer.current = null
                }
                setAvisoExpandido((valor) => !valor)
              }}
              aria-expanded={aviso.detalhes?.length ? avisoExpandido : undefined}
              className={`min-w-0 flex-1 text-left ${
                aviso.detalhes?.length ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              {aviso.texto}
              {aviso.detalhes?.length ? (
                <span className="mt-1 block text-[10px] opacity-80">
                  {t(
                    avisoExpandido
                      ? 'toast.hideDetails'
                      : 'toast.showDetails'
                  )}
                </span>
              ) : null}
            </button>
            {aviso.detalhes?.length ? (
              <button
                type="button"
                onClick={() => {
                  if (avisoTimer.current) {
                    window.clearTimeout(avisoTimer.current)
                    avisoTimer.current = null
                  }
                  setAviso(null)
                  setAvisoExpandido(false)
                }}
                className="shrink-0 rounded px-1 text-sm leading-none opacity-70 transition hover:opacity-100"
                title={t('form.close')}
                aria-label={t('form.close')}
              >
                ×
              </button>
            ) : null}
          </div>

          {avisoExpandido && aviso.detalhes?.length ? (
            <ul className="mt-2 max-h-48 space-y-1 overflow-auto border-t border-borda pt-2 font-mono text-[10px] leading-relaxed">
              {aviso.detalhes.map((detalhe, indice) => (
                <li key={indice} className="break-words">
                  {detalhe}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  )
}
