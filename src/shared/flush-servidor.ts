import type {
  MarcaServidorFlush,
  ModoFlushTabelas,
  OpcaoFlushServidor,
  PedidoFlushServidor
} from './tipos.ts'

type TuplaVersao = [number, number, number]

export interface InfoServidorFlush {
  versao: string
  marca: MarcaServidorFlush
  major: number | null
  minor: number | null
  patch: number | null
}

export interface SqlFlushMontado {
  sql: string
  trava: boolean
  descricaoTrava?: string
}

export const GRUPOS_OPCOES_FLUSH: Array<{
  id: 'logs' | 'caches' | 'replication' | 'statistics'
  opcoes: OpcaoFlushServidor[]
}> = [
  {
    id: 'logs',
    opcoes: [
      'binary_logs',
      'engine_logs',
      'error_logs',
      'general_logs',
      'slow_logs',
      'logs'
    ]
  },
  {
    id: 'caches',
    opcoes: [
      'privileges',
      'hosts',
      'status',
      'user_resources',
      'optimizer_costs',
      'query_cache',
      'des_key_file',
      'ssl'
    ]
  },
  {
    id: 'replication',
    opcoes: ['relay_logs', 'binary_logs_delete_domain_id']
  },
  {
    id: 'statistics',
    opcoes: [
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
  }
]

export const OPCOES_FLUSH_ORDEM: OpcaoFlushServidor[] =
  GRUPOS_OPCOES_FLUSH.flatMap((grupo) => grupo.opcoes)

export const MODOS_TABELAS_FLUSH: ModoFlushTabelas[] = [
  'todos',
  'selecionadas',
  'trava_global',
  'trava_selecionadas',
  'exportar_selecionadas',
  'trava_global_sem_checkpoint'
]

const OPCOES_VALIDAS = new Set<string>(OPCOES_FLUSH_ORDEM)
const MODOS_VALIDOS = new Set<string>(MODOS_TABELAS_FLUSH)

interface RegraCompat {
  marca: Exclude<MarcaServidorFlush, 'desconhecido'>
  desde?: TuplaVersao
  ate?: TuplaVersao
}

const COMPATIBILIDADE: Record<OpcaoFlushServidor, RegraCompat[]> = {
  binary_logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  engine_logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  error_logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  general_logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  slow_logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  privileges: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  hosts: [
    // O MySQL 8.4 removeu FLUSH HOSTS da sintaxe.
    { marca: 'mysql', ate: [8, 3, 999] },
    { marca: 'mariadb' }
  ],
  status: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  user_resources: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  optimizer_costs: [{ marca: 'mysql', desde: [5, 7, 0] }],
  query_cache: [
    { marca: 'mysql', ate: [5, 7, 999] },
    { marca: 'mariadb' }
  ],
  des_key_file: [
    { marca: 'mysql', ate: [5, 6, 999] },
    { marca: 'mariadb', ate: [12, 999, 999] }
  ],
  ssl: [{ marca: 'mariadb' }],
  relay_logs: [{ marca: 'mysql' }, { marca: 'mariadb' }],
  binary_logs_delete_domain_id: [{ marca: 'mariadb' }],
  client_statistics: [{ marca: 'mariadb' }],
  index_statistics: [{ marca: 'mariadb' }],
  table_statistics: [{ marca: 'mariadb' }],
  user_statistics: [{ marca: 'mariadb' }],
  user_variables: [{ marca: 'mariadb' }],
  query_response_time: [{ marca: 'mariadb' }],
  query_response_time_read: [{ marca: 'mariadb', desde: [11, 5, 0] }],
  query_response_time_write: [{ marca: 'mariadb', desde: [11, 5, 0] }],
  query_response_time_read_write: [{ marca: 'mariadb', desde: [11, 5, 0] }]
}

/**
 * Detecta marca e versão do servidor a partir de `VERSION()`. MariaDB antigo
 * pode vir com o prefixo de protocolo `5.5.5-`, que é ignorado.
 */
export function detectarInfoServidorFlush(versao: string): InfoServidorFlush {
  const texto = String(versao ?? '').trim()
  const marca: MarcaServidorFlush = /mariadb/i.test(texto)
    ? 'mariadb'
    : /mysql/i.test(texto) || /^\d+\.\d+/.test(texto)
      ? 'mysql'
      : 'desconhecido'
  let base = texto
  if (marca === 'mariadb' && /^5\.5\.5-/i.test(base)) {
    base = base.slice('5.5.5-'.length)
  }
  const encontrado = base.match(/(\d+)\.(\d+)(?:\.(\d+))?/)
  if (!encontrado) {
    return { versao: texto, marca, major: null, minor: null, patch: null }
  }
  return {
    versao: texto,
    marca,
    major: Number(encontrado[1]),
    minor: Number(encontrado[2]),
    patch: encontrado[3] === undefined ? 0 : Number(encontrado[3])
  }
}

function compararVersao(
  info: InfoServidorFlush,
  alvo: TuplaVersao
): number {
  if (info.major === null || info.minor === null) return 0
  const atual: TuplaVersao = [info.major, info.minor, info.patch ?? 0]
  for (let indice = 0; indice < 3; indice += 1) {
    if (atual[indice] !== alvo[indice]) return atual[indice] - alvo[indice]
  }
  return 0
}

/** Opções cujo comando só existe quando um plugin do MariaDB está instalado. */
export const PLUGIN_OPCAO_FLUSH: Partial<
  Record<OpcaoFlushServidor, string>
> = {
  query_response_time: 'QUERY_RESPONSE_TIME',
  query_response_time_read: 'QUERY_RESPONSE_TIME_READ',
  query_response_time_write: 'QUERY_RESPONSE_TIME_WRITE',
  query_response_time_read_write: 'QUERY_RESPONSE_TIME_READ_WRITE'
}

/**
 * Se o servidor conectado oferece a opção (servidor desconhecido: permite).
 * `pluginsAtivos` é a lista lida de information_schema.PLUGINS; `undefined`
 * significa que não foi possível conferir e a opção segue permitida.
 */
export function opcaoSuportadaFlush(
  opcao: OpcaoFlushServidor,
  info: InfoServidorFlush,
  pluginsAtivos?: string[]
): boolean {
  if (info.marca === 'desconhecido' || info.major === null) return true
  const regra = COMPATIBILIDADE[opcao]?.find((item) => item.marca === info.marca)
  if (!regra) return false
  if (regra.desde && compararVersao(info, regra.desde) < 0) return false
  if (regra.ate && compararVersao(info, regra.ate) > 0) return false
  const plugin = PLUGIN_OPCAO_FLUSH[opcao]
  if (plugin && pluginsAtivos && !pluginsAtivos.includes(plugin)) return false
  return true
}

/** Plugin exigido pela opção quando o comando depende de plugin. */
export function pluginOpcionalFlush(
  opcao: OpcaoFlushServidor
): string | undefined {
  return PLUGIN_OPCAO_FLUSH[opcao]
}

export function modoFlushPrecisaLista(modo: ModoFlushTabelas): boolean {
  return (
    modo === 'selecionadas' ||
    modo === 'trava_selecionadas' ||
    modo === 'exportar_selecionadas'
  )
}

export function modoTabelaSuportadoFlush(
  modo: ModoFlushTabelas,
  info: InfoServidorFlush
): boolean {
  if (info.marca === 'desconhecido' || info.major === null) return true
  if (modo === 'trava_global_sem_checkpoint') return info.marca === 'mariadb'
  if (modo === 'exportar_selecionadas' && info.marca === 'mysql') {
    return compararVersao(info, [5, 6, 0]) >= 0
  }
  return true
}

export function suportaEscopoStatusFlush(info: InfoServidorFlush): boolean {
  return (
    info.marca === 'mariadb' &&
    info.major !== null &&
    compararVersao(info, [11, 5, 0]) >= 0
  )
}

/** MariaDB antigo não aceita `FOR CHANNEL`; usa o nome direto depois de RELAY LOGS. */
export function relayLogsUsaForChannel(info: InfoServidorFlush): boolean {
  if (info.marca !== 'mariadb' || info.major === null) return true
  return compararVersao(info, [10, 7, 0]) >= 0
}

export function identificadorFlush(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

function literalFlush(texto: string): string {
  return `'${texto.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
}

export function interpretarDominiosGtid(texto: string): {
  dominios: number[]
  invalido: boolean
} {
  const partes = String(texto ?? '')
    .split(',')
    .map((parte) => parte.trim())
    .filter(Boolean)
  if (partes.length === 0) return { dominios: [], invalido: false }
  const dominios: number[] = []
  for (const parte of partes) {
    if (!/^\d+$/.test(parte)) return { dominios: [], invalido: true }
    const numero = Number(parte)
    if (!Number.isSafeInteger(numero) || numero < 0 || numero > 4294967295) {
      return { dominios: [], invalido: true }
    }
    if (!dominios.includes(numero)) dominios.push(numero)
  }
  return { dominios, invalido: false }
}

function normalizarTabelas(tabelas: unknown): string[] {
  if (!Array.isArray(tabelas)) return []
  const unicas: string[] = []
  for (const item of tabelas) {
    const nome = String(item ?? '').trim()
    if (nome && !unicas.includes(nome)) unicas.push(nome)
  }
  return unicas
}

const SQL_OPCOES: Record<
  Exclude<
    OpcaoFlushServidor,
    'relay_logs' | 'binary_logs_delete_domain_id' | 'status'
  >,
  string
> = {
  binary_logs: 'BINARY LOGS',
  engine_logs: 'ENGINE LOGS',
  error_logs: 'ERROR LOGS',
  general_logs: 'GENERAL LOGS',
  slow_logs: 'SLOW LOGS',
  logs: 'LOGS',
  privileges: 'PRIVILEGES',
  hosts: 'HOSTS',
  user_resources: 'USER_RESOURCES',
  optimizer_costs: 'OPTIMIZER_COSTS',
  query_cache: 'QUERY CACHE',
  des_key_file: 'DES_KEY_FILE',
  ssl: 'SSL',
  client_statistics: 'CLIENT_STATISTICS',
  index_statistics: 'INDEX_STATISTICS',
  table_statistics: 'TABLE_STATISTICS',
  user_statistics: 'USER_STATISTICS',
  user_variables: 'USER_VARIABLES',
  query_response_time: 'QUERY_RESPONSE_TIME',
  query_response_time_read: 'QUERY_RESPONSE_TIME_READ',
  query_response_time_write: 'QUERY_RESPONSE_TIME_WRITE',
  query_response_time_read_write: 'QUERY_RESPONSE_TIME_READ_WRITE'
}

function erro(codigo: string): never {
  throw new Error(codigo)
}

/**
 * Valida o pedido e monta o SQL real do FLUSH. Erros usam códigos `flush.err.*`
 * que o processo principal traduz para o idioma atual.
 */
export function montarSqlFlush(
  pedido: Omit<PedidoFlushServidor, 'conexaoId'>,
  versaoServidor = '',
  pluginsAtivos?: string[]
): SqlFlushMontado {
  const info = detectarInfoServidorFlush(versaoServidor)
  const local = pedido.local === true ? 'LOCAL ' : ''

  if (pedido.modo === 'tabelas') {
    const modo = pedido.modoTabelas ?? 'todos'
    if (!MODOS_VALIDOS.has(modo)) erro('flush.err.invalidOption')
    if (!modoTabelaSuportadoFlush(modo, info)) erro('flush.err.unsupported')

    const tabelas = normalizarTabelas(pedido.tabelas)
    if (modoFlushPrecisaLista(modo) && tabelas.length === 0) {
      erro('flush.err.noTable')
    }

    let clausula = 'TABLES'
    if (modoFlushPrecisaLista(modo)) {
      clausula += ` ${tabelas.map(identificadorFlush).join(', ')}`
    }
    if (modo === 'trava_global') {
      clausula += ' WITH READ LOCK'
    } else if (modo === 'trava_selecionadas') {
      clausula += ' WITH READ LOCK'
    } else if (modo === 'exportar_selecionadas') {
      clausula += ' FOR EXPORT'
    } else if (modo === 'trava_global_sem_checkpoint') {
      clausula += ' WITH READ LOCK AND DISABLE CHECKPOINT'
    }

    const trava =
      modo === 'trava_global' ||
      modo === 'trava_selecionadas' ||
      modo === 'exportar_selecionadas' ||
      modo === 'trava_global_sem_checkpoint'

    return {
      sql: `FLUSH ${local}${clausula}`,
      trava,
      descricaoTrava: trava ? `${modo}:${tabelas.join(',')}` : undefined
    }
  }

  const selecionadas = new Set<string>()
  for (const item of Array.isArray(pedido.opcoes) ? pedido.opcoes : []) {
    const opcao = String(item ?? '')
    if (!OPCOES_VALIDAS.has(opcao)) erro('flush.err.invalidOption')
    selecionadas.add(opcao)
  }
  if (selecionadas.size === 0) erro('flush.err.noOption')
  if (
    selecionadas.has('binary_logs') &&
    selecionadas.has('binary_logs_delete_domain_id')
  ) {
    erro('flush.err.conflict')
  }

  const ordenadas = OPCOES_FLUSH_ORDEM.filter((opcao) =>
    selecionadas.has(opcao)
  )
  for (const opcao of ordenadas) {
    if (!opcaoSuportadaFlush(opcao, info, pluginsAtivos)) {
      erro('flush.err.unsupported')
    }
  }

  let dominios: number[] = []
  if (selecionadas.has('binary_logs_delete_domain_id')) {
    const bruto = Array.isArray(pedido.dominiosDelete)
      ? pedido.dominiosDelete
      : []
    if (bruto.length === 0) erro('flush.err.noDomain')
    const unicos = new Set<number>()
    for (const item of bruto) {
      const numero = Number(item)
      if (
        !Number.isInteger(numero) ||
        numero < 0 ||
        numero > 4294967295
      ) {
        erro('flush.err.invalidDomain')
      }
      unicos.add(numero)
    }
    dominios = [...unicos].sort((a, b) => a - b)
  }

  const canal = String(pedido.canalRelay ?? '').trim()
  if (selecionadas.has('relay_logs') && canal) {
    if (canal.length > 128 || /[\u0000-\u001f]/.test(canal)) {
      erro('flush.err.invalidChannel')
    }
  }

  const escopoStatus = pedido.escopoStatus
  if (
    escopoStatus !== undefined &&
    escopoStatus !== 'global' &&
    escopoStatus !== 'session'
  ) {
    erro('flush.err.invalidOption')
  }

  const partes: string[] = []
  for (const opcao of ordenadas) {
    if (opcao === 'relay_logs') {
      let parte = 'RELAY LOGS'
      if (canal) {
        parte += relayLogsUsaForChannel(info)
          ? ` FOR CHANNEL ${literalFlush(canal)}`
          : ` ${literalFlush(canal)}`
      }
      partes.push(parte)
      continue
    }
    if (opcao === 'binary_logs_delete_domain_id') {
      partes.push(`BINARY LOGS DELETE_DOMAIN_ID=(${dominios.join(', ')})`)
      continue
    }
    if (opcao === 'status') {
      if (
        escopoStatus &&
        suportaEscopoStatusFlush(info)
      ) {
        partes.push(`${escopoStatus.toUpperCase()} STATUS`)
      } else {
        partes.push('STATUS')
      }
      continue
    }
    partes.push(SQL_OPCOES[opcao])
  }

  return {
    sql: `FLUSH ${local}${partes.join(', ')}`,
    trava: false,
    descricaoTrava: undefined
  }
}
