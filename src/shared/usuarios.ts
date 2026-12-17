import type {
  ContaUsuario,
  EscopoPrivilegio,
  ListasPrivilegios,
  PrivilegioEscopo,
  PrivilegioServidor,
  PrivilegiosUsuario
} from './tipos'

const PRIVILEGIOS_COLUNA = ['INSERT', 'REFERENCES', 'SELECT', 'UPDATE']
const PRIVILEGIOS_ESPECIAIS = new Set(['USAGE', 'PROXY', 'ALL', 'ALL PRIVILEGES'])

/** Nome canônico: maiúsculo, espaços simples; GRANT vira GRANT OPTION. */
export function normalizarPrivilegio(nome: string): string {
  const limpo = (nome ?? '').trim().replace(/\s+/g, ' ').toUpperCase()
  if (limpo === 'GRANT') return 'GRANT OPTION'
  return limpo
}

const ALIASES: Record<string, string[]> = {
  'REPLICATION CLIENT': ['BINLOG MONITOR'],
  'BINLOG MONITOR': ['REPLICATION CLIENT'],
  'DELETE HISTORY': ['DELETE VERSIONING ROWS'],
  'DELETE VERSIONING ROWS': ['DELETE HISTORY'],
  'REPLICA MONITOR': ['SLAVE MONITOR'],
  'SLAVE MONITOR': ['REPLICA MONITOR'],
  'REPLICATION SLAVE': ['REPLICATION REPLICA'],
  'REPLICATION REPLICA': ['REPLICATION SLAVE']
}

function canonizarPrivilegio(nome: string, nomesCatalogo: Set<string>): string {
  const base = normalizarPrivilegio(nome)
  if (nomesCatalogo.has(base)) return base
  for (const alias of ALIASES[base] ?? []) {
    if (nomesCatalogo.has(alias)) return alias
  }
  return base
}

/**
 * Listas de privilégios por nível a partir do SHOW PRIVILEGES do servidor.
 * O contexto declarado pelo próprio servidor diz onde cada privilégio pode
 * ser concedido (inclui privilégios dinâmicos do MySQL 8 e os novos do
 * MariaDB 11 já com o nome/contexto do servidor).
 */
export function listasDePrivilegios(
  catalogo: PrivilegioServidor[]
): ListasPrivilegios {
  const nomes = new Set<string>()
  for (const item of catalogo) nomes.add(normalizarPrivilegio(item.nome))

  const globais = new Set<string>()
  const banco = new Set<string>()
  const objeto = new Set<string>()
  const rotina = new Set<string>()

  for (const item of catalogo) {
    const nome = canonizarPrivilegio(item.nome, nomes)
    if (!nome || PRIVILEGIOS_ESPECIAIS.has(nome)) continue
    const contexto = (item.contexto ?? '').toLowerCase()
    globais.add(nome)
    if (/(databases|tables|indexes|functions|procedures)/.test(contexto)) {
      banco.add(nome)
    }
    if (/tables/.test(contexto)) objeto.add(nome)
    if (/(functions|procedures)/.test(contexto)) rotina.add(nome)
  }

  // GRANT OPTION é concedido em todos os níveis exceto coluna (MySQL une ao
  // WITH GRANT OPTION na tabela inteira); garante mesmo se o servidor omitir.
  for (const lista of [globais, banco, objeto, rotina]) {
    lista.add('GRANT OPTION')
  }

  const ordenar = (conjunto: Set<string>): string[] =>
    [...conjunto].sort((a, b) => a.localeCompare(b))

  return {
    globais: ordenar(globais),
    banco: ordenar(banco),
    objeto: ordenar(objeto),
    coluna: [...PRIVILEGIOS_COLUNA],
    rotina: ordenar(rotina)
  }
}

export function chaveEscopo(escopo: EscopoPrivilegio): string {
  switch (escopo.tipo) {
    case 'banco':
      return `b\u0000${escopo.banco}`
    case 'objeto':
      return `o\u0000${escopo.banco}\u0000${escopo.objeto ?? ''}`
    case 'coluna':
      return `c\u0000${escopo.banco}\u0000${escopo.objeto ?? ''}\u0000${escopo.coluna ?? ''}`
    case 'procedure':
      return `p\u0000${escopo.banco}\u0000${escopo.objeto ?? ''}`
    case 'function':
      return `f\u0000${escopo.banco}\u0000${escopo.objeto ?? ''}`
  }
}

export function escopoIgual(a: EscopoPrivilegio, b: EscopoPrivilegio): boolean {
  return chaveEscopo(a) === chaveEscopo(b)
}

/** Ordena/deduplica privilégios e escopos para comparação estável. */
export function normalizarPrivilegiosUsuario(
  privilegios: PrivilegiosUsuario
): PrivilegiosUsuario {
  const globais = [
    ...new Set(
      (privilegios.globais ?? []).map(normalizarPrivilegio).filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b))

  const porChave = new Map<string, { escopo: EscopoPrivilegio; set: Set<string> }>()
  for (const entrada of privilegios.escopos ?? []) {
    const escopo = entrada.escopo
    const chave = chaveEscopo(escopo)
    const atual = porChave.get(chave) ?? { escopo, set: new Set<string>() }
    for (const nome of entrada.privilegios ?? []) {
      const limpo = normalizarPrivilegio(nome)
      if (limpo) atual.set.add(limpo)
    }
    porChave.set(chave, atual)
  }

  const escopos: PrivilegioEscopo[] = [...porChave.entries()]
    .filter(([, valor]) => valor.set.size > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, valor]) => ({
      escopo: valor.escopo,
      privilegios: [...valor.set].sort((a, b) => a.localeCompare(b))
    }))

  return { globais, escopos }
}

export function privilegiosVazios(): PrivilegiosUsuario {
  return { globais: [], escopos: [] }
}

export function existePrivilegio(
  privilegios: PrivilegiosUsuario,
  escopo: EscopoPrivilegio | null,
  nome: string
): boolean {
  const alvo = normalizarPrivilegio(nome)
  if (escopo === null) return privilegios.globais.includes(alvo)
  const chave = chaveEscopo(escopo)
  const entrada = privilegios.escopos.find(
    (item) => chaveEscopo(item.escopo) === chave
  )
  return entrada?.privilegios.includes(alvo) ?? false
}

export function privilegiosDoEscopo(
  privilegios: PrivilegiosUsuario,
  escopo: EscopoPrivilegio | null
): string[] {
  if (escopo === null) return privilegios.globais
  const chave = chaveEscopo(escopo)
  return (
    privilegios.escopos.find((item) => chaveEscopo(item.escopo) === chave)
      ?.privilegios ?? []
  )
}

/** Define a lista de privilégios de um escopo (global quando `escopo` é null). */
export function definirPrivilegiosDoEscopo(
  privilegios: PrivilegiosUsuario,
  escopo: EscopoPrivilegio | null,
  lista: string[]
): PrivilegiosUsuario {
  const limpos = [
    ...new Set(lista.map(normalizarPrivilegio).filter(Boolean))
  ].sort((a, b) => a.localeCompare(b))
  if (escopo === null) {
    return normalizarPrivilegiosUsuario({ ...privilegios, globais: limpos })
  }
  const chave = chaveEscopo(escopo)
  const outros = privilegios.escopos.filter(
    (item) => chaveEscopo(item.escopo) !== chave
  )
  return normalizarPrivilegiosUsuario({
    globais: privilegios.globais,
    escopos:
      limpos.length > 0
        ? [...outros, { escopo, privilegios: limpos }]
        : outros
  })
}

/** ----- Parser de SHOW GRANTS ----- */

function encontrarForaDeAspas(
  texto: string,
  procurado: string,
  inicio = 0
): number {
  const alvo = procurado.toUpperCase()
  let aspas: string | null = null
  for (let i = inicio; i <= texto.length - alvo.length; i += 1) {
    const caractere = texto[i]
    if (aspas) {
      if (caractere === '\\' && aspas !== '`') {
        i += 1
        continue
      }
      if (caractere === aspas) {
        if (texto[i + 1] === aspas) {
          i += 1
          continue
        }
        aspas = null
      }
      continue
    }
    if (caractere === '`' || caractere === "'" || caractere === '"') {
      aspas = caractere
      continue
    }
    if (texto.slice(i, i + alvo.length).toUpperCase() === alvo) return i
  }
  return -1
}

function dividirTopo(texto: string, separador: string): string[] {
  const partes: string[] = []
  let atual = ''
  let profundidade = 0
  let aspas: string | null = null
  for (let i = 0; i < texto.length; i += 1) {
    const caractere = texto[i]
    if (aspas) {
      atual += caractere
      if (caractere === '\\' && aspas !== '`' && i + 1 < texto.length) {
        atual += texto[i + 1]
        i += 1
        continue
      }
      if (caractere === aspas) {
        if (texto[i + 1] === aspas) {
          atual += texto[i + 1]
          i += 1
          continue
        }
        aspas = null
      }
      continue
    }
    if (caractere === '`' || caractere === "'" || caractere === '"') {
      aspas = caractere
      atual += caractere
      continue
    }
    if (caractere === '(') profundidade += 1
    if (caractere === ')') profundidade = Math.max(0, profundidade - 1)
    if (caractere === separador && profundidade === 0) {
      partes.push(atual)
      atual = ''
      continue
    }
    atual += caractere
  }
  partes.push(atual)
  return partes
}

function lerIdentificador(
  texto: string,
  inicio: number
): { valor: string; fim: number } | null {
  let i = inicio
  while (i < texto.length && /\s/.test(texto[i])) i += 1
  if (i >= texto.length) return null
  const abre = texto[i]
  if (abre === '`' || abre === "'" || abre === '"') {
    let valor = ''
    i += 1
    while (i < texto.length) {
      const caractere = texto[i]
      if (caractere === abre) {
        if (texto[i + 1] === abre) {
          valor += abre
          i += 2
          continue
        }
        i += 1
        return { valor, fim: i }
      }
      if (caractere === '\\' && abre !== '`' && i + 1 < texto.length) {
        valor += texto[i + 1]
        i += 2
        continue
      }
      valor += caractere
      i += 1
    }
    return null
  }
  let valor = ''
  while (i < texto.length && texto[i] !== '.' && !/\s/.test(texto[i])) {
    valor += texto[i]
    i += 1
  }
  return valor ? { valor, fim: i } : null
}

function separarQualificado(texto: string): string[] | null {
  const partes: string[] = []
  let pos = 0
  while (pos < texto.length) {
    while (pos < texto.length && /\s/.test(texto[pos])) pos += 1
    if (pos >= texto.length) break
    const identificador = lerIdentificador(texto, pos)
    if (!identificador) return null
    partes.push(identificador.valor)
    pos = identificador.fim
    while (pos < texto.length && /\s/.test(texto[pos])) pos += 1
    if (texto[pos] === '.') {
      pos += 1
      continue
    }
    break
  }
  if (pos < texto.length && texto.slice(pos).trim() !== '') return null
  return partes.length > 0 ? partes : null
}

function nomeDeColuna(texto: string): string {
  const limpo = texto.trim()
  const identificador = lerIdentificador(limpo, 0)
  return identificador?.valor ?? limpo
}

type NivelAnalise =
  | { tipo: 'global' }
  | { tipo: 'banco'; banco: string }
  | { tipo: 'objeto'; banco: string; objeto: string }
  | { tipo: 'procedure'; banco: string; objeto: string }
  | { tipo: 'function'; banco: string; objeto: string }

function analisarEscopo(texto: string): NivelAnalise | null {
  const limpo = texto.trim()
  if (/^\*\.\*$/.test(limpo)) return { tipo: 'global' }

  const rotina = /^(PROCEDURE|FUNCTION)\s+([\s\S]+)$/i.exec(limpo)
  if (rotina) {
    const partes = separarQualificado(rotina[2].trim())
    if (!partes || partes.length !== 2) return null
    return {
      tipo: rotina[1].toUpperCase() === 'PROCEDURE' ? 'procedure' : 'function',
      banco: partes[0],
      objeto: partes[1]
    }
  }

  const semTabela = limpo.replace(/^TABLE\s+/i, '')
  const partes = separarQualificado(semTabela)
  if (!partes || partes.length !== 2) return null
  const [banco, nome] = partes
  if (banco === '*' && nome === '*') return { tipo: 'global' }
  if (nome === '*') return { tipo: 'banco', banco }
  return { tipo: 'objeto', banco, objeto: nome }
}

/**
 * Traduz as linhas do SHOW GRANTS para a estrutura canônica da tela.
 * - `ALL PRIVILEGES` é expandido na lista do nível (sem privilégios dinâmicos
 *   no global e sem GRANT OPTION, que vem do WITH GRANT OPTION);
 * - privilégios com lista de colunas (ex.: `SELECT (a, b)`) viram escopos de
 *   coluna; `WITH GRANT OPTION` nesses casos vale para a tabela (regra do
 *   MySQL/MariaDB);
 * - linhas de PROXY, roles e REVOKEs parciais não são alteradas (ignoradas).
 */
export function analisarShowGrants(
  linhas: string[],
  listas: ListasPrivilegios,
  catalogo: PrivilegioServidor[] = []
): PrivilegiosUsuario {
  const nomesCatalogo = new Set(
    catalogo.map((item) => normalizarPrivilegio(item.nome))
  )
  const globais = new Set<string>()
  const escopos = new Map<string, { escopo: EscopoPrivilegio; set: Set<string> }>()

  const canonico = (nome: string): string =>
    nomesCatalogo.size > 0
      ? canonizarPrivilegio(nome, nomesCatalogo)
      : normalizarPrivilegio(nome)

  const escopoDe = (nivel: NivelAnalise): EscopoPrivilegio | null => {
    switch (nivel.tipo) {
      case 'global':
        return null
      case 'banco':
        return { tipo: 'banco', banco: nivel.banco }
      case 'objeto':
        return { tipo: 'objeto', banco: nivel.banco, objeto: nivel.objeto }
      case 'procedure':
        return { tipo: 'procedure', banco: nivel.banco, objeto: nivel.objeto }
      case 'function':
        return { tipo: 'function', banco: nivel.banco, objeto: nivel.objeto }
    }
  }

  const adicionar = (escopo: EscopoPrivilegio | null, nome: string): void => {
    const privilegio = canonico(nome)
    if (!privilegio || PRIVILEGIOS_ESPECIAIS.has(privilegio)) return
    if (escopo === null) {
      globais.add(privilegio)
      return
    }
    const chave = chaveEscopo(escopo)
    const atual = escopos.get(chave) ?? { escopo, set: new Set<string>() }
    atual.set.add(privilegio)
    escopos.set(chave, atual)
  }

  const listaDoNivel = (nivel: NivelAnalise): string[] => {
    const todos =
      nivel.tipo === 'global'
        ? listas.globais
        : nivel.tipo === 'banco'
          ? listas.banco
          : nivel.tipo === 'objeto'
            ? listas.objeto
            : listas.rotina
    return todos.filter((nome) => {
      const limpo = normalizarPrivilegio(nome)
      // ALL PRIVILEGES cobre só os privilégios estáticos (dinâmicos do MySQL 8
      // têm underscore no nome e precisam ser concedidos individualmente;
      // GRANT OPTION vem do WITH GRANT OPTION).
      return limpo !== 'GRANT OPTION' && !limpo.includes('_')
    })
  }

  for (const bruta of linhas) {
    const linha = String(bruta ?? '').trim()
    if (!/^GRANT\s+/i.test(linha)) continue
    if (/^GRANT\s+PROXY\b/i.test(linha)) continue

    let corpo = linha
    let comGrantOption = false
    const grantOption = /\s+WITH\s+GRANT\s+OPTION\s*$/i.exec(corpo)
    if (grantOption) {
      comGrantOption = true
      corpo = corpo.slice(0, grantOption.index)
    }

    const posOn = encontrarForaDeAspas(corpo, ' ON ', 6)
    if (posOn < 0) continue // GRANT role TO ...
    const posTo = encontrarForaDeAspas(corpo, ' TO ', posOn + 4)
    if (posTo < 0) continue

    const privTexto = corpo.slice(6, posOn).trim()
    const escopoTexto = corpo.slice(posOn + 4, posTo).trim()
    const nivel = analisarEscopo(escopoTexto)
    if (!nivel) continue
    const escopo = escopoDe(nivel)

    const itens = dividirTopo(privTexto, ',')
    for (const itemBruto of itens) {
      const item = itemBruto.trim()
      if (!item) continue
      const comColunas = /^([^()]+?)\s*\(([\s\S]*)\)\s*$/.exec(item)
      if (comColunas) {
        const nomePriv = normalizarPrivilegio(comColunas[1])
        if (nomePriv === 'ALL' || nomePriv === 'ALL PRIVILEGES') {
          for (const nome of listaDoNivel(nivel)) adicionar(escopo, nome)
          continue
        }
        const colunas = dividirTopo(comColunas[2], ',')
          .map(nomeDeColuna)
          .filter(Boolean)
        if (
          nivel.tipo === 'objeto' &&
          (nomePriv === 'GRANT OPTION' || nomePriv === 'USAGE')
        ) {
          continue
        }
        if (nivel.tipo === 'objeto') {
          for (const coluna of colunas) {
            adicionar(
              { tipo: 'coluna', banco: nivel.banco, objeto: nivel.objeto, coluna },
              nomePriv
            )
          }
        } else {
          // Fora de tabela não há privilégio por coluna (ignora a lista).
          adicionar(escopo, nomePriv)
        }
        continue
      }

      const nome = normalizarPrivilegio(item)
      if (nome === 'ALL' || nome === 'ALL PRIVILEGES') {
        for (const adicionarNome of listaDoNivel(nivel)) {
          adicionar(escopo, adicionarNome)
        }
        continue
      }
      if (nome === 'USAGE' || nome === 'PROXY') continue
      adicionar(escopo, nome)
    }

    if (comGrantOption) {
      if (nivel.tipo === 'global') {
        globais.add('GRANT OPTION')
      } else if (nivel.tipo === 'objeto') {
        // WITH GRANT OPTION junto de privilégios de coluna vale na tabela.
        adicionar(
          { tipo: 'objeto', banco: nivel.banco, objeto: nivel.objeto },
          'GRANT OPTION'
        )
      } else {
        adicionar(escopo, 'GRANT OPTION')
      }
    }
  }

  return normalizarPrivilegiosUsuario({
    globais: [...globais],
    escopos: [...escopos.values()].map((item) => ({
      escopo: item.escopo,
      privilegios: [...item.set]
    }))
  })
}

/** ----- Geração de SQL ----- */

export function literalSql(texto: string): string {
  return `'${String(texto ?? '').replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
}

export function identificadorSql(nome: string): string {
  return `\`${String(nome ?? '').replace(/`/g, '``')}\``
}

export function contaSql(conta: ContaUsuario): string {
  return `${literalSql(conta.usuario)}@${literalSql(conta.host)}`
}

function escopoSql(escopo: EscopoPrivilegio | null): string {
  if (escopo === null) return '*.*'
  switch (escopo.tipo) {
    case 'banco':
      return `${identificadorSql(escopo.banco)}.*`
    case 'objeto':
    case 'coluna':
      return `${identificadorSql(escopo.banco)}.${identificadorSql(escopo.objeto ?? '')}`
    case 'procedure':
      return `PROCEDURE ${identificadorSql(escopo.banco)}.${identificadorSql(escopo.objeto ?? '')}`
    case 'function':
      return `FUNCTION ${identificadorSql(escopo.banco)}.${identificadorSql(escopo.objeto ?? '')}`
  }
}

function especificacaoPrivilegio(
  nome: string,
  escopo: EscopoPrivilegio | null
): string {
  if (escopo?.tipo === 'coluna') {
    return `${normalizarPrivilegio(nome)} (${identificadorSql(escopo.coluna ?? '')})`
  }
  return normalizarPrivilegio(nome)
}

interface EntradaEscopo {
  chave: string
  escopo: EscopoPrivilegio | null
  privilegios: string[]
}

function mapaDeEscopos(privilegios: PrivilegiosUsuario): Map<string, EntradaEscopo> {
  const mapa = new Map<string, EntradaEscopo>()
  mapa.set('\u0000global', {
    chave: '\u0000global',
    escopo: null,
    privilegios: privilegios.globais
  })
  for (const item of privilegios.escopos) {
    mapa.set(chaveEscopo(item.escopo), {
      chave: chaveEscopo(item.escopo),
      escopo: item.escopo,
      privilegios: item.privilegios
    })
  }
  return mapa
}

/**
 * Gera os comandos GRANT/REVOKE mínimos entre o estado atual e o desejado.
 * GRANT OPTION é aplicado com WITH GRANT OPTION (ou USAGE ... WITH GRANT
 * OPTION quando é a única mudança) e revogado com REVOKE GRANT OPTION;
 * colunas usam a lista entre parênteses; rotinas usam PROCEDURE/FUNCTION.
 */
export function gerarComandosPrivilegios(
  conta: ContaUsuario,
  atuais: PrivilegiosUsuario,
  desejados: PrivilegiosUsuario,
  _listas?: ListasPrivilegios
): string[] {
  const contaAlvo = contaSql(conta)
  const antes = mapaDeEscopos(normalizarPrivilegiosUsuario(atuais))
  const depois = mapaDeEscopos(normalizarPrivilegiosUsuario(desejados))
  const comandos: string[] = []
  const chaves = new Set([...antes.keys(), ...depois.keys()])

  for (const chave of [...chaves].sort()) {
    const atual = new Set(antes.get(chave)?.privilegios ?? [])
    const desejado = new Set(depois.get(chave)?.privilegios ?? [])
    const escopo = antes.get(chave)?.escopo ?? depois.get(chave)?.escopo ?? null

    const adicionados = [...desejado].filter((nome) => !atual.has(nome))
    const removidos = [...atual].filter((nome) => !desejado.has(nome))
    if (adicionados.length === 0 && removidos.length === 0) continue

    const adicionarGo = adicionados.includes('GRANT OPTION')
    const removerGo = removidos.includes('GRANT OPTION')
    const adicionarOutros = adicionados
      .filter((nome) => nome !== 'GRANT OPTION')
      .map((nome) => especificacaoPrivilegio(nome, escopo))
    const removerOutros = removidos
      .filter((nome) => nome !== 'GRANT OPTION')
      .map((nome) => especificacaoPrivilegio(nome, escopo))
    const alvo = escopoSql(escopo)

    if (removerOutros.length > 0) {
      comandos.push(
        `REVOKE ${removerOutros.join(', ')} ON ${alvo} FROM ${contaAlvo}`
      )
    }
    if (removerGo) {
      comandos.push(`REVOKE GRANT OPTION ON ${alvo} FROM ${contaAlvo}`)
    }
    if (adicionarOutros.length > 0) {
      comandos.push(
        `GRANT ${adicionarOutros.join(', ')} ON ${alvo} TO ${contaAlvo}${
          adicionarGo ? ' WITH GRANT OPTION' : ''
        }`
      )
    } else if (adicionarGo) {
      comandos.push(
        `GRANT USAGE ON ${alvo} TO ${contaAlvo} WITH GRANT OPTION`
      )
    }
  }

  return comandos
}

function clausulaAutenticacao(
  senha: string,
  plugin: string,
  mariaDb: boolean
): string {
  const nomePlugin = (plugin ?? '').trim()
  if (!senha) return ''
  if (!nomePlugin || (!mariaDb && nomePlugin === '(default)')) {
    return ` IDENTIFIED BY ${literalSql(senha)}`
  }
  if (mariaDb) {
    return ` IDENTIFIED VIA ${identificadorSql(nomePlugin)} USING PASSWORD(${literalSql(senha)})`
  }
  return ` IDENTIFIED WITH ${identificadorSql(nomePlugin)} BY ${literalSql(senha)}`
}

export function sqlCriarUsuario(
  conta: ContaUsuario,
  senha: string,
  plugin: string,
  mariaDb: boolean
): string {
  return `CREATE USER ${contaSql(conta)}${clausulaAutenticacao(senha, plugin, mariaDb)}`
}

export function sqlAlterarSenhaUsuario(
  conta: ContaUsuario,
  senha: string,
  plugin: string,
  mariaDb: boolean
): string {
  return `ALTER USER ${contaSql(conta)}${clausulaAutenticacao(senha, plugin, mariaDb)}`
}

/** Fallback para MySQL 5.5 e anteriores, sem ALTER USER ... IDENTIFIED BY. */
export function sqlDefinirSenhaLegado(conta: ContaUsuario, senha: string): string {
  return `SET PASSWORD FOR ${contaSql(conta)} = PASSWORD(${literalSql(senha)})`
}

export function sqlRenomearUsuario(de: ContaUsuario, para: ContaUsuario): string {
  return `RENAME USER ${contaSql(de)} TO ${contaSql(para)}`
}

export function sqlLimitesUsuario(
  conta: ContaUsuario,
  limites: {
    maxQueriesPorHora: number
    maxUpdatesPorHora: number
    maxConexoesPorHora: number
    maxConexoesUsuario: number
  }
): string {
  return (
    `ALTER USER ${contaSql(conta)} ` +
    `WITH MAX_QUERIES_PER_HOUR ${limites.maxQueriesPorHora} ` +
    `MAX_UPDATES_PER_HOUR ${limites.maxUpdatesPorHora} ` +
    `MAX_CONNECTIONS_PER_HOUR ${limites.maxConexoesPorHora} ` +
    `MAX_USER_CONNECTIONS ${limites.maxConexoesUsuario}`
  )
}

/**
 * Fallback para servidores antigos (MySQL 5.5 e anteriores) sem
 * `ALTER USER ... WITH MAX_*`: o `GRANT USAGE ... WITH` define os mesmos
 * limites de recursos sem tocar direto em mysql.user.
 */
export function sqlLimitesUsuarioLegado(
  conta: ContaUsuario,
  limites: {
    maxQueriesPorHora: number
    maxUpdatesPorHora: number
    maxConexoesPorHora: number
    maxConexoesUsuario: number
  }
): string[] {
  return [
    `GRANT USAGE ON *.* TO ${contaSql(conta)} ` +
      `WITH MAX_QUERIES_PER_HOUR ${limites.maxQueriesPorHora} ` +
      `MAX_UPDATES_PER_HOUR ${limites.maxUpdatesPorHora} ` +
      `MAX_CONNECTIONS_PER_HOUR ${limites.maxConexoesPorHora} ` +
      `MAX_USER_CONNECTIONS ${limites.maxConexoesUsuario}`
  ]
}

/**
 * Servidores que aceitam `IDENTIFIED WITH/VIA plugin BY/USING PASSWORD(...)`.
 * MySQL só a partir do 5.7 (antes disso só IDENTIFIED BY ou WITH ... AS hash);
 * MariaDB a partir do 10.4 (VIA plugin USING PASSWORD).
 */
export function suportaPluginPorVersao(versao: string): boolean {
  const limpa = String(versao ?? '').replace(/^5\.5\.5-/, '')
  const achado = /(\d+)\.(\d+)/.exec(limpa)
  if (!achado) return false
  const maior = Number(achado[1])
  const menor = Number(achado[2])
  if (/mariadb/i.test(limpa)) {
    return maior > 10 || (maior === 10 && menor >= 4)
  }
  return maior > 5 || (maior === 5 && menor >= 7)
}

export function sqlExcluirUsuario(conta: ContaUsuario): string {
  return `DROP USER ${contaSql(conta)}`
}

export function listasParaEscopo(
  escopo: EscopoPrivilegio,
  listas: ListasPrivilegios
): string[] {
  switch (escopo.tipo) {
    case 'banco':
      return listas.banco
    case 'objeto':
      return listas.objeto
    case 'coluna':
      return listas.coluna
    case 'procedure':
    case 'function':
      return listas.rotina
  }
}
