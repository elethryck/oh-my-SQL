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
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  Stethoscope,
  X
} from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'
import {
  avaliarTabela,
  ehEngineTransacional,
  formatarBytesDiagnostico,
  ordenarTabelasDiagnostico,
  podeTentarReparo,
  sqlManutencaoTabela,
  type AvaliacaoTabelaDiagnostico,
  type ColunaOrdenacaoDiagnostico,
  type OrdenacaoDiagnostico
} from '@shared/diagnostico-banco'
import { schemaDoSistema } from '@shared/exclusao-arvore'
import type {
  AcaoManutencaoTabela,
  CodigoAchadoDiagnostico,
  MensagemManutencaoTabela,
  OpcaoReparo,
  PedidoManutencaoTabelas,
  ProfundidadeCheck,
  ProgressoDiagnostico,
  SeveridadeDiagnostico,
  TabelaDiagnostico
} from '@shared/tipos'
import { desembrulhar, formatarNumero, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'

interface Props {
  conexaoId: string
  banco: string
  nomeConexao?: string
  /** Abre já filtrado nesta tabela e dispara o CHECK nela. */
  tabelaInicial?: string
  producao?: boolean
  aoFechar: () => void
}

type FiltroEstado = 'all' | 'pendente' | SeveridadeDiagnostico
type Confirmacao = {
  acao: 'reparar' | 'otimizar' | 'analisar'
  tabelas: string[]
}

const CHAVE_ESTADO: Record<FiltroEstado, ChaveI18n> = {
  all: 'diag.filter.all',
  pendente: 'diag.status.pendente',
  ok: 'diag.status.ok',
  aviso: 'diag.status.aviso',
  erro: 'diag.status.erro'
}

const CHAVE_PROFUNDIDADE: Record<ProfundidadeCheck, ChaveI18n> = {
  rapido: 'diag.depth.rapido',
  padrao: 'diag.depth.padrao',
  completo: 'diag.depth.completo'
}

const CHAVE_ACHADO: Record<CodigoAchadoDiagnostico, ChaveI18n> = {
  crashed: 'diag.finding.crashed',
  corrupt: 'diag.finding.corrupt',
  check_erro: 'diag.finding.check_erro',
  check_aviso: 'diag.finding.check_aviso',
  acao_erro: 'diag.finding.acao_erro',
  sem_pk: 'diag.finding.sem_pk',
  engine_nao_transacional: 'diag.finding.engine_nao_transacional',
  fragmentacao: 'diag.finding.fragmentacao'
}

const CHAVE_GERUNDIO: Record<AcaoManutencaoTabela, ChaveI18n> = {
  verificar: 'diag.gerund.verificar',
  reparar: 'diag.gerund.reparar',
  otimizar: 'diag.gerund.otimizar',
  analisar: 'diag.gerund.analisar'
}

const CHAVE_OPCAO_REPARO: Record<OpcaoReparo, ChaveI18n> = {
  rapido: 'diag.repair.rapido',
  completo: 'diag.repair.completo',
  use_frm: 'diag.repair.use_frm'
}

const OPCOES_REPARO: OpcaoReparo[] = ['rapido', 'completo', 'use_frm']

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function ordenarTabelas(lista: TabelaDiagnostico[]): TabelaDiagnostico[] {
  return [...lista].sort((a, b) =>
    a.nome.localeCompare(b.nome, undefined, { numeric: true })
  )
}

function classeBadge(estado: FiltroEstado): string {
  if (estado === 'erro') return 'border-erro/40 bg-erro/10 text-erro'
  if (estado === 'aviso') return 'border-alerta/40 bg-alerta/10 text-alerta'
  if (estado === 'ok') return 'border-ok/40 bg-ok/10 text-ok'
  return 'border-borda bg-painel2/60 text-suave'
}

function pontoBadge(estado: FiltroEstado): string {
  if (estado === 'erro') return 'bg-erro'
  if (estado === 'aviso') return 'bg-alerta'
  if (estado === 'ok') return 'bg-ok'
  return 'bg-suave'
}

const BOTAO =
  'flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:cursor-default disabled:opacity-40 disabled:hover:border-borda disabled:hover:text-suave'
const BOTAO_PRINCIPAL =
  'flex items-center gap-1.5 rounded-md border border-marca bg-marca px-3 py-1.5 text-[11px] font-medium text-[var(--texto-marca)] transition hover:brightness-110 disabled:cursor-default disabled:opacity-40'

export default function DialogoDiagnosticoBanco({
  conexaoId,
  banco,
  nomeConexao,
  tabelaInicial,
  producao,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const sistema = schemaDoSistema(banco)

  const [tabelas, setTabelas] = useState<TabelaDiagnostico[]>([])
  const [versao, setVersao] = useState('')
  const [avisos, setAvisos] = useState<string[]>([])
  const [mensagens, setMensagens] = useState<MensagemManutencaoTabela[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [avisoOperacao, setAvisoOperacao] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [executando, setExecutando] = useState<{
    acao: AcaoManutencaoTabela
    total: number
  } | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [progresso, setProgresso] = useState<ProgressoDiagnostico | null>(null)
  const [selecionadas, setSelecionadas] = useState<Set<string>>(
    () => new Set(tabelaInicial ? [tabelaInicial] : [])
  )
  const [filtro, setFiltro] = useState(tabelaInicial ?? '')
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('all')
  const [ordenacao, setOrdenacao] = useState<OrdenacaoDiagnostico | null>(null)
  const [profundidade, setProfundidade] =
    useState<ProfundidadeCheck>('rapido')
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null)
  const [opcaoReparo, setOpcaoReparo] = useState<OpcaoReparo>('completo')
  const [confirmadoProducao, setConfirmadoProducao] = useState(false)
  const [copiado, setCopiado] = useState(false)

  const inicioRef = useRef(false)
  const autoVerificadoRef = useRef(false)

  useEffect(
    () =>
      window.ohMySql.diagnostico.aoProgresso((evento) =>
        setProgresso(evento)
      ),
    []
  )

  const carregar = useCallback(async (): Promise<void> => {
    setCarregando(true)
    setCancelando(false)
    setErro(null)
    setAvisos([])
    setMensagens([])
    setAvisoOperacao(null)
    try {
      const resultado = await desembrulhar(
        window.ohMySql.diagnostico.banco({ conexaoId, banco })
      )
      if (resultado.cancelado) {
        setAvisoOperacao(t('diag.progress.cancelado'))
        return
      }
      setTabelas(resultado.tabelas)
      setVersao(resultado.versaoServidor)
      setAvisos(resultado.avisos)
      setSelecionadas((atuais) => {
        if (atuais.size === 0) return atuais
        const existentes = new Set(resultado.tabelas.map((tabela) => tabela.nome))
        return new Set([...atuais].filter((nome) => existentes.has(nome)))
      })
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setCarregando(false)
      setCancelando(false)
    }
  }, [conexaoId, banco, t])

  useEffect(() => {
    if (inicioRef.current) return
    inicioRef.current = true
    void carregar()
  }, [carregar])

  const avaliacoes = useMemo(() => {
    const mapa = new Map<string, AvaliacaoTabelaDiagnostico>()
    for (const tabela of tabelas) mapa.set(tabela.nome, avaliarTabela(tabela))
    return mapa
  }, [tabelas])

  const contagens = useMemo(() => {
    const total = tabelas.length
    let erro = 0
    let aviso = 0
    let ok = 0
    let pendente = 0
    for (const tabela of tabelas) {
      const estado = avaliacoes.get(tabela.nome)?.estado ?? 'pendente'
      if (estado === 'erro') erro += 1
      else if (estado === 'aviso') aviso += 1
      else if (estado === 'ok') ok += 1
      else pendente += 1
    }
    return { total, erro, aviso, ok, pendente }
  }, [tabelas, avaliacoes])

  const filtros = useMemo(
    () =>
      (
        [
          { valor: 'all', contagem: contagens.total },
          { valor: 'erro', contagem: contagens.erro },
          { valor: 'aviso', contagem: contagens.aviso },
          { valor: 'ok', contagem: contagens.ok },
          { valor: 'pendente', contagem: contagens.pendente }
        ] as Array<{ valor: FiltroEstado; contagem: number }>
      ).map((item) => ({
        ...item,
        rotulo:
          item.valor === 'all'
            ? t('diag.filter.all')
            : t(CHAVE_ESTADO[item.valor])
      })),
    [contagens, t]
  )

  const visiveis = useMemo(() => {
    const busca = normalizarBusca(filtro.trim())
    const filtradas = tabelas.filter((tabela) => {
      const estado = avaliacoes.get(tabela.nome)?.estado ?? 'pendente'
      if (filtroEstado === 'all') {
        // sem filtro de estado
      } else if (filtroEstado === 'erro' && estado !== 'erro') return false
      else if (filtroEstado === 'aviso' && estado !== 'aviso') return false
      else if (filtroEstado === 'ok' && estado !== 'ok') return false
      else if (filtroEstado === 'pendente' && estado !== 'pendente') return false
      if (
        busca &&
        !normalizarBusca(tabela.nome).includes(busca)
      ) {
        return false
      }
      return true
    })
    return ordenarTabelasDiagnostico(filtradas, ordenacao)
  }, [tabelas, avaliacoes, filtro, filtroEstado, ordenacao])

  const selecionadasInfo = useMemo(
    () => tabelas.filter((tabela) => selecionadas.has(tabela.nome)),
    [tabelas, selecionadas]
  )
  const alvosSelecionados = useMemo(
    () => selecionadasInfo.map((tabela) => tabela.nome),
    [selecionadasInfo]
  )
  const enginesSemReparo = useMemo(
    () => [
      ...new Set(
        selecionadasInfo
          .filter((tabela) => !podeTentarReparo(tabela.engine))
          .map((tabela) => tabela.engine ?? '—')
      )
    ],
    [selecionadasInfo]
  )

  const ocupado = carregando || executando !== null
  const todosVisiveisSelecionados =
    visiveis.length > 0 && visiveis.every((tabela) => selecionadas.has(tabela.nome))
  const algunsVisiveisSelecionados = visiveis.some((tabela) =>
    selecionadas.has(tabela.nome)
  )

  function fecharDialogo(): void {
    if (executando) return
    if (carregando) {
      void window.ohMySql.diagnostico.cancelar().catch(() => undefined)
    }
    aoFechar()
  }

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      if (confirmacao) {
        evento.preventDefault()
        if (!executando) setConfirmacao(null)
        return
      }
      if (!executando) {
        evento.preventDefault()
        fecharDialogo()
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmacao, executando, carregando, aoFechar])

  function ordenarPorColuna(coluna: ColunaOrdenacaoDiagnostico): void {
    setOrdenacao((atual) => {
      if (!atual || atual.coluna !== coluna) return { coluna, direcao: 'asc' }
      if (atual.direcao === 'asc') return { coluna, direcao: 'desc' }
      return null
    })
  }

  function cabecalhoOrdenavel(
    coluna: ColunaOrdenacaoDiagnostico,
    rotulo: string,
    classe: string,
    alinharDireita = false
  ): JSX.Element {
    const ativa = ordenacao?.coluna === coluna
    const titulo = t('diag.sortColumn', { coluna: rotulo })
    return (
      <th className={`${classe} p-0 font-medium ${ativa ? 'bg-marca/10' : ''}`}>
        <button
          type="button"
          data-diag-ordenar={coluna}
          onClick={() => ordenarPorColuna(coluna)}
          title={titulo}
          aria-label={titulo}
          className={`flex w-full items-center gap-1 px-2 py-2 transition hover:text-texto ${
            alinharDireita ? 'justify-end' : 'text-left'
          } ${ativa ? 'text-texto' : ''}`}
        >
          <span>{rotulo}</span>
          {ativa &&
            (ordenacao?.direcao === 'asc' ? (
              <ArrowUp size={10} className="shrink-0 text-marca" />
            ) : (
              <ArrowDown size={10} className="shrink-0 text-marca" />
            ))}
        </button>
      </th>
    )
  }

  function alternarTabela(nome: string): void {
    if (ocupado) return
    setSelecionadas((atuais) => {
      const proxima = new Set(atuais)
      if (proxima.has(nome)) proxima.delete(nome)
      else proxima.add(nome)
      return proxima
    })
  }

  function alternarVisiveis(): void {
    if (ocupado || visiveis.length === 0) return
    setSelecionadas((atuais) => {
      const proxima = new Set(atuais)
      if (todosVisiveisSelecionados) {
        for (const tabela of visiveis) proxima.delete(tabela.nome)
      } else {
        for (const tabela of visiveis) proxima.add(tabela.nome)
      }
      return proxima
    })
  }

  async function executarAcao(
    acao: AcaoManutencaoTabela,
    alvos: string[],
    opcoes: {
      confirmadoProducao?: boolean
      opcaoReparo?: OpcaoReparo
      profundidade?: ProfundidadeCheck
    } = {}
  ): Promise<void> {
    const nomes = [...new Set(alvos)]
    if (nomes.length === 0) return
    setExecutando({ acao, total: nomes.length })
    setCancelando(false)
    setErro(null)
    setMensagens([])
    setAvisoOperacao(null)
    setProgresso(null)

    const pedido: PedidoManutencaoTabelas = {
      conexaoId,
      banco,
      tabelas: nomes,
      acao,
      profundidade: opcoes.profundidade ?? profundidade,
      opcaoReparo: opcoes.opcaoReparo ?? opcaoReparo
    }
    if (opcoes.confirmadoProducao) pedido.confirmadoProducao = true

    try {
      const resultado = await desembrulhar(
        window.ohMySql.diagnostico.manutencao(pedido)
      )
      setMensagens(resultado.mensagens)
      setAvisos(resultado.avisos)
      if (resultado.cancelado) {
        setAvisoOperacao(t('diag.progress.cancelado'))
      }
      if (resultado.tabelas.length > 0) {
        setTabelas((atuais) => {
          const mapa = new Map(atuais.map((tabela) => [tabela.nome, tabela]))
          for (const nova of resultado.tabelas) {
            const anterior = mapa.get(nova.nome)
            if (!anterior) {
              mapa.set(nova.nome, nova)
              continue
            }
            const verificacao =
              resultado.acao === 'verificar' || resultado.acao === 'reparar'
                ? nova.verificacao
                : anterior.verificacao
            mapa.set(nova.nome, { ...nova, verificacao })
          }
          return ordenarTabelas([...mapa.values()])
        })
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExecutando(null)
      setProgresso(null)
      setCancelando(false)
    }
  }

  useEffect(() => {
    if (!tabelaInicial || autoVerificadoRef.current || carregando) return
    if (!tabelas.some((tabela) => tabela.nome === tabelaInicial)) return
    autoVerificadoRef.current = true
    void executarAcao('verificar', [tabelaInicial])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabelaInicial, carregando, tabelas])

  async function cancelarOperacao(): Promise<void> {
    if ((!executando && !carregando) || cancelando) return
    setCancelando(true)
    try {
      await window.ohMySql.diagnostico.cancelar()
    } catch {
      setCancelando(false)
    }
  }

  function pedirAcao(acao: AcaoManutencaoTabela, alvos: string[]): void {
    const nomes = [...new Set(alvos)]
    if (nomes.length === 0) return
    if (acao === 'verificar') {
      void executarAcao('verificar', nomes)
      return
    }
    setConfirmadoProducao(false)
    setOpcaoReparo('completo')
    setConfirmacao({ acao, tabelas: nomes })
  }

  function executarConfirmada(): void {
    if (!confirmacao) return
    const { acao, tabelas: alvos } = confirmacao
    setConfirmacao(null)
    void executarAcao(acao, alvos, {
      confirmadoProducao: producao === true && confirmadoProducao,
      opcaoReparo,
      profundidade
    })
  }

  function rotuloProgresso(): string {
    if (progresso?.etapa === 'listando') return t('diag.loading')
    if (progresso?.etapa === 'finalizando') {
      return t('diag.progress.finalizando')
    }
    if (progresso?.etapa === 'cancelado') {
      return t('diag.progress.cancelado')
    }
    if (progresso?.etapa === 'executando' && progresso.acao) {
      return t('diag.progress.executando', {
        acao: t(CHAVE_GERUNDIO[progresso.acao]),
        tabela: progresso.tabela ?? '',
        indice: progresso.indice ?? 0,
        total: progresso.total ?? executando?.total ?? 0
      })
    }
    if (executando) return t(CHAVE_GERUNDIO[executando.acao])
    return t('diag.loading')
  }

  async function copiarRelatorio(): Promise<void> {
    const linhas: string[] = []
    linhas.push(t('diag.report.title'))
    linhas.push(`${t('diag.report.database')}: ${banco}`)
    if (nomeConexao || versao) {
      linhas.push(
        `${t('diag.report.server')}: ${[nomeConexao, versao]
          .filter(Boolean)
          .join(' — ')}`
      )
    }
    linhas.push(
      `${t('diag.report.generatedAt')}: ${new Date().toLocaleString()}`
    )
    linhas.push('')
    linhas.push(
      `${t('diag.report.summary')}: ${t('diag.report.summaryLine', {
        erros: contagens.erro,
        avisos: contagens.aviso,
        ok: contagens.ok,
        pendentes: contagens.pendente
      })}`
    )
    if (avisos.length > 0) {
      linhas.push('')
      linhas.push(`${t('diag.report.notes')}:`)
      for (const aviso of avisos) linhas.push(`- ${aviso}`)
    }
    linhas.push('')
    linhas.push(`${t('diag.report.tables')}:`)
    for (const tabela of tabelas) {
      const avaliacao = avaliacoes.get(tabela.nome)
      const estado = avaliacao?.estado ?? 'pendente'
      const tamanho = formatarBytesDiagnostico(
        tabela.dataBytes + tabela.indexBytes
      )
      linhas.push(
        `- ${tabela.nome} | ${t('diag.col.engine')}: ${tabela.engine ?? '—'} | ${t('diag.col.rows')}: ${tabela.linhas ?? '—'} | ${t('diag.col.size')}: ${tamanho} | ${t('diag.col.status')}: ${t(CHAVE_ESTADO[estado])}`
      )
      if (tabela.verificacao) {
        linhas.push(
          `  ${t('diag.report.checkedWith', {
            profundidade: t(CHAVE_PROFUNDIDADE[tabela.verificacao.profundidade])
          })}`
        )
      }
      for (const achado of avaliacao?.achados ?? []) {
        linhas.push(
          `  - ${t(CHAVE_ACHADO[achado.codigo])}${
            achado.detalhe ? `: ${achado.detalhe}` : ''
          }`
        )
      }
      if (
        tabela.engine &&
        avaliacao &&
        !avaliacao.podeReparar &&
        avaliacao.achados.some((achado) => achado.severidade === 'erro')
      ) {
        linhas.push(`  ! ${t('diag.repairUnsupported')}`)
      }
      if (tabela.verificacao?.achados.length === 0) {
        linhas.push(`  - CHECK: ${t('diag.status.ok')}`)
      }
    }
    if (mensagens.length > 0) {
      linhas.push('')
      linhas.push(`${t('diag.report.messages')}:`)
      for (const mensagem of mensagens) {
        linhas.push(`- [${mensagem.tabela}] ${mensagem.texto}`)
      }
    }

    try {
      await window.ohMySql.areaTransferencia.escreverTexto(linhas.join('\n'))
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 1800)
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  const previaSql = useMemo(() => {
    if (!confirmacao) return { sql: [] as string[], restantes: 0 }
    const limite = 6
    const sql = confirmacao.tabelas
      .slice(0, limite)
      .map((tabela) =>
        sqlManutencaoTabela(banco, tabela, confirmacao.acao, {
          profundidade,
          opcaoReparo
        })
      )
    return {
      sql,
      restantes: Math.max(0, confirmacao.tabelas.length - limite)
    }
  }, [confirmacao, banco, profundidade, opcaoReparo])

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 p-4"
      data-diagnostico-banco
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !executando) {
          fecharDialogo()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('diag.title')}
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
          <Stethoscope size={17} className="shrink-0 text-marca" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold">{t('diag.title')}</h2>
              {producao && (
                <span className="shrink-0 rounded border border-erro/40 bg-erro/10 px-1.5 py-0.5 text-[9px] font-semibold text-erro">
                  {t('conn.productionBadge')}
                </span>
              )}
            </div>
            <p className="truncate text-[10px] text-suave">
              {banco}
              {nomeConexao ? ` · ${nomeConexao}` : ''}
              {versao ? ` · ${versao}` : ''}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-diag-copiar
              onClick={() => void copiarRelatorio()}
              disabled={carregando || tabelas.length === 0}
              className="flex items-center gap-1.5 rounded-md border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
              title={t('diag.copyReport')}
            >
              <Copy size={12} />
              {copiado ? t('diag.copied') : t('diag.copyReport')}
            </button>
            <button
              type="button"
              data-diag-recarregar
              onClick={() => {
                autoVerificadoRef.current = true
                setSelecionadas(new Set())
                void carregar()
              }}
              disabled={ocupado}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('diag.refresh')}
              aria-label={t('diag.refresh')}
            >
              <RefreshCw size={14} />
            </button>
            <button
              type="button"
              data-diag-fechar
              onClick={fecharDialogo}
              disabled={executando !== null}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('diag.close')}
              aria-label={t('diag.close')}
            >
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-borda px-5 py-2.5">
          <div className="relative min-w-[160px] max-w-[240px] flex-1">
            <Search
              size={12}
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-suave"
            />
            <input
              data-diag-filtro
              value={filtro}
              onChange={(evento) => setFiltro(evento.target.value)}
              disabled={carregando}
              placeholder={t('diag.searchPlaceholder')}
              className="h-8 w-full rounded-md border border-borda bg-fundo pl-7 pr-7 text-xs text-texto outline-none transition focus:border-marca disabled:opacity-50"
            />
            {filtro && (
              <button
                type="button"
                onClick={() => setFiltro('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('diag.clearFilter')}
                aria-label={t('diag.clearFilter')}
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {filtros.map((item) => {
              const ativo = filtroEstado === item.valor
              return (
                <button
                  key={item.valor}
                  type="button"
                  data-diag-filtro-estado={item.valor}
                  aria-pressed={ativo}
                  onClick={() => setFiltroEstado(item.valor)}
                  className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] transition ${
                    ativo
                      ? 'border-marca/60 bg-marca/10 text-texto'
                      : 'border-borda text-suave hover:border-marca/40 hover:text-texto'
                  }`}
                >
                  {item.valor !== 'all' && (
                    <span
                      className={`size-1.5 rounded-full ${pontoBadge(item.valor)}`}
                    />
                  )}
                  <span>{item.rotulo}</span>
                  <span className="font-mono text-[10px] opacity-70">
                    {item.contagem}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-[10px] text-suave">{t('diag.checkDepth')}</span>
            <div className="w-[150px]">
              <SeletorPesquisavel
                valor={profundidade}
                opcoes={(
                  ['rapido', 'padrao', 'completo'] as ProfundidadeCheck[]
                ).map((valor) => ({
                  valor,
                  rotulo: t(CHAVE_PROFUNDIDADE[valor])
                }))}
                aoMudar={(valor) =>
                  setProfundidade(valor as ProfundidadeCheck)
                }
                disabled={ocupado}
                menuMinWidth={190}
                containerClassName="w-full"
                className="h-7 w-full rounded-md border border-borda bg-fundo px-2 text-[10px] text-texto outline-none transition focus:border-marca"
              />
            </div>
            <button
              type="button"
              data-diag-verificar-todas
              disabled={ocupado || tabelas.length === 0}
              onClick={() =>
                pedirAcao(
                  'verificar',
                  tabelas.map((tabela) => tabela.nome)
                )
              }
              className={BOTAO}
            >
              <Check size={12} /> {t('diag.verifyAll')}
            </button>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-borda bg-fundo/30 px-5 py-2">
          <span className="text-[11px] text-suave">
            {t('diag.selectedCount', { n: alvosSelecionados.length })}
          </span>
          <button
            type="button"
            data-diag-acao="verificar"
            disabled={ocupado || alvosSelecionados.length === 0}
            onClick={() => pedirAcao('verificar', alvosSelecionados)}
            className={BOTAO}
          >
            {t('diag.verify')}
          </button>
          <button
            type="button"
            data-diag-acao="analisar"
            disabled={
              ocupado || alvosSelecionados.length === 0 || sistema
            }
            onClick={() => pedirAcao('analisar', alvosSelecionados)}
            title={sistema ? t('diag.systemProtected') : undefined}
            className={BOTAO}
          >
            {t('diag.analyze')}
          </button>
          <button
            type="button"
            data-diag-acao="otimizar"
            disabled={
              ocupado || alvosSelecionados.length === 0 || sistema
            }
            onClick={() => pedirAcao('otimizar', alvosSelecionados)}
            title={sistema ? t('diag.systemProtected') : undefined}
            className={BOTAO}
          >
            {t('diag.optimize')}
          </button>
          <button
            type="button"
            data-diag-acao="reparar"
            disabled={
              ocupado ||
              alvosSelecionados.length === 0 ||
              sistema ||
              enginesSemReparo.length > 0
            }
            onClick={() => pedirAcao('reparar', alvosSelecionados)}
            title={
              sistema
                ? t('diag.systemProtected')
                : enginesSemReparo.length > 0 &&
                    alvosSelecionados.length > 0
                  ? t('diag.repairNotAvailableSelection', {
                      engines: enginesSemReparo.join(', ')
                    })
                  : undefined
            }
            className={BOTAO}
          >
            {t('diag.repair')}
          </button>

          {(sistema || enginesSemReparo.length > 0) && (
            <span className="max-w-full text-[10px] leading-snug text-alerta">
              {sistema
                ? t('diag.systemProtected')
                : t('diag.repairNotAvailableSelection', {
                    engines: enginesSemReparo.join(', ')
                  })}
            </span>
          )}
        </div>

        {avisos.length > 0 && (
          <div className="shrink-0 border-b border-borda bg-alerta/5 px-5 py-1.5 text-[10px] leading-snug text-alerta">
            <ul className="space-y-0.5">
              {avisos.map((aviso, indice) => (
                <li key={indice}>{aviso}</li>
              ))}
            </ul>
          </div>
        )}

        {erro && (
          <div className="flex shrink-0 items-start gap-2 border-b border-erro/40 bg-erro/10 px-5 py-2 text-[11px] text-erro">
            <AlertCircle size={13} className="mt-0.5 shrink-0" />
            <span className="break-words">{erro}</span>
          </div>
        )}

        {executando && (
          <div
            data-diag-progresso
            className="flex shrink-0 items-center gap-2 border-b border-borda bg-painel2/60 px-5 py-2 text-[11px] text-suave"
          >
            <Loader2 size={13} className="shrink-0 animate-spin text-marca" />
            <span className="min-w-0 flex-1 truncate">{rotuloProgresso()}</span>
            <button
              type="button"
              data-diag-cancelar
              disabled={cancelando}
              onClick={() => void cancelarOperacao()}
              className={BOTAO}
            >
              {cancelando ? t('diag.progress.cancelando') : t('diag.cancel')}
            </button>
          </div>
        )}

        {avisoOperacao && (
          <div className="shrink-0 border-b border-borda bg-fundo/50 px-5 py-1.5 text-[11px] text-suave">
            {avisoOperacao}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {carregando ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-[11px] text-suave">
              <Loader2 size={18} className="animate-spin text-marca" />
              {t('diag.loading')}
              <button
                type="button"
                data-diag-cancelar
                disabled={cancelando}
                onClick={() => void cancelarOperacao()}
                className={BOTAO}
              >
                {cancelando ? t('diag.progress.cancelando') : t('diag.cancel')}
              </button>
            </div>
          ) : tabelas.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-[11px] text-suave">
              {t('diag.noTables')}
            </div>
          ) : visiveis.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-[11px] text-suave">
              {t('diag.noMatch')}
            </div>
          ) : (
            <table className="w-full table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-painel2 text-[10px] uppercase tracking-wide text-suave">
                <tr className="border-b border-borda">
                  <th className="w-8 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={todosVisiveisSelecionados}
                      disabled={ocupado || visiveis.length === 0}
                      ref={(elemento) => {
                        if (elemento) {
                          elemento.indeterminate =
                            algunsVisiveisSelecionados &&
                            !todosVisiveisSelecionados
                        }
                      }}
                      onChange={alternarVisiveis}
                      className="size-3.5 accent-[var(--marca)]"
                      title={t('diag.selectAll')}
                      aria-label={t('diag.selectAll')}
                    />
                  </th>
                  {cabecalhoOrdenavel('tabela', t('diag.col.table'), 'w-[22%]')}
                  {cabecalhoOrdenavel('engine', t('diag.col.engine'), 'w-[10%]')}
                  {cabecalhoOrdenavel(
                    'linhas',
                    t('diag.col.rows'),
                    'w-[9%] text-right',
                    true
                  )}
                  {cabecalhoOrdenavel(
                    'tamanho',
                    t('diag.col.size'),
                    'w-[10%] text-right',
                    true
                  )}
                  {cabecalhoOrdenavel('estado', t('diag.col.status'), 'w-[11%]')}
                  {cabecalhoOrdenavel('achados', t('diag.col.findings'), '')}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((tabela) => {
                  const avaliacao = avaliacoes.get(tabela.nome)
                  const estado = avaliacao?.estado ?? 'pendente'
                  const achados = avaliacao?.achados ?? []
                  const selecionada = selecionadas.has(tabela.nome)
                  const transacional = ehEngineTransacional(tabela.engine)
                  const linhas =
                    tabela.linhas === null
                      ? '—'
                      : `${transacional ? '≈ ' : ''}${formatarNumero(tabela.linhas)}`
                  const tamanho = formatarBytesDiagnostico(
                    tabela.dataBytes + tabela.indexBytes
                  )
                  const temErroIntegridade = achados.some(
                    (achado) => achado.severidade === 'erro'
                  )
                  return (
                    <tr
                      key={tabela.nome}
                      data-diag-tabela={tabela.nome}
                      data-diag-estado={estado}
                      className={`border-b border-borda/50 align-top transition hover:bg-painel2/30 ${
                        selecionada ? 'bg-marca/5' : ''
                      }`}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selecionada}
                          disabled={ocupado}
                          onChange={() => alternarTabela(tabela.nome)}
                          className="size-3.5 accent-[var(--marca)]"
                          aria-label={`${t('diag.col.table')}: ${tabela.nome}`}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div
                          className="truncate font-medium text-texto"
                          title={tabela.nome}
                        >
                          {tabela.nome}
                        </div>
                        {tabela.verificacao && (
                          <div
                            className="truncate text-[10px] text-suave"
                            title={t('diag.report.checkedWith', {
                              profundidade:
                                t(
                                  CHAVE_PROFUNDIDADE[
                                    tabela.verificacao.profundidade
                                  ]
                                )
                            })}
                          >
                            {t('diag.report.checkedWith', {
                              profundidade:
                                t(
                                  CHAVE_PROFUNDIDADE[
                                    tabela.verificacao.profundidade
                                  ]
                                )
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-suave">
                        <span className="block truncate" title={tabela.engine ?? '—'}>
                          {tabela.engine ?? '—'}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-[10px] text-suave">
                        {linhas}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-[10px] text-suave">
                        {tamanho}
                      </td>
                      <td className="px-2 py-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${classeBadge(
                            estado
                          )}`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${pontoBadge(estado)}`}
                          />
                          {t(CHAVE_ESTADO[estado])}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        {achados.length === 0 ? (
                          <span className="text-suave/60">
                            {tabela.verificacao
                              ? '—'
                              : t('diag.status.pendente')}
                          </span>
                        ) : (
                          <ul className="space-y-1">
                            {achados.map((achado, indice) => (
                              <li
                                key={`${achado.codigo}-${indice}`}
                                className={`line-clamp-2 break-words text-[10px] leading-snug ${
                                  achado.severidade === 'erro'
                                    ? 'text-erro'
                                    : 'text-alerta'
                                }`}
                                title={`${t(CHAVE_ACHADO[achado.codigo])}${
                                  achado.detalhe
                                    ? ` — ${t('diag.finding.detail', {
                                        texto: achado.detalhe
                                      })}`
                                    : ''
                                }`}
                              >
                                <span className="font-medium">
                                  {t(CHAVE_ACHADO[achado.codigo])}
                                </span>
                                {achado.detalhe && (
                                  <span className="text-suave">
                                    {' '}
                                    — {achado.detalhe}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {tabela.engine &&
                          temErroIntegridade && (
                            <p className="mt-1 text-[10px] leading-snug text-suave">
                              {avaliacao?.podeReparar
                                ? t('diag.repairHint')
                                : t('diag.repairUnsupported')}
                            </p>
                          )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {mensagens.length > 0 && (
          <section
            data-diag-mensagens
            className="max-h-36 shrink-0 overflow-auto border-t border-borda bg-fundo/50 px-5 py-2"
          >
            <h3 className="mb-1 text-[10px] font-medium uppercase tracking-wide text-suave">
              {t('diag.msg.title')}
            </h3>
            <ul className="space-y-0.5 text-[11px] leading-snug">
              {mensagens.map((mensagem, indice) => (
                <li
                  key={`${mensagem.tabela}-${indice}`}
                  className={
                    mensagem.severidade === 'erro'
                      ? 'text-erro'
                      : mensagem.severidade === 'aviso'
                        ? 'text-alerta'
                        : 'text-suave'
                  }
                >
                  <span className="font-mono text-[10px]">
                    {mensagem.tabela}
                  </span>{' '}
                  · {mensagem.texto}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {confirmacao && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          data-diag-confirmacao
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget && !executando) {
              setConfirmacao(null)
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={t('diag.confirm.title')}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
          >
            <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
              <AlertTriangle size={16} className="shrink-0 text-alerta" />
              <h3 className="text-sm font-semibold">{t('diag.confirm.title')}</h3>
              <button
                type="button"
                onClick={() => setConfirmacao(null)}
                disabled={executando !== null}
                className="ml-auto grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
                aria-label={t('diag.close')}
                title={t('diag.close')}
              >
                <X size={15} />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[12px] leading-relaxed text-suave">
              {producao && (
                <div className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-erro">
                  {t('diag.confirm.production')}
                </div>
              )}
              <p>
                {t('diag.confirm.info', {
                  n: confirmacao.tabelas.length,
                  banco
                })}
              </p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-borda bg-fundo px-2.5 py-2 font-mono text-[11px] leading-snug text-texto">
                {previaSql.sql.join('\n')}
                {previaSql.restantes > 0
                  ? `\n${t('diag.confirm.more', {
                      n: previaSql.restantes
                    })}`
                  : ''}
              </pre>
              {confirmacao.acao === 'reparar' && (
                <>
                  <div className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-[11px] text-alerta">
                    {t('diag.confirm.repairWarning')}
                  </div>
                  <div>
                    <p className="mb-1.5 text-[11px] font-medium text-texto">
                      {t('diag.confirm.repairMode')}
                    </p>
                    <div className="space-y-1">
                      {OPCOES_REPARO.map((opcao) => {
                        const ativa = opcaoReparo === opcao
                        return (
                          <button
                            key={opcao}
                            type="button"
                            data-diag-reparo-opcao={opcao}
                            aria-pressed={ativa}
                            onClick={() => setOpcaoReparo(opcao)}
                            className={`flex w-full items-start gap-2 rounded-md border px-2.5 py-1.5 text-left text-[11px] leading-snug transition ${
                              ativa
                                ? 'border-marca/60 bg-marca/10 text-texto'
                                : 'border-borda text-suave hover:border-marca/40 hover:text-texto'
                            }`}
                          >
                            <span
                              className={`mt-0.5 grid size-3.5 shrink-0 place-items-center rounded border ${
                                ativa
                                  ? 'border-marca bg-marca text-[var(--texto-marca)]'
                                  : 'border-borda'
                              }`}
                            >
                              {ativa && <Check size={10} />}
                            </span>
                            <span>{t(CHAVE_OPCAO_REPARO[opcao])}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}
              {confirmacao.acao === 'otimizar' && (
                <div className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-[11px] text-alerta">
                  {t('diag.confirm.optimizeWarning')}
                </div>
              )}
              {confirmacao.acao === 'analisar' && (
                <div className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-[11px] text-alerta">
                  {t('diag.confirm.analyzeWarning')}
                </div>
              )}
              {producao && (
                <label className="flex items-start gap-2 rounded-md border border-borda bg-fundo px-3 py-2 text-[11px] text-texto">
                  <input
                    type="checkbox"
                    data-diag-producao-ack
                    checked={confirmadoProducao}
                    onChange={(evento) =>
                      setConfirmadoProducao(evento.target.checked)
                    }
                    className="mt-0.5 size-3.5 accent-[var(--marca)]"
                  />
                  {t('diag.confirm.productionAck')}
                </label>
              )}
            </div>
            <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-borda px-5 py-3">
              <button
                type="button"
                onClick={() => setConfirmacao(null)}
                disabled={executando !== null}
                className={BOTAO}
              >
                {t('diag.confirm.cancel')}
              </button>
              <button
                type="button"
                data-diag-confirmar
                onClick={executarConfirmada}
                disabled={
                  executando !== null ||
                  (producao === true && !confirmadoProducao)
                }
                className={BOTAO_PRINCIPAL}
              >
                {t('diag.confirm.run')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
