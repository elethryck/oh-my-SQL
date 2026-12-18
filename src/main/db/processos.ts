import { randomUUID } from 'node:crypto'
import type { Connection } from 'mysql2/promise'
import { idiomaAtual } from '../config'
import { traduzir, type ChaveI18n } from '../../shared/i18n'
import {
  ehTipoKillProcesso,
  lerProcessosLista,
  sqlKillProcesso
} from '../../shared/processos'
import type {
  PedidoKillProcesso,
  ProcessoLista,
  ResultadoKillProcesso
} from '../../shared/tipos'
import {
  conexaoDaAba,
  fecharConexaoAba,
  obter,
  obterMeta
} from './sessoes'

function t(
  chave: ChaveI18n,
  parametros?: Parameters<typeof traduzir>[2]
): string {
  return traduzir(idiomaAtual(), chave, parametros)
}

function normalizarErro(erro: unknown): Error {
  const original = erro instanceof Error ? erro : new Error(String(erro ?? ''))
  if (original.message.startsWith('processlist.err')) {
    return new Error(t(original.message as ChaveI18n))
  }
  return original
}

async function lerMensagens(conexao: Connection): Promise<string[]> {
  try {
    const [linhas] = await conexao.query('SHOW WARNINGS')
    if (!Array.isArray(linhas)) return []
    const mensagens: string[] = []
    for (const item of linhas) {
      if (!item || typeof item !== 'object') continue
      const linha = item as Record<string, unknown>
      const texto = String(linha.Message ?? linha.message ?? '').trim()
      if (!texto) continue
      const codigo = linha.Code ?? linha.code
      mensagens.push(
        codigo === undefined || codigo === null
          ? texto
          : `${String(codigo)}: ${texto}`
      )
    }
    return mensagens
  } catch {
    return []
  }
}

export async function listarProcessos(
  conexaoId: string
): Promise<ProcessoLista[]> {
  try {
    const id = String(conexaoId ?? '').trim()
    if (!id) throw new Error('error.sessionClosed')
    obter(id)
    const pool = obterMeta(id)
    const [linhas] = await pool.query('SHOW FULL PROCESSLIST')
    return lerProcessosLista(linhas)
  } catch (erro) {
    throw normalizarErro(erro)
  }
}

export async function matarProcesso(
  pedido: PedidoKillProcesso
): Promise<ResultadoKillProcesso> {
  try {
    const conexaoId = String(pedido?.conexaoId ?? '').trim()
    if (!conexaoId) throw new Error('error.sessionClosed')
    const sessao = obter(conexaoId)

    if (
      sessao.perfil.producao &&
      pedido.confirmadoProducao !== true
    ) {
      throw new Error('processlist.errProductionConfirm')
    }
    if (!ehTipoKillProcesso(pedido.tipo)) {
      throw new Error('processlist.errInvalidType')
    }
    const sql = sqlKillProcesso(pedido.tipo, pedido.id)

    const abaId = `processos-${randomUUID()}`
    try {
      const conexao = await conexaoDaAba(conexaoId, abaId)
      await conexao.query(sql)
      const mensagens = await lerMensagens(conexao)
      return {
        sql,
        id: Number(pedido.id),
        tipo: pedido.tipo,
        mensagens
      }
    } finally {
      await fecharConexaoAba(conexaoId, abaId).catch(() => undefined)
    }
  } catch (erro) {
    throw normalizarErro(erro)
  }
}
