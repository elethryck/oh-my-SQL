import type {
  AchadoDiagnosticoTabela,
  AcaoManutencaoTabela,
  CodigoAchadoDiagnostico,
  OpcaoReparo,
  ProfundidadeCheck,
  SeveridadeDiagnostico,
  TabelaDiagnostico
} from './tipos.ts'

/** Engines que aceitam REPAIR TABLE (MySQL/MariaDB). */
const ENGINES_REPARO = new Set(['myisam', 'aria', 'csv', 'archive'])

/** Engines transacionais (ou crash-safe com transações plenas). */
const ENGINES_TRANSACIONAIS = new Set(['innodb', 'xtradb', 'rocksdb'])

export const LIMIAR_FRAGMENTACAO_BYTES = 16 * 1024 * 1024
export const LIMIAR_FRAGMENTACAO_PROPORCAO = 0.2

const REGEX_CORRUPCAO =
  /corrupt|crashed|incorrect key|malformed|record is wrong|wrong record|fatal error|can't find record|duplicate entry/i
const REGEX_STATUS_OK = /^ok$/i
const REGEX_COMENTARIO_CRASH =
  /crashed|corrupt|incorrect key|incorrect file format|malformed|wrong record/i

const OPCAO_CHECK_SQL: Record<ProfundidadeCheck, string> = {
  rapido: 'QUICK',
  padrao: 'MEDIUM',
  completo: 'EXTENDED'
}

const OPCAO_REPARO_SQL: Record<OpcaoReparo, string> = {
  rapido: 'QUICK',
  completo: 'EXTENDED',
  use_frm: 'USE_FRM'
}

export function normalizarEngine(engine: string | null | undefined): string {
  return (engine ?? '').trim().toLowerCase()
}

export function ehEngineTransacional(engine: string | null | undefined): boolean {
  return ENGINES_TRANSACIONAIS.has(normalizarEngine(engine))
}

export function suportaReparo(engine: string | null | undefined): boolean {
  return ENGINES_REPARO.has(normalizarEngine(engine))
}

/**
 * Tabela marcada como crashed/corrompida pode vir com Engine nulo no
 * SHOW TABLE STATUS (o servidor não abriu o engine para informar), mas
 * REPAIR TABLE ainda funciona (ex.: MyISAM marcado como crashed). Só bloqueia
 * quando o engine é conhecido e não suporta reparo (ex.: InnoDB).
 */
export function podeTentarReparo(engine: string | null | undefined): boolean {
  if (engine === null || engine === undefined || engine.trim() === '') {
    return true
  }
  return suportaReparo(engine)
}

export function identificadorSql(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

export function qualificadoSql(banco: string, tabela: string): string {
  return `${identificadorSql(banco)}.${identificadorSql(tabela)}`
}

export function validarProfundidade(valor: unknown): ProfundidadeCheck {
  return valor === 'rapido' || valor === 'padrao' || valor === 'completo'
    ? valor
    : 'padrao'
}

export function validarOpcaoReparo(valor: unknown): OpcaoReparo {
  return valor === 'rapido' || valor === 'completo' || valor === 'use_frm'
    ? valor
    : 'completo'
}

export function ehAcaoManutencao(valor: unknown): valor is AcaoManutencaoTabela {
  return (
    valor === 'verificar' ||
    valor === 'reparar' ||
    valor === 'otimizar' ||
    valor === 'analisar'
  )
}

export function sqlCheckTabela(
  banco: string,
  tabela: string,
  profundidade: ProfundidadeCheck
): string {
  return `CHECK TABLE ${qualificadoSql(banco, tabela)} ${OPCAO_CHECK_SQL[profundidade]}`
}

export function sqlRepararTabela(
  banco: string,
  tabela: string,
  opcao: OpcaoReparo
): string {
  return `REPAIR TABLE ${qualificadoSql(banco, tabela)} ${OPCAO_REPARO_SQL[opcao]}`
}

export function sqlOtimizarTabela(banco: string, tabela: string): string {
  return `OPTIMIZE TABLE ${qualificadoSql(banco, tabela)}`
}

export function sqlAnalisarTabela(banco: string, tabela: string): string {
  return `ANALYZE TABLE ${qualificadoSql(banco, tabela)}`
}

/** Monta o SQL real de uma ação de manutenção para a tabela. */
export function sqlManutencaoTabela(
  banco: string,
  tabela: string,
  acao: AcaoManutencaoTabela,
  opcoes: { profundidade?: ProfundidadeCheck; opcaoReparo?: OpcaoReparo } = {}
): string {
  switch (acao) {
    case 'verificar':
      return sqlCheckTabela(
        banco,
        tabela,
        validarProfundidade(opcoes.profundidade)
      )
    case 'reparar':
      return sqlRepararTabela(
        banco,
        tabela,
        validarOpcaoReparo(opcoes.opcaoReparo)
      )
    case 'otimizar':
      return sqlOtimizarTabela(banco, tabela)
    case 'analisar':
      return sqlAnalisarTabela(banco, tabela)
  }
}

export interface LinhaManutencaoTabela {
  tabela: string
  operacao: string
  /** `status`, `error`, `warning`, `note`, `info`… em minúsculas. */
  tipo: string
  texto: string
}

function campo(
  linha: Record<string, unknown>,
  ...nomes: string[]
): unknown {
  for (const nome of nomes) {
    if (Object.prototype.hasOwnProperty.call(linha, nome)) return linha[nome]
  }
  const minusculas = new Map<string, unknown>()
  for (const [chave, valor] of Object.entries(linha)) {
    minusculas.set(chave.toLowerCase(), valor)
  }
  for (const nome of nomes) {
    const valor = minusculas.get(nome.toLowerCase())
    if (valor !== undefined) return valor
  }
  return undefined
}

/** Normaliza o result set de CHECK/REPAIR/OPTIMIZE/ANALYZE TABLE. */
export function lerLinhasManutencao(linhas: unknown): LinhaManutencaoTabela[] {
  if (!Array.isArray(linhas)) return []
  const saida: LinhaManutencaoTabela[] = []

  for (const item of linhas) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const linha = item as Record<string, unknown>
    const texto = String(
      campo(linha, 'Msg_text', 'msg_text', 'Msg_Text') ?? ''
    ).trim()
    if (!texto) continue
    saida.push({
      tabela: String(campo(linha, 'Table', 'table') ?? '').trim(),
      operacao: String(campo(linha, 'Op', 'op') ?? '')
        .trim()
        .toLowerCase(),
      tipo: String(campo(linha, 'Msg_type', 'msg_type') ?? '')
        .trim()
        .toLowerCase(),
      texto
    })
  }

  return saida
}

/**
 * Traduz as linhas do CHECK TABLE em achados de integridade.
 * `status: OK` não vira achado; erro/corrupção vira `corrupt`/`check_erro`;
 * warning/note/info viram `check_aviso`.
 */
export function classificarResultadoCheck(
  linhas: LinhaManutencaoTabela[]
): AchadoDiagnosticoTabela[] {
  const achados: AchadoDiagnosticoTabela[] = []
  const vistos = new Set<string>()
  const adicionar = (
    codigo: CodigoAchadoDiagnostico,
    severidade: Exclude<SeveridadeDiagnostico, 'ok'>,
    detalhe: string
  ): void => {
    const chave = `${codigo}\u0000${detalhe}`
    if (vistos.has(chave)) return
    vistos.add(chave)
    achados.push({ codigo, severidade, detalhe })
  }

  for (const linha of linhas) {
    if (linha.tipo === 'status' && REGEX_STATUS_OK.test(linha.texto)) continue

    const corrompido = REGEX_CORRUPCAO.test(linha.texto)
    if (linha.tipo === 'error' || corrompido) {
      adicionar(
        corrompido ? 'corrupt' : 'check_erro',
        'erro',
        linha.texto
      )
      continue
    }

    if (
      linha.tipo === 'warning' ||
      linha.tipo === 'note' ||
      linha.tipo === 'info' ||
      linha.tipo === 'status'
    ) {
      adicionar('check_aviso', 'aviso', linha.texto)
    }
  }

  return achados
}

export function severidadeLinhaManutencao(
  linha: LinhaManutencaoTabela
): SeveridadeDiagnostico {
  if (linha.tipo === 'error' || REGEX_CORRUPCAO.test(linha.texto)) return 'erro'
  if (
    linha.tipo === 'warning' ||
    linha.tipo === 'note' ||
    linha.tipo === 'info'
  ) {
    return 'aviso'
  }
  if (linha.tipo === 'status' && REGEX_STATUS_OK.test(linha.texto)) return 'ok'
  return 'ok'
}

export function temFragmentacaoRelevante(tabela: {
  dataBytes: number
  indexBytes: number
  dataFree: number
}): boolean {
  const dados = Math.max(0, tabela.dataBytes) + Math.max(0, tabela.indexBytes)
  const livre = Math.max(0, tabela.dataFree)
  return (
    livre >= LIMIAR_FRAGMENTACAO_BYTES &&
    livre >= dados * LIMIAR_FRAGMENTACAO_PROPORCAO
  )
}

/** Achados derivados dos metadados (SHOW TABLE STATUS/PK), sem CHECK. */
export function achadosMetadados(
  tabela: TabelaDiagnostico
): AchadoDiagnosticoTabela[] {
  const achados: AchadoDiagnosticoTabela[] = []
  const comentario = (tabela.comentarioStatus ?? '').trim()
  if (comentario && REGEX_COMENTARIO_CRASH.test(comentario)) {
    achados.push({ codigo: 'crashed', severidade: 'erro', detalhe: comentario })
  }
  if (tabela.engine && !ehEngineTransacional(tabela.engine)) {
    achados.push({
      codigo: 'engine_nao_transacional',
      severidade: 'aviso',
      detalhe: tabela.engine
    })
  }
  if (tabela.temChavePrimaria === false) {
    achados.push({ codigo: 'sem_pk', severidade: 'aviso' })
  }
  if (temFragmentacaoRelevante(tabela)) {
    achados.push({ codigo: 'fragmentacao', severidade: 'aviso' })
  }
  return achados
}

export interface AvaliacaoTabelaDiagnostico {
  estado: 'pendente' | SeveridadeDiagnostico
  achados: AchadoDiagnosticoTabela[]
  /** Engine conhecido aceita REPAIR, ou engine desconhecido (tenta no servidor). */
  podeReparar: boolean
  /** Há achado de integridade (crash/corrupção) que justifica reparo. */
  temCorrupcao: boolean
}

export function avaliarTabela(
  tabela: TabelaDiagnostico
): AvaliacaoTabelaDiagnostico {
  const achados = [
    ...achadosMetadados(tabela),
    ...(tabela.verificacao?.achados ?? [])
  ]
  const temErro = achados.some((achado) => achado.severidade === 'erro')
  const temAviso = achados.some((achado) => achado.severidade === 'aviso')
  const estado: AvaliacaoTabelaDiagnostico['estado'] = temErro
    ? 'erro'
    : temAviso
      ? 'aviso'
      : tabela.verificacao
        ? 'ok'
        : 'pendente'
  return {
    estado,
    achados,
    podeReparar: podeTentarReparo(tabela.engine),
    temCorrupcao: achados.some(
      (achado) => achado.codigo === 'crashed' || achado.codigo === 'corrupt'
    )
  }
}

export function formatarBytesDiagnostico(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const unidades = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let valor = bytes
  let indice = 0
  while (valor >= 1024 && indice < unidades.length - 1) {
    valor /= 1024
    indice += 1
  }
  const casas = indice === 0 ? 0 : valor >= 10 ? 0 : 1
  return `${valor.toFixed(casas)} ${unidades[indice]}`
}

export type ColunaOrdenacaoDiagnostico =
  | 'tabela'
  | 'engine'
  | 'linhas'
  | 'tamanho'
  | 'estado'
  | 'achados'

export interface OrdenacaoDiagnostico {
  coluna: ColunaOrdenacaoDiagnostico
  direcao: 'asc' | 'desc'
}

const PESO_ESTADO_ORDENACAO: Record<'pendente' | SeveridadeDiagnostico, number> = {
  erro: 0,
  aviso: 1,
  pendente: 2,
  ok: 3
}

function compararTextoOrdenacao(
  a: string,
  b: string,
  fator: number
): number {
  return (
    a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true }) *
    fator
  )
}

/**
 * Ordena a lista exibida no Diagnóstico (asc/desc/sem ordenação na UI).
 * Vazios/engine nulo/linhas nulas ficam sempre no fim, como na grade; empates
 * caem no nome da tabela. Em asc, Estado e Problemas colocam primeiro o que
 * tem mais gravidade (erro → aviso → pendente/OK), útil no diagnóstico.
 */
export function ordenarTabelasDiagnostico(
  tabelas: TabelaDiagnostico[],
  ordenacao: OrdenacaoDiagnostico | null
): TabelaDiagnostico[] {
  if (!ordenacao) return [...tabelas]

  const fator = ordenacao.direcao === 'asc' ? 1 : -1
  const avaliacoes = new Map(
    tabelas.map((tabela) => [tabela.nome, avaliarTabela(tabela)])
  )

  const compararNome = (a: TabelaDiagnostico, b: TabelaDiagnostico): number =>
    a.nome.localeCompare(b.nome, 'pt-BR', {
      sensitivity: 'base',
      numeric: true
    })

  return [...tabelas].sort((a, b) => {
    let comparacao = 0

    switch (ordenacao.coluna) {
      case 'tabela':
        comparacao = compararTextoOrdenacao(a.nome, b.nome, fator)
        break
      case 'engine': {
        const engineA = a.engine?.trim() ? a.engine : null
        const engineB = b.engine?.trim() ? b.engine : null
        if (engineA === null && engineB !== null) return 1
        if (engineA !== null && engineB === null) return -1
        comparacao =
          engineA && engineB
            ? compararTextoOrdenacao(engineA, engineB, fator)
            : 0
        break
      }
      case 'linhas':
        if (a.linhas === null && b.linhas !== null) return 1
        if (a.linhas !== null && b.linhas === null) return -1
        comparacao =
          a.linhas !== null && b.linhas !== null
            ? (a.linhas - b.linhas) * fator
            : 0
        break
      case 'tamanho':
        comparacao =
          (a.dataBytes + a.indexBytes - (b.dataBytes + b.indexBytes)) * fator
        break
      case 'estado': {
        const pesoA = PESO_ESTADO_ORDENACAO[avaliacoes.get(a.nome)?.estado ?? 'pendente']
        const pesoB = PESO_ESTADO_ORDENACAO[avaliacoes.get(b.nome)?.estado ?? 'pendente']
        comparacao = (pesoA - pesoB) * fator
        break
      }
      case 'achados': {
        const achadosA = avaliacoes.get(a.nome)?.achados ?? []
        const achadosB = avaliacoes.get(b.nome)?.achados ?? []
        const rank = (achados: AchadoDiagnosticoTabela[]): number =>
          achados.some((achado) => achado.severidade === 'erro')
            ? 0
            : achados.some((achado) => achado.severidade === 'aviso')
              ? 1
              : 2
        const rankA = rank(achadosA)
        const rankB = rank(achadosB)
        comparacao =
          rankA !== rankB
            ? (rankA - rankB) * fator
            : (achadosB.length - achadosA.length) * fator
        break
      }
    }

    return comparacao !== 0 ? comparacao : compararNome(a, b)
  })
}
