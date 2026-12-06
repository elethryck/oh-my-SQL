import { obter } from './sessoes'
import type { ColunaTabela, EsquemaCompletacao, ObjetoBanco, TipoObjeto } from '../../shared/tipos'

const ESQUEMAS_SISTEMA = new Set([
  'information_schema',
  'performance_schema',
  'mysql',
  'sys'
])

export function ehEsquemaSistema(nome: string): boolean {
  return ESQUEMAS_SISTEMA.has(nome.toLowerCase())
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
