import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as EventoTeclado,
  type MouseEvent as EventoMouse
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  GitCompare,
  Loader2,
  Maximize2,
  Minimize2,
  Square
} from 'lucide-react'
import type {
  ColunaResultado,
  EstruturaEdicao,
  FormatoExportacao,
  LinhaChave,
  PedidoEdicao,
  PreviaEdicao,
  ResultadoConsulta,
  ResultadoEdicao,
  ValorCelula
} from '@shared/tipos'
import { desembrulhar, formatarTempo, mensagemDe } from '../lib/api'
import { adicionarLimite, limiteDaConsulta } from '@shared/sql'
import { dividirColar } from '@shared/grade-colar'
import { analisarTipoOpcoes } from '@shared/opcoes-enum'
import { useI18n } from '../i18n'
import MenuContexto, { type ItemMenu } from './MenuContexto'
import DialogoConteudoCelula from './DialogoConteudoCelula'
import { detectarImagem } from '@shared/imagem-blob'
import { tamanhoDoPreviewBinario } from '@shared/hex-dump'
import type { ExecucaoResultado } from '../tipos-ui'
import BarraEdicao from './BarraEdicao'
import AlternarModoResultado from './AlternarModoResultado'
import DialogoCompararLinhas, {
  type LinhaComparada
} from './DialogoCompararLinhas'
import DialogoInserts from './DialogoInserts'
import DialogoPreviaEdicao from './DialogoPreviaEdicao'
import DialogoFiltro from './DialogoFiltro'
import EditorOpcoesCelula from './EditorOpcoesCelula'
import {
  condicoesAtivas,
  linhaCorresponde,
  type CombinacaoFiltro,
  type CondicaoFiltro
} from '@shared/filtro-grade'

interface TabelaConsultaUI {
  banco: string
  tabela: string
}

interface Props {
  resultado: ResultadoConsulta
  perfilId: string
  /** Tabelas citadas no SQL que gerou este resultado. */
  tabelasConsulta: TabelaConsultaUI[]
  bancoPadrao?: string
  edicaoAutomatica?: boolean
  execucao?: ExecucaoResultado
  aoLocalizarSql?: () => void
  aoReexecutar?: () => void
  aoExportar: (
    formato: FormatoExportacao,
    colunas: string[],
    linhas: ValorCelula[][]
  ) => void
  /** Duplo clique em célula de grade somente leitura: insere no editor. */
  aoInserirNoEditor?: (texto: string) => void
  aoAplicarEdicao: (pedido: Omit<PedidoEdicao, 'perfilId'>) => Promise<ResultadoEdicao>
  limite: number
  aoMudarLimite: (limite: number) => Promise<void>
  executando: boolean
  aoCancelar: () => void
  /** Motivo para manter a grade somente leitura (ex.: múltiplos resultados). */
  motivoSomenteLeitura?: string
  /** Exibição atual do resultado (o alternador fica no rodapé). */
  modo: 'grade' | 'texto'
  aoMudarModo: (modo: 'grade' | 'texto') => void
  /** Paginação (LIMIT/OFFSET): ausente = página única (modo antigo). */
  paginacao?: { pagina: number; tamanho: number; temProxima?: boolean }
  /** Tela cheia da área de resultados. */
  expandido?: boolean
  aoAlternarExpandir?: () => void
  /** A instrução aceita paginação (SELECT simples sem LIMIT próprio). */
  paginavel: boolean
  aoMudarPaginacao: (ativa: boolean) => void
  aoMudarPagina: (pagina: number) => void
}

interface LinhaNova {
  id: string
  /** Valores por índice de coluna do resultado. */
  valores: Record<number, ValorCelula>
  /** Linha existente depois da qual a nova deve aparecer; null = fim. */
  apos: number | null
}

interface ReferenciaLinha {
  tipo: 'existente' | 'nova'
  indice: number
}

interface Celula {
  /** Posição na ordem exibida (existentes + novas intercaladas). */
  posicao: number
  coluna: number
}

const ALTURA_LINHA = 26
const LARGURA_MINIMA = 60
const LARGURA_MAXIMA = 420
const LARGURA_SELECAO = 34

const COLUNA_NUMERICA = /^(tiny|small|medium|big)?int\b|^decimal|^numeric|^float|^double|^real|^year|^bit\b/i

const colator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Ordena números (inclusive os que vêm como texto) e textos; NULL vai para o fim. */
function compararCelulas(a: ValorCelula, b: ValorCelula): number {
  return colator.compare(String(a), String(b))
}
const COLUNA_TEXTO = /char|text|enum|set|json/i

/** Larguras ajustadas pelo usuário, mantidas entre abas e consultas da sessão. */
const largurasPorColuna = new Map<string, number>()

let sequenciaNova = 0

function GradeResultado({
  resultado,
  perfilId,
  tabelasConsulta,
  bancoPadrao,
  edicaoAutomatica,
  execucao,
  aoLocalizarSql,
  aoReexecutar,
  aoExportar,
  aoInserirNoEditor,
  aoAplicarEdicao,
  limite,
  aoMudarLimite,
  executando,
  aoCancelar,
  motivoSomenteLeitura,
  modo,
  aoMudarModo,
  paginacao,
  paginavel,
  aoMudarPaginacao,
  aoMudarPagina,
  expandido,
  aoAlternarExpandir
}: Props): JSX.Element {
  const { t } = useI18n()
  const rolagem = useRef<HTMLDivElement>(null)
  const ancora = useRef<number | null>(null)
  const ignorarBlur = useRef(false)
  const confirmado = useRef(false)
  /** A edição começou digitando na célula (não seleciona o texto no foco). */
  const digitouParaEditar = useRef(false)
  /** Primeira letra digitada ao abrir a edição (filtro inicial do ENUM/SET). */
  const buscaInicialOpcoes = useRef('')
  const salvarRef = useRef<() => void>(() => {})
  const [limiteTexto, setLimiteTexto] = useState(String(limite))
  const limiteTextoRef = useRef(String(limite))
  const [recarregando, setRecarregando] = useState(false)
  const limiteAplicado = useRef(limite)
  const carregando = executando || recarregando

  const inicial = edicaoAutomatica ? (tabelasConsulta[0] ?? null) : null
  // Sem memo, estas duas varreduras do SQL rodavam a cada render — inclusive
  // a cada tecla no editor, quando a grade re-renderiza junto.
  const podeAjustarLimite = useMemo(
    () => Boolean(execucao?.sql && adicionarLimite(execucao.sql, 1) !== null),
    [execucao?.sql]
  )
  const limiteDeclarado = useMemo(
    () => (execucao?.sql ? limiteDaConsulta(execucao.sql) : null),
    [execucao?.sql]
  )
  const mostraLimite = Boolean(
    resultado.colunas.length > 0 && (podeAjustarLimite || limiteDeclarado !== null)
  )

  // Sincroniza o campo quando o limite aplicado muda por fora (ex.: preferência).
  useEffect(() => {
    limiteAplicado.current = limite
    limiteTextoRef.current = String(limite)
    setLimiteTexto(String(limite))
  }, [limite])

  async function aplicarLimite(): Promise<void> {
    const texto = limiteTextoRef.current.trim()
    const valor = Number(texto)

    if (!texto || !Number.isFinite(valor) || valor < 0) {
      limiteTextoRef.current = String(limite)
      setLimiteTexto(String(limite))
      return
    }

    const arredondado = Math.min(10_000_000, Math.floor(valor))
    limiteTextoRef.current = String(arredondado)
    setLimiteTexto(String(arredondado))

    if (arredondado === limiteAplicado.current) return

    limiteAplicado.current = arredondado
    setRecarregando(true)

    try {
      await aoMudarLimite(arredondado)
    } finally {
      setRecarregando(false)
    }
  }

  const [selecionadas, setSelecionadas] = useState<Set<number>>(new Set())
  const [ajustes, setAjustes] = useState<Record<string, number>>(() =>
    Object.fromEntries(largurasPorColuna)
  )

  const [bancoEdicao, setBancoEdicao] = useState(inicial?.banco ?? bancoPadrao ?? '')
  const [tabelaEdicao, setTabelaEdicao] = useState(inicial?.tabela ?? '')
  const [estrutura, setEstrutura] = useState<EstruturaEdicao | null>(null)
  const [carregandoEstrutura, setCarregandoEstrutura] = useState(false)
  const [erroEdicao, setErroEdicao] = useState<string | null>(null)

  const [alteracoes, setAlteracoes] = useState<Record<number, Record<number, ValorCelula>>>({})
  const [novas, setNovas] = useState<LinhaNova[]>([])
  const [excluidas, setExcluidas] = useState<Set<number>>(new Set())
  const [celula, setCelula] = useState<Celula | null>(null)
  const [ordenacao, setOrdenacao] = useState<{
    coluna: number
    direcao: 'asc' | 'desc'
  } | null>(null)
  const [filtro, setFiltro] = useState<{
    condicoes: CondicaoFiltro[]
    combinacao: CombinacaoFiltro
  }>({ condicoes: [], combinacao: 'e' })
  const [dialogoFiltro, setDialogoFiltro] = useState(false)
  const [editando, setEditando] = useState(false)
  const [dialogoConteudo, setDialogoConteudo] = useState<{
    posicao: number
    coluna: number
    inicial?: string
    hex: string | null
    buscandoHex: boolean
  } | null>(null)
  const [textoEdicao, setTextoEdicao] = useState('')
  const [ehNullEdicao, setEhNullEdicao] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [previa, setPrevia] = useState<PreviaEdicao | null>(null)
  const [menuExportar, setMenuExportar] = useState(false)
  const [menuContexto, setMenuContexto] = useState<{
    x: number
    y: number
    /** Célula sob o botão direito; o estado `celula` pode não ter aplicado ainda. */
    posicao: number | null
    coluna: number | null
  } | null>(null)
  const [alvoExportacao, setAlvoExportacao] = useState<{
    banco: string
    tabela: string
    colunas: string[]
    linhas: ValorCelula[][]
  } | null>(null)
  const menuExportarRef = useRef<HTMLDivElement>(null)
  const [focoNova, setFocoNova] = useState<{
    id: string
    editar: boolean
    coluna?: number
  } | null>(null)
  const [carregandoPrevia, setCarregandoPrevia] = useState(false)
  const [comparacao, setComparacao] = useState<{
    colunas: string[]
    linhas: LinhaComparada[]
  } | null>(null)
  const [mensagemSelecao, setMensagemSelecao] = useState<string | null>(null)
  const timerMensagem = useRef<number | null>(null)
  const pedidoPendente = useRef<Omit<PedidoEdicao, 'perfilId'> | null>(null)

  const assinaturaTabelas = tabelasConsulta.map((item) => `${item.banco}.${item.tabela}`).join('|')

  useEffect(
    () => () => {
      if (timerMensagem.current) window.clearTimeout(timerMensagem.current)
    },
    []
  )

  // Uma nova consulta/recarga invalida ordenação, filtro e seleção anteriores.
  useEffect(() => {
    setOrdenacao(null)
    setFiltro({ condicoes: [], combinacao: 'e' })
    setDialogoFiltro(false)
    setSelecionadas(new Set())
    setCelula(null)
  }, [resultado])

  const bancosDisponiveis = useMemo(() => {
    const vistos = new Set<string>()
    return tabelasConsulta
      .map((item) => item.banco)
      .filter((banco) => {
        if (vistos.has(banco)) return false
        vistos.add(banco)
        return true
      })
  }, [tabelasConsulta])

  const tabelasDoBanco = useMemo(
    () =>
      tabelasConsulta
        .filter((item) => item.banco === bancoEdicao)
        .map((item) => item.tabela),
    [tabelasConsulta, bancoEdicao]
  )

  function nomeReal(coluna: ColunaResultado): string {
    return coluna.nomeOriginal ?? coluna.nome
  }

  /** A coluna pertence à tabela escolhida? Expressões e outras tabelas ficam de fora. */
  function colunaDoAlvo(coluna: ColunaResultado): boolean {
    if (!estrutura) return false

    if (coluna.tabela) {
      return coluna.tabela === tabelaEdicao && (!coluna.banco || coluna.banco === bancoEdicao)
    }

    return estrutura.colunas.some((item) => item.nome === nomeReal(coluna))
  }

  // Memoizados: identidade nova a cada render invalidava o memo de
  // `alvoInserts` e `bloqueio`, reconstruindo o payload de todas as linhas
  // a cada tecla/seleção/render qualquer.
  const indicesAlvo = useMemo(
    () =>
      resultado.colunas.reduce<number[]>((lista, coluna, indice) => {
        if (colunaDoAlvo(coluna)) lista.push(indice)
        return lista
      }, []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resultado.colunas, estrutura, tabelaEdicao, bancoEdicao]
  )
  const indicesAlvoSet = useMemo(() => new Set(indicesAlvo), [indicesAlvo])

  function indicesDaChave(): number[] | null {
    if (!estrutura || estrutura.chavePrimaria.length === 0) return null

    const indices: number[] = []

    for (const coluna of estrutura.chavePrimaria) {
      const candidatos = resultado.colunas
        .map((item, indice) => ({ item, indice }))
        .filter(({ item }) => colunaDoAlvo(item) && nomeReal(item) === coluna)

      // Chave ambígua (a mesma coluna aparece mais de uma vez) não permite
      // identificar a linha com segurança.
      if (candidatos.length !== 1) return null
      indices.push(candidatos[0].indice)
    }

    return indices
  }

  const indicesChave = useMemo(
    () => indicesDaChave(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resultado.colunas, estrutura, tabelaEdicao, bancoEdicao]
  )

  const podeEditar = Boolean(
    tabelaEdicao &&
      estrutura &&
      !carregandoEstrutura &&
      indicesChave &&
      resultado.colunas.length > 0
  )

  const bloqueio = useMemo(() => {
    if (motivoSomenteLeitura) return motivoSomenteLeitura
    if (tabelasConsulta.length === 0) return t('edition.noQueryTables')
    if (carregandoEstrutura) return t('edition.loading')
    if (!tabelaEdicao || !estrutura) return null
    if (resultado.colunas.length === 0) return t('edition.noRows')
    if (estrutura.chavePrimaria.length === 0) return t('edition.noPk')
    if (!indicesChave) return t('edition.pkMissing')
    return null
  }, [carregandoEstrutura, estrutura, indicesChave, motivoSomenteLeitura, resultado.colunas.length, t, tabelaEdicao, tabelasConsulta.length])

  useEffect(() => {
    if (!menuExportar) return

    function fora(evento: MouseEvent): void {
      if (!menuExportarRef.current?.contains(evento.target as Node)) {
        setMenuExportar(false)
      }
    }

    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [menuExportar])

  /* ------------------------------- carregamentos ----------------------------- */

  useEffect(() => {
    setAlteracoes({})
    setNovas([])
    setExcluidas(new Set())
    setSelecionadas(new Set())
    setCelula(null)
    setEditando(false)
    setErroEdicao(null)

    const atualValida =
      edicaoAutomatica &&
      tabelaEdicao.length > 0 &&
      tabelasConsulta.some(
        (item) => item.banco === bancoEdicao && item.tabela === tabelaEdicao
      )

    const selecionada = atualValida
      ? { banco: bancoEdicao, tabela: tabelaEdicao }
      : edicaoAutomatica
        ? (tabelasConsulta[0] ?? null)
        : null

    setBancoEdicao(selecionada?.banco ?? tabelasConsulta[0]?.banco ?? bancoPadrao ?? '')
    setTabelaEdicao(selecionada?.tabela ?? '')
    // A assinatura evita reiniciar quando o array é recriado com o mesmo conteúdo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado, assinaturaTabelas, bancoPadrao, edicaoAutomatica])

  useEffect(() => {
    let ativo = true

    if (!bancoEdicao || !tabelaEdicao) {
      setEstrutura(null)
      return
    }

    setCarregandoEstrutura(true)
    setErroEdicao(null)

    desembrulhar(window.ohMySql.edicao.estrutura(perfilId, bancoEdicao, tabelaEdicao))
      .then((definicao) => {
        if (ativo) setEstrutura(definicao)
      })
      .catch((falha) => {
        if (ativo) {
          setEstrutura(null)
          setErroEdicao(mensagemDe(falha))
        }
      })
      .finally(() => {
        if (ativo) setCarregandoEstrutura(false)
      })

    return () => {
      ativo = false
    }
  }, [perfilId, bancoEdicao, tabelaEdicao])

  /* --------------------------------- pendências ------------------------------ */

  const pendentes = useMemo(() => {
    let total = novas.length + excluidas.size

    for (const [linha, valores] of Object.entries(alteracoes)) {
      if (!excluidas.has(Number(linha))) total += Object.keys(valores).length
    }

    return total
  }, [alteracoes, excluidas, novas])

  function limparPendencias(): void {
    setFocoNova(null)
    setAlteracoes({})
    setNovas([])
    setExcluidas(new Set())
    setCelula(null)
    setEditando(false)
    setSelecionadas(new Set())
  }

  function mesmaColuna(referencia: ReferenciaLinha, coluna: number): boolean {
    if (referencia.tipo === 'nova') {
      return Object.prototype.hasOwnProperty.call(
        novas[referencia.indice]?.valores ?? {},
        coluna
      )
    }
    return Object.prototype.hasOwnProperty.call(alteracoes[referencia.indice] ?? {}, coluna)
  }

  function valorAtual(referencia: ReferenciaLinha, coluna: number): ValorCelula {
    if (referencia.tipo === 'nova') {
      return novas[referencia.indice]?.valores[coluna] ?? null
    }

    if (mesmaColuna(referencia, coluna)) return alteracoes[referencia.indice][coluna]
    return resultado.linhas[referencia.indice][coluna]
  }

  function definirValor(referencia: ReferenciaLinha, coluna: number, valor: ValorCelula): void {
    setErroEdicao(null)

    if (referencia.tipo === 'existente') {
      const linha = referencia.indice
      setAlteracoes((atual) => {
        const original = resultado.linhas[linha][coluna]
        const valores = { ...(atual[linha] ?? {}) }

        if (original === valor) delete valores[coluna]
        else valores[coluna] = valor

        const proximo = { ...atual }
        if (Object.keys(valores).length > 0) proximo[linha] = valores
        else delete proximo[linha]
        return proximo
      })
      return
    }

    const indice = referencia.indice
    setNovas((atual) =>
      atual.map((item, posicao) =>
        posicao === indice ? { ...item, valores: { ...item.valores, [coluna]: valor } } : item
      )
    )
  }

  /**
   * Cola o conteúdo da área de transferência a partir da célula ativa. Aceita
   * uma célula ou um bloco TSV (o formato copiado da própria grade, do Excel e
   * do LibreOffice); linhas além do fim da grade viram linhas novas.
   */
  function colarNaGrade(posicao: number, coluna: number): void {
    if (previa || !podeEditar || !colunaEditavel(coluna)) return

    void (async () => {
      let texto = ''

      try {
        texto = await window.ohMySql.areaTransferencia.lerTexto()
      } catch {
        setErroEdicao(t('grid.pasteError'))
        return
      }

      const linhas = dividirColar(texto)
      if (linhas.length === 0) return

    const ultimaColuna = resultado.colunas.length - 1
    const proximasAlteracoes: Record<number, Record<number, ValorCelula>> = { ...alteracoes }
    const proximasNovas = novas.map((nova) => ({
      ...nova,
      valores: { ...nova.valores }
    }))
    let aplicados = 0

    linhas.forEach((valores, deslocamento) => {
      const destino = posicao + deslocamento
      const referencia = destino < ordem.length ? ordem[destino] : null

      // Além da última linha visível: cria uma linha nova ao fim para cada
      // linha colada, preservando a ordem do bloco.
      if (!referencia) {
        sequenciaNova += 1
        const nova: LinhaNova = {
          id: `nova-${Date.now()}-${sequenciaNova}`,
          valores: {},
          apos: null
        }

        valores.forEach((texto, indice) => {
          const alvo = coluna + indice
          if (alvo > ultimaColuna || !colunaEditavel(alvo)) return
          nova.valores[alvo] = converter(texto, alvo)
          aplicados++
        })

        if (Object.keys(nova.valores).length > 0) proximasNovas.push(nova)
        return
      }

      valores.forEach((texto, indice) => {
        const alvo = coluna + indice
        if (alvo > ultimaColuna || !colunaEditavel(alvo)) return

        const valor = converter(texto, alvo)

        if (referencia.tipo === 'nova') {
          proximasNovas[referencia.indice].valores[alvo] = valor
          aplicados++
          return
        }

        if (excluidas.has(referencia.indice)) return

        const linha = referencia.indice
        const original = resultado.linhas[linha]?.[alvo]
        const pendentes = { ...(proximasAlteracoes[linha] ?? {}) }

        if (original === valor) delete pendentes[alvo]
        else pendentes[alvo] = valor

        if (Object.keys(pendentes).length > 0) proximasAlteracoes[linha] = pendentes
        else delete proximasAlteracoes[linha]
        aplicados++
      })
    })

    if (aplicados === 0) return

    setAlteracoes(proximasAlteracoes)
    setNovas(proximasNovas)
    setErroEdicao(null)
    avisarSelecao(t('grid.pasted', { n: aplicados }))
    })()
  }

  /* ---------------------------------- edição --------------------------------- */

  function converter(texto: string, coluna: number): ValorCelula {
    const definicao = estrutura?.colunas.find(
      (item) => item.nome === nomeReal(resultado.colunas[coluna])
    )
    const tipo = definicao?.tipo ?? ''

    if (texto === '') {
      return COLUNA_TEXTO.test(tipo) ? '' : null
    }

    if (COLUNA_NUMERICA.test(tipo)) {
      const numero = Number(texto.replace(',', '.'))
      if (Number.isFinite(numero)) return numero
    }

    return texto
  }

  function colunaEditavel(indice: number): boolean {
    return podeEditar && indicesAlvoSet.has(indice)
  }

  function tipoDaColuna(indice: number): string {
    const nome = nomeReal(resultado.colunas[indice])
    const definicao = estrutura?.colunas.find((item) => item.nome === nome)
    return definicao?.tipo ?? resultado.colunas[indice]?.tipo ?? ''
  }

  /** Valores declarados quando a coluna é ENUM/SET (null para os demais tipos). */
  function opcoesDaColuna(indice: number): {
    tipo: 'enum' | 'set'
    opcoes: string[]
  } | null {
    return analisarTipoOpcoes(tipoDaColuna(indice))
  }

  /** Coluna longa (TEXT/BLOB/JSON): editar na grade (uma linha) não serve. */
  function ehColunaLonga(indice: number): boolean {
    return /text|blob|json/i.test(tipoDaColuna(indice))
  }

  function ehColunaBlob(indice: number): boolean {
    return /blob/i.test(tipoDaColuna(indice))
  }

  function colunaPermiteNull(indice: number): boolean {
    const nome = nomeReal(resultado.colunas[indice])
    const definicao = estrutura?.colunas.find((item) => item.nome === nome)
    // Sem estrutura (ex.: seleção de junção), não dá para saber: permite,
    // e o banco rejeita no salvar se a coluna for NOT NULL.
    return definicao ? definicao.nulo : true
  }

  function celulaDoMenu(): { posicao: number; coluna: number } | null {
    if (menuContexto?.posicao !== null && menuContexto?.posicao !== undefined && menuContexto.coluna !== null && menuContexto.coluna !== undefined) {
      return { posicao: menuContexto.posicao, coluna: menuContexto.coluna }
    }
    return celula
  }

  /**
   * Busca o hex completo do BLOB: pela PK quando ela está no resultado
   * (modo edição) ou pelo prefixo da prévia (ex.: `SELECT foto FROM sef`,
   * sem PK no resultado — nesse caso a prévia de 24 bytes não decodifica
   * a imagem sozinha).
   */
  async function buscarHexCelula(posicao: number, coluna: number): Promise<void> {
    const concluir = (hex: string | null): void => {
      setDialogoConteudo((atual) =>
        atual && atual.posicao === posicao && atual.coluna === coluna
          ? { ...atual, hex, buscandoHex: false }
          : atual
      )
    }

    const referencia = ordem[posicao]
    if (!referencia || referencia.tipo !== 'existente') {
      concluir(null)
      return
    }

    const colunaResultado = resultado.colunas[coluna]
    const banco = colunaResultado.banco ?? bancoEdicao
    const tabela = colunaResultado.tabela ?? tabelaEdicao
    if (!banco || !tabela) {
      concluir(null)
      return
    }

    const valor = valorAtual(referencia, coluna)
    // A busca no main compara com HEX(coluna): prévia binária já é hex;
    // texto puro (BLOB com texto decodificado pela grade) vira hex aqui.
    const prefixo =
      typeof valor === 'string' && valor
        ? /^0x[0-9a-fA-F]+(…(\[\d+\])?)?$/.test(valor.trim())
          ? valor.replace(/^0x/i, '').split('…')[0]
          : [...new TextEncoder().encode(valor).subarray(0, 24)]
              .map((byte) => byte.toString(16).padStart(2, '0'))
              .join('')
        : ''

    let chave: LinhaChave = {}
    if (
      estrutura &&
      indicesChave &&
      estrutura.banco === banco &&
      estrutura.tabela === tabela
    ) {
      try {
        chave = chaveDaLinha(referencia.indice)
      } catch {
        chave = {}
      }
    }

    try {
      const resposta = await window.ohMySql.edicao.valorCelula(
        perfilId,
        banco,
        tabela,
        nomeReal(colunaResultado),
        chave,
        prefixo || undefined
      )
      concluir(resposta.ok ? resposta.dados?.hex ?? null : null)
    } catch {
      concluir(null)
    }
  }

  function abrirConteudo(posicao: number, coluna: number, inicial?: string): void {
    setCelula({ posicao, coluna })
    const binario = ehColunaBlob(coluna)
    setDialogoConteudo({
      posicao,
      coluna,
      inicial,
      hex: null,
      buscandoHex: binario
    })

    if (binario) void buscarHexCelula(posicao, coluna)
  }

  function confirmarConteudo(texto: string): void {
    if (!dialogoConteudo) return
    const { posicao, coluna } = dialogoConteudo
    const referencia = ordem[posicao]
    if (referencia) definirValor(referencia, coluna, converter(texto, coluna))
    setDialogoConteudo(null)
    window.setTimeout(() => focarCelula(posicao, coluna), 0)
  }

  function definirNullDoDialogo(): void {
    if (!dialogoConteudo) return
    const { posicao, coluna } = dialogoConteudo
    const referencia = ordem[posicao]
    if (referencia) definirValor(referencia, coluna, null)
    setDialogoConteudo(null)
    window.setTimeout(() => focarCelula(posicao, coluna), 0)
  }

  function iniciarEdicao(posicao: number, coluna: number, inicial?: string): void {
    if (previa || !colunaEditavel(coluna)) return

    // Texto/BLOB/JSON: a edição abre a janela de conteúdo em vez do input
    // de uma linha da grade.
    if (ehColunaLonga(coluna)) {
      abrirConteudo(posicao, coluna, inicial)
      return
    }

    const referencia = ordem[posicao]
    if (!referencia) return
    if (referencia.tipo === 'existente' && excluidas.has(referencia.indice)) return

    const valor = valorAtual(referencia, coluna)
    ignorarBlur.current = false
    confirmado.current = false
    digitouParaEditar.current = inicial !== undefined
    buscaInicialOpcoes.current = inicial ?? ''
    setCelula({ posicao, coluna })
    setTextoEdicao(inicial ?? (valor === null ? '' : String(valor)))
    setEhNullEdicao(inicial === undefined && valor === null)
    setEditando(true)
  }

  function confirmarEdicao(): void {
    if (confirmado.current || !editando || !celula) return

    confirmado.current = true

    if (ignorarBlur.current) {
      ignorarBlur.current = false
      return
    }

    const referencia = ordem[celula.posicao]
    if (!referencia) return

    const valor = ehNullEdicao ? null : converter(textoEdicao, celula.coluna)
    definirValor(referencia, celula.coluna, valor)
    setEditando(false)
  }

  function cancelarEdicao(): void {
    ignorarBlur.current = true
    confirmado.current = true
    buscaInicialOpcoes.current = ''
    setEditando(false)
  }

  /** Confirma a edição de ENUM/SET com o valor escolhido no dropdown. */
  function concluirEdicaoComValor(
    valor: ValorCelula,
    navegacao?: 'proximo' | 'anterior',
    manterFoco = true
  ): void {
    const alvo = celula
    if (!alvo) return
    const referencia = ordem[alvo.posicao]
    if (!referencia) return

    confirmado.current = true
    buscaInicialOpcoes.current = ''
    definirValor(referencia, alvo.coluna, valor)
    setEditando(false)

    if (navegacao) {
      const ultimaColuna = resultado.colunas.length - 1
      const passo = navegacao === 'proximo' ? 1 : -1
      const indiceLinear =
        alvo.posicao * (ultimaColuna + 1) + alvo.coluna + passo
      const total = totalLinhas * (ultimaColuna + 1)
      if (
        passo === 1 &&
        indiceLinear >= total &&
        podeCriarNovaLinhaApos(totalLinhas - 1)
      ) {
        adicionarLinhaNoFim(primeiraColunaEditavel())
        return
      }
      const limitado = Math.max(0, Math.min(total - 1, indiceLinear))
      window.setTimeout(
        () =>
          focarCelula(
            Math.floor(limitado / (ultimaColuna + 1)),
            limitado % (ultimaColuna + 1)
          ),
        0
      )
    } else if (manterFoco) {
      const { posicao, coluna } = alvo
      window.setTimeout(() => focarCelula(posicao, coluna), 0)
    }
  }

  function cancelarEdicaoComFoco(manterFoco: boolean): void {
    const alvo = celula
    ignorarBlur.current = true
    confirmado.current = true
    buscaInicialOpcoes.current = ''
    setEditando(false)
    if (manterFoco && alvo) {
      const { posicao, coluna } = alvo
      window.setTimeout(() => focarCelula(posicao, coluna), 0)
    }
  }

  function focarCelula(posicao: number, coluna: number): void {
    if (posicao < 0 || posicao >= totalLinhas) return

    const chave = `[data-celula="${posicao}:${coluna}"]`
    const focar = (): boolean => {
      const elemento = rolagem.current?.querySelector<HTMLElement>(chave)
      if (!elemento) return false

      elemento.focus()
      elemento.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      setCelula({ posicao, coluna })
      return true
    }

    if (focar()) return

    // A linha ainda não está renderizada pela virtualização: rola até ela e
    // tenta focar depois que o React montar a célula.
    virtual.scrollToIndex(posicao, { align: 'auto' })
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(focar)
    })
  }

  /** A linha está pronta para ganhar uma nova linha logo abaixo? */
  function podeCriarNovaLinhaApos(posicao: number): boolean {
    if (!podeEditar || indicesAlvo.length === 0 || salvando || previa) return false
    const referencia = ordem[posicao]
    if (!referencia) return false
    if (referencia.tipo === 'existente') return true
    return Object.keys(novas[referencia.indice]?.valores ?? {}).length > 0
  }

  function adicionarLinhaNoFim(coluna?: number, editar = false): void {
    if (!podeEditar || indicesAlvo.length === 0) return

    sequenciaNova += 1
    const id = `nova-${Date.now()}-${sequenciaNova}`
    setSelecionadas(new Set())
    setNovas((atual) => [...atual, { id, valores: {}, apos: null }])
    setFocoNova({ id, editar, coluna })
    setErroEdicao(null)
  }

  function moverCelula(
    posicao: number,
    coluna: number,
    direcao: 'cima' | 'baixo' | 'esquerda' | 'direita'
  ): void {
    const ultimaColuna = resultado.colunas.length - 1
    const ultimaLinha = totalLinhas - 1

    if (direcao === 'baixo' && posicao === ultimaLinha && podeCriarNovaLinhaApos(posicao)) {
      adicionarLinhaNoFim(coluna)
      return
    }

    let proximaPosicao = posicao
    let proximaColuna = coluna

    if (direcao === 'cima') proximaPosicao = Math.max(0, posicao - 1)
    if (direcao === 'baixo') proximaPosicao = Math.min(ultimaLinha, posicao + 1)
    if (direcao === 'esquerda') proximaColuna = Math.max(0, coluna - 1)
    if (direcao === 'direita') proximaColuna = Math.min(ultimaColuna, coluna + 1)

    focarCelula(proximaPosicao, proximaColuna)
  }

  function teclarCelula(evento: EventoTeclado<HTMLDivElement>, posicao: number, coluna: number): void {
    const referencia = ordem[posicao]
    if (!referencia) return

    if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'c') {
      evento.preventDefault()
      const valor = valorAtual(referencia, coluna)
      void navigator.clipboard.writeText(valor === null ? '' : String(valor))
      return
    }

    if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'v') {
      evento.preventDefault()
      colarNaGrade(posicao, coluna)
      return
    }

    const ultimaColuna = resultado.colunas.length - 1
    const ultimaLinha = totalLinhas - 1

    if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown' ||
        evento.key === 'ArrowLeft' || evento.key === 'ArrowRight') {
      evento.preventDefault()
      moverCelula(
        posicao,
        coluna,
        evento.key === 'ArrowUp'
          ? 'cima'
          : evento.key === 'ArrowDown'
            ? 'baixo'
            : evento.key === 'ArrowLeft'
              ? 'esquerda'
              : 'direita'
      )
      return
    }

    if (evento.key === 'Home' || evento.key === 'End') {
      evento.preventDefault()
      if (evento.ctrlKey || evento.metaKey) {
        focarCelula(
          evento.key === 'Home' ? 0 : ultimaLinha,
          evento.key === 'Home' ? 0 : ultimaColuna
        )
      } else {
        focarCelula(posicao, evento.key === 'Home' ? 0 : ultimaColuna)
      }
      return
    }

    if (evento.key === 'PageUp' || evento.key === 'PageDown') {
      evento.preventDefault()
      const altura = rolagem.current?.clientHeight ?? ALTURA_LINHA * 10
      const porPagina = Math.max(1, Math.floor(altura / ALTURA_LINHA) - 1)
      const deslocamento = evento.key === 'PageDown' ? porPagina : -porPagina
      focarCelula(
        Math.max(0, Math.min(ultimaLinha, posicao + deslocamento)),
        coluna
      )
      return
    }

    if (evento.key === 'Tab') {
      const passo = evento.shiftKey ? -1 : 1
      const indiceLinear = posicao * (ultimaColuna + 1) + coluna + passo
      const total = totalLinhas * (ultimaColuna + 1)

      if (passo === 1 && indiceLinear >= total && podeCriarNovaLinhaApos(ultimaLinha)) {
        evento.preventDefault()
        adicionarLinhaNoFim(primeiraColunaEditavel())
        return
      }

      // Fora da grade, deixa o Tab seguir o fluxo normal (sem prender o foco).
      if (indiceLinear < 0 || indiceLinear >= total) return

      evento.preventDefault()
      focarCelula(
        Math.floor(indiceLinear / (ultimaColuna + 1)),
        indiceLinear % (ultimaColuna + 1)
      )
      return
    }

    if (previa || !colunaEditavel(coluna)) return

    if (evento.key === 'F2' || evento.key === 'Enter') {
      evento.preventDefault()
      iniciarEdicao(posicao, coluna)
      return
    }

    if (evento.key === 'Delete') {
      evento.preventDefault()
      definirValor(referencia, coluna, null)
      return
    }

    if (evento.key.length === 1 && !evento.ctrlKey && !evento.metaKey && !evento.altKey) {
      evento.preventDefault()
      iniciarEdicao(posicao, coluna, evento.key)
    }
  }

  function teclarEdicao(evento: EventoTeclado<HTMLInputElement>): void {
    evento.stopPropagation()

    if (evento.key === 'Enter') {
      evento.preventDefault()
      const posicao = celula?.posicao ?? 0
      const coluna = celula?.coluna ?? 0
      confirmarEdicao()
      window.setTimeout(() => focarCelula(posicao, coluna), 0)
      return
    }

    if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown') {
      evento.preventDefault()
      const posicao = celula?.posicao ?? 0
      const coluna = celula?.coluna ?? 0
      const ultimaLinha = totalLinhas - 1

      // Confirma o valor e leva o foco para a célula de cima/baixo, como numa
      // planilha; clicar de novo na mesma célula mantém a edição (ver onClick).
      confirmarEdicao()
      if (
        evento.key === 'ArrowDown' &&
        posicao === ultimaLinha &&
        podeCriarNovaLinhaApos(posicao)
      ) {
        adicionarLinhaNoFim(coluna)
        return
      }
      const destino =
        evento.key === 'ArrowDown'
          ? Math.min(ultimaLinha, posicao + 1)
          : Math.max(0, posicao - 1)
      window.setTimeout(() => focarCelula(destino, coluna), 0)
      return
    }

    if (evento.key === 'Escape') {
      evento.preventDefault()
      const posicao = celula?.posicao ?? 0
      const coluna = celula?.coluna ?? 0
      cancelarEdicao()
      window.setTimeout(() => focarCelula(posicao, coluna), 0)
      return
    }

    if (evento.key === 'Tab') {
      evento.preventDefault()
      const passo = evento.shiftKey ? -1 : 1
      const posicao = celula?.posicao ?? 0
      const coluna = celula?.coluna ?? 0
      confirmarEdicao()

      const ultimaColuna = resultado.colunas.length - 1
      const indiceLinear = posicao * (ultimaColuna + 1) + coluna + passo
      const total = totalLinhas * (ultimaColuna + 1)
      if (
        passo === 1 &&
        indiceLinear >= total &&
        podeCriarNovaLinhaApos(totalLinhas - 1)
      ) {
        adicionarLinhaNoFim(primeiraColunaEditavel())
        return
      }
      const limitado = Math.max(0, Math.min(total - 1, indiceLinear))
      window.setTimeout(
        () =>
          focarCelula(
            Math.floor(limitado / (ultimaColuna + 1)),
            limitado % (ultimaColuna + 1)
          ),
        0
      )
      return
    }

    if (evento.ctrlKey && evento.key === '0') {
      evento.preventDefault()
      setEhNullEdicao(true)
      setTextoEdicao('')
    }
  }

  /* -------------------------------- ações da barra --------------------------- */

  function mudarBanco(banco: string): void {
    if (banco === bancoEdicao) return

    limparPendencias()
    setErroEdicao(null)
    setBancoEdicao(banco)

    const doBanco = tabelasConsulta.filter((item) => item.banco === banco)
    setTabelaEdicao(doBanco.length === 1 ? doBanco[0].tabela : '')
    setEstrutura(null)
  }

  function mudarTabela(tabela: string): void {
    if (tabela === tabelaEdicao) return

    limparPendencias()
    setErroEdicao(null)
    setTabelaEdicao(tabela)
    setEstrutura(null)
  }

  // Conjuntos pré-computados por estrutura: antes, cada célula visível fazia
  // um `find`/`some` sobre as colunas/índices a cada render.
  const nomesAutoIncremento = useMemo(
    () =>
      new Set(
        (estrutura?.colunas ?? [])
          .filter((item) => /auto_increment/i.test(item.extra ?? ''))
          .map((item) => item.nome)
      ),
    [estrutura]
  )
  const nomesColunasUnicas = useMemo(
    () => new Set((estrutura?.indicesUnicos ?? []).flat()),
    [estrutura]
  )

  function colunaUnica(coluna: number): boolean {
    return nomesColunasUnicas.has(nomeReal(resultado.colunas[coluna]))
  }

  function ehAutoIncremento(coluna: number): boolean {
    return nomesAutoIncremento.has(nomeReal(resultado.colunas[coluna]))
  }

  function primeiraColunaEditavel(): number {
    if (!estrutura) return indicesAlvo[0] ?? 0

    const indice = indicesAlvo.find((coluna) => {
      const definicao = estrutura.colunas.find(
        (item) => item.nome === nomeReal(resultado.colunas[coluna])
      )
      return !/auto_increment|generated/i.test(definicao?.extra ?? '')
    })

    return indice ?? indicesAlvo[0] ?? 0
  }

  function inserirLinha(): void {
    adicionarLinhaNoFim(undefined, true)
  }

  function duplicarLinha(): void {
    if (!podeEditar || ordem.length === 0) return

    const posicao = selecionadas.size
      ? [...selecionadas].sort((a, b) => a - b)[0]
      : celula?.posicao

    if (posicao === undefined) return

    const referencia = ordem[posicao]
    if (!referencia) return

    const valores: Record<number, ValorCelula> = {}

    for (const indice of indicesAlvo) {
      const definicao = estrutura?.colunas.find(
        (item) => item.nome === nomeReal(resultado.colunas[indice])
      )
      if (/auto_increment/i.test(definicao?.extra ?? '')) continue
      valores[indice] = valorAtual(referencia, indice)
    }

    // A cópia aparece logo abaixo da linha de origem; se a origem já é uma
    // linha nova, herda a mesma âncora para ficar ao lado dela.
    const apos =
      referencia.tipo === 'existente'
        ? referencia.indice
        : (novas[referencia.indice]?.apos ?? null)

    sequenciaNova += 1
    const id = `nova-${Date.now()}-${sequenciaNova}`
    setSelecionadas(new Set())
    setNovas((atual) => [...atual, { id, valores, apos }])
    setFocoNova({ id, editar: false })
    setErroEdicao(null)
  }

  function excluirSelecionadas(): void {
    if (!podeEditar) return

    const posicoes = selecionadas.size
      ? [...selecionadas]
      : celula
        ? [celula.posicao]
        : []

    if (posicoes.length === 0) return

    const referencias = posicoes.map((posicao) => ordem[posicao]).filter(Boolean)
    const existentes = referencias
      .filter((referencia) => referencia.tipo === 'existente')
      .map((referencia) => referencia.indice)
    const novasRemovidas = new Set(
      referencias
        .filter((referencia) => referencia.tipo === 'nova')
        .map((referencia) => referencia.indice)
    )

    if (existentes.length > 0) {
      setExcluidas((atual) => new Set([...atual, ...existentes]))
    }

    if (novasRemovidas.size > 0) {
      setNovas((atual) => atual.filter((_, indice) => !novasRemovidas.has(indice)))
    }

    setSelecionadas(new Set())
    setCelula(null)
    setEditando(false)
    setFocoNova(null)
    setErroEdicao(null)
  }

  function valoresReais(valores: Record<number, ValorCelula>): LinhaChave {
    const saida: LinhaChave = {}

    for (const [indiceTexto, valor] of Object.entries(valores)) {
      const indice = Number(indiceTexto)
      const coluna = resultado.colunas[indice]
      if (!coluna || !colunaDoAlvo(coluna)) continue
      saida[nomeReal(coluna)] = valor
    }

    return saida
  }

  function chaveDaLinha(linha: number): LinhaChave {
    if (!estrutura || !indicesChave) throw new Error(t('edition.pkMissing'))

    const chave: LinhaChave = {}

    estrutura.chavePrimaria.forEach((coluna, posicao) => {
      chave[coluna] = resultado.linhas[linha][indicesChave[posicao]]
    })

    return chave
  }

  async function aplicarPedido(pedido: Omit<PedidoEdicao, 'perfilId'>): Promise<void> {
    setSalvando(true)
    setErroEdicao(null)

    try {
      await aoAplicarEdicao(pedido)
      limparPendencias()
      setPrevia(null)
      pedidoPendente.current = null
    } catch (falha) {
      setPrevia(null)
      setErroEdicao(mensagemDe(falha))
    } finally {
      setSalvando(false)
    }
  }

  async function salvar(): Promise<void> {
    if (!estrutura || !podeEditar || salvando || carregandoPrevia || previa) return

    const atualizacoes: PedidoEdicao['atualizacoes'] = []

    for (const [linhaTexto, valores] of Object.entries(alteracoes)) {
      const linha = Number(linhaTexto)
      if (excluidas.has(linha)) continue

      const reais = valoresReais(valores)
      if (Object.keys(reais).length === 0) continue
      atualizacoes.push({ chave: chaveDaLinha(linha), valores: reais })
    }

    const exclusoes = [...excluidas].map((linha) => chaveDaLinha(linha))
    const insercoes = novas.map((nova) => valoresReais(nova.valores))
    const pedido = {
      banco: bancoEdicao,
      tabela: tabelaEdicao,
      atualizacoes,
      insercoes,
      exclusoes
    }

    const total = atualizacoes.length + insercoes.length + exclusoes.length
    if (total === 0) return

    // Só lotes com mais de uma linha passam pela prévia com SQL e EXPLAIN;
    // uma linha é aplicada direto.
    if (total > 1) {
      setCarregandoPrevia(true)
      setErroEdicao(null)

      try {
        const dados = await desembrulhar(
          window.ohMySql.edicao.previa({ perfilId, ...pedido })
        )
        pedidoPendente.current = pedido
        setPrevia(dados)
      } catch (falha) {
        setErroEdicao(mensagemDe(falha))
      } finally {
        setCarregandoPrevia(false)
      }
      return
    }

    await aplicarPedido(pedido)
  }

  salvarRef.current = () => {
    void salvar()
  }

  /* -------------------------------- larguras --------------------------------- */

  function ajustarLargura(nome: string, largura: number): void {
    largurasPorColuna.set(nome, largura)
    setAjustes((atual) => ({ ...atual, [nome]: largura }))
  }

  function restaurarLargura(nome: string): void {
    largurasPorColuna.delete(nome)
    setAjustes((atual) => {
      const proximo = { ...atual }
      delete proximo[nome]
      return proximo
    })
  }

  const larguras = useMemo(() => {
    const amostra = resultado.linhas.slice(0, 200)

    return resultado.colunas.map((coluna, indice) => {
      let maior = coluna.nome.length

      for (const linha of amostra) {
        const valor = linha[indice]
        const tamanho = valor === null ? 4 : String(valor).length
        if (tamanho > maior) maior = tamanho
      }

      const larguraCabecalho = coluna.nome.length * 7.2 + coluna.tipo.length * 6 + 44
      const larguraConteudo = maior * 7.2 + 26

      return Math.min(
        LARGURA_MAXIMA,
        Math.max(LARGURA_MINIMA, Math.round(Math.max(larguraCabecalho, larguraConteudo)))
      )
    })
  }, [resultado])

  const largurasFinais = resultado.colunas.map(
    (coluna, indice) => ajustes[coluna.nome] ?? larguras[indice]
  )
  const largurasGrade = [LARGURA_SELECAO, ...largurasFinais]

  // Linhas novas ficam logo abaixo da linha que lhes deu origem; as criadas
  // pelo botão "inserir" vão para o fim.
  const ordem = useMemo(() => {
    const ancoradas = new Map<number, number[]>()
    const soltas: number[] = []

    novas.forEach((nova, indice) => {
      if (nova.apos !== null && nova.apos >= 0 && nova.apos < resultado.linhas.length) {
        const lista = ancoradas.get(nova.apos) ?? []
        lista.push(indice)
        ancoradas.set(nova.apos, lista)
      } else {
        soltas.push(indice)
      }
    })

    const lista: ReferenciaLinha[] = []

    resultado.linhas.forEach((_, indice) => {
      lista.push({ tipo: 'existente', indice })
      for (const nova of ancoradas.get(indice) ?? []) {
        lista.push({ tipo: 'nova', indice: nova })
      }
    })

    for (const nova of soltas) lista.push({ tipo: 'nova', indice: nova })

    let ordenada = lista

    if (ordenacao) {
      const existentes = lista.filter((item) => item.tipo === 'existente')
      const novasRefs = lista.filter((item) => item.tipo === 'nova')

      existentes.sort((a, b) => {
        const va = resultado.linhas[a.indice]?.[ordenacao.coluna] ?? null
        const vb = resultado.linhas[b.indice]?.[ordenacao.coluna] ?? null

        // NULL fica sempre no fim, independentemente da direção.
        if (va === null && vb === null) return 0
        if (va === null) return 1
        if (vb === null) return -1

        const comparacao = compararCelulas(va, vb)
        return ordenacao.direcao === 'asc' ? comparacao : -comparacao
      })

      // Linhas novas continuam no fim enquanto a ordenação estiver ativa.
      ordenada = [...existentes, ...novasRefs]
    }

    const ativas = condicoesAtivas(filtro.condicoes)
    if (ativas.length === 0) return ordenada

    return ordenada.filter((referencia) => {
      // Linhas novas e existentes com edições pendentes permanecem visíveis.
      if (referencia.tipo === 'nova') return true
      if (Object.keys(alteracoes[referencia.indice] ?? {}).length > 0) return true

      return linhaCorresponde(
        resultado.linhas[referencia.indice] ?? [],
        ativas,
        filtro.combinacao
      )
    })
  }, [resultado, novas, ordenacao, filtro, alteracoes])

  const filtrosAtivos = condicoesAtivas(filtro.condicoes).length

  const alvoInserts = useMemo(() => {
    if (tabelasConsulta.length === 0) return null

    const alvo = tabelaEdicao
      ? { banco: bancoEdicao, tabela: tabelaEdicao }
      : tabelasConsulta.length === 1
        ? tabelasConsulta[0]
        : null

    if (!alvo) return null

    let indices: number[]

    if (tabelaEdicao) {
      indices = indicesAlvo
    } else {
      indices = resultado.colunas
        .map((coluna, indice) => ({ coluna, indice }))
        .filter(({ coluna }) =>
          coluna.tabela
            ? coluna.tabela === alvo.tabela &&
              (!coluna.banco || coluna.banco === alvo.banco)
            : false
        )
        .map(({ indice }) => indice)

      if (indices.length === 0) {
        indices = resultado.colunas.map((_, indice) => indice)
      }
    }

    if (indices.length === 0) return null

    const colunas = indices.map((indice) => nomeReal(resultado.colunas[indice]))
    const posicoes =
      selecionadas.size > 0
        ? [...selecionadas]
            .sort((a, b) => a - b)
            .map((posicao) => ordem[posicao])
            .filter(
              (referencia): referencia is ReferenciaLinha =>
                referencia?.tipo === 'existente'
            )
            .map((referencia) => referencia.indice)
        : resultado.linhas.map((_, indice) => indice)

    const linhas = posicoes.map((posicao) =>
      indices.map((indice) => resultado.linhas[posicao][indice] ?? null)
    )

    return { ...alvo, colunas, linhas }
  }, [
    tabelasConsulta,
    tabelaEdicao,
    bancoEdicao,
    indicesAlvo,
    selecionadas,
    resultado,
    ordem
  ])


  const totalLinhas = ordem.length
  const linhasExportaveis = ordem.filter((referencia) => referencia.tipo === 'existente').length

  const virtual = useVirtualizer({
    count: totalLinhas,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA,
    overscan: 12
  })

  useEffect(() => {
    if (!focoNova) return

    const posicao = ordem.findIndex(
      (referencia) => referencia.tipo === 'nova' && novas[referencia.indice]?.id === focoNova.id
    )

    if (posicao < 0) return

    const colunaAlvo = focoNova.coluna ?? primeiraColunaEditavel()
    virtual.scrollToIndex(posicao)

    ignorarBlur.current = false
    confirmado.current = false
    setCelula({ posicao, coluna: colunaAlvo })

    if (focoNova.editar) {
      buscaInicialOpcoes.current = ''
      setTextoEdicao('')
      setEhNullEdicao(false)
      setEditando(true)
    } else {
      setEditando(false)
      window.setTimeout(() => focarCelula(posicao, colunaAlvo), 0)
    }

    setFocoNova(null)
  })

  const larguraTotal = largurasGrade.reduce((soma, largura) => soma + largura, 0)
  const grade = {
    display: 'grid',
    gridTemplateColumns: largurasGrade.map((largura) => `${largura}px`).join(' '),
    width: larguraTotal
  } as const

  /* ------------------------------- seleção ----------------------------------- */

  function selecionarLinha(evento: EventoMouse, indice: number): void {
    if ((evento.target as HTMLElement).closest('[data-selecao], input[type="checkbox"]')) return

    if (evento.shiftKey && ancora.current !== null) {
      const [inicio, fim] = [ancora.current, indice].sort((a, b) => a - b)
      setSelecionadas((atual) => {
        const proximo = new Set(atual)
        for (let i = inicio; i <= fim; i++) proximo.add(i)
        return proximo
      })
      return
    }

    if (evento.ctrlKey || evento.metaKey) {
      setSelecionadas((atual) => {
        const proximo = new Set(atual)
        if (proximo.has(indice)) proximo.delete(indice)
        else proximo.add(indice)
        return proximo
      })
      ancora.current = indice
      return
    }

    ancora.current = indice
    setSelecionadas(new Set([indice]))
  }

  function alternarLinha(indice: number): void {
    setSelecionadas((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(indice)) proximo.delete(indice)
      else proximo.add(indice)
      return proximo
    })
    ancora.current = indice
  }

  const todasSelecionadas = totalLinhas > 0 && selecionadas.size === totalLinhas

  function alternarTodas(): void {
    setSelecionadas(
      todasSelecionadas ? new Set() : new Set(Array.from({ length: totalLinhas }, (_, i) => i))
    )
  }

  function referenciasSelecionadas(): Array<{
    posicao: number
    referencia: ReferenciaLinha
  }> {
    return [...selecionadas]
      .sort((a, b) => a - b)
      .flatMap((posicao) => {
        const referencia = ordem[posicao]
        return referencia ? [{ posicao, referencia }] : []
      })
  }

  function avisarSelecao(texto: string): void {
    setMensagemSelecao(texto)
    if (timerMensagem.current) window.clearTimeout(timerMensagem.current)
    timerMensagem.current = window.setTimeout(() => setMensagemSelecao(null), 4000)
  }

  function textoClipboard(valor: ValorCelula): string {
    return valor === null ? '' : String(valor)
  }

  function copiarCelulaAtiva(posicao: number | null, coluna: number | null): void {
    const alvo =
      posicao !== null && coluna !== null ? { posicao, coluna } : celula
    if (!alvo) return
    const referencia = ordem[alvo.posicao]
    if (!referencia) return
    const valor = valorAtual(referencia, alvo.coluna)
    // Pela área de transferência do processo principal: o clique vem do menu,
    // sem o gesto/foco que o clipboard DOM exige em algumas plataformas.
    void window.ohMySql.areaTransferencia
      .escreverTexto(valor === null ? '' : String(valor))
      .catch(() => undefined)
  }

  function abrirMenuContexto(evento: EventoMouse): void {
    evento.preventDefault()
    // Botão direito numa célula a torna a célula ativa (como o Ctrl+C dela).
    const alvo = evento.target as HTMLElement
    const elemento = alvo.closest<HTMLElement>('[data-celula]')
    let posicao: number | null = null
    let coluna: number | null = null
    if (elemento?.dataset.celula) {
      const [p, c] = elemento.dataset.celula.split(':').map(Number)
      if (Number.isFinite(p) && Number.isFinite(c)) {
        posicao = p
        coluna = c
        focarCelula(p, c)
      }
    }
    setMenuContexto({ x: evento.clientX, y: evento.clientY, posicao, coluna })
  }

  const itensMenuContexto: ItemMenu[] = [
    {
      rotulo: t('resultMenu.copyCell'),
      icone: Copy,
      atalho: 'Ctrl+C',
      desabilitado:
        !celula && menuContexto?.posicao == null,
      aoClicar: () => copiarCelulaAtiva(menuContexto?.posicao ?? null, menuContexto?.coluna ?? null)
    },
    {
      rotulo: t('grid.viewContent'),
      desabilitado: !celulaDoMenu(),
      aoClicar: () => {
        const alvo = celulaDoMenu()
        if (alvo) abrirConteudo(alvo.posicao, alvo.coluna)
      }
    },
    {
      rotulo: t('grid.setNull'),
      separadorAntes: true,
      desabilitado: (() => {
        const alvo = celulaDoMenu()
        return (
          !alvo ||
          !colunaEditavel(alvo.coluna) ||
          !colunaPermiteNull(alvo.coluna) ||
          ordem[alvo.posicao]?.tipo === 'existente' &&
            excluidas.has(ordem[alvo.posicao].indice)
        )
      })(),
      aoClicar: () => {
        const alvo = celulaDoMenu()
        if (!alvo) return
        if (editando && celula?.posicao === alvo.posicao && celula?.coluna === alvo.coluna) {
          cancelarEdicao()
        }
        const referencia = ordem[alvo.posicao]
        if (referencia) {
          definirValor(referencia, alvo.coluna, null)
          window.setTimeout(() => focarCelula(alvo.posicao, alvo.coluna), 0)
        }
      }
    },
    {
      rotulo: t('resultMenu.copySelectedRows'),
      icone: Copy,
      desabilitado: selecionadas.size === 0,
      aoClicar: copiarSelecionadas
    },
    {
      rotulo: t('resultMenu.selectAllRows'),
      separadorAntes: true,
      aoClicar: alternarTodas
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

  function copiarSelecionadas(): void {
    const referencias = referenciasSelecionadas()
    if (referencias.length === 0) return

    const linhas = [resultado.colunas.map((coluna) => coluna.nome).join('\t')]
    for (const { referencia } of referencias) {
      linhas.push(
        resultado.colunas
          .map((_, indice) => textoClipboard(valorAtual(referencia, indice)))
          .join('\t')
      )
    }

    void navigator.clipboard
      .writeText(`${linhas.join('\r\n')}\r\n`)
      .then(() =>
        avisarSelecao(
          referencias.length === 1
            ? t('grid.copiedOne')
            : t('grid.copiedMany', { n: referencias.length })
        )
      )
      .catch(() => avisarSelecao(t('grid.copyError')))
  }

  function compararSelecionadas(): void {
    const referencias = referenciasSelecionadas()
    if (referencias.length < 2) {
      avisarSelecao(t('grid.compareNeedTwo'))
      return
    }

    setComparacao({
      colunas: resultado.colunas.map((coluna) => coluna.nome),
      linhas: referencias.map(({ posicao, referencia }) => ({
        posicao: posicao + 1,
        valores: resultado.colunas.map((_, indice) =>
          valorAtual(referencia, indice)
        )
      }))
    })
  }

  function exportar(formato: FormatoExportacao): void {
    const escolhidas =
      selecionadas.size > 0
        ? [...selecionadas]
            .sort((a, b) => a - b)
            .map((posicao) => ordem[posicao])
            .filter((referencia): referencia is ReferenciaLinha => referencia?.tipo === 'existente')
            .map((referencia) => resultado.linhas[referencia.indice])
        : ordem
            .filter((referencia) => referencia.tipo === 'existente')
            .map((referencia) => resultado.linhas[referencia.indice])

    aoExportar(
      formato,
      resultado.colunas.map((coluna) => coluna.nome),
      escolhidas
    )
  }

  function aplicarFiltro(
    condicoes: CondicaoFiltro[],
    combinacao: CombinacaoFiltro
  ): void {
    setFiltro({ condicoes, combinacao })
    setDialogoFiltro(false)
    setSelecionadas(new Set())
    setCelula(null)
  }

  function ordenarPorColuna(coluna: number): void {
    setOrdenacao((atual) => {
      if (!atual || atual.coluna !== coluna) return { coluna, direcao: 'asc' }
      if (atual.direcao === 'asc') return { coluna, direcao: 'desc' }
      return null
    })
    setSelecionadas(new Set())
    setCelula(null)
  }

  /* ------------------------------- redimensionar ----------------------------- */

  function iniciarRedimensionamento(
    evento: EventoMouse<HTMLElement>,
    nome: string,
    larguraAtual: number
  ): void {
    evento.preventDefault()
    evento.stopPropagation()

    const inicioX = evento.clientX
    const inicioLargura = larguraAtual

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    // No máximo um redesenho da grade por frame durante o arrasto.
    let quadro = 0
    let pendente = inicioLargura

    function mover(movimento: MouseEvent): void {
      pendente = Math.max(LARGURA_MINIMA, inicioLargura + movimento.clientX - inicioX)
      if (!quadro) {
        quadro = window.requestAnimationFrame(() => {
          quadro = 0
          ajustarLargura(nome, pendente)
        })
      }
    }

    function soltar(): void {
      document.removeEventListener('mousemove', mover)
      document.removeEventListener('mouseup', soltar)
      if (quadro) window.cancelAnimationFrame(quadro)
      ajustarLargura(nome, pendente)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.addEventListener('mousemove', mover)
    document.addEventListener('mouseup', soltar)
  }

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
            {resultado.tempoMs > 0 && (
              <>
                {' · '}
                {formatarTempo(resultado.tempoMs)}
              </>
            )}
          </p>
        )}
        {resultado.aviso && <p className="text-xs text-alerta">{resultado.aviso}</p>}
        {resultado.linhasAfetadas === null && resultado.tempoMs > 0 && (
          <p className="text-xs" data-lote-tempo-final>
            {t('query.batchTotalTime', {
              tempo: formatarTempo(resultado.tempoMs)
            })}
          </p>
        )}
      </div>
    )
  }

  const valorDialogoConteudo = (() => {
    if (!dialogoConteudo) return null
    const referencia = ordem[dialogoConteudo.posicao]
    const atual = referencia
      ? valorAtual(referencia, dialogoConteudo.coluna)
      : null
    return {
      valor:
        dialogoConteudo.inicial ??
        (atual === null ? '' : String(atual)),
      valorNulo: atual === null && dialogoConteudo.inicial === undefined
    }
  })()

  return (
    <div className="flex h-full flex-col" onContextMenu={abrirMenuContexto}>
      <BarraEdicao
        bancos={bancosDisponiveis}
        banco={bancoEdicao}
        tabela={tabelaEdicao}
        tabelas={tabelasDoBanco}
        sql={execucao?.sql}
        sqlLinha={execucao?.linha}
        aoLocalizarSql={aoLocalizarSql}
        aoReexecutar={aoReexecutar}
        reexecutando={carregando}
        carregando={carregandoEstrutura}
        bloqueio={bloqueio}
        pendentes={pendentes}
        filtroAtivo={filtrosAtivos > 0}
        filtrosAtivos={filtrosAtivos}
        aoAbrirFiltro={() => setDialogoFiltro(true)}
        podeInserir={podeEditar && indicesAlvo.length > 0}
        podeDuplicar={podeEditar && totalLinhas > 0 && indicesAlvo.length > 0}
        podeExcluir={podeEditar && (selecionadas.size > 0 || celula !== null)}
        podeSalvar={podeEditar && pendentes > 0}
        salvando={salvando || carregandoPrevia}
        aoMudarBanco={mudarBanco}
        aoMudarTabela={mudarTabela}
        aoInserir={inserirLinha}
        aoDuplicar={duplicarLinha}
        aoExcluir={excluirSelecionadas}
        aoSalvar={() => {
          if (editando) {
            confirmarEdicao()
            window.setTimeout(() => salvarRef.current(), 0)
          } else {
            void salvar()
          }
        }}
        aoCancelar={() => {
          limparPendencias()
          setErroEdicao(null)
        }}
      />

      {carregando && (
        <div className="flex h-8 shrink-0 items-center gap-2 border-b border-borda bg-painel2 px-3 text-[11px]">
          <Loader2 size={12} className="animate-spin text-marca" />
          <span className="text-suave">{t('query.running')}</span>
          <button
            onClick={aoCancelar}
            className="ml-auto flex items-center gap-1.5 rounded-md border border-erro/50 px-2.5 py-0.5 text-[11px] text-erro transition hover:bg-erro/10"
            data-tip={t('query.cancel')}
          >
            <Square size={9} /> {t('query.cancel')}
          </button>
        </div>
      )}

      {erroEdicao && (
        <div className="shrink-0 border-b border-erro/30 bg-erro/10 px-2 py-1 text-[11px] text-erro">
          {erroEdicao}
        </div>
      )}

      <div ref={rolagem} className="min-h-0 flex-1 overflow-auto">
        <div style={{ minWidth: larguraTotal }}>
          <div
            style={grade}
            className="sticky top-0 z-10 border-b border-borda bg-painel2 text-[11px] font-semibold uppercase tracking-wide text-suave"
          >
            <div className="flex items-center justify-center border-r border-borda/70">
              <input
                type="checkbox"
                checked={todasSelecionadas}
                onChange={alternarTodas}
                className="size-3 accent-[var(--marca)]"
                data-tip={t('grid.selectAll')}
              />
            </div>

            {resultado.colunas.map((coluna, indice) => (
              <div
                key={`${indice}-${coluna.nome}`}
                className={`relative flex min-w-0 items-center border-r border-borda/70 ${
                  ordenacao?.coluna === indice ? 'bg-marca/10' : ''
                }`}
              >
                <button
                  type="button"
                  data-coluna={coluna.nome}
                  onClick={() => ordenarPorColuna(indice)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden px-2 py-1.5 text-left transition hover:text-texto"
                  data-tip={t('grid.sortColumn', { coluna: coluna.nome })}
                >
                  <span className="whitespace-nowrap">{coluna.nome}</span>
                  {ordenacao?.coluna === indice &&
                    (ordenacao.direcao === 'asc' ? (
                      <ArrowUp size={10} className="shrink-0 text-marca" />
                    ) : (
                      <ArrowDown size={10} className="shrink-0 text-marca" />
                    ))}
                  <span className="ml-auto shrink-0 rounded bg-fundo px-1 py-px font-mono text-[9px] font-normal normal-case tracking-normal text-suave/80">
                    {coluna.tipo}
                  </span>
                </button>

                <span
                  onMouseDown={(evento) =>
                    iniciarRedimensionamento(evento, coluna.nome, largurasFinais[indice])
                  }
                  onDoubleClick={() => restaurarLargura(coluna.nome)}
                  className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize bg-transparent transition hover:bg-marca/60"
                  data-tip={t('grade.resizeColumn')}
                />
              </div>
            ))}
          </div>

          {totalLinhas === 0 && filtrosAtivos > 0 && (
            <div className="py-10 text-center text-[11px] text-suave/70">
              {t('filter.empty')}
            </div>
          )}

          <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
            {virtual.getVirtualItems().map((item) => {
              const referencia = ordem[item.index]
              if (!referencia) return null

              const nova = referencia.tipo === 'nova' ? novas[referencia.indice] : null
              const excluida =
                referencia.tipo === 'existente' && excluidas.has(referencia.indice)
              const marcada = selecionadas.has(item.index)
              // Linha da célula ativa (clique, setas, foco): cor própria e
              // mais forte que a das marcadas, sem apagar o anel da célula.
              const linhaAtiva = celula?.posicao === item.index

              return (
                <div
                  key={item.key}
                  onClick={(evento) => selecionarLinha(evento, item.index)}
                  style={{
                    ...grade,
                    position: 'absolute',
                    top: 0,
                    transform: `translateY(${item.start}px)`,
                    height: ALTURA_LINHA
                  }}
                  className={`cursor-default border-b border-borda/40 font-mono text-xs ${
                    excluida
                      ? 'opacity-40 line-through'
                      : linhaAtiva
                        ? 'bg-selecao'
                        : marcada
                          ? 'bg-marca/15'
                          : nova
                            ? 'bg-marca/5'
                            : item.index % 2 === 1
                              ? 'bg-painel/40'
                              : ''
                  } ${
                    linhaAtiva
                      ? 'hover:bg-selecao'
                      : marcada
                        ? 'hover:bg-marca/15'
                        : 'hover:bg-painel2'
                  }`}
                >
                  <div
                    data-selecao
                    className="flex cursor-pointer items-center justify-center border-r border-borda/40"
                    onClick={(evento) => {
                      if (
                        (evento.target as HTMLElement).closest(
                          'input[type="checkbox"]'
                        )
                      ) {
                        return
                      }
                      evento.stopPropagation()
                      alternarLinha(item.index)
                    }}
                    onMouseDown={(evento) => {
                      if (
                        !(evento.target as HTMLElement).closest(
                          'input[type="checkbox"]'
                        )
                      ) {
                        evento.stopPropagation()
                      }
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={marcada}
                      onChange={(evento) => {
                        evento.stopPropagation()
                        alternarLinha(item.index)
                      }}
                      onMouseDown={(evento) => evento.stopPropagation()}
                      onClick={(evento) => evento.stopPropagation()}
                      className="size-3 accent-[var(--marca)]"
                      data-tip={t('grid.selectRow')}
                    />
                  </div>

                  {resultado.colunas.map((coluna, indice) => {
                    const definido = nova
                      ? Object.prototype.hasOwnProperty.call(nova.valores, indice)
                      : true
                    const valor = nova
                      ? (nova.valores[indice] ?? null)
                      : valorAtual(referencia, indice)
                    const alterada = !excluida && mesmaColuna(referencia, indice)
                    const ativa = celula?.posicao === item.index && celula?.coluna === indice
                    const editandoEsta = editando && ativa
                    const editavel = podeEditar && indicesAlvoSet.has(indice) && !excluida
                    const opcoesEdicao = editandoEsta
                      ? opcoesDaColuna(indice)
                      : null
                    // BLOB binário aparece como placeholder (como no SQLyog),
                    // não como os bytes crus; o tamanho só é conhecido quando
                    // a prévia não foi truncada (24 bytes) na leitura.
                    const hexValor =
                      ehColunaBlob(indice) &&
                      typeof valor === 'string' &&
                      valor !== null &&
                      /^0x[0-9a-fA-F]+(…(\[\d+\])?)?$/.test(valor)
                        ? valor.replace(/^0x/i, '')
                        : null
                    const tamanhoBlob =
                      hexValor !== null && typeof valor === 'string'
                        ? tamanhoDoPreviewBinario(valor)
                        : null
                    const textoBlob = hexValor
                      ? detectarImagem(hexValor.replace(/…(\[\d+\])?$/, ''))
                        ? t('cellContent.binaryImage')
                        : t('cellContent.binary')
                      : null
                    const unica = Boolean(
                      nova && definido && !ehAutoIncremento(indice) && colunaUnica(indice)
                    )

                    return (
                      <div
                        key={indice}
                        data-celula={`${item.index}:${indice}`}
                        tabIndex={editavel ? 0 : -1}
                        onClick={(evento) => {
                          evento.stopPropagation()
                          // Clicar dentro da célula que está em edição não pode
                          // roubar o foco do input (isso confirmaria e sairia).
                          if (editandoEsta) return
                          evento.currentTarget.focus()
                          setCelula({ posicao: item.index, coluna: indice })
                        }}
                        onDoubleClick={(evento) => {
                          evento.stopPropagation()
                          if (editandoEsta) return
                          if (!podeEditar) {
                            if (!aoInserirNoEditor) return
                            evento.preventDefault()
                            aoInserirNoEditor(
                              valor === null ? 'NULL' : String(valor)
                            )
                            return
                          }
                          iniciarEdicao(item.index, indice)
                        }}
                        onKeyDown={(evento) => teclarCelula(evento, item.index, indice)}
                        className={`relative truncate border-r border-borda/40 outline-none ${
                          editandoEsta ? 'p-0' : 'px-2 py-1'
                        } ${typeof valor === 'number' ? 'text-right' : ''} ${
                          ativa && !editandoEsta ? 'ring-1 ring-inset ring-marca/70' : ''
                        } ${alterada ? 'bg-marca/10' : ''} ${
                          unica ? 'bg-alerta/10 shadow-[inset_3px_0_0_0_var(--alerta)]' : ''
                        } ${
                          podeEditar && !indicesAlvoSet.has(indice) ? 'text-suave/60' : ''
                        } ${nova && definido && valor === null ? 'text-suave' : ''}`}
                        title={
                          unica
                            ? t('edition.uniqueValue')
                            : valor === null
                              ? 'NULL'
                              : podeEditar && !indicesAlvoSet.has(indice)
                                ? t('edition.notEditable')
                                : String(valor)
                        }
                      >
                        {editandoEsta ? (
                          opcoesEdicao ? (
                            <EditorOpcoesCelula
                              tipo={opcoesEdicao.tipo}
                              opcoes={opcoesEdicao.opcoes}
                              valorInicial={
                                valor === null ? '' : String(valor)
                              }
                              ehNullInicial={valor === null}
                              permiteNull={colunaPermiteNull(indice)}
                              buscaInicial={buscaInicialOpcoes.current}
                              aoConfirmar={(novo, manterFoco) =>
                                concluirEdicaoComValor(
                                  novo,
                                  undefined,
                                  manterFoco
                                )
                              }
                              aoCancelar={(manterFoco) =>
                                cancelarEdicaoComFoco(manterFoco)
                              }
                              aoNavegar={(direcao, novo) =>
                                concluirEdicaoComValor(novo, direcao, true)
                              }
                            />
                          ) : (
                          <input
                            autoFocus
                            value={ehNullEdicao ? '' : textoEdicao}
                            placeholder={ehNullEdicao ? 'NULL' : ''}
                            onChange={(evento) => {
                              setTextoEdicao(evento.target.value)
                              setEhNullEdicao(false)
                            }}
                            onFocus={(evento) => {
                              if (digitouParaEditar.current) {
                                digitouParaEditar.current = false
                                const fim = evento.currentTarget.value.length
                                evento.currentTarget.setSelectionRange(fim, fim)
                                return
                              }
                              evento.currentTarget.select()
                            }}
                            onBlur={confirmarEdicao}
                            onClick={(evento) => evento.stopPropagation()}
                            onKeyDown={teclarEdicao}
                            className="h-full w-full min-w-0 bg-fundo px-1.5 font-mono text-xs text-texto outline-none"
                          />
                          )
                        ) : !definido ? (
                          nova && ehAutoIncremento(indice) ? (
                            <span className="italic text-suave/50">{t('edition.autoValue')}</span>
                          ) : (
                            <span className="text-suave/30">—</span>
                          )
                        ) : valor === null ? (
                          <span className="italic text-suave/60">NULL</span>
                        ) : textoBlob ? (
                          <span className="flex w-full items-center justify-between gap-2">
                            <span className="truncate">{textoBlob}</span>
                            {tamanhoBlob !== null && (
                              <span className="shrink-0 text-suave/80">
                                {tamanhoBlob >= 1000000
                                  ? `${(tamanhoBlob / 1000000).toFixed(1).replace(/\.0$/, '')}M`
                                  : tamanhoBlob >= 1000
                                    ? `${Math.round(tamanhoBlob / 1000)}K`
                                    : `${tamanhoBlob} B`}
                              </span>
                            )}
                          </span>
                        ) : (
                          String(valor)
                        )}

                        {alterada && (
                          <span className="pointer-events-none absolute right-0 top-0 size-0 border-l-[5px] border-t-[5px] border-l-transparent border-t-marca" />
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div
        data-barra-status-resultado="true"
        onDoubleClick={(evento) => {
          const alvo = evento.target as HTMLElement
          if (
            alvo.closest('button, input, select, textarea, a, [role="button"]')
          ) {
            return
          }
          evento.preventDefault()
          window.getSelection()?.removeAllRanges()
          aoAlternarExpandir?.()
        }}
        className="flex shrink-0 select-none items-center gap-3 border-t border-borda px-3 py-1 text-[11px] text-suave"
      >
        <AlternarModoResultado
          modo={modo}
          aoMudar={aoMudarModo}
          desabilitado={pendentes > 0}
          dicaDesabilitado={t('result.pendingEdits')}
        />
        <span className="whitespace-nowrap">
          {linhasTexto(totalLinhas)}
          {resultado.truncado ? '+' : ''}
        </span>
        <span>·</span>
        <span className="whitespace-nowrap">
          {resultado.colunas.length === 1
            ? t('grade.colOne')
            : t('grade.colMany', { n: resultado.colunas.length })}
        </span>
        {resultado.tempoMs > 0 && (
          <>
            <span>·</span>
            <span>{formatarTempo(resultado.tempoMs)}</span>
          </>
        )}

        {podeEditar && !paginacao && (
          <span className="hidden text-[10px] text-suave/50 xl:inline">{t('edition.hint')}</span>
        )}

        {selecionadas.size > 0 && (
          <>
            <span>·</span>
            <span className="text-marca">
              {selecionadas.size === 1
                ? t('grid.selectedOne')
                : t('grid.selectedMany', { n: selecionadas.size })}
            </span>
            <button
              onClick={copiarSelecionadas}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-suave transition hover:bg-painel2 hover:text-texto"
              data-tip={t('grid.copySelectedHint')}
            >
              <Copy size={10} /> {t('grid.copySelected')}
            </button>
            <button
              onClick={compararSelecionadas}
              disabled={selecionadas.size < 2}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              data-tip={
                selecionadas.size < 2
                  ? t('grid.compareNeedTwo')
                  : t('grid.compareSelectedHint')
              }
            >
              <GitCompare size={10} /> {t('grid.compareSelected')}
            </button>
            <button
              onClick={() => setSelecionadas(new Set())}
              className="rounded px-1 py-0.5 text-[10px] text-suave transition hover:bg-painel2 hover:text-texto"
            >
              {t('grid.clearSelection')}
            </button>
          </>
        )}

        {mensagemSelecao && (
          <span className="text-[10px] text-marca">{mensagemSelecao}</span>
        )}

        <label
          className={`flex items-center gap-1.5 text-[10px] ${
            paginavel ? 'cursor-pointer text-suave' : 'text-suave/50'
          }`}
          data-tip={
            paginavel ? t('grid.paginateHint') : t('grid.paginateDisabled')
          }
        >
          <input
            type="checkbox"
            checked={Boolean(paginacao)}
            disabled={!paginavel}
            onChange={(evento) => aoMudarPaginacao(evento.target.checked)}
            className="size-3 accent-[var(--marca)]"
            data-paginar="true"
          />
          {t('grid.paginate')}
        </label>

        {paginacao && (
          <span className="flex items-center gap-1 text-[10px] text-suave">
            <button
              type="button"
              disabled={paginacao.pagina <= 1}
              onClick={() => aoMudarPagina(paginacao.pagina - 1)}
              className="grid size-5 place-items-center rounded border border-borda text-suave transition hover:border-marca hover:text-texto disabled:cursor-default disabled:opacity-30"
              data-tip={t('grid.prevPage')}
              aria-label={t('grid.prevPage')}
            >
              <ChevronLeft size={11} />
            </button>
            <span
              className="min-w-[4.5rem] text-center font-mono"
              data-pagina={paginacao.pagina}
            >
              {t('grid.pageN', { n: paginacao.pagina })}
            </span>
            <button
              type="button"
              disabled={!paginacao.temProxima}
              onClick={() => aoMudarPagina(paginacao.pagina + 1)}
              className="grid size-5 place-items-center rounded border border-borda text-suave transition hover:border-marca hover:text-texto disabled:cursor-default disabled:opacity-30"
              data-tip={t('grid.nextPage')}
              aria-label={t('grid.nextPage')}
            >
              <ChevronRight size={11} />
            </button>
          </span>
        )}

        {mostraLimite && (
          <label
            className={`flex items-center gap-1.5 text-[10px] text-suave ${
              podeAjustarLimite ? '' : 'opacity-70'
            }`}
            data-tip={
              paginacao
                ? t('grid.rowsPerPageHint')
                : podeAjustarLimite
                  ? t('grid.rowLimitHint')
                  : t('grid.rowLimitFromQuery')
            }
          >
            <span>{paginacao ? t('grid.rowsPerPage') : t('grid.rowLimit')}</span>
            <input
              type="number"
              min={0}
              max={10_000_000}
              step={100}
              disabled={!podeAjustarLimite}
              value={podeAjustarLimite ? limiteTexto : String(limiteDeclarado ?? limite)}
              onChange={(evento) => {
                if (!podeAjustarLimite) return
                limiteTextoRef.current = evento.target.value
                setLimiteTexto(evento.target.value)
              }}
              onBlur={() => {
                if (podeAjustarLimite) void aplicarLimite()
              }}
              onKeyDown={(evento) => {
                if (!podeAjustarLimite || evento.key !== 'Enter') return
                evento.preventDefault()
                void aplicarLimite()
              }}
              className="h-5 w-16 rounded border border-borda bg-fundo px-1 text-center text-[10px] text-texto outline-none transition focus:border-marca disabled:cursor-default disabled:opacity-70"
            />
          </label>
        )}

        {resultado.aviso && <span className="text-alerta">{resultado.aviso}</span>}

        <div ref={menuExportarRef} className="relative ml-auto flex items-center">
          <button
            onClick={() => setMenuExportar((valor) => !valor)}
            disabled={resultado.linhas.length === 0 && !alvoInserts}
            className="flex items-center gap-1 rounded border border-borda px-2 py-0.5 text-[10px] uppercase tracking-wide text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
          >
            {t('grid.export')}
            <ChevronDown size={10} />
          </button>

          {menuExportar && (
            <div className="absolute bottom-full right-0 z-20 mb-1 w-44 overflow-hidden rounded-md border border-borda bg-painel py-1 shadow-xl">
              {(['csv', 'xlsx', 'xml', 'txt'] as const).map((formato) => (
                <button
                  key={formato}
                  onClick={() => {
                    exportar(formato)
                    setMenuExportar(false)
                  }}
                  disabled={linhasExportaveis === 0}
                  className="flex w-full items-center px-3 py-1.5 text-left text-[11px] text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
                  data-tip={
                    selecionadas.size > 0
                      ? t('grid.exportSelected', {
                          n: selecionadas.size,
                          formato: formato.toUpperCase()
                        })
                      : t('grid.exportAll', {
                          n: linhasExportaveis,
                          formato: formato.toUpperCase()
                        })
                  }
                >
                  {formato === 'xlsx' ? t('export.excel') : formato.toUpperCase()}
                </button>
              ))}

              <div className="my-1 h-px bg-borda" />

              <button
                onClick={() => {
                  if (!alvoInserts) return
                  setAlvoExportacao(alvoInserts)
                  setMenuExportar(false)
                }}
                disabled={!alvoInserts}
                data-tip={!alvoInserts ? t('inserts.needTable') : t('export.sql')}
                className="flex w-full items-center px-3 py-1.5 text-left text-[11px] text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              >
                {t('export.sql')}
              </button>
            </div>
          )}
        </div>

        {aoAlternarExpandir && (
          <button
            type="button"
            data-resultado-expandir="true"
            aria-pressed={Boolean(expandido)}
            onClick={aoAlternarExpandir}
            title={t(expandido ? 'query.restoreResults' : 'query.expandResults')}
            aria-label={t(expandido ? 'query.restoreResults' : 'query.expandResults')}
            className={`ml-1 grid size-5 shrink-0 place-items-center rounded border border-borda transition hover:border-marca hover:text-texto ${
              expandido ? 'text-marca' : 'text-suave'
            }`}
          >
            {expandido ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
        )}
      </div>

      {alvoExportacao && (
        <DialogoInserts
          perfilId={perfilId}
          banco={alvoExportacao.banco}
          tabela={alvoExportacao.tabela}
          colunas={alvoExportacao.colunas}
          linhas={alvoExportacao.linhas}
          aoFechar={() => setAlvoExportacao(null)}
        />
      )}

      {comparacao && (
        <DialogoCompararLinhas
          colunas={comparacao.colunas}
          linhas={comparacao.linhas}
          aoFechar={() => setComparacao(null)}
        />
      )}

      {dialogoFiltro && (
        <DialogoFiltro
          colunas={resultado.colunas}
          condicoes={filtro.condicoes}
          combinacao={filtro.combinacao}
          aoAplicar={aplicarFiltro}
          aoFechar={() => setDialogoFiltro(false)}
        />
      )}

{menuContexto && (
        <MenuContexto
          x={menuContexto.x}
          y={menuContexto.y}
          itens={itensMenuContexto}
          aoFechar={() => setMenuContexto(null)}
        />
      )}

      {dialogoConteudo && valorDialogoConteudo && (
        <DialogoConteudoCelula
          coluna={resultado.colunas[dialogoConteudo.coluna]?.nome ?? ''}
          tipo={tipoDaColuna(dialogoConteudo.coluna) || undefined}
          valor={valorDialogoConteudo.valor}
          valorNulo={valorDialogoConteudo.valorNulo}
          editavel={colunaEditavel(dialogoConteudo.coluna)}
          binario={ehColunaBlob(dialogoConteudo.coluna)}
          hexCompleto={dialogoConteudo.hex}
          buscandoHex={dialogoConteudo.buscandoHex}
          permiteNull={colunaPermiteNull(dialogoConteudo.coluna)}
          aoFechar={() => {
            const posicao = dialogoConteudo.posicao
            const coluna = dialogoConteudo.coluna
            setDialogoConteudo(null)
            window.setTimeout(() => focarCelula(posicao, coluna), 0)
          }}
          aoConfirmar={confirmarConteudo}
          aoDefinirNull={definirNullDoDialogo}
        />
      )}

      {previa && (
        <DialogoPreviaEdicao
          previa={previa}
          salvando={salvando}
          aoConfirmar={() => {
            const pedido = pedidoPendente.current
            if (pedido) void aplicarPedido(pedido)
          }}
          aoCancelar={() => {
            setPrevia(null)
            pedidoPendente.current = null
          }}
          aoDescartar={() => {
            setPrevia(null)
            pedidoPendente.current = null
            limparPendencias()
            setErroEdicao(null)
          }}
        />
      )}
    </div>
  )
}

// Memoizado: com o SQL ainda no estado do App, cada tecla re-renderiza o
// Painel; sem isto, a grade inteira re-renderizava junto. Todas as props vêm
// estáveis do Painel (callbacks e `origemExecucao` memoizados).
export default memo(GradeResultado)
