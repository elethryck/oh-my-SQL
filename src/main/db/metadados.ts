import { obter, obterMeta } from './sessoes'
import type {
  ColunaArvore,
  ColunaTabela,
  DetalhesTabela,
  EsquemaCompletacao,
  IndiceArvore,
  ObjetoBanco,
  TipoObjeto
} from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { identificador } from '../dump/sql'
import { idiomaAtual } from '../config'

const VERBO_CRIACAO: Record<TipoObjeto, string> = {
  tabela: 'TABLE',
  view: 'VIEW',
  procedimento: 'PROCEDURE',
  funcao: 'FUNCTION',
  trigger: 'TRIGGER',
  evento: 'EVENT'
}

/** Texto de criação de um objeto, como o servidor o armazena. */
export async function obterDefinicao(
  perfilId: string,
  banco: string,
  tipo: TipoObjeto,
  nome: string
): Promise<string> {
  const conexao = obterMeta(perfilId)
  const identificador = `\`${banco.replace(/`/g, '``')}\`.\`${nome.replace(/`/g, '``')}\``

  const [linhas] = await conexao.query({
    sql: `SHOW CREATE ${VERBO_CRIACAO[tipo]} ${identificador}`,
    rowsAsArray: true
  })

  const registro = (linhas as unknown[][])[0]
  if (!registro) {
    throw new Error(
      traduzir(idiomaAtual(), 'error.noDefinition', { name: `${banco}.${nome}` })
    )
  }

  // A coluna de DDL é a única que começa com CREATE; as demais são metadados
  // (sql_mode, charset, collation) e podem conter a palavra por acidente.
  const valores = registro.slice(1).map((valor) => String(valor ?? ''))
  const definicao = valores.find((valor) => /^CREATE\b/i.test(valor.trim()))

  if (!definicao) {
    throw new Error(
      traduzir(idiomaAtual(), 'error.definitionNotFound', { name: `${banco}.${nome}` })
    )
  }

  return definicao
}

const ESQUEMAS_SISTEMA = new Set([
  'information_schema',
  'performance_schema',
  'mysql',
  'sys'
])

export async function detalhesTabela(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<DetalhesTabela> {
  const conexao = obterMeta(perfilId)

  const [colunas] = await conexao.query({
    sql: `SELECT COLUMN_NAME AS nome, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo,
                 COLUMN_KEY AS chave
            FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
    values: [banco, tabela]
  })

  const [indicesBrutos] = await conexao.query({
    sql: `SELECT INDEX_NAME AS nome, NON_UNIQUE AS naoUnico, COLUMN_NAME AS coluna
            FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    values: [banco, tabela]
  })

  const mapa = new Map<string, IndiceArvore>()

  for (const linha of indicesBrutos as Array<Record<string, unknown>>) {
    const nome = String(linha.nome)
    const atual =
      mapa.get(nome) ??
      ({
        nome,
        colunas: [],
        unico: Number(linha.naoUnico) === 0,
        primario: nome === 'PRIMARY'
      } as IndiceArvore)

    atual.colunas.push(String(linha.coluna))
    mapa.set(nome, atual)
  }

  const [triggersBrutos] = await conexao.query({
    sql: `SHOW TRIGGERS FROM ${identificador(banco)}`
  })

  const triggers = (triggersBrutos as Array<Record<string, unknown>>)
    .filter((linha) => String(linha.Table ?? linha.TABLE) === tabela)
    .map((linha) => String(linha.Trigger ?? linha.TRIGGER ?? linha.trigger ?? ''))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))

  return {
    colunas: (colunas as Array<Record<string, unknown>>).map((linha) => ({
      nome: String(linha.nome),
      tipo: String(linha.tipo),
      nulo: String(linha.nulo).toUpperCase() === 'YES',
      chave: String(linha.chave ?? '')
    })) as ColunaArvore[],
    indices: [...mapa.values()],
    triggers
  }
}

export function ehEsquemaSistema(nome: string): boolean {
  return ESQUEMAS_SISTEMA.has(nome.toLowerCase())
}

export async function criarBanco(perfilId: string, nome: string): Promise<string> {
  const limpo = nome.trim()
  if (!limpo) throw new Error(traduzir(idiomaAtual(), 'createDb.errName'))

  const { conexao } = obter(perfilId)
  await conexao.query(`CREATE DATABASE IF NOT EXISTS ${identificador(limpo)}`)
  return limpo
}

export async function listarBancos(perfilId: string): Promise<string[]> {
  const { conexao } = obter(perfilId)
  const [linhas] = await conexao.query({ sql: 'SHOW DATABASES', rowsAsArray: true })
  return (linhas as unknown[][]).map((linha) => String(linha[0]))
}

interface CacheObjetos {
  valor: ObjetoBanco[]
  expira: number
}

const CACHE_OBJETOS_MS = 60_000
const cacheObjetos = new Map<string, CacheObjetos>()
const objetosEmVoo = new Map<string, Promise<ObjetoBanco[]>>()
const geracaoObjetos = new Map<string, number>()

async function carregarObjetos(
  perfilId: string,
  banco: string
): Promise<ObjetoBanco[]> {
  const conexao = obterMeta(perfilId)

  // information_schema.TRIGGERS é caro em bases com centenas de triggers.
  // SHOW TRIGGERS é bem mais rápido e roda junto com a consulta dos demais
  // objetos no pool de metadados.
  const [resultadoObjetos, resultadoTriggers] = await Promise.all([
    conexao.query({
      sql: `SELECT TABLE_NAME AS nome,
                   CASE WHEN TABLE_TYPE LIKE '%VIEW%' THEN 'view' ELSE 'tabela' END AS tipo,
                   ENGINE AS motor,
                   TABLE_ROWS AS linhasAproximadas,
                   TABLE_COMMENT AS comentario,
                   NULL AS status
              FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ?
            UNION ALL
            SELECT ROUTINE_NAME,
                   IF(ROUTINE_TYPE = 'FUNCTION', 'funcao', 'procedimento'),
                   NULL, NULL, NULL, NULL
              FROM information_schema.ROUTINES
             WHERE ROUTINE_SCHEMA = ?
            UNION ALL
            SELECT EVENT_NAME, 'evento', NULL, NULL, NULL, STATUS
              FROM information_schema.EVENTS
             WHERE EVENT_SCHEMA = ?
             ORDER BY tipo, nome`,
      values: [banco, banco, banco]
    }),
    conexao.query({
      sql: `SHOW TRIGGERS FROM ${identificador(banco)}`
    })
  ])

  const objetos: ObjetoBanco[] = (
    resultadoObjetos[0] as Array<Record<string, unknown>>
  ).map((linha) => ({
    nome: String(linha.nome),
    tipo: String(linha.tipo) as TipoObjeto,
    motor: linha.motor ? String(linha.motor) : undefined,
    linhasAproximadas:
      linha.linhasAproximadas === null || linha.linhasAproximadas === undefined
        ? undefined
        : Number(linha.linhasAproximadas),
    comentario: String(linha.comentario || '') || undefined,
    status: linha.status ? String(linha.status) : undefined
  }))

  const triggers: ObjetoBanco[] = []
  for (const linha of resultadoTriggers[0] as Array<Record<string, unknown>>) {
    const nome = String(linha.Trigger ?? linha.TRIGGER ?? linha.trigger ?? '')
    if (nome) triggers.push({ nome, tipo: 'trigger' })
  }
  triggers.sort((a, b) => a.nome.localeCompare(b.nome))
  objetos.push(...triggers)

  return objetos
}

/**
 * Lista os objetos da base. O resultado fica em cache por 60 s para que
 * expandir/recolher e o prefetch em background não repitam a consulta.
 */
export async function listarObjetos(
  perfilId: string,
  banco: string,
  forcar = false
): Promise<ObjetoBanco[]> {
  const chave = `${perfilId}:${banco}`

  if (!forcar) {
    const cache = cacheObjetos.get(chave)
    if (cache && cache.expira > Date.now()) return cache.valor

    const emVoo = objetosEmVoo.get(chave)
    if (emVoo) return emVoo
  }

  const geracao = forcar
    ? (geracaoObjetos.get(chave) ?? 0) + 1
    : (geracaoObjetos.get(chave) ?? 0)

  if (forcar) geracaoObjetos.set(chave, geracao)

  let promessa: Promise<ObjetoBanco[]>
  promessa = carregarObjetos(perfilId, banco)
    .then((valor) => {
      // Uma recarga forçada não pode ser sobrescrita por uma consulta antiga
      // que terminou depois (ex.: prefetch em andamento durante um DDL).
      if ((geracaoObjetos.get(chave) ?? 0) === geracao) {
        cacheObjetos.set(chave, {
          valor,
          expira: Date.now() + CACHE_OBJETOS_MS
        })
      }
      return valor
    })
    .finally(() => {
      if (objetosEmVoo.get(chave) === promessa) objetosEmVoo.delete(chave)
    })

  objetosEmVoo.set(chave, promessa)
  return promessa
}

/**
 * Descarta o cache de objetos de uma conexão (ex.: reconexão com outro
 * usuário, que pode enxergar rotinas/triggers diferentes). Consultas antigas
 * em voo não sobrescrevem o cache por causa da geração.
 */
export function invalidarObjetos(perfilId: string): void {
  const prefixo = `${perfilId}:`

  for (const chave of [...cacheObjetos.keys()]) {
    if (!chave.startsWith(prefixo)) continue
    cacheObjetos.delete(chave)
    geracaoObjetos.set(chave, (geracaoObjetos.get(chave) ?? 0) + 1)
  }
}

/** Pré-carrega metadados em segundo plano, uma base por vez. */
export async function prefetcharObjetos(
  perfilId: string,
  bancos: string[]
): Promise<void> {
  for (const banco of new Set(bancos)) {
    if (!banco || ehEsquemaSistema(banco)) continue
    try {
      await listarObjetos(perfilId, banco)
    } catch {
      // Prefetch é oportunista: erros aparecem quando o usuário abrir a base.
    }
  }
}

export async function listarColunas(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<ColunaTabela[]> {
  const conexao = obterMeta(perfilId)

  const [linhas] = await conexao.query({
    sql: `SELECT COLUMN_NAME AS nome,
                 COLUMN_TYPE AS tipo,
                 IS_NULLABLE AS nulo,
                 COLUMN_KEY AS chave,
                 COLUMN_DEFAULT AS padrao,
                 EXTRA AS extra,
                 COLUMN_COMMENT AS comentario
            FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
    values: [banco, tabela]
  })

  return (linhas as Array<Record<string, unknown>>).map((linha) => ({
    nome: String(linha.nome),
    tipo: String(linha.tipo),
    nulo: String(linha.nulo).toUpperCase() === 'YES',
    chave: String(linha.chave || ''),
    padrao: linha.padrao === null || linha.padrao === undefined ? null : String(linha.padrao),
    extra: String(linha.extra || ''),
    comentario: String(linha.comentario || '')
  }))
}

/**
 * Mapa completo de tabelas e colunas de uma base, para o autocomplete do
 * editor. Uma consulta só, porque cada base pode ter centenas de tabelas.
 */
export async function listarEsquemaCompleto(
  perfilId: string,
  banco: string
): Promise<EsquemaCompletacao> {
  const conexao = obterMeta(perfilId)

  const [linhas] = await conexao.query({
    sql: `SELECT TABLE_NAME, COLUMN_NAME
            FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ?
           ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    values: [banco],
    rowsAsArray: true
  })

  const esquema: EsquemaCompletacao = {}

  for (const linha of linhas as unknown as Array<[string, string]>) {
    const [tabela, coluna] = linha
    if (!esquema[tabela]) esquema[tabela] = []
    esquema[tabela].push(coluna)
  }

  return esquema
}
