import mysql, { type Connection, type ConnectionOptions } from 'mysql2/promise'
import type { Perfil, SessaoInfo } from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'

interface Sessao {
  conexao: Connection
  info: SessaoInfo
}

const sessoes = new Map<string, Sessao>()

export function opcoesDeConexao(perfil: Perfil): ConnectionOptions {
  return {
    host: perfil.host,
    port: perfil.porta || 3306,
    user: perfil.usuario,
    password: perfil.senha ?? '',
    database: perfil.base || undefined,
    charset: 'utf8mb4',
    connectTimeout: 10_000,
    multipleStatements: true,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    ...(perfil.ssl ? { ssl: { rejectUnauthorized: false } } : {})
  }
}

export function obter(perfilId: string): Sessao {
  const sessao = sessoes.get(perfilId)
  if (!sessao) {
    throw new Error(traduzir(idiomaAtual(), 'error.sessionClosed'))
  }
  return sessao
}

export async function abrir(perfil: Perfil): Promise<SessaoInfo> {
  await fechar(perfil.id)

  const conexao = await mysql.createConnection(opcoesDeConexao(perfil))

  const info: SessaoInfo = {
    perfilId: perfil.id,
    versao: 'desconhecida',
    bancoAtual: perfil.base || null,
    threadId: conexao.threadId ?? 0,
    caracteres: 'utf8mb4'
  }

  try {
    const [linhas] = await conexao.query('SELECT VERSION() AS versao, DATABASE() AS banco, @@character_set_connection AS cs')
    const registro = (linhas as Array<Record<string, string>>)[0]
    if (registro) {
      info.versao = registro.versao ?? info.versao
      info.bancoAtual = registro.banco ?? info.bancoAtual
      info.caracteres = registro.cs ?? info.caracteres
    }
  } catch (erro) {
    await conexao.end().catch(() => undefined)
    throw erro
  }

  sessoes.set(perfil.id, { conexao, info })
  return info
}

export async function fechar(perfilId: string): Promise<void> {
  const sessao = sessoes.get(perfilId)
  if (!sessao) return

  sessoes.delete(perfilId)
  await sessao.conexao.end().catch(() => undefined)
}

export function ativas(): string[] {
  return [...sessoes.keys()]
}

export async function fecharTodas(): Promise<void> {
  await Promise.all([...sessoes.keys()].map(fechar))
}

/**
 * Cancela a consulta corrente sem derrubar a conexão: abre uma conexão
 * auxiliar e envia KILL QUERY na thread da sessão.
 */
export async function cancelar(perfil: Perfil): Promise<void> {
  const sessao = sessoes.get(perfil.id)
  if (!sessao) return

  const auxiliar = await mysql.createConnection(opcoesDeConexao(perfil))
  try {
    await auxiliar.query('KILL QUERY ?', [sessao.info.threadId])
  } finally {
    await auxiliar.end().catch(() => undefined)
  }
}
