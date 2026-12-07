import { obter } from './sessoes'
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
  const { conexao } = obter(perfilId)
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
  const { conexao } = obter(perfilId)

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

  const [triggers] = await conexao.query({
    sql: `SELECT TRIGGER_NAME AS nome
            FROM information_schema.TRIGGERS
           WHERE TRIGGER_SCHEMA = ? AND EVENT_OBJECT_TABLE = ?
           ORDER BY TRIGGER_NAME`,
    values: [banco, tabela]
  })

  return {
    colunas: (colunas as Array<Record<string, unknown>>).map((linha) => ({
      nome: String(linha.nome),
      tipo: String(linha.tipo),
      nulo: String(linha.nulo).toUpperCase() === 'YES',
      chave: String(linha.chave ?? '')
    })) as ColunaArvore[],
    indices: [...mapa.values()],
    triggers: (triggers as Array<Record<string, unknown>>).map((linha) => String(linha.nome))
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

function tipoDeTabela(bruto: string): TipoObjeto {
  return bruto.toUpperCase().includes('VIEW') ? 'view' : 'tabela'
}

export async function listarObjetos(perfilId: string, banco: string): Promise<ObjetoBanco[]> {
  const { conexao } = obter(perfilId)
  const objetos: ObjetoBanco[] = []

  const [tabelas] = await conexao.query({
    sql: `SELECT TABLE_NAME, TABLE_TYPE, ENGINE, TABLE_ROWS, TABLE_COMMENT
            FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = ?
           ORDER BY TABLE_NAME`,
    values: [banco]
  })

  for (const linha of tabelas as Array<Record<string, unknown>>) {
    objetos.push({
      nome: String(linha.TABLE_NAME),
      tipo: tipoDeTabela(String(linha.TABLE_TYPE)),
      motor: linha.ENGINE ? String(linha.ENGINE) : undefined,
      linhasAproximadas: linha.TABLE_ROWS === null ? undefined : Number(linha.TABLE_ROWS),
      comentario: String(linha.TABLE_COMMENT || '') || undefined
    })
  }

  const [rotinas] = await conexao.query({
    sql: `SELECT ROUTINE_NAME, ROUTINE_TYPE
            FROM information_schema.ROUTINES
           WHERE ROUTINE_SCHEMA = ?
           ORDER BY ROUTINE_NAME`,
    values: [banco]
  })

  for (const linha of rotinas as Array<Record<string, unknown>>) {
    const tipo = String(linha.ROUTINE_TYPE).toUpperCase() === 'FUNCTION' ? 'funcao' : 'procedimento'
    objetos.push({ nome: String(linha.ROUTINE_NAME), tipo })
  }

  const [triggers] = await conexao.query({
    sql: `SELECT TRIGGER_NAME FROM information_schema.TRIGGERS
           WHERE TRIGGER_SCHEMA = ? ORDER BY TRIGGER_NAME`,
    values: [banco]
  })

  for (const linha of triggers as Array<Record<string, unknown>>) {
    objetos.push({ nome: String(linha.TRIGGER_NAME), tipo: 'trigger' })
  }

  const [eventos] = await conexao.query({
    sql: `SELECT EVENT_NAME FROM information_schema.EVENTS
           WHERE EVENT_SCHEMA = ? ORDER BY EVENT_NAME`,
    values: [banco]
  })

  for (const linha of eventos as Array<Record<string, unknown>>) {
    objetos.push({ nome: String(linha.EVENT_NAME), tipo: 'evento' })
  }

  return objetos
}

export async function listarColunas(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<ColunaTabela[]> {
  const { conexao } = obter(perfilId)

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
  const { conexao } = obter(perfilId)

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
