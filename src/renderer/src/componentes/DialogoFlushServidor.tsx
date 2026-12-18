import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX
} from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CircleCheck,
  Copy,
  Eraser,
  Info,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  Search,
  Table2,
  X
} from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'
import {
  detectarInfoServidorFlush,
  GRUPOS_OPCOES_FLUSH,
  interpretarDominiosGtid,
  modoFlushPrecisaLista,
  modoTabelaSuportadoFlush,
  montarSqlFlush,
  opcaoSuportadaFlush,
  pluginOpcionalFlush,
  suportaEscopoStatusFlush
} from '@shared/flush-servidor'
import { schemaDoSistema } from '@shared/exclusao-arvore'
import type {
  EstadoFlushServidor,
  ModoFlushTabelas,
  OpcaoFlushServidor,
  PedidoFlushServidor,
  ResultadoFlushServidor
} from '@shared/tipos'
import { desembrulhar, formatarTempo, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'

interface Props {
  conexaoId: string
  banco?: string
  nomeConexao?: string
  producao?: boolean
  aoFechar: () => void
}

interface DefinicaoOpcao {
  rotulo: ChaveI18n
  descricao: ChaveI18n
  privilegio: string
}

const DEFINICOES_OPCOES: Record<OpcaoFlushServidor, DefinicaoOpcao> = {
  binary_logs: {
    rotulo: 'flush.opt.binary_logs.label',
    descricao: 'flush.opt.binary_logs.desc',
    privilegio: 'RELOAD'
  },
  engine_logs: {
    rotulo: 'flush.opt.engine_logs.label',
    descricao: 'flush.opt.engine_logs.desc',
    privilegio: 'RELOAD'
  },
  error_logs: {
    rotulo: 'flush.opt.error_logs.label',
    descricao: 'flush.opt.error_logs.desc',
    privilegio: 'RELOAD'
  },
  general_logs: {
    rotulo: 'flush.opt.general_logs.label',
    descricao: 'flush.opt.general_logs.desc',
    privilegio: 'RELOAD'
  },
  slow_logs: {
    rotulo: 'flush.opt.slow_logs.label',
    descricao: 'flush.opt.slow_logs.desc',
    privilegio: 'RELOAD'
  },
  logs: {
    rotulo: 'flush.opt.logs.label',
    descricao: 'flush.opt.logs.desc',
    privilegio: 'RELOAD'
  },
  privileges: {
    rotulo: 'flush.opt.privileges.label',
    descricao: 'flush.opt.privileges.desc',
    privilegio: 'RELOAD'
  },
  hosts: {
    rotulo: 'flush.opt.hosts.label',
    descricao: 'flush.opt.hosts.desc',
    privilegio: 'RELOAD'
  },
  status: {
    rotulo: 'flush.opt.status.label',
    descricao: 'flush.opt.status.desc',
    privilegio: 'FLUSH_STATUS'
  },
  user_resources: {
    rotulo: 'flush.opt.user_resources.label',
    descricao: 'flush.opt.user_resources.desc',
    privilegio: 'FLUSH_USER_RESOURCES'
  },
  optimizer_costs: {
    rotulo: 'flush.opt.optimizer_costs.label',
    descricao: 'flush.opt.optimizer_costs.desc',
    privilegio: 'FLUSH_OPTIMIZER_COSTS'
  },
  query_cache: {
    rotulo: 'flush.opt.query_cache.label',
    descricao: 'flush.opt.query_cache.desc',
    privilegio: 'RELOAD'
  },
  des_key_file: {
    rotulo: 'flush.opt.des_key_file.label',
    descricao: 'flush.opt.des_key_file.desc',
    privilegio: 'RELOAD'
  },
  ssl: {
    rotulo: 'flush.opt.ssl.label',
    descricao: 'flush.opt.ssl.desc',
    privilegio: 'RELOAD'
  },
  relay_logs: {
    rotulo: 'flush.opt.relay_logs.label',
    descricao: 'flush.opt.relay_logs.desc',
    privilegio: 'RELOAD'
  },
  binary_logs_delete_domain_id: {
    rotulo: 'flush.opt.binary_logs_delete_domain_id.label',
    descricao: 'flush.opt.binary_logs_delete_domain_id.desc',
    privilegio: 'RELOAD'
  },
  client_statistics: {
    rotulo: 'flush.opt.client_statistics.label',
    descricao: 'flush.opt.client_statistics.desc',
    privilegio: 'RELOAD'
  },
  index_statistics: {
    rotulo: 'flush.opt.index_statistics.label',
    descricao: 'flush.opt.index_statistics.desc',
    privilegio: 'RELOAD'
  },
  table_statistics: {
    rotulo: 'flush.opt.table_statistics.label',
    descricao: 'flush.opt.table_statistics.desc',
    privilegio: 'RELOAD'
  },
  user_statistics: {
    rotulo: 'flush.opt.user_statistics.label',
    descricao: 'flush.opt.user_statistics.desc',
    privilegio: 'RELOAD'
  },
  user_variables: {
    rotulo: 'flush.opt.user_variables.label',
    descricao: 'flush.opt.user_variables.desc',
    privilegio: 'RELOAD'
  },
  query_response_time: {
    rotulo: 'flush.opt.query_response_time.label',
    descricao: 'flush.opt.query_response_time.desc',
    privilegio: 'RELOAD'
  },
  query_response_time_read: {
    rotulo: 'flush.opt.query_response_time_read.label',
    descricao: 'flush.opt.query_response_time_read.desc',
    privilegio: 'RELOAD'
  },
  query_response_time_write: {
    rotulo: 'flush.opt.query_response_time_write.label',
    descricao: 'flush.opt.query_response_time_write.desc',
    privilegio: 'RELOAD'
  },
  query_response_time_read_write: {
    rotulo: 'flush.opt.query_response_time_read_write.label',
    descricao: 'flush.opt.query_response_time_read_write.desc',
    privilegio: 'RELOAD'
  }
}

const CHAVE_GRUPO: Record<
  (typeof GRUPOS_OPCOES_FLUSH)[number]['id'],
  ChaveI18n
> = {
  logs: 'flush.group.logs',
  caches: 'flush.group.caches',
  replication: 'flush.group.replication',
  statistics: 'flush.group.statistics'
}

const DEFINICOES_MODO_TABELAS: Record<
  ModoFlushTabelas,
  { rotulo: ChaveI18n; descricao: ChaveI18n; trava: boolean }
> = {
  todos: {
    rotulo: 'flush.mode.todos.label',
    descricao: 'flush.mode.todos.desc',
    trava: false
  },
  selecionadas: {
    rotulo: 'flush.mode.selecionadas.label',
    descricao: 'flush.mode.selecionadas.desc',
    trava: false
  },
  trava_global: {
    rotulo: 'flush.mode.trava_global.label',
    descricao: 'flush.mode.trava_global.desc',
    trava: true
  },
  trava_selecionadas: {
    rotulo: 'flush.mode.trava_selecionadas.label',
    descricao: 'flush.mode.trava_selecionadas.desc',
    trava: true
  },
  exportar_selecionadas: {
    rotulo: 'flush.mode.exportar_selecionadas.label',
    descricao: 'flush.mode.exportar_selecionadas.desc',
    trava: true
  },
  trava_global_sem_checkpoint: {
    rotulo: 'flush.mode.trava_global_sem_checkpoint.label',
    descricao: 'flush.mode.trava_global_sem_checkpoint.desc',
    trava: true
  }
}

const OPCOES_LOG: OpcaoFlushServidor[] = [
  'binary_logs',
  'engine_logs',
  'error_logs',
  'general_logs',
  'slow_logs',
  'logs',
  'relay_logs'
]

const OPCOES_RESET: OpcaoFlushServidor[] = [
  'status',
  'user_resources',
  'query_cache',
  'client_statistics',
  'index_statistics',
  'table_statistics',
  'user_statistics',
  'user_variables',
  'query_response_time',
  'query_response_time_read',
  'query_response_time_write',
  'query_response_time_read_write'
]

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

const BOTAO =
  'flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:cursor-default disabled:opacity-40 disabled:hover:border-borda disabled:hover:text-suave'
const BOTAO_PRINCIPAL =
  'flex w-full items-center justify-center gap-1.5 rounded-md border border-marca bg-marca px-3 py-2 text-[12px] font-medium text-[var(--texto-marca)] transition hover:brightness-110 disabled:cursor-default disabled:opacity-40'

export default function DialogoFlushServidor({
  conexaoId,
  banco: bancoInicial,
  nomeConexao,
  producao,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [estadoServidor, setEstadoServidor] = useState<EstadoFlushServidor | null>(
    null
  )
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [avisoOperacao, setAvisoOperacao] = useState<string | null>(null)
  const [abaModo, setAbaModo] = useState<'opcoes' | 'tabelas'>('opcoes')
  const [selecionadasOpcoes, setSelecionadasOpcoes] = useState<
    Set<OpcaoFlushServidor>
  >(() => new Set())
  const [local, setLocal] = useState(false)
  const [canalRelay, setCanalRelay] = useState('')
  const [dominiosTexto, setDominiosTexto] = useState('')
  const [escopoStatus, setEscopoStatus] = useState<'global' | 'session'>('global')
  const [modoTabelas, setModoTabelas] = useState<ModoFlushTabelas>('todos')
  const [bancos, setBancos] = useState<string[]>([])
  const [bancoTabelas, setBancoTabelas] = useState(bancoInicial ?? '')
  const [carregandoBancos, setCarregandoBancos] = useState(false)
  const [erroBancos, setErroBancos] = useState<string | null>(null)
  const [tabelas, setTabelas] = useState<string[]>([])
  const [carregandoTabelas, setCarregandoTabelas] = useState(false)
  const [erroTabelas, setErroTabelas] = useState<string | null>(null)
  const [filtroTabelas, setFiltroTabelas] = useState('')
  const [selecionadasTabelas, setSelecionadasTabelas] = useState<Set<string>>(
    () => new Set()
  )
  const [travada, setTravada] = useState(false)
  const [travaSql, setTravaSql] = useState<string | null>(null)
  const [travaDesde, setTravaDesde] = useState<string | null>(null)
  const [destravando, setDestravando] = useState(false)
  const [fechando, setFechando] = useState(false)
  const [executando, setExecutando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [confirmadoProducao, setConfirmadoProducao] = useState(false)
  const [resultado, setResultado] = useState<ResultadoFlushServidor | null>(null)
  const [copiado, setCopiado] = useState(false)

  const inicioRef = useRef(false)
  const tabelasCacheRef = useRef<Map<string, string[]>>(new Map())
  const tabelasPedidoRef = useRef(0)

  const carregarEstado = useCallback(async (): Promise<void> => {
    try {
      const estado = await desembrulhar(window.ohMySql.flush.estado(conexaoId))
      setEstadoServidor(estado)
      setTravada(estado.travada)
      setTravaSql(estado.travaSql ?? null)
      setTravaDesde(estado.travaDesde ?? null)
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }, [conexaoId])

  useEffect(() => {
    if (inicioRef.current) return
    inicioRef.current = true
    void carregarEstado().finally(() => setCarregando(false))
  }, [carregarEstado])

  const carregarBancos = useCallback(async (): Promise<void> => {
    setCarregandoBancos(true)
    setErroBancos(null)
    try {
      const lista = await desembrulhar(window.ohMySql.schema.bancos(conexaoId))
      setBancos(lista)
      setBancoTabelas((atual) => {
        if (atual && lista.includes(atual)) return atual
        if (bancoInicial && lista.includes(bancoInicial)) return bancoInicial
        return lista.find((nome) => !schemaDoSistema(nome)) ?? lista[0] ?? ''
      })
    } catch (falha) {
      setErroBancos(mensagemDe(falha))
    } finally {
      setCarregandoBancos(false)
    }
  }, [conexaoId, bancoInicial])

  const bancosCarregadosRef = useRef(false)
  useEffect(() => {
    if (bancosCarregadosRef.current) return
    bancosCarregadosRef.current = true
    void carregarBancos()
  }, [carregarBancos])

  const carregarTabelas = useCallback(
    async (banco: string, forcar = false): Promise<void> => {
      if (!banco) {
        setTabelas([])
        return
      }
      const cache = tabelasCacheRef.current.get(banco)
      if (cache && !forcar) {
        setTabelas(cache)
        setSelecionadasTabelas(new Set())
        return
      }
      const pedido = ++tabelasPedidoRef.current
      setCarregandoTabelas(true)
      setErroTabelas(null)
      try {
        const objetos = await desembrulhar(
          window.ohMySql.schema.objetos(conexaoId, banco, forcar)
        )
        if (pedido !== tabelasPedidoRef.current) return
        const nomes = objetos
          .filter((objeto) => objeto.tipo === 'tabela')
          .map((objeto) => objeto.nome)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        tabelasCacheRef.current.set(banco, nomes)
        setTabelas(nomes)
        setSelecionadasTabelas(new Set())
      } catch (falha) {
        if (pedido === tabelasPedidoRef.current) {
          setErroTabelas(mensagemDe(falha))
        }
      } finally {
        if (pedido === tabelasPedidoRef.current) setCarregandoTabelas(false)
      }
    },
    [conexaoId]
  )

  useEffect(() => {
    if (abaModo !== 'tabelas' || !bancoTabelas) return
    void carregarTabelas(bancoTabelas)
  }, [abaModo, bancoTabelas, carregarTabelas])

  const infoServidor = useMemo(
    () =>
      estadoServidor
        ? detectarInfoServidorFlush(estadoServidor.versao)
        : null,
    [estadoServidor]
  )

  const rotuloMarca =
    estadoServidor?.marca === 'mariadb'
      ? 'MariaDB'
      : estadoServidor?.marca === 'mysql'
        ? 'MySQL'
        : t('flush.unknownServer')
  const rotuloServidor = [rotuloMarca, estadoServidor?.versao]
    .filter(Boolean)
    .join(' ')

  const analiseDominios = useMemo(
    () => interpretarDominiosGtid(dominiosTexto),
    [dominiosTexto]
  )

  const opcaoSelecionada = useCallback(
    (opcao: OpcaoFlushServidor): boolean =>
      selecionadasOpcoes.has(opcao),
    [selecionadasOpcoes]
  )

  const montagem = useMemo(() => {
    if (abaModo === 'opcoes' && selecionadasOpcoes.size === 0) {
      return {
        sql: '',
        trava: false,
        descricaoTrava: undefined as string | undefined,
        erro: null as string | null
      }
    }
    try {
      if (
        abaModo === 'opcoes' &&
        selecionadasOpcoes.has('binary_logs_delete_domain_id') &&
        analiseDominios.invalido
      ) {
        return {
          sql: '',
          trava: false,
          descricaoTrava: undefined as string | undefined,
          erro: t('flush.err.invalidDomain')
        }
      }
      const pedido: Omit<PedidoFlushServidor, 'conexaoId'> = {
        modo: abaModo,
        opcoes: abaModo === 'opcoes' ? [...selecionadasOpcoes] : [],
        modoTabelas: abaModo === 'tabelas' ? modoTabelas : undefined,
        tabelas:
          abaModo === 'tabelas' ? [...selecionadasTabelas] : undefined,
        banco: bancoTabelas || undefined,
        local,
        canalRelay: canalRelay.trim() || undefined,
        dominiosDelete:
          abaModo === 'opcoes' &&
          selecionadasOpcoes.has('binary_logs_delete_domain_id')
            ? analiseDominios.dominios
            : undefined,
        escopoStatus:
          abaModo === 'opcoes' &&
          selecionadasOpcoes.has('status') &&
          infoServidor &&
          suportaEscopoStatusFlush(infoServidor)
            ? escopoStatus
            : undefined
      }
      const montado = montarSqlFlush(
        pedido,
        estadoServidor?.versao ?? '',
        estadoServidor?.pluginsAtivos
      )
      return { ...montado, erro: null as string | null }
    } catch (falha) {
      const mensagem = mensagemDe(falha)
      return {
        sql: '',
        trava: false,
        descricaoTrava: undefined as string | undefined,
        erro: mensagem.startsWith('flush.err.')
          ? t(mensagem as ChaveI18n)
          : mensagem
      }
    }
  }, [
    abaModo,
    selecionadasOpcoes,
    modoTabelas,
    selecionadasTabelas,
    bancoTabelas,
    local,
    canalRelay,
    analiseDominios,
    escopoStatus,
    infoServidor,
    estadoServidor
  ])

  const tabelasVisiveis = useMemo(() => {
    const busca = normalizarBusca(filtroTabelas.trim())
    if (!busca) return tabelas
    return tabelas.filter((nome) => normalizarBusca(nome).includes(busca))
  }, [tabelas, filtroTabelas])

  const todasVisiveisSelecionadas =
    tabelasVisiveis.length > 0 &&
    tabelasVisiveis.every((nome) => selecionadasTabelas.has(nome))
  const algumasVisiveisSelecionadas = tabelasVisiveis.some((nome) =>
    selecionadasTabelas.has(nome)
  )

  const avisosEfeito = useMemo(() => {
    const lista: ChaveI18n[] = []
    if (abaModo === 'tabelas') {
      lista.push('flush.effect.tables')
      if (montagem.trava) lista.push('flush.effect.lock')
    } else {
      if (OPCOES_LOG.some((opcao) => selecionadasOpcoes.has(opcao))) {
        lista.push('flush.effect.logs')
      }
      if (selecionadasOpcoes.has('privileges')) {
        lista.push('flush.effect.privileges')
      }
      if (OPCOES_RESET.some((opcao) => selecionadasOpcoes.has(opcao))) {
        lista.push('flush.effect.reset')
      }
    }
    if (local) lista.push('flush.effect.local')
    if (producao) lista.push('flush.effect.production')
    return lista
  }, [abaModo, selecionadasOpcoes, montagem.trava, local, producao])

  function alternarOpcao(opcao: OpcaoFlushServidor): void {
    if (executando) return
    setSelecionadasOpcoes((atuais) => {
      const proxima = new Set(atuais)
      if (proxima.has(opcao)) {
        proxima.delete(opcao)
      } else {
        proxima.add(opcao)
        if (opcao === 'binary_logs') {
          proxima.delete('binary_logs_delete_domain_id')
        } else if (opcao === 'binary_logs_delete_domain_id') {
          proxima.delete('binary_logs')
        }
      }
      return proxima
    })
  }

  function alternarTodasVisiveis(): void {
    if (executando || tabelasVisiveis.length === 0) return
    setSelecionadasTabelas((atuais) => {
      const proxima = new Set(atuais)
      if (todasVisiveisSelecionadas) {
        for (const nome of tabelasVisiveis) proxima.delete(nome)
      } else {
        for (const nome of tabelasVisiveis) proxima.add(nome)
      }
      return proxima
    })
  }

  async function cancelarExecucao(): Promise<void> {
    if (!executando || cancelando) return
    setCancelando(true)
    try {
      await window.ohMySql.flush.cancelar()
    } catch {
      setCancelando(false)
    }
  }

  async function executarConfirmado(): Promise<void> {
    if (!montagem.sql || executando) return
    setConfirmando(false)
    setExecutando(true)
    setCancelando(false)
    setErro(null)
    setAvisoOperacao(null)
    setResultado(null)
    const pedido: PedidoFlushServidor = {
      conexaoId,
      modo: abaModo,
      opcoes: abaModo === 'opcoes' ? [...selecionadasOpcoes] : [],
      modoTabelas: abaModo === 'tabelas' ? modoTabelas : undefined,
      tabelas: abaModo === 'tabelas' ? [...selecionadasTabelas] : undefined,
      banco: bancoTabelas || undefined,
      local,
      canalRelay: canalRelay.trim() || undefined,
      dominiosDelete:
        abaModo === 'opcoes' &&
        selecionadasOpcoes.has('binary_logs_delete_domain_id')
          ? analiseDominios.dominios
          : undefined,
      escopoStatus:
        abaModo === 'opcoes' &&
        selecionadasOpcoes.has('status') &&
        infoServidor &&
        suportaEscopoStatusFlush(infoServidor)
          ? escopoStatus
          : undefined,
      confirmadoProducao: producao === true && confirmadoProducao
    }
    try {
      const resposta = await desembrulhar(window.ohMySql.flush.executar(pedido))
      if (resposta.cancelado) {
        setAvisoOperacao(t('flush.cancelled'))
        return
      }
      setResultado(resposta)
      if (resposta.travou) {
        setTravada(true)
        setTravaSql(resposta.sql)
        setTravaDesde(resposta.inicio)
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExecutando(false)
      setCancelando(false)
    }
  }

  async function destravar(): Promise<void> {
    if (destravando || executando) return
    setDestravando(true)
    setErro(null)
    setAvisoOperacao(null)
    try {
      const resposta = await desembrulhar(
        window.ohMySql.flush.destravar(conexaoId)
      )
      setTravada(false)
      setTravaSql(null)
      setTravaDesde(null)
      if (resposta.liberada) setAvisoOperacao(t('flush.lock.released'))
      setResultado({
        sql: 'UNLOCK TABLES',
        inicio: new Date().toISOString(),
        duracaoMs: 0,
        mensagens: resposta.mensagens,
        travou: false,
        cancelado: false
      })
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setDestravando(false)
    }
  }

  async function fecharDialogo(): Promise<void> {
    if (executando || fechando) return
    if (travada) {
      setFechando(true)
      try {
        await window.ohMySql.flush.destravar(conexaoId)
      } catch {
        // Fechar a conexão também libera a trava.
      }
    }
    aoFechar()
  }

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      if (confirmando) {
        evento.preventDefault()
        if (!executando) setConfirmando(false)
        return
      }
      if (!executando && !fechando) {
        evento.preventDefault()
        void fecharDialogo()
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmando, executando, fechando, travada])

  async function recarregar(): Promise<void> {
    if (executando) return
    setErro(null)
    tabelasCacheRef.current.clear()
    await Promise.all([carregarEstado(), carregarBancos()])
    if (abaModo === 'tabelas' && bancoTabelas) {
      void carregarTabelas(bancoTabelas, true)
    }
  }

  async function copiarSql(): Promise<void> {
    if (!montagem.sql) return
    try {
      await window.ohMySql.areaTransferencia.escreverTexto(montagem.sql)
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 1800)
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  const ocupado = carregando || executando || fechando
  const statusEscopoVisivel =
    abaModo === 'opcoes' &&
    selecionadasOpcoes.has('status') &&
    infoServidor !== null &&
    suportaEscopoStatusFlush(infoServidor)
  const bancosVazios =
    !carregandoBancos && !erroBancos && bancos.length === 0
  const selecaoTabelasNecessaria = modoFlushPrecisaLista(modoTabelas)

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 p-4"
      data-flush-servidor
      onMouseDown={(evento) => {
        if (
          evento.target === evento.currentTarget &&
          !executando &&
          !confirmando
        ) {
          void fecharDialogo()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('flush.title')}
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
          <Eraser size={17} className="shrink-0 text-marca" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold">
                {t('flush.title')}
              </h2>
              {producao && (
                <span className="shrink-0 rounded border border-erro/40 bg-erro/10 px-1.5 py-0.5 text-[9px] font-semibold text-erro">
                  {t('conn.productionBadge')}
                </span>
              )}
            </div>
            <p className="truncate text-[10px] text-suave">
              {[nomeConexao, bancoTabelas, estadoServidor?.versao]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-flush-recarregar
              onClick={() => void recarregar()}
              disabled={ocupado}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('flush.refresh')}
              aria-label={t('flush.refresh')}
            >
              <RefreshCw size={14} />
            </button>
            <button
              type="button"
              data-flush-fechar
              onClick={() => void fecharDialogo()}
              disabled={ocupado}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('flush.close')}
              aria-label={t('flush.close')}
            >
              <X size={15} />
            </button>
          </div>
        </header>

        {travada && (
          <div
            data-flush-trava
            className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-alerta/40 bg-alerta/10 px-5 py-2 text-[11px] text-alerta"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <Lock size={13} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="break-words font-medium">
                  {t('flush.lock.active', { sql: travaSql ?? '' })}
                </p>
                <p className="text-[10px] leading-snug">
                  {t('flush.lock.note')}
                  {travaDesde
                    ? ` ${t('flush.lock.since', {
                        hora: new Date(travaDesde).toLocaleTimeString()
                      })}`
                    : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-flush-destravar
              disabled={destravando || executando}
              onClick={() => void destravar()}
              className={BOTAO}
            >
              {destravando ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <LockOpen size={12} />
              )}
              {destravando
                ? t('flush.lock.releasing')
                : t('flush.lock.release')}
            </button>
          </div>
        )}

        {erro && (
          <div className="flex shrink-0 items-start gap-2 border-b border-erro/40 bg-erro/10 px-5 py-2 text-[11px] text-erro">
            <AlertCircle size={13} className="mt-0.5 shrink-0" />
            <span className="break-words">{erro}</span>
          </div>
        )}

        {avisoOperacao && (
          <div className="shrink-0 border-b border-borda bg-fundo/50 px-5 py-1.5 text-[11px] text-suave">
            {avisoOperacao}
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col border-r border-borda">
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-borda px-5 py-2.5">
              <div className="flex rounded-md border border-borda bg-fundo p-0.5">
                {(
                  [
                    ['opcoes', 'flush.tab.options'],
                    ['tabelas', 'flush.tab.tables']
                  ] as Array<['opcoes' | 'tabelas', ChaveI18n]>
                ).map(([valor, chave]) => (
                  <button
                    key={valor}
                    type="button"
                    data-flush-aba={valor}
                    aria-pressed={abaModo === valor}
                    disabled={ocupado}
                    onClick={() => setAbaModo(valor)}
                    className={`rounded px-3 py-1 text-[11px] transition ${
                      abaModo === valor
                        ? 'bg-marca text-[var(--texto-marca)]'
                        : 'text-suave hover:text-texto'
                    }`}
                  >
                    {t(chave)}
                  </button>
                ))}
              </div>
              <span className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-borda bg-fundo/50 px-2 py-1 text-[10px] text-suave">
                <Info size={11} />
                {rotuloServidor}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
              {carregando ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-[11px] text-suave">
                  <Loader2 size={18} className="animate-spin text-marca" />
                  {t('flush.loading')}
                </div>
              ) : abaModo === 'opcoes' ? (
                <div className="space-y-4">
                  {GRUPOS_OPCOES_FLUSH.map((grupo) => (
                    <section key={grupo.id}>
                      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-suave">
                        {t(CHAVE_GRUPO[grupo.id])}
                      </h3>
                      <div className="space-y-1.5">
                        {grupo.opcoes.map((opcao) => {
                          const definicao = DEFINICOES_OPCOES[opcao]
                          const suportada =
                            infoServidor === null ||
                            opcaoSuportadaFlush(
                              opcao,
                              infoServidor,
                              estadoServidor?.pluginsAtivos
                            )
                          const pluginNecessario = pluginOpcionalFlush(opcao)
                          const compativelSemPlugin =
                            infoServidor === null ||
                            opcaoSuportadaFlush(opcao, infoServidor)
                          const pluginFaltando =
                            compativelSemPlugin &&
                            pluginNecessario !== undefined &&
                            estadoServidor?.pluginsAtivos !== undefined &&
                            !estadoServidor.pluginsAtivos.includes(
                              pluginNecessario
                            )
                          const ativa = opcaoSelecionada(opcao)
                          const desabilitada = ocupado || !suportada
                          return (
                            <div
                              key={opcao}
                              data-flush-opcao={opcao}
                              data-flush-suportada={suportada}
                              className={`rounded-md border transition ${
                                ativa
                                  ? 'border-marca/60 bg-marca/5'
                                  : 'border-borda bg-fundo/30'
                              } ${!suportada ? 'opacity-60' : ''}`}
                            >
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={ativa}
                                aria-label={t(definicao.rotulo)}
                                disabled={desabilitada}
                                onClick={() => alternarOpcao(opcao)}
                                className="flex w-full items-start gap-2.5 px-2.5 py-2 text-left disabled:cursor-default"
                              >
                                <span
                                  className={`mt-0.5 grid size-3.5 shrink-0 place-items-center rounded border ${
                                    ativa
                                      ? 'border-marca bg-marca text-[var(--texto-marca)]'
                                      : 'border-borda bg-painel'
                                  }`}
                                >
                                  {ativa && <Check size={10} />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-medium text-texto">
                                      {t(definicao.rotulo)}
                                    </span>
                                    <span className="rounded bg-painel2 px-1 py-0.5 font-mono text-[9px] text-suave">
                                      {definicao.privilegio}
                                    </span>
                                    {!suportada && (
                                      <span
                                        className="rounded border border-borda px-1 py-0.5 text-[9px] text-suave"
                                        title={
                                          pluginFaltando
                                            ? t(
                                                'flush.compat.pluginInstallHint'
                                              )
                                            : undefined
                                        }
                                      >
                                        {pluginFaltando
                                          ? t('flush.compat.pluginMissing', {
                                              plugin: pluginNecessario ?? ''
                                            })
                                          : t('flush.compat.unsupported', {
                                              servidor: rotuloServidor
                                            })}
                                      </span>
                                    )}
                                  </span>
                                  <span className="mt-0.5 block text-[10.5px] leading-snug text-suave">
                                    {t(definicao.descricao)}
                                  </span>
                                  {pluginFaltando && (
                                    <span className="mt-1 block font-mono text-[9.5px] leading-snug text-alerta">
                                      {t('flush.compat.pluginInstallHint')}
                                    </span>
                                  )}
                                </span>
                              </button>

                              {ativa && opcao === 'relay_logs' && (
                                <div className="border-t border-borda/60 px-2.5 pb-2 pt-2">
                                  <label className="block text-[10px] text-suave">
                                    {t('flush.relayChannel')}
                                    <input
                                      data-flush-canal
                                      value={canalRelay}
                                      disabled={ocupado}
                                      onChange={(evento) =>
                                        setCanalRelay(evento.target.value)
                                      }
                                      placeholder={t(
                                        'flush.relayChannelPlaceholder'
                                      )}
                                      className="mt-1 h-7 w-full rounded-md border border-borda bg-painel px-2 text-[11px] text-texto outline-none transition focus:border-marca disabled:opacity-50"
                                    />
                                  </label>
                                </div>
                              )}

                              {ativa &&
                                opcao === 'binary_logs_delete_domain_id' && (
                                  <div className="border-t border-borda/60 px-2.5 pb-2 pt-2">
                                    <label className="block text-[10px] text-suave">
                                      {t('flush.domains')}
                                      <input
                                        data-flush-dominios
                                        value={dominiosTexto}
                                        disabled={ocupado}
                                        onChange={(evento) =>
                                          setDominiosTexto(evento.target.value)
                                        }
                                        placeholder={t(
                                          'flush.domainsPlaceholder'
                                        )}
                                        className="mt-1 h-7 w-full rounded-md border border-borda bg-painel px-2 font-mono text-[11px] text-texto outline-none transition focus:border-marca disabled:opacity-50"
                                      />
                                    </label>
                                    {analiseDominios.invalido && (
                                      <p className="mt-1 text-[10px] text-erro">
                                        {t('flush.domainsInvalid')}
                                      </p>
                                    )}
                                  </div>
                                )}
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  ))}

                  {statusEscopoVisivel && (
                    <div className="rounded-md border border-borda bg-fundo/40 px-3 py-2">
                      <p className="mb-1.5 text-[10px] font-medium text-suave">
                        {t('flush.statusScope')}
                      </p>
                      <div className="flex gap-1">
                        {(
                          [
                            ['global', 'flush.statusScope.global'],
                            ['session', 'flush.statusScope.session']
                          ] as Array<['global' | 'session', ChaveI18n]>
                        ).map(([valor, chave]) => (
                          <button
                            key={valor}
                            type="button"
                            aria-pressed={escopoStatus === valor}
                            disabled={ocupado}
                            onClick={() => setEscopoStatus(valor)}
                            className={`rounded border px-2 py-1 text-[10px] transition ${
                              escopoStatus === valor
                                ? 'border-marca/60 bg-marca/10 text-texto'
                                : 'border-borda text-suave hover:text-texto'
                            }`}
                          >
                            {t(chave)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-suave">
                      {t('flush.database')}
                    </span>
                    {bancos.length > 0 ? (
                      <div className="w-64 max-w-full">
                        <SeletorPesquisavel
                          valor={bancoTabelas}
                          opcoes={bancos}
                          aoMudar={(valor) => {
                            setBancoTabelas(valor)
                            setErroTabelas(null)
                          }}
                          disabled={ocupado || carregandoBancos}
                          containerClassName="w-full"
                          className="h-7 w-full rounded-md border border-borda bg-fundo px-2 text-[10px] text-texto outline-none transition focus:border-marca disabled:opacity-50"
                        />
                      </div>
                    ) : carregandoBancos ? (
                      <span className="inline-flex items-center gap-1.5 text-[10px] text-suave">
                        <Loader2 size={11} className="animate-spin" />
                        {t('flush.loading')}
                      </span>
                    ) : null}
                    {erroBancos && (
                      <span className="text-[10px] text-erro">{erroBancos}</span>
                    )}
                  </div>

                  {bancosVazios || (!bancoTabelas && !carregandoBancos) ? (
                    <div className="rounded-md border border-borda bg-fundo/40 px-4 py-6 text-center text-[11px] text-suave">
                      {t('flush.noDatabase')}
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        {(
                          Object.keys(
                            DEFINICOES_MODO_TABELAS
                          ) as ModoFlushTabelas[]
                        ).map((modo) => {
                          const definicao = DEFINICOES_MODO_TABELAS[modo]
                          const suportado =
                            infoServidor === null ||
                            modoTabelaSuportadoFlush(modo, infoServidor)
                          const ativo = modoTabelas === modo
                          const desabilitado = ocupado || !suportado
                          return (
                            <button
                              key={modo}
                              type="button"
                              data-flush-modo-tabela={modo}
                              role="radio"
                              aria-checked={ativo}
                              aria-label={t(definicao.rotulo)}
                              disabled={desabilitado}
                              onClick={() => setModoTabelas(modo)}
                              className={`flex w-full items-start gap-2.5 rounded-md border px-2.5 py-2 text-left transition disabled:cursor-default ${
                                ativo
                                  ? 'border-marca/60 bg-marca/5'
                                  : 'border-borda bg-fundo/30 hover:border-marca/40'
                              } ${!suportado ? 'opacity-60' : ''}`}
                            >
                              <span
                                className={`mt-0.5 grid size-3.5 shrink-0 place-items-center rounded-full border ${
                                  ativo ? 'border-marca' : 'border-borda'
                                }`}
                              >
                                {ativo && (
                                  <span className="size-1.5 rounded-full bg-marca" />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <span className="flex items-center gap-1 text-xs font-medium text-texto">
                                    {definicao.trava && (
                                      <Lock size={11} className="text-alerta" />
                                    )}
                                    {t(definicao.rotulo)}
                                  </span>
                                  {!suportado && (
                                    <span className="rounded border border-borda px-1 py-0.5 text-[9px] text-suave">
                                      {t('flush.compat.unsupported', {
                                        servidor: rotuloServidor
                                      })}
                                    </span>
                                  )}
                                </span>
                                <span className="mt-0.5 block text-[10.5px] leading-snug text-suave">
                                  {t(definicao.descricao)}
                                </span>
                              </span>
                            </button>
                          )
                        })}
                      </div>

                      {selecaoTabelasNecessaria && (
                        <div className="rounded-lg border border-borda bg-fundo/40 p-3">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <div className="relative min-w-[150px] max-w-[220px] flex-1">
                              <Search
                                size={12}
                                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-suave"
                              />
                              <input
                                data-flush-filtro-tabelas
                                value={filtroTabelas}
                                onChange={(evento) =>
                                  setFiltroTabelas(evento.target.value)
                                }
                                disabled={carregandoTabelas}
                                placeholder={t('flush.searchTables')}
                                className="h-7 w-full rounded-md border border-borda bg-painel pl-7 pr-7 text-[11px] text-texto outline-none transition focus:border-marca disabled:opacity-50"
                              />
                              {filtroTabelas && (
                                <button
                                  type="button"
                                  onClick={() => setFiltroTabelas('')}
                                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                                  title={t('flush.clearFilter')}
                                  aria-label={t('flush.clearFilter')}
                                >
                                  <X size={11} />
                                </button>
                              )}
                            </div>
                            <label className="flex items-center gap-1.5 text-[10px] text-suave">
                              <input
                                type="checkbox"
                                checked={todasVisiveisSelecionadas}
                                disabled={ocupado || tabelasVisiveis.length === 0}
                                ref={(elemento) => {
                                  if (elemento) {
                                    elemento.indeterminate =
                                      algumasVisiveisSelecionadas &&
                                      !todasVisiveisSelecionadas
                                  }
                                }}
                                onChange={alternarTodasVisiveis}
                                className="size-3.5 accent-[var(--marca)]"
                              />
                              {t('flush.selectAllTables')}
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setSelecionadasTabelas(new Set())
                              }
                              disabled={
                                ocupado || selecionadasTabelas.size === 0
                              }
                              className="text-[10px] text-suave underline-offset-2 transition hover:text-texto hover:underline disabled:opacity-40"
                            >
                              {t('flush.clearTableSelection')}
                            </button>
                            <span className="ml-auto font-mono text-[10px] text-suave">
                              {t('flush.tablesSelected', {
                                n: selecionadasTabelas.size,
                                total: tabelas.length
                              })}
                            </span>
                          </div>

                          {erroTabelas && (
                            <div className="mb-2 flex items-start gap-1.5 text-[10px] text-erro">
                              <AlertCircle size={11} className="mt-0.5 shrink-0" />
                              <span className="break-words">{erroTabelas}</span>
                            </div>
                          )}

                          {carregandoTabelas ? (
                            <div className="flex items-center justify-center gap-2 py-6 text-[11px] text-suave">
                              <Loader2
                                size={14}
                                className="animate-spin text-marca"
                              />
                              {t('flush.loadingTables')}
                            </div>
                          ) : tabelas.length === 0 ? (
                            <div className="py-6 text-center text-[11px] text-suave">
                              {t('flush.noTables')}
                            </div>
                          ) : tabelasVisiveis.length === 0 ? (
                            <div className="py-6 text-center text-[11px] text-suave">
                              {t('flush.noTablesMatch')}
                            </div>
                          ) : (
                            <div
                              data-flush-tabelas
                              className="max-h-56 overflow-auto rounded-md border border-borda bg-painel"
                            >
                              {tabelasVisiveis.map((nome) => {
                                const marcada =
                                  selecionadasTabelas.has(nome)
                                return (
                                  <label
                                    key={nome}
                                    data-flush-tabela={nome}
                                    className={`flex cursor-pointer items-center gap-2 border-b border-borda/40 px-2.5 py-1.5 text-[11px] last:border-b-0 ${
                                      marcada
                                        ? 'bg-marca/5 text-texto'
                                        : 'text-suave hover:bg-painel2/50 hover:text-texto'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={marcada}
                                      disabled={ocupado}
                                      onChange={() =>
                                        setSelecionadasTabelas((atuais) => {
                                          const proxima = new Set(atuais)
                                          if (proxima.has(nome)) {
                                            proxima.delete(nome)
                                          } else {
                                            proxima.add(nome)
                                          }
                                          return proxima
                                        })
                                      }
                                      className="size-3.5 accent-[var(--marca)]"
                                    />
                                    <Table2 size={11} className="shrink-0 text-suave" />
                                    <span className="truncate font-mono text-[10.5px]">
                                      {nome}
                                    </span>
                                  </label>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <aside className="flex w-[320px] shrink-0 flex-col bg-fundo/30">
            <div className="min-h-0 flex-1 space-y-4 overflow-auto px-4 py-4">
              <section>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h3 className="text-[10px] font-semibold uppercase tracking-wide text-suave">
                    {t('flush.preview')}
                  </h3>
                  <button
                    type="button"
                    data-flush-copiar
                    disabled={!montagem.sql}
                    onClick={() => void copiarSql()}
                    className="flex items-center gap-1 rounded border border-borda px-1.5 py-0.5 text-[10px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
                  >
                    <Copy size={10} />
                    {copiado ? t('flush.copied') : t('flush.copySql')}
                  </button>
                </div>
                <pre
                  data-flush-preview
                  className="min-h-[52px] whitespace-pre-wrap break-words rounded-md border border-borda bg-painel px-2.5 py-2 font-mono text-[11px] leading-snug text-texto"
                >
                  {montagem.sql || t('flush.previewEmpty')}
                </pre>
                {montagem.erro && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-[10px] leading-snug text-alerta">
                    <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                    <span>{montagem.erro}</span>
                  </p>
                )}
              </section>

              <section>
                <label className="flex items-start gap-2 rounded-md border border-borda bg-painel px-2.5 py-2 text-[11px] text-texto">
                  <input
                    type="checkbox"
                    data-flush-local
                    checked={local}
                    disabled={ocupado}
                    onChange={(evento) => setLocal(evento.target.checked)}
                    className="mt-0.5 size-3.5 accent-[var(--marca)]"
                  />
                  <span>
                    <span className="block">{t('flush.local')}</span>
                    <span className="mt-0.5 block text-[10px] leading-snug text-suave">
                      {t('flush.localHint')}
                    </span>
                  </span>
                </label>
              </section>

              <section>
                <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-suave">
                  {t('flush.effects')}
                </h3>
                {avisosEfeito.length === 0 ? (
                  <p className="text-[10px] text-suave">
                    {t('flush.previewEmpty')}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {avisosEfeito.map((chave) => (
                      <li
                        key={chave}
                        className={`flex items-start gap-1.5 text-[10px] leading-snug ${
                          chave === 'flush.effect.lock' ||
                          chave === 'flush.effect.production'
                            ? 'text-alerta'
                            : 'text-suave'
                        }`}
                      >
                        <span className="mt-1 size-1 shrink-0 rounded-full bg-current" />
                        <span>{t(chave)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {resultado && (
                <section
                  data-flush-resultado
                  className="rounded-md border border-ok/40 bg-ok/5 px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-start gap-2 text-ok">
                    <CircleCheck size={13} className="mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium">
                        {t('flush.result.success', {
                          tempo: formatarTempo(resultado.duracaoMs)
                        })}
                      </p>
                      <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[10px] text-texto">
                        {resultado.sql}
                      </pre>
                    </div>
                  </div>
                  {resultado.mensagens.length > 0 && (
                    <div className="mt-2 border-t border-ok/30 pt-1.5">
                      <p className="mb-1 text-[10px] font-medium text-suave">
                        {t('flush.result.warnings')}
                      </p>
                      <ul className="space-y-0.5 text-[10px] leading-snug text-alerta">
                        {resultado.mensagens.map((mensagem, indice) => (
                          <li key={indice} className="break-words">
                            {mensagem}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}
            </div>

            <div className="shrink-0 space-y-2 border-t border-borda p-4">
              {executando ? (
                <button
                  type="button"
                  data-flush-cancelar
                  disabled={cancelando}
                  onClick={() => void cancelarExecucao()}
                  className={BOTAO_PRINCIPAL}
                >
                  {cancelando ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <X size={12} />
                  )}
                  {cancelando ? t('flush.canceling') : t('flush.cancel')}
                </button>
              ) : (
                <button
                  type="button"
                  data-flush-executar
                  disabled={ocupado || !montagem.sql}
                  onClick={() => {
                    setConfirmadoProducao(false)
                    setConfirmando(true)
                  }}
                  className={BOTAO_PRINCIPAL}
                >
                  <Eraser size={13} />
                  {t('flush.run')}
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>

      {confirmando && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          data-flush-confirmacao
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget && !executando) {
              setConfirmando(false)
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={t('flush.confirm.title')}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
          >
            <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
              <AlertTriangle size={16} className="shrink-0 text-alerta" />
              <h3 className="text-sm font-semibold">
                {t('flush.confirm.title')}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmando(false)}
                disabled={executando}
                className="ml-auto grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
                aria-label={t('flush.close')}
                title={t('flush.close')}
              >
                <X size={15} />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[12px] leading-relaxed text-suave">
              {producao && (
                <div className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-erro">
                  {t('flush.confirm.production')}
                </div>
              )}
              <p>
                {t('flush.confirm.info', {
                  conexao: nomeConexao ?? conexaoId
                })}
              </p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-borda bg-fundo px-2.5 py-2 font-mono text-[11px] leading-snug text-texto">
                {montagem.sql}
              </pre>
              {avisosEfeito.length > 0 && (
                <ul className="space-y-1">
                  {avisosEfeito.map((chave) => (
                    <li
                      key={chave}
                      className={`flex items-start gap-1.5 text-[11px] leading-snug ${
                        chave === 'flush.effect.lock' ||
                        chave === 'flush.effect.production'
                          ? 'text-alerta'
                          : 'text-suave'
                      }`}
                    >
                      <span className="mt-1 size-1 shrink-0 rounded-full bg-current" />
                      <span>{t(chave)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {producao && (
                <label className="flex items-start gap-2 rounded-md border border-borda bg-fundo px-3 py-2 text-[11px] text-texto">
                  <input
                    type="checkbox"
                    data-flush-producao-ack
                    checked={confirmadoProducao}
                    onChange={(evento) =>
                      setConfirmadoProducao(evento.target.checked)
                    }
                    className="mt-0.5 size-3.5 accent-[var(--marca)]"
                  />
                  {t('flush.confirm.productionAck')}
                </label>
              )}
            </div>
            <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-borda px-5 py-3">
              <button
                type="button"
                onClick={() => setConfirmando(false)}
                disabled={executando}
                className={BOTAO}
              >
                {t('flush.confirm.cancel')}
              </button>
              <button
                type="button"
                data-flush-confirmar
                onClick={() => void executarConfirmado()}
                disabled={
                  executando ||
                  !montagem.sql ||
                  (producao === true && !confirmadoProducao)
                }
                className="flex items-center gap-1.5 rounded-md border border-marca bg-marca px-3 py-1.5 text-[11px] font-medium text-[var(--texto-marca)] transition hover:brightness-110 disabled:cursor-default disabled:opacity-40"
              >
                {t('flush.confirm.run')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
