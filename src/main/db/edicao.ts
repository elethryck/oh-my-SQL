import type { ResultSetHeader } from 'mysql2/promise'
import { obter } from './sessoes'
import { listarColunas } from './metadados'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import type {
  ColunaTabela,
  EstruturaEdicao,
  LinhaChave,
  PedidoEdicao,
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

/** Tabelas de base (não views) de uma conexão, para o seletor da grade. */
export async function listarTabelas(perfilId: string, banco: string): Promise<string[]> {
  const { conexao } = obter(perfilId)

  const [linhas] = await conexao.query({
    sql: `SELECT TABLE_NAME AS nome
            FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
           ORDER BY TABLE_NAME`,
    values: [banco]
  })

  return (linhas as Array<{ nome: string }>).map((linha) => String(linha.nome))
}

/** Colunas e chave primária da tabela editada. */
export async function estrutura(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<EstruturaEdicao> {
  const colunas = await listarColunas(perfilId, banco, tabela)

  if (colunas.length === 0) {
    throw erro('edition.errNoTable', { name: `${banco}.${tabela}` })
  }

  return {
    banco,
    tabela,
    colunas,
    chavePrimaria: colunas.filter((coluna) => coluna.chave === 'PRI').map((coluna) => coluna.nome)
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

/**
 * Aplica atualizações, inserções e exclusões pendentes em uma única transação.
 * Toda linha é localizada pela chave primária original; a função nunca aceita
 * um filtro arbitrário, para não repetir o risco de um UPDATE amplo.
 */
export async function aplicar(pedido: PedidoEdicao): Promise<ResultadoEdicao> {
  const ctx = await contexto(pedido)

  const total =
    pedido.atualizacoes.length + pedido.insercoes.length + pedido.exclusoes.length
  if (total === 0) return { atualizadas: 0, inseridas: 0, excluidas: 0 }

  const { conexao } = obter(pedido.perfilId)
  let atualizadas = 0
  let inseridas = 0
  let excluidas = 0

  await conexao.beginTransaction()

  try {
    for (const alteracao of pedido.atualizacoes) {
      const valores = colunasValidas(ctx, alteracao.valores)
      if (valores.length === 0) continue

      const sets = valores.map(([coluna]) => `${identificar(coluna)} = ?`).join(', ')
      const sql = `UPDATE ${alvo(ctx.banco, ctx.tabela)} SET ${sets} WHERE ${filtroChave(ctx)}`
      const [bruto] = await conexao.query(sql, [
        ...valores.map(([, valor]) => valor),
        ...chaveDa(ctx, alteracao.chave)
      ])
      const resultado = bruto as ResultSetHeader

      if (resultado.affectedRows === 0) {
        throw erro('edition.errRowGone', { action: traduzir(idiomaAtual(), 'edition.updateWord') })
      }
      atualizadas += resultado.affectedRows
    }

    for (const linha of pedido.insercoes) {
      const valores = colunasValidas(ctx, linha)
      const sql =
        valores.length === 0
          ? `INSERT INTO ${alvo(ctx.banco, ctx.tabela)} () VALUES ()`
          : `INSERT INTO ${alvo(ctx.banco, ctx.tabela)} (${valores
              .map(([coluna]) => identificar(coluna))
              .join(', ')}) VALUES (${valores.map(() => '?').join(', ')})`

      const [bruto] = await conexao.query(sql, valores.map(([, valor]) => valor))
      inseridas += (bruto as ResultSetHeader).affectedRows
    }

    for (const chave of pedido.exclusoes) {
      const sql = `DELETE FROM ${alvo(ctx.banco, ctx.tabela)} WHERE ${filtroChave(ctx)}`
      const [bruto] = await conexao.query(sql, chaveDa(ctx, chave))
      const resultado = bruto as ResultSetHeader

      if (resultado.affectedRows === 0) {
        throw erro('edition.errRowGone', { action: traduzir(idiomaAtual(), 'edition.deleteWord') })
      }
      excluidas += resultado.affectedRows
    }

    await conexao.commit()
  } catch (falha) {
    await conexao.rollback()
    throw falha
  }

  return { atualizadas, inseridas, excluidas }
}
