import mysql, { type Connection, type ConnectionOptions, type Pool } from 'mysql2/promise'
import type { Perfil, ResultadoCancelamento, SessaoInfo } from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { authOldPassword } from './auth-old-password'
import { basesDoPerfil } from '../../shared/bancos'
import { idiomaAtual } from '../config'
import { abrirTunelSsh, type TunelSsh } from './ssh'

interface Sessao {
  conexao: Connection
  /** Pool separado para information_schema, para não bloquear consultas. */
  meta: Pool
  info: SessaoInfo
  /** Perfil com a senha, necessário para abrir a conexão auxiliar de KILL. */
  perfil: Perfil
  /** Túnel SSH, quando o perfil usa SSH. */
  tunel?: TunelSsh
  /** Endpoint local privado usado pelo mysql2 (quando há túnel). */
  destinoLocal?: { host: string; porta: number }
}

const sessoes = new Map<string, Sessao>()

export function opcoesDeConexao(
  perfil: Perfil,
  destino?: { host: string; porta: number }
): ConnectionOptions {
  const limpar = (valor: string | undefined): string =>
    (valor ?? '').replace(/\0/g, '').trim()
  const host = destino?.host ?? limpar(perfil.host)
  const bases = basesDoPerfil(perfil.base)

  if (!host) {
    throw new Error(traduzir(idiomaAtual(), 'error.hostInvalid'))
  }

  return {
    host,
    port: destino?.porta ?? (perfil.porta || 3306),
    user: limpar(perfil.usuario),
    password: perfil.senha ?? '',
    // A conexão usa o primeiro banco como contexto inicial; os demais ficam
    // disponíveis na lista de bancos do perfil e são enviados via USE.
    database: bases[0],
    charset: 'utf8mb4',
    connectTimeout: 10_000,
    multipleStatements: true,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    ...(perfil.senhaAntiga
      ? {
          insecureAuth: true,
          authPlugins: {
            // O marcador 0xfe antigo chega com nome de plugin vazio.
            '': authOldPassword,
            mysql_old_password: authOldPassword
          }
        }
      : {}),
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

/** Conexão dedicada a metadados; aceita duas consultas simultâneas. */
export function obterMeta(perfilId: string): Pool {
  return obter(perfilId).meta
}

/** Troca os erros de socket por mensagens que dizem o que verificar. */
function humanizarErro(erro: unknown, perfil: Perfil): Error {
  const original = erro instanceof Error ? erro : new Error(String(erro))
  const mensagem = original.message
  const idioma = idiomaAtual()

  if (/ETIMEDOUT|timeout/i.test(mensagem)) {
    return new Error(
      traduzir(idioma, 'error.hostTimeout', { host: perfil.host, port: perfil.porta })
    )
  }

  if (/ECONNREFUSED/i.test(mensagem)) {
    return new Error(
      traduzir(idioma, 'error.hostRefused', { host: perfil.host, port: perfil.porta })
    )
  }

  if (/ENOTFOUND|EAI_AGAIN/i.test(mensagem)) {
    return new Error(traduzir(idioma, 'error.hostNotFound', { host: perfil.host }))
  }

  return original
}

/** Envolve a promessa de conexão com prazo, para a UI não ficar sem resposta. */
function comPrazo<T>(promessa: Promise<T>, ms: number, mensagem: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const prazo = setTimeout(() => reject(new Error(mensagem)), ms)

    promessa.then(
      (valor) => {
        clearTimeout(prazo)
        resolve(valor)
      },
      (erro) => {
        clearTimeout(prazo)
        reject(erro)
      }
    )
  })
}

export async function abrir(
  perfil: Perfil,
  conexaoId = perfil.id
): Promise<SessaoInfo> {
  await fechar(conexaoId)

  const limite = 15_000
  let tunel: TunelSsh | undefined
  let destinoLocal: { host: string; porta: number } | undefined

  if (perfil.ssh) {
    tunel = await abrirTunelSsh(perfil.ssh, {
      host: (perfil.host ?? '').replace(/\0/g, '').trim(),
      porta: perfil.porta || 3306
    })
    destinoLocal = { host: tunel.host, porta: tunel.porta }
  }

  const promessa = mysql.createConnection(opcoesDeConexao(perfil, destinoLocal))
  let estourou = false

  // Se a conexão chegar depois do prazo, fecha para não vazar socket.
  promessa
    .then((tardia) => {
      if (estourou) void tardia.end().catch(() => undefined)
    })
    .catch(() => undefined)

  const conexao = await comPrazo(
    promessa,
    limite,
    traduzir(idiomaAtual(), 'error.connectTimeout', { seconds: limite / 1000 })
  ).catch((erro) => {
    estourou = true
    void tunel?.fechar()
    throw humanizarErro(erro, perfil)
  })

  const info: SessaoInfo = {
    perfilId: conexaoId,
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
    await tunel?.fechar().catch(() => undefined)
    throw erro
  }

  const meta = mysql.createPool({
    ...opcoesDeConexao(perfil, destinoLocal),
    connectionLimit: 2,
    waitForConnections: true
  })

  sessoes.set(conexaoId, { conexao, meta, info, perfil, tunel, destinoLocal })
  return info
}

export async function fechar(perfilId: string): Promise<void> {
  const sessao = sessoes.get(perfilId)
  if (!sessao) return

  sessoes.delete(perfilId)
  await Promise.all([
    sessao.conexao.end().catch(() => undefined),
    sessao.meta.end().catch(() => undefined),
    sessao.tunel?.fechar().catch(() => undefined)
  ])
}

export function ativas(): string[] {
  return [...sessoes.keys()]
}

export async function fecharTodas(): Promise<void> {
  await Promise.all([...sessoes.keys()].map(fechar))
}

function fecharForcado(conexaoId: string): void {
  const sessao = sessoes.get(conexaoId)
  if (!sessao) return

  sessoes.delete(conexaoId)

  try {
    sessao.conexao.destroy()
  } catch {
    // A conexão já pode estar morta.
  }

  try {
    if (typeof sessao.meta.destroy === 'function') sessao.meta.destroy()
    else void sessao.meta.end().catch(() => undefined)
  } catch {
    // Idem para o pool de metadados.
  }

  void sessao.tunel?.fechar().catch(() => undefined)
}

/**
 * Cancela a consulta corrente sem derrubar a conexão: abre uma conexão
 * auxiliar e envia KILL QUERY na thread da sessão.
 *
 * Se a rede caiu, a conexão auxiliar não abre e o KILL nunca chega. Nesse caso
 * a sessão local é encerrada à força, para a consulta pendente falhar e a
 * interface liberar o carregamento em vez de ficar presa.
 */
export async function cancelar(conexaoId: string): Promise<ResultadoCancelamento> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao) return { forcado: false }

  let auxiliar: Connection | null = null

  try {
    // Tempo curto: cancelar não pode travar a interface esperando a rede.
    auxiliar = await comPrazo(
      mysql.createConnection({
        ...opcoesDeConexao(sessao.perfil, sessao.destinoLocal),
        connectTimeout: 2500
      }),
      3500,
      'timeout ao abrir conexão para cancelar'
    )

    await comPrazo(
      auxiliar.query('KILL QUERY ?', [sessao.info.threadId]),
      2500,
      'timeout ao enviar KILL QUERY'
    )

    return { forcado: false }
  } catch {
    fecharForcado(conexaoId)
    return { forcado: true }
  } finally {
    auxiliar?.destroy()
  }
}

export async function iniciarEncaminhamento(
  conexaoId: string,
  host: string,
  porta: number
): Promise<{ host: string; porta: number }> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) throw new Error(traduzir(idiomaAtual(), 'error.sshNotEnabled'))

  const exposto = await sessao.tunel.iniciarExposicao(
    typeof host === 'string' && host.trim() ? host.trim() : '127.0.0.1',
    porta
  )
  sessao.info.encaminhamentoLocal = exposto
  return exposto
}

export async function pararEncaminhamento(conexaoId: string): Promise<void> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) return

  await sessao.tunel.pararExposicao()
  sessao.info.encaminhamentoLocal = undefined
}

export function estadoEncaminhamento(conexaoId: string): { host: string; porta: number } | null {
  return sessoes.get(conexaoId)?.tunel?.exposto ?? null
}
