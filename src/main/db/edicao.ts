import type { ResultSetHeader } from 'mysql2/promise'
import { obter } from './sessoes'
import { listarColunas } from './metadados'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import type {
  ColunaTabela,
  ComandoPreviaEdicao,
  EstruturaEdicao,
  LinhaChave,
  PedidoEdicao,
  PreviaEdicao,
  ResultadoEdicao
} from '../../shared/tipos'

/** Identificador MySQL entre crases, com as crases internas duplicadas. */
function identificar(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

function alvo(banco: string, tabela: string): string {
  return `${identificar(banco)}.${identificar(tabela)}`
}

function erro(chave: Parameters<typeof traduzir>[1], valores?: Record<string, string>): Error {
  return new Error(traduzir(idiomaAtual(), chave, valores))
}

/** Colunas e chave primária da tabela editada. */
export async function estrutura(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<EstruturaEdicao> {
  const { conexao } = obter(perfilId)
  // Independentes (pool x sessão principal): em paralelo, não sequenciais.
  const [colunas, [unicos]] = await Promise.all([
    listarColunas(perfilId, banco, tabela),
    conexao.query({
      sql: `SELECT INDEX_NAME AS indice, COLUMN_NAME AS coluna
             FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND NON_UNIQUE = 0
            ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
      values: [banco, tabela]
    })
  ])

  if (colunas.length === 0) {
    throw erro('edition.errNoTable', { name: `${banco}.${tabela}` })
  }

  const indices = new Map<string, string[]>()

  for (const linha of unicos as Array<{ indice: string; coluna: string }>) {
    const nome = String(linha.indice)
    const lista = indices.get(nome) ?? []
    lista.push(String(linha.coluna))
    indices.set(nome, lista)
  }

  return {
    banco,
    tabela,
    colunas,
    chavePrimaria: colunas.filter((coluna) => coluna.chave === 'PRI').map((coluna) => coluna.nome),
    indicesUnicos: [...indices.values()]
  }
}

interface ContextoEdicao {
  banco: string
  tabela: string
  colunas: Map<string, ColunaTabela>
  chavePrimaria: string[]
}

async function contexto(pedido: PedidoEdicao): Promise<ContextoEdicao> {
  const definicao = await estrutura(pedido.perfilId, pedido.banco, pedido.tabela)

  if (definicao.chavePrimaria.length === 0) {
    throw erro('edition.errNoPk', { name: `${pedido.banco}.${pedido.tabela}` })
  }

  return {
    banco: pedido.banco,
    tabela: pedido.tabela,
    colunas: new Map(definicao.colunas.map((coluna) => [coluna.nome, coluna])),
    chavePrimaria: definicao.chavePrimaria
  }
}

function chaveDa(ctx: ContextoEdicao, chave: LinhaChave): string[] {
  return ctx.chavePrimaria.map((coluna) => {
    const valor = chave[coluna]
    if (valor === undefined || valor === null) {
      throw erro('edition.errKeyNull')
    }
    return String(valor)
  })
}

function filtroChave(ctx: ContextoEdicao): string {
  return ctx.chavePrimaria.map((coluna) => `${identificar(coluna)} = ?`).join(' AND ')
}

function colunasValidas(
  ctx: ContextoEdicao,
  valores: LinhaChave
): Array<[string, string | number | null]> {
  return Object.entries(valores).filter(([coluna]) => ctx.colunas.has(coluna))
}

interface Operacao {
  tipo: 'update' | 'insert' | 'delete'
  sql: string
  valores: Array<string | number | null>
}

/** Monta as instruções da grade, já com os placeholders na ordem certa. */
function montarOperacoes(ctx: ContextoEdicao, pedido: PedidoEdicao): Operacao[] {
  const operacoes: Operacao[] = []

  for (const alteracao of pedido.atualizacoes) {
    const valores = colunasValidas(ctx, alteracao.valores)
    if (valores.length === 0) continue

    const sets = valores.map(([coluna]) => `${identificar(coluna)} = ?`).join(', ')

    operacoes.push({
      tipo: 'update',
      sql: `UPDATE ${alvo(ctx.banco, ctx.tabela)} SET ${sets} WHERE ${filtroChave(ctx)}`,
      valores: [...valores.map(([, valor]) => valor), ...chaveDa(ctx, alteracao.chave)]
    })
  }

  for (const linha of pedido.insercoes) {
    const valores = colunasValidas(ctx, linha)

    operacoes.push({
      tipo: 'insert',
      sql:
        valores.length === 0
          ? `INSERT INTO ${alvo(ctx.banco, ctx.tabela)} () VALUES ()`
          : `INSERT INTO ${alvo(ctx.banco, ctx.tabela)} (${valores
              .map(([coluna]) => identificar(coluna))
              .join(', ')}) VALUES (${valores.map(() => '?').join(', ')})`,
      valores: valores.map(([, valor]) => valor)
    })
  }

  for (const chave of pedido.exclusoes) {
    operacoes.push({
      tipo: 'delete',
      sql: `DELETE FROM ${alvo(ctx.banco, ctx.tabela)} WHERE ${filtroChave(ctx)}`,
      valores: chaveDa(ctx, chave)
    })
  }

  return operacoes
}

/** Valor completo (hex) de uma célula BLOB localizada pela chave primária. */
export async function valorCelulaGrande(
  perfilId: string,
  banco: string,
  tabela: string,
  coluna: string,
  chave: LinhaChave,
  /**
   * Hex da prévia (24 bytes) quando a PK não está no resultado (ex.:
   * `SELECT foto FROM sef`): localiza a linha pelo prefixo do valor.
   */
  prefixoHex?: string
): Promise<{ hex: string | null } | null> {
  const temChave =
    chave && Object.keys(chave).length > 0 && Object.values(chave).every((v) => v !== undefined && v !== null)
  const ctx = temChave
    ? await contexto({
        perfilId,
        banco,
        tabela,
        atualizacoes: [],
        insercoes: [],
        exclusoes: []
      })
    : null

  if (!ctx) {
    const definicao = await estrutura(perfilId, banco, tabela)
    if (!definicao.colunas.some((item) => item.nome === coluna)) {
      throw erro('edition.errNoTable', { name: `${banco}.${tabela}` })
    }
  } else if (!ctx.colunas.has(coluna)) {
    throw erro('edition.errNoTable', { name: `${banco}.${tabela}` })
  }

  const { conexao } = obter(perfilId)
  const [linhas] = ctx
    ? await conexao.query({
        sql: `SELECT HEX(${identificar(coluna)}) FROM ${alvo(banco, tabela)} WHERE ${filtroChave(ctx)} LIMIT 1`,
        values: chaveDa(ctx, chave),
        rowsAsArray: true
      })
    : prefixoHex
      ? await conexao.query({
          sql: `SELECT HEX(${identificar(coluna)}) FROM ${alvo(banco, tabela)} WHERE LEFT(HEX(${identificar(coluna)}), ?) = ? LIMIT 1`,
          values: [prefixoHex.length, prefixoHex],
          rowsAsArray: true
        })
      : []

  const linha = (linhas as unknown as Array<[string | null]>)[0]
  if (!linha) return null
  return { hex: linha[0] }
}

/**
 * Aplica atualizações, inserções e exclusões pendentes em uma única transação.
 * Toda linha é localizada pela chave primária original; a função nunca aceita
 * um filtro arbitrário, para não repetir o risco de um UPDATE amplo.
 */
export async function aplicar(pedido: PedidoEdicao): Promise<ResultadoEdicao> {
  const ctx = await contexto(pedido)
  const operacoes = montarOperacoes(ctx, pedido)

  if (operacoes.length === 0) return { atualizadas: 0, inseridas: 0, excluidas: 0 }

  const { conexao } = obter(pedido.perfilId)
  let atualizadas = 0
  let inseridas = 0
  let excluidas = 0
  const avisos = new Set<string>()
  const comandos: string[] = []

  await conexao.beginTransaction()

  try {
    for (const operacao of operacoes) {
      try {
        comandos.push(conexao.format(operacao.sql, operacao.valores))
      } catch {
        comandos.push(operacao.sql)
      }

      const [bruto] = await conexao.query(operacao.sql, operacao.valores)
      const resultado = bruto as ResultSetHeader

      if (resultado.warningStatus) {
        try {
          const [linhas] = await conexao.query({
            sql: 'SHOW WARNINGS',
            rowsAsArray: true
          })

          for (const linha of linhas as unknown as Array<[
            string,
            number,
            string
          ]>) {
            if (!linha?.[2]) continue
            avisos.add(`${linha[0]} ${linha[1]}: ${linha[2]}`)
          }
        } catch {
          // Sem os detalhes, a gravação vale; o aviso é complementar.
        }
      }

      if (operacao.tipo === 'insert') {
        inseridas += resultado.affectedRows
        continue
      }

      if (resultado.affectedRows === 0) {
        throw erro('edition.errRowGone', {
          action: traduzir(
            idiomaAtual(),
            operacao.tipo === 'update' ? 'edition.updateWord' : 'edition.deleteWord'
          )
        })
      }

      if (operacao.tipo === 'update') atualizadas += resultado.affectedRows
      else excluidas += resultado.affectedRows
    }

    await conexao.commit()
  } catch (falha) {
    await conexao.rollback()
    throw falha
  }

  return {
    atualizadas,
    inseridas,
    excluidas,
    avisos: [...avisos],
    comandos
  }
}

const LIMITE_PREVIA = 25

/**
 * Monta o SQL legível e o `EXPLAIN` de cada operação pendente, para a interface
 * mostrar antes de gravar um lote que altera mais de uma linha.
 */
export async function previa(pedido: PedidoEdicao): Promise<PreviaEdicao> {
  const ctx = await contexto(pedido)
  const { conexao } = obter(pedido.perfilId)
  const operacoes = montarOperacoes(ctx, pedido)
  const comandos: ComandoPreviaEdicao[] = []

  for (const operacao of operacoes.slice(0, LIMITE_PREVIA)) {
    let sql = ''
    try {
      sql = conexao.format(operacao.sql, operacao.valores)
    } catch {
      sql = operacao.sql
    }

    if (sql.length > 4000) sql = `${sql.slice(0, 4000)}…`

    let colunas: string[] = []
    let linhas: string[][] = []

    try {
      const [bruto] = await conexao.query(`EXPLAIN ${operacao.sql}`, operacao.valores)
      const registros = Array.isArray(bruto) ? (bruto as Array<Record<string, unknown>>) : []

      if (registros.length > 0) {
        colunas = Object.keys(registros[0])
        linhas = registros.map((registro) =>
          colunas.map((coluna) =>
            registro[coluna] === null || registro[coluna] === undefined
              ? 'NULL'
              : String(registro[coluna])
          )
        )
      }
    } catch {
      // EXPLAIN é opcional: alguns tipos de instrução não o suportam.
    }

    comandos.push({ tipo: operacao.tipo, sql, colunas, linhas })
  }

  return {
    linhas: operacoes.length,
    atualizacoes: pedido.atualizacoes.length,
    insercoes: pedido.insercoes.length,
    exclusoes: pedido.exclusoes.length,
    comandos,
    omitidos: Math.max(0, operacoes.length - LIMITE_PREVIA)
  }
}
