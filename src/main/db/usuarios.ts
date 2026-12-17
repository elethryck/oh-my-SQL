import type { Pool } from 'mysql2/promise'
import type {
  ContaUsuario,
  DetalhesUsuarioBanco,
  DadosContaUsuario,
  ListaUsuariosBanco,
  ListasPrivilegios,
  PrivilegioServidor,
  SalvarUsuarioBancoPedido
} from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import { obter, obterMeta } from './sessoes'
import {
  analisarShowGrants,
  contaSql,
  gerarComandosPrivilegios,
  listasDePrivilegios,
  normalizarPrivilegio,
  privilegiosVazios,
  sqlAlterarSenhaUsuario,
  sqlCriarUsuario,
  sqlDefinirSenhaLegado,
  sqlExcluirUsuario,
  sqlLimitesUsuario,
  sqlLimitesUsuarioLegado,
  sqlRenomearUsuario,
  suportaPluginPorVersao
} from '../../shared/usuarios'

interface Catalogos {
  privilegios: PrivilegioServidor[]
  listas: ListasPrivilegios
}

function t(
  chave: Parameters<typeof traduzir>[1],
  parametros?: Parameters<typeof traduzir>[2]
): string {
  return traduzir(idiomaAtual(), chave, parametros)
}

function numeroOuZero(valor: unknown): number {
  const numero = Number(valor)
  return Number.isFinite(numero) && numero >= 0 ? Math.trunc(numero) : 0
}

function mensagemDeErro(erro: unknown): string {
  if (erro instanceof Error) return erro.message
  return String(erro)
}

async function carregarCatalogo(perfilId: string): Promise<Catalogos> {
  const pool = obterMeta(perfilId)
  const [linhas] = await pool.query({
    sql: 'SHOW PRIVILEGES',
    rowsAsArray: true
  })

  const unicos = new Map<string, PrivilegioServidor>()
  for (const linha of linhas as unknown[][]) {
    const bruto = String(linha[0] ?? '').trim()
    if (!bruto) continue
    const nome = normalizarPrivilegio(bruto)
    if (unicos.has(nome)) continue
    unicos.set(nome, {
      nome,
      contexto: String(linha[1] ?? ''),
      comentario: String(linha[2] ?? '')
    })
  }
  const privilegios = [...unicos.values()].sort((a, b) =>
    a.nome.localeCompare(b.nome)
  )
  return { privilegios, listas: listasDePrivilegios(privilegios) }
}

async function consultarContas(pool: Pool): Promise<
  Array<{
    usuario: string
    host: string
    plugin: string
    maxQueriesPorHora: number
    maxUpdatesPorHora: number
    maxConexoesPorHora: number
    maxConexoesUsuario: number
  }>
> {
  try {
    const [linhas] = await pool.query({
      sql: `SELECT User, Host, plugin, max_questions, max_updates, max_connections, max_user_connections
              FROM mysql.user
             ORDER BY User, Host`,
      rowsAsArray: true
    })
    return (linhas as unknown[][]).map((linha) => ({
      usuario: String(linha[0] ?? ''),
      host: String(linha[1] ?? ''),
      plugin: String(linha[2] ?? ''),
      maxQueriesPorHora: numeroOuZero(linha[3]),
      maxUpdatesPorHora: numeroOuZero(linha[4]),
      maxConexoesPorHora: numeroOuZero(linha[5]),
      maxConexoesUsuario: numeroOuZero(linha[6])
    }))
  } catch (erro) {
    // MySQL 5.1/5.5 antigos podem não ter a coluna `plugin` em mysql.user.
    if ((erro as { code?: string }).code !== 'ER_BAD_FIELD_ERROR') throw erro
    const [linhas] = await pool.query({
      sql: `SELECT User, Host, max_questions, max_updates, max_connections, max_user_connections
              FROM mysql.user
             ORDER BY User, Host`,
      rowsAsArray: true
    })
    return (linhas as unknown[][]).map((linha) => ({
      usuario: String(linha[0] ?? ''),
      host: String(linha[1] ?? ''),
      plugin: '',
      maxQueriesPorHora: numeroOuZero(linha[2]),
      maxUpdatesPorHora: numeroOuZero(linha[3]),
      maxConexoesPorHora: numeroOuZero(linha[4]),
      maxConexoesUsuario: numeroOuZero(linha[5])
    }))
  }
}

async function carregarPlugins(pool: Pool): Promise<string[]> {
  try {
    const [linhas] = await pool.query({
      sql: `SELECT PLUGIN_NAME
              FROM information_schema.PLUGINS
             WHERE PLUGIN_TYPE = 'AUTHENTICATION'
               AND PLUGIN_STATUS = 'ACTIVE'
             ORDER BY PLUGIN_NAME`,
      rowsAsArray: true
    })
    return (linhas as unknown[][])
      .map((linha) => String(linha[0] ?? ''))
      .filter(Boolean)
  } catch {
    return []
  }
}

async function usuarioAtualDoServidor(pool: Pool): Promise<ContaUsuario | null> {
  try {
    const [linhas] = await pool.query({
      sql: 'SELECT CURRENT_USER()',
      rowsAsArray: true
    })
    const valor = String((linhas as unknown[][])[0]?.[0] ?? '')
    const separador = valor.lastIndexOf('@')
    if (separador <= 0) return null
    return {
      usuario: valor.slice(0, separador),
      host: valor.slice(separador + 1)
    }
  } catch {
    return null
  }
}

function mariaDbDoPerfil(perfilId: string): boolean {
  try {
    return /mariadb/i.test(obter(perfilId).info.versao ?? '')
  } catch {
    return false
  }
}

export async function listar(perfilId: string): Promise<ListaUsuariosBanco> {
  const pool = obterMeta(perfilId)
  const [catalogo, contas, plugins, usuarioAtual] = await Promise.all([
    carregarCatalogo(perfilId),
    consultarContas(pool),
    carregarPlugins(pool),
    usuarioAtualDoServidor(pool)
  ])

  let versao = ''
  try {
    versao = obter(perfilId).info.versao
  } catch {
    versao = ''
  }

  return {
    usuarios: contas.map((conta) => ({
      usuario: conta.usuario,
      host: conta.host,
      plugin: conta.plugin
    })),
    privilegios: catalogo.privilegios,
    versao,
    usuarioAtual,
    plugins,
    mariaDb: /mariadb/i.test(versao),
    suportaPlugin: suportaPluginPorVersao(versao)
  }
}

async function lerShowGrants(
  pool: Pool,
  conta: ContaUsuario
): Promise<string[]> {
  const [linhas] = await pool.query({
    sql: `SHOW GRANTS FOR ${contaSql(conta)}`,
    rowsAsArray: true
  })
  return (linhas as unknown[][])
    .map((linha) => String(linha[0] ?? ''))
    .filter(Boolean)
}

async function carregarDetalhesComCatalogo(
  perfilId: string,
  conta: ContaUsuario,
  catalogo: Catalogos
): Promise<DetalhesUsuarioBanco> {
  const pool = obterMeta(perfilId)
  const contas = await consultarContas(pool)
  const encontrada = contas.find(
    (item) => item.usuario === conta.usuario && item.host === conta.host
  )
  if (!encontrada) {
    throw new Error(
      t('users.errNotFound', { conta: `${conta.usuario}@${conta.host}` })
    )
  }
  const linhas = await lerShowGrants(pool, conta)
  const privilegios = analisarShowGrants(
    linhas,
    catalogo.listas,
    catalogo.privilegios
  )
  const dados: DadosContaUsuario = {
    usuario: encontrada.usuario,
    host: encontrada.host,
    plugin: encontrada.plugin,
    maxQueriesPorHora: encontrada.maxQueriesPorHora,
    maxUpdatesPorHora: encontrada.maxUpdatesPorHora,
    maxConexoesPorHora: encontrada.maxConexoesPorHora,
    maxConexoesUsuario: encontrada.maxConexoesUsuario
  }
  return { conta: dados, privilegios }
}

export async function detalhes(
  perfilId: string,
  usuario: string,
  host: string
): Promise<DetalhesUsuarioBanco> {
  const catalogo = await carregarCatalogo(perfilId)
  return carregarDetalhesComCatalogo(perfilId, { usuario, host }, catalogo)
}

interface Limites {
  maxQueriesPorHora: number
  maxUpdatesPorHora: number
  maxConexoesPorHora: number
  maxConexoesUsuario: number
}

function validarLimites(valor: unknown): number {
  const numero = Number(valor)
  if (!Number.isFinite(numero) || !Number.isInteger(numero) || numero < 0) {
    throw new Error(t('users.errLimits'))
  }
  if (numero > 4_294_967_295) throw new Error(t('users.errLimits'))
  return numero
}

function ehErroDeSintaxe(erro: unknown): boolean {
  const codigo = (erro as { code?: string; errno?: number }).code
  const errno = (erro as { errno?: number }).errno
  return codigo === 'ER_PARSE_ERROR' || errno === 1064
}

async function executarLimites(
  pool: Pool,
  conta: ContaUsuario,
  limites: Limites
): Promise<void> {
  try {
    await pool.query(sqlLimitesUsuario(conta, limites))
  } catch (erro) {
    if (!ehErroDeSintaxe(erro)) throw erro
    // Servidores antigos (MySQL 5.5) sem ALTER USER ... WITH MAX_*: o
    // GRANT USAGE ... WITH define os mesmos limites.
    for (const comando of sqlLimitesUsuarioLegado(conta, limites)) {
      await pool.query(comando)
    }
  }
}

async function executarAutenticacao(
  pool: Pool,
  criar: boolean,
  conta: ContaUsuario,
  senha: string,
  plugin: string,
  mariaDb: boolean
): Promise<void> {
  const montar = (pluginUsado: string): string =>
    criar
      ? sqlCriarUsuario(conta, senha, pluginUsado, mariaDb)
      : sqlAlterarSenhaUsuario(conta, senha, pluginUsado, mariaDb)
  try {
    await pool.query(montar(plugin))
  } catch (erro) {
    if (!ehErroDeSintaxe(erro)) throw erro
    // MySQL 5.5 e anteriores não têm ALTER USER ... IDENTIFIED BY.
    if (!criar) {
      try {
        await pool.query(sqlDefinirSenhaLegado(conta, senha))
        return
      } catch (erroLegado) {
        if (!plugin) throw erroLegado
      }
    }
    // Servidor antigo que não aceita identificação com plugin em texto:
    // repete com a autenticação padrão para a senha não deixar de ser salva.
    if (plugin) {
      await pool.query(montar(''))
      return
    }
    throw erro
  }
}

export async function salvar(
  perfilId: string,
  pedido: SalvarUsuarioBancoPedido
): Promise<DetalhesUsuarioBanco> {
  const usuario = (pedido.usuario ?? '').trim()
  const host = (pedido.host ?? '').trim()
  if (!usuario) throw new Error(t('users.errUsername'))
  if (!host) throw new Error(t('users.errHost'))

  const plugin = (pedido.plugin ?? '').trim()
  const senha = typeof pedido.senha === 'string' ? pedido.senha : ''
  const limites: Limites = {
    maxQueriesPorHora: validarLimites(pedido.maxQueriesPorHora),
    maxUpdatesPorHora: validarLimites(pedido.maxUpdatesPorHora),
    maxConexoesPorHora: validarLimites(pedido.maxConexoesPorHora),
    maxConexoesUsuario: validarLimites(pedido.maxConexoesUsuario)
  }

  const pool = obterMeta(perfilId)
  const catalogo = await carregarCatalogo(perfilId)
  const mariaDb = mariaDbDoPerfil(perfilId)
  let versaoServidor = ''
  try {
    versaoServidor = obter(perfilId).info.versao ?? ''
  } catch {
    versaoServidor = ''
  }
  const podePlugin = suportaPluginPorVersao(versaoServidor)
  let atuais = privilegiosVazios()
  let limitesAnteriores: Limites | null = null
  let pluginAnterior = ''
  const contaNova: ContaUsuario = { usuario, host }
  const original = pedido.original

  if (original) {
    const detalhesAtuais = await carregarDetalhesComCatalogo(
      perfilId,
      { usuario: original.usuario, host: original.host },
      catalogo
    )
    atuais = detalhesAtuais.privilegios
    limitesAnteriores = {
      maxQueriesPorHora: detalhesAtuais.conta.maxQueriesPorHora,
      maxUpdatesPorHora: detalhesAtuais.conta.maxUpdatesPorHora,
      maxConexoesPorHora: detalhesAtuais.conta.maxConexoesPorHora,
      maxConexoesUsuario: detalhesAtuais.conta.maxConexoesUsuario
    }
    pluginAnterior = detalhesAtuais.conta.plugin

    const mudouConta =
      original.usuario !== usuario || original.host !== host
    const pluginMudou =
      podePlugin && plugin !== '' && plugin !== pluginAnterior
    if (pluginMudou && !senha) {
      throw new Error(t('users.errPluginNeedsPassword'))
    }

    if (mudouConta) {
      await pool.query(
        sqlRenomearUsuario(
          { usuario: original.usuario, host: original.host },
          contaNova
        )
      )
    }
    if (senha) {
      await executarAutenticacao(
        pool,
        false,
        contaNova,
        senha,
        podePlugin ? plugin || pluginAnterior : '',
        mariaDb
      )
    }
  } else {
    await executarAutenticacao(
      pool,
      true,
      contaNova,
      senha,
      podePlugin ? plugin : '',
      mariaDb
    )
  }

  const mudouLimites =
    !limitesAnteriores ||
    limites.maxQueriesPorHora !== limitesAnteriores.maxQueriesPorHora ||
    limites.maxUpdatesPorHora !== limitesAnteriores.maxUpdatesPorHora ||
    limites.maxConexoesPorHora !== limitesAnteriores.maxConexoesPorHora ||
    limites.maxConexoesUsuario !== limitesAnteriores.maxConexoesUsuario
  if (mudouLimites && (original || Object.values(limites).some((valor) => valor !== 0))) {
    await executarLimites(pool, contaNova, limites)
  }

  const comandos = gerarComandosPrivilegios(
    contaNova,
    atuais,
    pedido.privilegios ?? privilegiosVazios(),
    catalogo.listas
  )
  for (const comando of comandos) {
    await pool.query(comando)
  }

  return carregarDetalhesComCatalogo(perfilId, contaNova, catalogo)
}

export async function remover(
  perfilId: string,
  usuario: string,
  host: string
): Promise<void> {
  const conta = { usuario: (usuario ?? '').trim(), host: (host ?? '').trim() }
  if (!conta.usuario) throw new Error(t('users.errUsername'))
  if (!conta.host) throw new Error(t('users.errHost'))
  const pool = obterMeta(perfilId)
  try {
    await pool.query(sqlExcluirUsuario(conta))
  } catch (erro) {
    throw new Error(mensagemDeErro(erro))
  }
}
