import { randomUUID } from 'node:crypto'
import type { Connection } from 'mysql2/promise'
import { idiomaAtual } from '../config'
import {
  detectarInfoServidorFlush,
  montarSqlFlush,
  type SqlFlushMontado
} from '../../shared/flush-servidor'
import { traduzir, type ChaveI18n } from '../../shared/i18n'
import { ehConexaoFechada } from '../../shared/sql-versao'
import type {
  EstadoFlushServidor,
  PedidoFlushServidor,
  ResultadoDestravarFlush,
  ResultadoFlushServidor
} from '../../shared/tipos'
import {
  aoFecharSessao,
  cancelarAba,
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

interface ExecucaoFlush {
  cancelado: boolean
  conexaoId: string
  abaId: string
}

let execucaoAtiva: ExecucaoFlush | null = null

interface TravaFlush {
  conexaoId: string
  abaId: string
  sql: string
  desde: string
  banco?: string
}

const travas = new Map<string, TravaFlush>()

aoFecharSessao((conexaoId) => {
  travas.delete(conexaoId)
})

function normalizarErro(erro: unknown): Error {
  const original = erro instanceof Error ? erro : new Error(String(erro ?? ''))
  if (original.message.startsWith('flush.err.')) {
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

/**
 * Cancela o FLUSH em andamento com KILL QUERY na conexão dedicada. Se a
 * conexão cair, só ela é destruída — a sessão principal continua intacta.
 */
export async function cancelarFlush(): Promise<void> {
  const ativa = execucaoAtiva
  if (!ativa) return
  ativa.cancelado = true
  try {
    await cancelarAba(ativa.conexaoId, ativa.abaId)
  } catch {
    // A conexão dedicada já pode ter sido fechada.
  }
}

async function pluginsFlushAtivos(
  conexaoId: string
): Promise<string[] | undefined> {
  try {
    const pool = obterMeta(conexaoId)
    const [linhas] = await pool.query({
      sql: `SELECT PLUGIN_NAME
              FROM information_schema.PLUGINS
             WHERE PLUGIN_STATUS = 'ACTIVE'
               AND PLUGIN_NAME IN (
                 'QUERY_RESPONSE_TIME',
                 'QUERY_RESPONSE_TIME_READ',
                 'QUERY_RESPONSE_TIME_WRITE',
                 'QUERY_RESPONSE_TIME_READ_WRITE'
               )`,
      rowsAsArray: true
    })
    return (linhas as unknown[][])
      .map((linha) => String(linha[0] ?? '').trim())
      .filter(Boolean)
  } catch {
    return undefined
  }
}

export async function estadoFlush(conexaoId: string): Promise<EstadoFlushServidor> {
  const sessao = obter(conexaoId)
  const info = detectarInfoServidorFlush(sessao.info.versao)
  const pluginsAtivos = await pluginsFlushAtivos(conexaoId)
  const trava = travas.get(conexaoId)
  return {
    versao: sessao.info.versao,
    marca: info.marca,
    pluginsAtivos,
    travada: Boolean(trava),
    travaSql: trava?.sql,
    travaDesde: trava?.desde
  }
}

export async function destravarFlush(
  conexaoId: string
): Promise<ResultadoDestravarFlush> {
  const trava = travas.get(conexaoId)
  if (!trava) return { liberada: false, mensagens: [] }

  let mensagens: string[] = []
  try {
    const conexao = await conexaoDaAba(conexaoId, trava.abaId, trava.banco)
    await conexao.query('UNLOCK TABLES')
    mensagens = await lerMensagens(conexao)
  } catch (erro) {
    // Se a conexão já caiu, fechá-la também libera a trava no servidor.
    if (!ehConexaoFechada(erro)) {
      mensagens = [erro instanceof Error ? erro.message : String(erro ?? '')]
    }
  } finally {
    travas.delete(conexaoId)
    await fecharConexaoAba(conexaoId, trava.abaId).catch(() => undefined)
  }
  return { liberada: true, mensagens }
}

async function executarComando(
  conexaoId: string,
  banco: string | undefined,
  montado: SqlFlushMontado
): Promise<ResultadoFlushServidor> {
  const inicio = new Date().toISOString()
  const comeco = Date.now()
  const abaId = `${montado.trava ? 'flush-trava' : 'flush'}-${randomUUID()}`
  const ativa: ExecucaoFlush = { cancelado: false, conexaoId, abaId }
  execucaoAtiva = ativa
  let manterConexao = false
  let conexao: Connection | null = null

  try {
    conexao = await conexaoDaAba(conexaoId, abaId, banco)
    if (ativa.cancelado) {
      return {
        sql: montado.sql,
        inicio,
        duracaoMs: Date.now() - comeco,
        mensagens: [],
        travou: false,
        cancelado: true
      }
    }
    await conexao.query(montado.sql)
    const mensagens = await lerMensagens(conexao)
    const duracaoMs = Date.now() - comeco

    if (montado.trava) {
      manterConexao = true
      travas.set(conexaoId, {
        conexaoId,
        abaId,
        sql: montado.sql,
        desde: inicio,
        banco
      })
      const limpar = (): void => {
        if (travas.get(conexaoId)?.abaId === abaId) travas.delete(conexaoId)
      }
      conexao.once('error', limpar)
      conexao.once('end', limpar)
    }

    return {
      sql: montado.sql,
      inicio,
      duracaoMs,
      mensagens,
      travou: montado.trava,
      descricaoTrava: montado.descricaoTrava,
      cancelado: false
    }
  } catch (erro) {
    if (
      ativa.cancelado ||
      (erro as { code?: string }).code === 'ER_QUERY_INTERRUPTED'
    ) {
      return {
        sql: montado.sql,
        inicio,
        duracaoMs: Date.now() - comeco,
        mensagens: [],
        travou: false,
        cancelado: true
      }
    }
    throw erro
  } finally {
    if (execucaoAtiva === ativa) execucaoAtiva = null
    if (!manterConexao) {
      await fecharConexaoAba(conexaoId, abaId).catch(() => undefined)
    }
  }
}

export async function executarFlush(
  pedido: PedidoFlushServidor
): Promise<ResultadoFlushServidor> {
  try {
    const conexaoId = String(pedido?.conexaoId ?? '').trim()
    if (!conexaoId) throw new Error(t('error.sessionClosed'))
    const sessao = obter(conexaoId)

    if (sessao.perfil.producao && pedido.confirmadoProducao !== true) {
      throw new Error(t('flush.err.productionConfirm'))
    }

    const pluginsAtivos = await pluginsFlushAtivos(conexaoId)
    const montado = montarSqlFlush(
      pedido,
      sessao.info.versao,
      pluginsAtivos
    )
    if (montado.trava && travas.has(conexaoId)) {
      throw new Error(t('flush.err.lockActive'))
    }
    if (execucaoAtiva) throw new Error(t('flush.busy'))

    const banco = String(pedido.banco ?? '').trim() || undefined
    return await executarComando(conexaoId, banco, montado)
  } catch (erro) {
    throw normalizarErro(erro)
  }
}
