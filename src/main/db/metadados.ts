import { obter, obterMeta } from './sessoes'
import type {
  ColunaArvore,
  ColunaTabela,
  ContagemTabela,
  DetalhesTabela,
  EsquemaCompletacao,
  IndiceArvore,
  ObjetoBanco,
  RotinaLocalizada,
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
  const verbo = VERBO_CRIACAO[tipo]
  if (!verbo) throw new Error(`Tipo de objeto inválido: ${String(tipo)}`)
  const conexao = obterMeta(perfilId)
  const identificador = `\`${banco.replace(/`/g, '``')}\`.\`${nome.replace(/`/g, '``')}\``

  const [linhas] = await conexao.query({
    sql: `SHOW CREATE ${verbo} ${identificador}`,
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

/** Mesmo escape do designer: nome de tabela como padrão `LIKE` literal. */
function padraoLike(nome: string): string {
  return nome.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

export async function detalhesTabela(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<DetalhesTabela> {
  const conexao = obterMeta(perfilId)

  // As três consultas são independentes: em paralelo no pool, expandir a
  // tabela custa ~1 RTT em vez de 3 sequenciais (decisivo em servidor lento).
  const [[colunas], [indicesBrutos], [triggersBrutos]] = await Promise.all([
    conexao.query({
      sql: `SELECT COLUMN_NAME AS nome, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo,
                 COLUMN_KEY AS chave
            FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
      values: [banco, tabela]
    }),
    conexao.query({
      sql: `SELECT INDEX_NAME AS nome, NON_UNIQUE AS naoUnico, COLUMN_NAME AS coluna
            FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
      values: [banco, tabela]
    }),
    conexao.query({
      sql: `SHOW TRIGGERS FROM ${identificador(banco)} LIKE ?`,
      values: [padraoLike(tabela)]
    })
  ])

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
const CACHE_CONTAGENS_MS = 60_000
const cacheObjetos = new Map<string, CacheObjetos>()
const cacheComplementos = new Map<string, CacheObjetos>()
const cacheParametrosRotinas = new Map<
  string,
  { valor: Record<string, string[]>; expira: number }
>()
const parametrosRotinasEmVoo = new Map<string, Promise<Record<string, string[]>>>()
const geracaoParametrosRotinas = new Map<string, number>()
const cacheContagens = new Map<
  string,
  { valor: Record<string, ContagemTabela>; expira: number }
>()
const objetosEmVoo = new Map<string, Promise<ObjetoBanco[]>>()
const complementosEmVoo = new Map<string, Promise<ObjetoBanco[]>>()
const contagensEmVoo = new Map<string, Promise<Record<string, ContagemTabela>>>()
const geracaoObjetos = new Map<string, number>()
const geracaoComplementos = new Map<string, number>()
const geracaoContagens = new Map<string, number>()
const cacheEsquema = new Map<string, { valor: EsquemaCompletacao; expira: number }>()
const esquemaEmVoo = new Map<string, Promise<EsquemaCompletacao>>()
const geracaoEsquema = new Map<string, number>()
const cacheColunas = new Map<string, { valor: ColunaTabela[]; expira: number }>()
const colunasEmVoo = new Map<string, Promise<ColunaTabela[]>>()
const geracaoColunas = new Map<string, number>()

async function carregarObjetos(
  perfilId: string,
  banco: string
): Promise<ObjetoBanco[]> {
  const conexao = obterMeta(perfilId)

  // SHOW FULL TABLES é rápido e entrega o que a árvore precisa para abrir.
  // Rotinas/eventos/triggers e os contadores entram em segundo plano.
  const [resultadoTabelas] = await conexao.query({
    sql: `SHOW FULL TABLES FROM ${identificador(banco)}`
  })

  const objetos: ObjetoBanco[] = []

  for (const linha of resultadoTabelas as Array<Record<string, unknown>>) {
    const chaves = Object.keys(linha)
    const nome = String(linha[chaves[0]] ?? '')
    if (!nome) continue

    const tipo = String(
      linha.Table_type ?? linha.table_type ?? linha[chaves[1]] ?? ''
    ).toUpperCase()
    objetos.push({ nome, tipo: tipo.includes('VIEW') ? 'view' : 'tabela' })
  }

  objetos.sort((a, b) => a.nome.localeCompare(b.nome))
  return objetos
}

async function carregarComplementos(
  perfilId: string,
  banco: string
): Promise<ObjetoBanco[]> {
  const conexao = obterMeta(perfilId)

  // Uma falha em ROUTINES/EVENTS (permissão, system tables desatualizadas)
  // não pode esconder triggers/eventos que ainda podem ser lidos.
  const vazio = (): [unknown[], unknown[]] => [[], []]
  const [resultadoRotinas, resultadoEventos, resultadoTriggers] =
    await Promise.all([
      conexao
        .query({
          sql: `SELECT ROUTINE_NAME AS nome, ROUTINE_TYPE AS tipo
                  FROM information_schema.ROUTINES
                 WHERE ROUTINE_SCHEMA = ?`,
          values: [banco]
        })
        .catch(() => vazio()),
      conexao
        .query({
          sql: `SELECT EVENT_NAME AS nome, STATUS AS status
                  FROM information_schema.EVENTS
                 WHERE EVENT_SCHEMA = ?`,
          values: [banco]
        })
        .catch(() => vazio()),
      conexao
        .query({ sql: `SHOW TRIGGERS FROM ${identificador(banco)}` })
        .catch(() => vazio())
    ])

  const objetos: ObjetoBanco[] = []

  for (const linha of resultadoRotinas[0] as Array<Record<string, unknown>>) {
    const nome = String(linha.nome ?? '')
    if (!nome) continue
    objetos.push({
      nome,
      tipo: String(linha.tipo ?? '').toUpperCase() === 'FUNCTION' ? 'funcao' : 'procedimento'
    })
  }

  for (const linha of resultadoEventos[0] as Array<Record<string, unknown>>) {
    const nome = String(linha.nome ?? '')
    if (!nome) continue
    objetos.push({
      nome,
      tipo: 'evento',
      status: linha.status ? String(linha.status) : undefined
    })
  }

  for (const linha of resultadoTriggers[0] as Array<Record<string, unknown>>) {
    const nome = String(linha.Trigger ?? linha.TRIGGER ?? linha.trigger ?? '')
    if (nome) objetos.push({ nome, tipo: 'trigger' })
  }

  objetos.sort((a, b) => a.nome.localeCompare(b.nome))
  return objetos
}

/**
 * Contadores de linhas por tabela. Consulta pesada (SHOW TABLE STATUS), então
 * roda em segundo plano e tem cache próprio; a árvore abre antes dos números.
 */
export async function contagensTabelas(
  perfilId: string,
  banco: string,
  forcar = false
): Promise<Record<string, ContagemTabela>> {
  const chave = `${perfilId}:${banco}`

  if (!forcar) {
    const cache = cacheContagens.get(chave)
    if (cache && cache.expira > Date.now()) return cache.valor

    const emVoo = contagensEmVoo.get(chave)
    if (emVoo) return emVoo
  }

  const geracao = forcar
    ? (geracaoContagens.get(chave) ?? 0) + 1
    : (geracaoContagens.get(chave) ?? 0)
  if (forcar) geracaoContagens.set(chave, geracao)

  const conexao = obterMeta(perfilId)
  let promessa: Promise<Record<string, ContagemTabela>>

  promessa = conexao
    .query({
      sql: `SELECT TABLE_NAME AS nome, TABLE_ROWS AS linhas, ENGINE AS motor
              FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
      values: [banco]
    })
    .then(([linhas]) => {
      const mapa: Record<string, ContagemTabela> = {}

      for (const linha of linhas as Array<{
        nome?: string
        linhas?: number | null
        motor?: string | null
      }>) {
        const nome = String(linha.nome ?? '')
        const valor = linha.linhas
        if (!nome || valor === null || valor === undefined) continue
        // TABLE_ROWS do InnoDB é estimativa das estatísticas do índice (pode
        // diferir do COUNT(*) por centenas); MyISAM/MEMORY mantêm o valor
        // exato no cabeçalho. A interface marca e permite contar exato.
        mapa[nome] = {
          linhas: Number(valor),
          exata: String(linha.motor ?? '').toUpperCase() !== 'INNODB'
        }
      }

      if ((geracaoContagens.get(chave) ?? 0) === geracao) {
        cacheContagens.set(chave, {
          valor: mapa,
          expira: Date.now() + CACHE_CONTAGENS_MS
        })
      }
      return mapa
    })
    .finally(() => {
      if (contagensEmVoo.get(chave) === promessa) contagensEmVoo.delete(chave)
    })

  contagensEmVoo.set(chave, promessa)
  return promessa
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

/** Confere se a concessão cobre a rotina e se traz os privilégios de edição. */
function privilegiosDaRotina(
  concessao: string,
  banco: string,
  nome: string
): { todos: boolean; alterar: boolean; criar: boolean } | null {
  const texto = concessao.replace(/\s+/g, ' ').trim()
  const partes = /^grant\s+(.+?)\s+on\s+(?:procedure\s+|function\s+)?(.+?)\s+to\s/i.exec(
    texto
  )
  if (!partes) return null

  const privilegios = partes[1]
    .split(',')
    .map((item) => item.trim().toUpperCase())

  const limpo = partes[2].replace(/`/g, '').toLowerCase()
  const alvo = `${banco}.${nome}`.toLowerCase()
  const cobre =
    limpo === '*.*' ||
    limpo === alvo ||
    (limpo.endsWith('.*') && limpo.slice(0, -2) === banco.toLowerCase())

  if (!cobre) return null

  return {
    todos: privilegios.includes('ALL PRIVILEGES'),
    alterar: privilegios.includes('ALTER ROUTINE'),
    criar: privilegios.includes('CREATE ROUTINE')
  }
}

/**
 * Localiza uma função/procedure pelo nome no banco e diz se o usuário atual
 * pode editá-la. A checagem é por `SHOW GRANTS` (ALL PRIVILEGES ou
 * ALTER/CREATE ROUTINE no escopo global, do banco ou da rotina); papéis que
 * escondem privilégios do `SHOW GRANTS` podem resultar em falso negativo.
 */
export async function localizarRotina(
  perfilId: string,
  banco: string,
  nome: string
): Promise<RotinaLocalizada | null> {
  const conexao = obterMeta(perfilId)
  const [linhas] = await conexao.query({
    sql: `SELECT ROUTINE_TYPE
            FROM information_schema.ROUTINES
           WHERE ROUTINE_SCHEMA = ? AND ROUTINE_NAME = ?
           LIMIT 1`,
    values: [banco, nome]
  })

  const registro = (linhas as Array<{ ROUTINE_TYPE?: string }>)[0]
  if (!registro?.ROUTINE_TYPE) return null

  let permiteEditar = false

  try {
    const [grants] = await conexao.query({
      sql: 'SHOW GRANTS',
      rowsAsArray: true
    })

    let alterar = false
    let criar = false

    for (const linha of grants as unknown as string[][]) {
      const concedido = privilegiosDaRotina(String(linha[0] ?? ''), banco, nome)
      if (!concedido) continue
      if (concedido.todos) {
        permiteEditar = true
        break
      }
      alterar ||= concedido.alterar
      criar ||= concedido.criar
    }

    permiteEditar ||= alterar && criar
  } catch {
    permiteEditar = false
  }

  return {
    nome,
    tipo: registro.ROUTINE_TYPE.toUpperCase() === 'FUNCTION' ? 'funcao' : 'procedimento',
    permiteEditar
  }
}

/**
 * Estado global do event_scheduler do servidor (ON/OFF/DISABLED). É uma
 * variável de sessão global, não o STATUS de cada evento; o grupo Events mostra
 * os dois para deixar claro por que um evento ENABLED pode não rodar.
 */
export async function estadoEventScheduler(perfilId: string): Promise<string | null> {
  const [linhas] = await obterMeta(perfilId).query(
    'SELECT @@global.event_scheduler AS estado'
  )
  const registro = (linhas as Array<{ estado?: string }>)[0]
  return registro?.estado ? String(registro.estado).toUpperCase() : null
}

/**
 * Rotinas, eventos e triggers da base, carregados depois da lista de tabelas.
 * Em bases grandes SHOW TRIGGERS pode levar segundos; a árvore não espera.
 */
export async function listarComplementos(
  perfilId: string,
  banco: string,
  forcar = false
): Promise<ObjetoBanco[]> {
  const chave = `${perfilId}:${banco}`

  if (!forcar) {
    const cache = cacheComplementos.get(chave)
    if (cache && cache.expira > Date.now()) return cache.valor

    const emVoo = complementosEmVoo.get(chave)
    if (emVoo) return emVoo
  }

  const geracao = forcar
    ? (geracaoComplementos.get(chave) ?? 0) + 1
    : (geracaoComplementos.get(chave) ?? 0)
  if (forcar) geracaoComplementos.set(chave, geracao)

  let promessa: Promise<ObjetoBanco[]>
  promessa = carregarComplementos(perfilId, banco)
    .then((valor) => {
      if ((geracaoComplementos.get(chave) ?? 0) === geracao) {
        cacheComplementos.set(chave, {
          valor,
          expira: Date.now() + CACHE_OBJETOS_MS
        })
      }
      return valor
    })
    .finally(() => {
      if (complementosEmVoo.get(chave) === promessa) complementosEmVoo.delete(chave)
    })

  complementosEmVoo.set(chave, promessa)
  return promessa
}

async function carregarParametrosRotinas(
  perfilId: string,
  banco: string
): Promise<Record<string, string[]>> {
  const conexao = obterMeta(perfilId)

  // ORDINAL_POSITION 0 é o retorno da FUNCTION (sem nome/modo); os demais
  // são os parâmetros, na ordem da assinatura.
  const [linhas] = await conexao.query({
    sql: `SELECT r.ROUTINE_NAME AS nome, p.PARAMETER_NAME AS parametro
            FROM information_schema.ROUTINES r
            LEFT JOIN information_schema.PARAMETERS p
              ON p.SPECIFIC_SCHEMA = r.ROUTINE_SCHEMA
             AND p.SPECIFIC_NAME = r.SPECIFIC_NAME
             AND p.ORDINAL_POSITION > 0
           WHERE r.ROUTINE_SCHEMA = ?
           ORDER BY r.ROUTINE_NAME, p.ORDINAL_POSITION`,
    values: [banco],
    rowsAsArray: true
  })

  const mapa: Record<string, string[]> = {}
  for (const linha of linhas as unknown as Array<[string, string | null]>) {
    const [nome, parametro] = linha
    if (!mapa[nome]) mapa[nome] = []
    if (parametro) mapa[nome].push(parametro)
  }
  return mapa
}

/**
 * Nomes dos parâmetros por rotina do banco (para completar CALL/chamadas
 * com a assinatura). Mesmo cache/TTL dos complementos.
 */
export async function listarParametrosRotinas(
  perfilId: string,
  banco: string
): Promise<Record<string, string[]>> {
  const chave = `${perfilId}:${banco}`

  const cache = cacheParametrosRotinas.get(chave)
  if (cache && cache.expira > Date.now()) return cache.valor

  const emVoo = parametrosRotinasEmVoo.get(chave)
  if (emVoo) return emVoo

  const geracao = geracaoParametrosRotinas.get(chave) ?? 0
  let promessa: Promise<Record<string, string[]>>
  promessa = carregarParametrosRotinas(perfilId, banco)
    .then((valor) => {
      if ((geracaoParametrosRotinas.get(chave) ?? 0) === geracao) {
        cacheParametrosRotinas.set(chave, {
          valor,
          expira: Date.now() + CACHE_OBJETOS_MS
        })
      }
      return valor
    })
    .finally(() => {
      if (parametrosRotinasEmVoo.get(chave) === promessa) {
        parametrosRotinasEmVoo.delete(chave)
      }
    })

  parametrosRotinasEmVoo.set(chave, promessa)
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

  for (const chave of [...cacheComplementos.keys()]) {
    if (!chave.startsWith(prefixo)) continue
    cacheComplementos.delete(chave)
    geracaoComplementos.set(chave, (geracaoComplementos.get(chave) ?? 0) + 1)
  }

  for (const chave of [...cacheContagens.keys()]) {
    if (!chave.startsWith(prefixo)) continue
    cacheContagens.delete(chave)
    geracaoContagens.set(chave, (geracaoContagens.get(chave) ?? 0) + 1)
  }

  for (const chave of [...cacheParametrosRotinas.keys()]) {
    if (!chave.startsWith(prefixo)) continue
    cacheParametrosRotinas.delete(chave)
    geracaoParametrosRotinas.set(chave, (geracaoParametrosRotinas.get(chave) ?? 0) + 1)
  }

  for (const chave of [...cacheEsquema.keys()]) {
    if (!chave.startsWith(prefixo)) continue
    cacheEsquema.delete(chave)
    geracaoEsquema.set(chave, (geracaoEsquema.get(chave) ?? 0) + 1)
  }

  for (const chave of [...cacheColunas.keys()]) {
    if (!chave.startsWith(prefixo)) continue
    cacheColunas.delete(chave)
    geracaoColunas.set(chave, (geracaoColunas.get(chave) ?? 0) + 1)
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

async function carregarColunas(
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
 * Colunas da tabela (designer/edição) com o mesmo cache de 60 s + dedup das
 * listas da árvore: abrir o designer ou editar a mesma tabela repetidamente
 * não repete a consulta. `invalidarObjetos` (DDL/reconexão) limpa junto.
 */
export async function listarColunas(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<ColunaTabela[]> {
  const chave = `${perfilId}:${banco}:${tabela}`

  const cache = cacheColunas.get(chave)
  if (cache && cache.expira > Date.now()) return cache.valor

  const emVoo = colunasEmVoo.get(chave)
  if (emVoo) return emVoo

  const geracao = geracaoColunas.get(chave) ?? 0
  let promessa: Promise<ColunaTabela[]>
  promessa = carregarColunas(perfilId, banco, tabela)
    .then((valor) => {
      if ((geracaoColunas.get(chave) ?? 0) === geracao) {
        cacheColunas.set(chave, { valor, expira: Date.now() + CACHE_OBJETOS_MS })
      }
      return valor
    })
    .finally(() => {
      if (colunasEmVoo.get(chave) === promessa) colunasEmVoo.delete(chave)
    })

  colunasEmVoo.set(chave, promessa)
  return promessa
}

/**
 * Mapa completo de tabelas e colunas de uma base, para o autocomplete do
 * editor. Uma consulta só, porque cada base pode ter centenas de tabelas.
 * Cache de 60 s + dedup no processo principal (o renderer também cacheia por
 * sessão): reconectar, trocar de janela ou reabrir o autocomplete não repete
 * a varredura completa de `information_schema.COLUMNS`.
 */
export async function listarEsquemaCompleto(
  perfilId: string,
  banco: string
): Promise<EsquemaCompletacao> {
  const chave = `${perfilId}:${banco}`

  const cache = cacheEsquema.get(chave)
  if (cache && cache.expira > Date.now()) return cache.valor

  const emVoo = esquemaEmVoo.get(chave)
  if (emVoo) return emVoo

  const geracao = geracaoEsquema.get(chave) ?? 0
  let promessa: Promise<EsquemaCompletacao>
  promessa = carregarEsquemaCompleto(perfilId, banco)
    .then((valor) => {
      if ((geracaoEsquema.get(chave) ?? 0) === geracao) {
        cacheEsquema.set(chave, { valor, expira: Date.now() + CACHE_OBJETOS_MS })
      }
      return valor
    })
    .finally(() => {
      if (esquemaEmVoo.get(chave) === promessa) esquemaEmVoo.delete(chave)
    })

  esquemaEmVoo.set(chave, promessa)
  return promessa
}

async function carregarEsquemaCompleto(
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
