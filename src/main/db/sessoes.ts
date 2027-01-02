import { checkServerIdentity, type TLSSocket } from 'node:tls'
import mysql, { type Connection, type ConnectionOptions, type Pool } from 'mysql2/promise'
import type { Perfil, ResultadoCancelamento, SessaoInfo } from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { authOldPassword } from './auth-old-password'
import { basesDoPerfil } from '../../shared/bancos'
import { suprimirBinlogSessao } from './binlog'
import { ehConexaoFechada } from '../../shared/sql-versao'
import { resolverEncaminhamentos } from '../../shared/tunel'
import { opcoesTlsPerfil } from '../../shared/tls'
import { idiomaAtual } from '../config'
import { abrirTunelSsh, type TunelSsh } from './ssh'
import { iniciarKeepAlive, lerWaitTimeoutSegundos } from './keepalive'
import {
  abrirTerminalSsh as abrirTerminalModulo,
  comandoSshParaCopiar
} from './ssh-terminal'
import { obterComSenha } from '../perfis'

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
  /** utf8mb4 quando o servidor suporta; utf8 no MySQL 5.1. */
  charset: string
  /** Durante o debug, permite ver alterações ainda não confirmadas. */
  leituraNaoConfirmada?: boolean
  /** Para o ping periódico da conexão principal. */
  pararKeepAlive: () => void
  /** Pings das conexões criadas pelo pool de metadados. */
  pararKeepAlivesMeta: Set<() => void>
}

const sessoes = new Map<string, Sessao>()

const FALHA_DE_CONEXAO =
  /PROTOCOL_CONNECTION_LOST|PROTOCOL_PACKETS_OUT_OF_ORDER|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EHOSTUNREACH|ENETUNREACH|is in closed state/i

/** Erros de rede/socket que significam que a sessão não pode mais ser usada. */
export function ehFalhaDeConexao(erro: unknown): boolean {
  if (!erro) return false
  const codigo = (erro as { code?: string }).code ?? ''
  const mensagem = erro instanceof Error ? erro.message : String(erro)
  return FALHA_DE_CONEXAO.test(codigo) || FALHA_DE_CONEXAO.test(mensagem)
}

type OuvintePerda = (conexaoId: string, mensagem: string) => void
const ouvintesPerda = new Set<OuvintePerda>()

/** Registra um ouvinte para sessões perdidas (o IPC repassa ao renderer). */
export function aoPerderConexao(ouvinte: OuvintePerda): () => void {
  ouvintesPerda.add(ouvinte)
  return () => ouvintesPerda.delete(ouvinte)
}

type OuvinteFechamento = (conexaoId: string) => void
const ouvintesFechamento = new Set<OuvinteFechamento>()

/** Avisa módulos que guardam recursos ligados à sessão (ex.: trava do FLUSH). */
export function aoFecharSessao(ouvinte: OuvinteFechamento): () => void {
  ouvintesFechamento.add(ouvinte)
  return () => ouvintesFechamento.delete(ouvinte)
}

function notificarFechamento(conexaoId: string): void {
  for (const ouvinte of ouvintesFechamento) {
    try {
      ouvinte(conexaoId)
    } catch {
      // Um ouvinte quebrado não impede os demais.
    }
  }
}

/**
 * Descarta uma sessão cuja conexão caiu (túnel, rede, servidor) e avisa a
 * interface. Sem isso, a aba continuaria "conectada", a árvore seguiria cheia
 * e os botões de gerenciamento ficariam habilitados.
 */
export function marcarPerdida(conexaoId: string, erro: unknown): void {
  const sessao = sessoes.get(conexaoId)
  if (!sessao) return

  sessao.pararKeepAlive()
  for (const parar of [...sessao.pararKeepAlivesMeta]) parar()
  sessao.pararKeepAlivesMeta.clear()
  sessoes.delete(conexaoId)
  destruirConexoesDaSessao(conexaoId)
  notificarFechamento(conexaoId)

  void Promise.all([
    sessao.conexao.end().catch(() => undefined),
    sessao.meta.end().catch(() => undefined),
    sessao.tunel?.fechar().catch(() => undefined)
  ])

  const mensagem = erro instanceof Error ? erro.message : String(erro)
  for (const ouvinte of ouvintesPerda) {
    try {
      ouvinte(conexaoId, mensagem)
    } catch {
      // Um ouvinte quebrado não impede os demais.
    }
  }
}

/**
 * Cada aba de script tem sua própria conexão MySQL. Assim duas consultas em
 * abas diferentes não ficam enfileiradas na mesma sessão e o cancelamento
 * atinge só a execução da aba.
 */
interface ConexaoAba {
  conexao: Connection
  threadId: number
  bancoAtual?: string
  pararKeepAlive: () => void
}

const conexoesAba = new Map<string, ConexaoAba>()

function chaveAba(conexaoId: string, abaId: string): string {
  return `${conexaoId}\u0000${abaId}`
}

function destruirConexoesDaSessao(conexaoId: string): void {
  const prefixo = `${conexaoId}\u0000`

  for (const [chave, execucao] of conexoesAba) {
    if (!chave.startsWith(prefixo)) continue
    execucao.pararKeepAlive()
    conexoesAba.delete(chave)
    try {
      execucao.conexao.destroy()
    } catch {
      // A conexão da aba já pode estar morta.
    }
  }
}

/** Hosts que não ganham compressão (loopback e túnel local). */
function ehHostLocal(host: string): boolean {
  const limpo = host.replace(/^\[|\]$/g, '').toLowerCase()
  return (
    limpo === 'localhost' ||
    limpo === '127.0.0.1' ||
    limpo === '::1' ||
    limpo.endsWith('.local')
  )
}

/**
 * Objeto `ssl` do mysql2 a partir do perfil. `exigir` mantém o comportamento
 * antigo (criptografa sem validar); `verificar_ca` valida a cadeia e
 * `verificar_identidade` valida também o nome (SNI), necessário quando o host
 * é um IP/túnel e o certificado é de outro nome.
 */
export function opcoesTls(
  perfil: Perfil
): ConnectionOptions['ssl'] | undefined {
  return opcoesTlsPerfil(perfil) as ConnectionOptions['ssl'] | undefined
}

function erroDeTls(erro: unknown): boolean {
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? '')
  return /ssl|tls|secure connection|handshake|wrong version number|unknown protocol|self[- ]signed|certificate/i.test(
    mensagem
  )
}

/**
 * Abre a conexão aplicando o TLS do perfil. No modo `preferir`, se o servidor
 * recusar/negar o TLS, tenta uma vez sem SSL (como `sslmode=prefer`).
 */
/**
 * O mysql2 fixa o `servername` do TLS no host da conexão e não expõe um nome
 * alternativo; quando o host é IP/túnel, a verificação de identidade precisa
 * ser feita aqui, com o nome informado no perfil.
 */
function socketTls(conexao: Connection): TLSSocket | undefined {
  const bruto = (conexao as unknown as { connection?: { stream?: TLSSocket } })
    .connection
  const socket = bruto?.stream
  return socket && typeof (socket as TLSSocket).getPeerCertificate === 'function'
    ? (socket as TLSSocket)
    : undefined
}

function verificarIdentidade(conexao: Connection, perfil: Perfil): void {
  if (perfil.tls?.modo !== 'verificar_identidade') return

  const socket = socketTls(conexao)
  const nome = (perfil.tls.nomeServidor || perfil.host || '')
    .replace(/\0/g, '')
    .trim()
  let certificado: ReturnType<TLSSocket['getPeerCertificate']> | null = null
  try {
    certificado = socket?.getPeerCertificate() ?? null
  } catch {
    certificado = null
  }

  if (!socket || !certificado || Object.keys(certificado).length === 0) {
    conexao.destroy()
    throw new Error(traduzir(idiomaAtual(), 'error.tlsNoCertificate'))
  }

  const erro = checkServerIdentity(nome, certificado)
  if (erro) {
    conexao.destroy()
    throw erro
  }
}

async function abrirComTls(
  opcoes: ConnectionOptions,
  perfil: Perfil
): Promise<Connection> {
  const conexao = await mysql.createConnection(opcoes)
  try {
    verificarIdentidade(conexao, perfil)
  } catch (erro) {
    throw erro
  }
  return conexao
}

export async function criarConexao(
  perfil: Perfil,
  destino?: { host: string; porta: number },
  charset = 'utf8mb4'
): Promise<Connection> {
  const opcoes = opcoesDeConexao(perfil, destino, charset)
  try {
    return await abrirComTls(opcoes, perfil)
  } catch (erro) {
    if (perfil.tls?.modo !== 'preferir' || !erroDeTls(erro)) throw erro
    return mysql.createConnection({ ...opcoes, ssl: undefined })
  }
}

export function opcoesDeConexao(
  perfil: Perfil,
  destino?: { host: string; porta: number },
  charset = 'utf8mb4'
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
    charset,
    connectTimeout: 10_000,
    // Protocolo MySQL comprimido em hosts remotos: dumps, resultados grandes
    // e metadados trafegam bem menos (o SQLyog faz o mesmo). Em loopback a
    // compressão só gasta CPU.
    compress: !ehHostLocal(host),
    multipleStatements: true,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    // MySQL 8 usa caching_sha2_password por padrão; sem TLS o mysql2 precisa
    // pedir a chave RSA do servidor para completar o login (sem isto contas
    // novas com o plugin padrão recebem PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED).
    allowPublicKeyRetrieval: true,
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
    ...(opcoesTls(perfil) ? { ssl: opcoesTls(perfil) } : {})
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

/**
 * Conexão dedicada da aba de script. É criada sob demanda e mantém o banco
 * selecionado; a sessão principal continua servindo árvore/edição.
 */
/** Descarta a conexão da aba do cache e a destrói (fechada ou suspeita). */
export function descartarConexaoAba(conexaoId: string, abaId: string): void {
  const chave = chaveAba(conexaoId, abaId)
  const execucao = conexoesAba.get(chave)
  if (!execucao) return
  execucao.pararKeepAlive()
  conexoesAba.delete(chave)
  try {
    execucao.conexao.destroy()
  } catch {
    // A conexão da aba já pode estar morta.
  }
}

export async function conexaoDaAba(
  conexaoId: string,
  abaId: string,
  banco?: string,
  retentado = false
): Promise<Connection> {
  const sessao = obter(conexaoId)
  const chave = chaveAba(conexaoId, abaId)
  let execucao = conexoesAba.get(chave)

  if (!execucao) {
    const conexao = await criarConexao(
      sessao.perfil,
      sessao.destinoLocal,
      sessao.charset
    )
    // Erro/fim da conexão da aba também pode chegar como evento (sem
    // consulta pendente); sem ouvinte o EventEmitter derrubaria o processo.
    // Servidor encerrando conexão ociosa (wait_timeout, restart, rede) NÃO
    // pode deixar a morta no cache: a próxima execução falharia com
    // "Can't add new command when connection is in closed state" para sempre.
    let pararKeepAlive = (): void => undefined
    const descartarSeAtual = (): void => {
      if (conexoesAba.get(chave)?.conexao === conexao) {
        pararKeepAlive()
        conexoesAba.delete(chave)
      }
    }
    conexao.on('error', descartarSeAtual)
    conexao.on('end', descartarSeAtual)
    // Debug: mantém o metadata/DDL temporário fora do binlog só nesta conexão.
    // O primeiro argumento é a sessão/perfil; o id da aba de debug (setup, step,
    // restore) chega no segundo.
    if (abaId.startsWith('debug-')) {
      await suprimirBinlogSessao(conexao)
    }
    if (sessao.leituraNaoConfirmada) {
      await conexao
        .query('SET SESSION TRANSACTION ISOLATION LEVEL READ UNCOMMITTED')
        .catch(() => undefined)
    }
    const espera = await lerWaitTimeoutSegundos(conexao)
    pararKeepAlive = iniciarKeepAlive(conexao, espera)
    execucao = {
      conexao,
      threadId: conexao.threadId ?? 0,
      bancoAtual: basesDoPerfil(sessao.perfil.base)[0],
      pararKeepAlive
    }
    conexoesAba.set(chave, execucao)
  }

  if (banco && execucao.bancoAtual !== banco) {
    const identificador = `\`${banco.replace(/`/g, '``')}\``
    try {
      await execucao.conexao.query(`USE ${identificador}`)
    } catch (erro) {
      // Conexão cacheada já fechada pelo servidor: descarta e recria uma vez.
      if (!retentado && ehConexaoFechada(erro)) {
        descartarConexaoAba(conexaoId, abaId)
        return conexaoDaAba(conexaoId, abaId, banco, true)
      }
      throw erro
    }
    execucao.bancoAtual = banco
  }

  return execucao.conexao
}

/**
 * Liga/desliga READ UNCOMMITTED na conexão principal e nas conexões de aba.
 * Usado enquanto o debug está pausado para a janela principal enxergar o que a
 * rotina ainda não confirmou.
 */
export async function definirLeituraNaoConfirmada(
  conexaoId: string,
  ativo: boolean
): Promise<void> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao) return

  const isolamento = ativo ? 'READ UNCOMMITTED' : 'REPEATABLE READ'

  await sessao.conexao.query(
    `SET SESSION TRANSACTION ISOLATION LEVEL ${isolamento}`
  )

  for (const [chave, execucao] of conexoesAba) {
    if (!chave.startsWith(`${conexaoId}\u0000`)) continue
    await execucao.conexao
      .query(`SET SESSION TRANSACTION ISOLATION LEVEL ${isolamento}`)
      .catch(() => undefined)
  }

  sessao.leituraNaoConfirmada = ativo
}

export async function fecharConexaoAba(
  conexaoId: string,
  abaId: string
): Promise<void> {
  const chave = chaveAba(conexaoId, abaId)
  const execucao = conexoesAba.get(chave)
  if (!execucao) return

  execucao.pararKeepAlive()
  conexoesAba.delete(chave)
  try {
    // destroy (e não end) para não esperar uma consulta longa da aba fechada.
    execucao.conexao.destroy()
  } catch {
    // A conexão da aba já pode estar morta.
  }
}

/**
 * Cancela somente a consulta da aba indicada. Se o KILL não puder ser enviado
 * (rede caiu), destrói apenas a conexão daquela aba — as demais continuam.
 */
export async function cancelarAba(
  conexaoId: string,
  abaId: string
): Promise<ResultadoCancelamento> {
  const chave = chaveAba(conexaoId, abaId)
  const execucao = conexoesAba.get(chave)
  const sessao = sessoes.get(conexaoId)

  if (!execucao || !sessao) return { forcado: false }

  let auxiliar: Connection | null = null

  try {
    auxiliar = await comPrazo(
      mysql.createConnection({
        ...opcoesDeConexao(
          sessao.perfil,
          sessao.destinoLocal,
          sessao.charset
        ),
        connectTimeout: 2500
      }),
      3500,
      'timeout ao abrir conexão para cancelar'
    )
    auxiliar.on('error', () => undefined)

    await comPrazo(
      auxiliar.query('KILL QUERY ?', [execucao.threadId]),
      2500,
      'timeout ao enviar KILL QUERY'
    )

    return { forcado: false }
  } catch {
    // Sem o KILL, derruba só a conexão da aba cancelada.
    execucao.pararKeepAlive()
    conexoesAba.delete(chave)
    try {
      execucao.conexao.destroy()
    } catch {
      // A conexão da aba já pode estar morta.
    }
    return { forcado: true }
  } finally {
    auxiliar?.destroy()
  }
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
  conexaoId = perfil.id,
  opcoes: { expor?: boolean } = {}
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

  // Começa em utf8 (existe desde o MySQL 4.1) e sobe para utf8mb4 quando o
  // servidor suportar; no 5.1 o SET NAMES utf8mb4 falha e a sessão fica em utf8.
  const promessa = criarConexao(perfil, destinoLocal, 'utf8')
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
    const complemento = tunel?.ultimoErroEncaminhamento
    void tunel?.fechar()

    const bruto = erro instanceof Error ? erro.message : String(erro)
    const humanizado = humanizarErro(erro, perfil)

    // O mysql2 só enxerga o socket local; a falha real do forwardOut ficaria
    // escondida. Junta a dica e o erro do canal SSH para o usuário conseguir
    // diferenciar host/porta do banco, autorização do MySQL e forwarding.
    if (
      perfil.ssh &&
      /connection lost|closed the connection|econnreset|etimedout|econnrefused/i.test(
        bruto
      )
    ) {
      const dica = traduzir(idiomaAtual(), 'error.sshTunnelHint', {
        host: perfil.host,
        porta: String(perfil.porta),
        sshHost: perfil.ssh.host,
        sshPorta: String(perfil.ssh.porta)
      })
      throw new Error(
        [humanizado.message, complemento, dica].filter(Boolean).join(' — ')
      )
    }

    throw humanizado
  })

  // A sessão pode cair a qualquer momento (túnel externo, rede). O ouvinte é
  // instalado antes mesmo da consulta de versão para não deixar um evento
  // 'error' sem tratamento. O 'end' cobre o servidor encerrando a conexão
  // ociosa com elegância (wait_timeout/restart): só FIN, sem 'error' — sem
  // ele, a sessão ficava "conectada" com a conexão morta no mapa e a próxima
  // consulta falhava com "connection is in closed state". Nos fechamentos
  // intencionais a sessão já saiu do mapa antes do `end()`, e o
  // `marcarPerdida` ignora id ausente.
  conexao.on('error', (erro) => marcarPerdida(conexaoId, erro))
  conexao.on('end', () =>
    marcarPerdida(
      conexaoId,
      new Error("Can't add new command when connection is in closed state")
    )
  )

  const info: SessaoInfo = {
    perfilId: conexaoId,
    versao: 'desconhecida',
    bancoAtual: perfil.base || null,
    threadId: conexao.threadId ?? 0,
    caracteres: 'utf8'
  }

  let charset = 'utf8'
  let esperaSegundos: number | null = null

  try {
    const [linhas] = await conexao.query(
      'SELECT VERSION() AS versao, DATABASE() AS banco, @@character_set_connection AS cs, @@session.wait_timeout AS espera'
    )
    const registro = (linhas as Array<Record<string, string>>)[0]
    if (registro) {
      info.versao = registro.versao ?? info.versao
      info.bancoAtual = registro.banco ?? info.bancoAtual
      esperaSegundos = Number(registro.espera)
      if (!Number.isFinite(esperaSegundos)) esperaSegundos = null
    }

    try {
      await conexao.query('SET NAMES utf8mb4')
      charset = 'utf8mb4'
    } catch {
      await conexao.query('SET NAMES utf8')
    }
    info.caracteres = charset
  } catch (erro) {
    await conexao.end().catch(() => undefined)
    await tunel?.fechar().catch(() => undefined)
    throw erro
  }

  const meta = mysql.createPool({
    ...opcoesDeConexao(perfil, destinoLocal, charset),
    // Quatro conexões para a árvore e o designer de tabelas não ficarem em fila.
    connectionLimit: 4,
    waitForConnections: true
  })
  // O pool de metadados também escreve control/events do debug. Suprimir o
  // binlog aqui não afeta as consultas/edições do usuário (conexão principal).
  const pararKeepAlivesMeta = new Set<() => void>()
  meta.on('connection', (conexaoMeta) => {
    // O evento entrega a conexão no formato callback; o helper usa a API
    // promise. `.promise()` evita o aviso de query não-promise do mysql2.
    const conexaoPromise = (
      conexaoMeta as unknown as { promise: () => Connection }
    ).promise()
    void suprimirBinlogSessao(conexaoPromise).catch(() => undefined)
    let parar = (): void => undefined
    parar = iniciarKeepAlive(conexaoPromise, esperaSegundos, () => {
      pararKeepAlivesMeta.delete(parar)
    })
    pararKeepAlivesMeta.add(parar)
  })

  const pararKeepAlive = iniciarKeepAlive(conexao, esperaSegundos)
  sessoes.set(conexaoId, {
    conexao,
    meta,
    info,
    perfil,
    tunel,
    destinoLocal,
    charset,
    pararKeepAlive,
    pararKeepAlivesMeta
  })

  // O perfil pode pedir a porta exposta já na conexão. Se ela estiver ocupada
  // ou o endereço não existir, a sessão do banco continua funcionando; o erro
  // fica na info para a interface mostrar o cabo quebrado e deixar trocar a
  // porta pelo diálogo do túnel.
  if (opcoes.expor !== false && tunel) {
    const lista = resolverEncaminhamentos(perfil.ssh, {
      host: perfil.host,
      porta: perfil.porta
    })
    const ativos = []
    const erros: Array<{ id: string; mensagem: string }> = []

    for (const enc of lista) {
      try {
        const resultado = await tunel.iniciarEncaminhamento(enc)
        ativos.push(resultado)
        if (enc.tipo === 'L' && !info.encaminhamentoLocal) {
          info.encaminhamentoLocal = {
            host: resultado.escutaHost,
            porta: resultado.portaEscuta
          }
        }
      } catch (erro) {
        erros.push({
          id: enc.id,
          mensagem: erro instanceof Error ? erro.message : String(erro)
        })
      }
    }

    if (ativos.length > 0) info.encaminhamentosAtivos = ativos
    if (erros.length > 0) {
      info.encaminhamentosErros = erros
      info.encaminhamentoErro = erros[0].mensagem
    }
  }

  return info
}

export async function fechar(perfilId: string): Promise<void> {
  const sessao = sessoes.get(perfilId)
  if (!sessao) return

  sessao.pararKeepAlive()
  for (const parar of [...sessao.pararKeepAlivesMeta]) parar()
  sessao.pararKeepAlivesMeta.clear()
  sessao.conexao.removeAllListeners('error')
  sessao.conexao.on('error', () => undefined)
  sessao.meta.removeAllListeners('error')
  sessoes.delete(perfilId)
  destruirConexoesDaSessao(perfilId)
  notificarFechamento(perfilId)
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

  sessao.pararKeepAlive()
  for (const parar of [...sessao.pararKeepAlivesMeta]) parar()
  sessao.pararKeepAlivesMeta.clear()
  sessao.conexao.removeAllListeners('error')
  sessao.conexao.on('error', () => undefined)
  sessao.meta.removeAllListeners('error')
  sessoes.delete(conexaoId)
  destruirConexoesDaSessao(conexaoId)
  notificarFechamento(conexaoId)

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
        ...opcoesDeConexao(
          sessao.perfil,
          sessao.destinoLocal,
          sessao.charset
        ),
        connectTimeout: 2500
      }),
      3500,
      'timeout ao abrir conexão para cancelar'
    )
    auxiliar.on('error', () => undefined)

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
  porta: number,
  destinoHost?: string,
  destinoPorta?: number,
  id?: string
): Promise<import('../../shared/tipos').EncaminhamentoAtivo> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) throw new Error(traduzir(idiomaAtual(), 'error.sshNotEnabled'))

  const manualId =
    typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) ? id : '__exposicao__'
  const resultado = await sessao.tunel.iniciarEncaminhamento({
    id: manualId,
    tipo: 'L',
    escutaHost: typeof host === 'string' && host.trim() ? host.trim() : '127.0.0.1',
    escutaPorta: porta,
    destinoHost:
      typeof destinoHost === 'string' && destinoHost.trim()
        ? destinoHost.trim()
        : sessao.perfil.host,
    destinoPorta:
      Number.isInteger(Number(destinoPorta)) && Number(destinoPorta) >= 1
        ? Number(destinoPorta)
        : sessao.perfil.porta
  })
  sincronizarInfoTunel(conexaoId)
  return resultado
}

function sincronizarInfoTunel(conexaoId: string): void {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) return
  const ativos = sessao.tunel.encaminhamentosAtivos()
  sessao.info.encaminhamentosAtivos = ativos.length > 0 ? ativos : undefined
  // O endpoint "legado" da interface é o primeiro -L ativo (registrado ou
  // manual): sem isso, desligar o registrado deixava um fantasma para
  // sempre na tela, sem nenhum controle que o parasse.
  const primeiroL = ativos.find((item) => item.tipo === 'L')
  sessao.info.encaminhamentoLocal = primeiroL
    ? { host: primeiroL.escutaHost, porta: primeiroL.portaEscuta }
    : undefined
}

export async function iniciarEncaminhamentoRegistrado(
  conexaoId: string,
  id: string
): Promise<import('../../shared/tipos').EncaminhamentoAtivo> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) throw new Error(traduzir(idiomaAtual(), 'error.sshNotEnabled'))
  const enc = resolverEncaminhamentos(sessao.perfil.ssh, {
    host: sessao.perfil.host,
    porta: sessao.perfil.porta
  }).find((item) => item.id === id)
  if (!enc) throw new Error('Encaminhamento não encontrado no perfil.')
  const resultado = await sessao.tunel.iniciarEncaminhamento(enc)
  sessao.info.encaminhamentosErros = sessao.info.encaminhamentosErros?.filter(
    (item) => item.id !== id
  )
  sincronizarInfoTunel(conexaoId)
  return resultado
}

export async function pararEncaminhamentoRegistrado(
  conexaoId: string,
  id: string
): Promise<void> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) return
  await sessao.tunel.pararEncaminhamento(id)
  sincronizarInfoTunel(conexaoId)
}

async function sshCompletoDaSessao(
  conexaoId: string,
  perfilId?: string
): Promise<{
  ssh: import('../../shared/tipos').SshConfig
  ativos: import('../../shared/tipos').EncaminhamentoAtivo[]
}> {
  const sessao = sessoes.get(conexaoId)
  const idPerfil = sessao?.perfil.id ?? perfilId
  if (!idPerfil) throw new Error(traduzir(idiomaAtual(), 'error.sshNotEnabled'))
  const completo = await obterComSenha(idPerfil).catch(() => undefined)
  const ssh = completo?.ssh ?? sessao?.perfil.ssh
  if (!ssh?.host?.trim()) {
    throw new Error(traduzir(idiomaAtual(), 'error.sshNotEnabled'))
  }
  return { ssh, ativos: sessao?.tunel?.encaminhamentosAtivos() ?? [] }
}

/**
 * Comando `ssh` da sessão para copiar: jump + credenciais **e** os
 * forwards ativos — colado num terminal, reproduz a sessão completa.
 * (Abrir no terminal é sem forwards: eles já estão ativos no app e o
 * terminal é para comandar no servidor.)
 */
export async function comandoTerminalSsh(
  conexaoId: string,
  perfilId?: string
): Promise<string> {
  const { ssh, ativos } = await sshCompletoDaSessao(conexaoId, perfilId)
  return comandoSshParaCopiar(ssh, ativos)
}

/** Abre o terminal do sistema já logado pelo SSH da sessão (ou do perfil). */
export async function abrirTerminalSshSessao(
  conexaoId: string,
  perfilId?: string
): Promise<void> {
  const { ssh } = await sshCompletoDaSessao(conexaoId, perfilId)
  await abrirTerminalModulo(ssh, [])
}

export async function pararEncaminhamento(conexaoId: string): Promise<void> {
  const sessao = sessoes.get(conexaoId)
  if (!sessao?.tunel) return

  await sessao.tunel.pararExposicao()
  sincronizarInfoTunel(conexaoId)
}

export function estadoEncaminhamento(conexaoId: string): { host: string; porta: number } | null {
  return sessoes.get(conexaoId)?.tunel?.exposto ?? null
}
