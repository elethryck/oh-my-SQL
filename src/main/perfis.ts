import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type {
  EntradaPastaConexao,
  PastaConexao,
  Perfil,
  PerfilPublico,
  SshConfig,
  SshConfigPublico
} from '../shared/tipos'
import { normalizarBases } from '../shared/bancos'
import { traduzir } from '../shared/i18n'
import { idiomaAtual } from './config'

interface SshArmazenado {
  host: string
  porta: number
  usuario: string
  autenticacao: SshConfig['autenticacao']
  chaveNome?: string
  senhaCifrada?: string
  chaveCifrada?: string
  passphraseCifrada?: string
  exporAoConectar?: boolean
  exposicaoHost?: string
  exposicaoPorta?: number
  jump?: SshArmazenado
}

interface PerfilArmazenado extends Omit<Perfil, 'senha' | 'ssh' | 'sshAtivo'> {
  senhaCifrada?: string
  sshArmazenado?: SshArmazenado
  /** safeStorage quando o cofre do sistema está disponível; base64 como último recurso. */
  protecao: 'safeStorage' | 'base64'
}

const arquivo = (): string => join(app.getPath('userData'), 'perfis.json')

/** Remove bytes nulos/controle que às vezes vêm colados de túneis/terminais. */
function limpar(valor: string | undefined): string {
  return (valor ?? '').replace(/\0/g, '').trim()
}

interface DadosPerfis {
  perfis: PerfilArmazenado[]
  pastas: PastaConexao[]
}

const COR_PADRAO_PASTA = '#61afef'

let cache: DadosPerfis | null = null

/** Senhas que o usuário escolheu não gravar: vivem só nesta execução. */
const senhasSessao = new Map<string, string>()

function corValida(cor: string | undefined): string {
  return cor && /^#[0-9a-f]{6}$/i.test(cor) ? cor : COR_PADRAO_PASTA
}

function dados(): DadosPerfis {
  if (cache) return cache

  try {
    if (!existsSync(arquivo())) {
      cache = { perfis: [], pastas: [] }
      return cache
    }

    const bruto = JSON.parse(readFileSync(arquivo(), 'utf8'))
    const perfis = Array.isArray(bruto?.perfis)
      ? (bruto.perfis as PerfilArmazenado[])
      : []
    const pastas = (Array.isArray(bruto?.pastas)
      ? (bruto.pastas as PastaConexao[])
      : []
    ).map((pasta) => ({ ...pasta, cor: corValida(pasta.cor) }))

    // Limpa vínculos com pastas que não existem mais (arquivo editado à mão).
    const ids = new Set(pastas.map((pasta) => pasta.id))
    cache = {
      perfis: perfis.map((perfil) =>
        perfil.pastaId && !ids.has(perfil.pastaId)
          ? { ...perfil, pastaId: undefined }
          : perfil
      ),
      pastas
    }
  } catch (erro) {
    console.error('Falha ao ler perfis:', erro)
    cache = { perfis: [], pastas: [] }
  }

  return cache
}

function carregar(): PerfilArmazenado[] {
  return dados().perfis
}

function gravar(): void {
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  const atual = dados()
  writeFileSync(
    caminho,
    JSON.stringify({ perfis: atual.perfis, pastas: atual.pastas }, null, 2),
    'utf8'
  )
}

function pastaValida(pastaId: string | null | undefined): string | undefined {
  if (!pastaId) return undefined
  return dados().pastas.some((pasta) => pasta.id === pastaId)
    ? pastaId
    : undefined
}

function cifrar(senha: string | undefined): Pick<PerfilArmazenado, 'senhaCifrada' | 'protecao'> {
  if (!senha) return { protecao: 'safeStorage' }

  if (safeStorage.isEncryptionAvailable()) {
    return { senhaCifrada: safeStorage.encryptString(senha).toString('base64'), protecao: 'safeStorage' }
  }

  console.warn('Cofre do sistema indisponível: senha guardada com ofuscação fraca (base64).')
  return { senhaCifrada: Buffer.from(senha, 'utf8').toString('base64'), protecao: 'base64' }
}

function decifrar(perfil: PerfilArmazenado): string | undefined {
  if (!perfil.senhaCifrada) return undefined

  try {
    const dados = Buffer.from(perfil.senhaCifrada, 'base64')
    return perfil.protecao === 'safeStorage'
      ? safeStorage.decryptString(dados)
      : dados.toString('utf8')
  } catch (erro) {
    console.error(`Não foi possível decifrar a senha do perfil "${perfil.nome}":`, erro)
    return undefined
  }
}

/** Cada segredo de SSH guarda o próprio método de cifra no prefixo. */
function cifrarSegredo(valor: string | undefined): string | undefined {
  if (!valor) return undefined

  if (safeStorage.isEncryptionAvailable()) {
    return `s1:${safeStorage.encryptString(valor).toString('base64')}`
  }

  console.warn('Cofre do sistema indisponível: segredo SSH guardado com ofuscação fraca (base64).')
  return `b64:${Buffer.from(valor, 'utf8').toString('base64')}`
}

function decifrarSegredo(valor: string | undefined): string | undefined {
  if (!valor) return undefined

  try {
    if (valor.startsWith('s1:')) {
      return safeStorage.decryptString(Buffer.from(valor.slice(3), 'base64'))
    }
    if (valor.startsWith('b64:')) {
      return Buffer.from(valor.slice(4), 'base64').toString('utf8')
    }
  } catch (erro) {
    console.error('Não foi possível decifrar um segredo SSH:', erro)
  }

  return undefined
}

function lerChave(caminho: string): string {
  try {
    const conteudo = readFileSync(caminho, 'utf8')
    if (!conteudo.trim()) {
      throw new Error(traduzir(idiomaAtual(), 'error.sshKeyEmpty'))
    }
    if (Buffer.byteLength(conteudo, 'utf8') > 512 * 1024) {
      throw new Error(traduzir(idiomaAtual(), 'error.sshKeyLarge'))
    }
    return conteudo
  } catch (erro) {
    if (
      erro instanceof Error &&
      (erro.message === traduzir(idiomaAtual(), 'error.sshKeyEmpty') ||
        erro.message === traduzir(idiomaAtual(), 'error.sshKeyLarge'))
    ) {
      throw erro
    }
    throw new Error(traduzir(idiomaAtual(), 'error.sshKeyRead', { path: caminho }))
  }
}

function sshPublico(ssh?: SshArmazenado): SshConfigPublico | undefined {
  if (!ssh) return undefined

  return {
    host: ssh.host,
    porta: ssh.porta,
    usuario: ssh.usuario,
    autenticacao: ssh.autenticacao,
    chaveNome: ssh.chaveNome,
    temSenha: Boolean(ssh.senhaCifrada),
    temChave: Boolean(ssh.chaveCifrada),
    temPassphrase: Boolean(ssh.passphraseCifrada),
    exporAoConectar: ssh.exporAoConectar === true,
    exposicaoHost: ssh.exposicaoHost,
    exposicaoPorta: ssh.exposicaoPorta,
    jump: sshPublico(ssh.jump)
  }
}

function sshComSegredos(ssh?: SshArmazenado): SshConfig | undefined {
  if (!ssh) return undefined

  return {
    host: ssh.host,
    porta: ssh.porta,
    usuario: ssh.usuario,
    autenticacao: ssh.autenticacao,
    chaveNome: ssh.chaveNome,
    senha: decifrarSegredo(ssh.senhaCifrada),
    chave: decifrarSegredo(ssh.chaveCifrada),
    passphrase: decifrarSegredo(ssh.passphraseCifrada),
    exporAoConectar: ssh.exporAoConectar,
    exposicaoHost: ssh.exposicaoHost,
    exposicaoPorta: ssh.exposicaoPorta,
    jump: sshComSegredos(ssh.jump)
  }
}

function sshParaArmazenado(
  entrada: SshConfig,
  existente?: SshArmazenado
): SshArmazenado {
  const chaveExistente = decifrarSegredo(existente?.chaveCifrada)
  let chave = entrada.chave

  if (entrada.chaveCaminho) {
    chave = lerChave(entrada.chaveCaminho)
  } else if (chave === undefined) {
    chave = chaveExistente
  }

  const senha =
    entrada.senha !== undefined
      ? entrada.senha
      : decifrarSegredo(existente?.senhaCifrada)
  const passphrase =
    entrada.passphrase !== undefined
      ? entrada.passphrase
      : decifrarSegredo(existente?.passphraseCifrada)

  const jump =
    entrada.jumpAtivo === false
      ? undefined
      : entrada.jump
        ? sshParaArmazenado(entrada.jump, existente?.jump)
        : existente?.jump

  return {
    host: limpar(entrada.host),
    porta: Number(entrada.porta) || 22,
    usuario: limpar(entrada.usuario),
    autenticacao:
      entrada.autenticacao === 'senha'
        ? 'senha'
        : entrada.autenticacao === 'agente'
          ? 'agente'
          : 'chave',
    chaveNome:
      entrada.chaveNome ||
      (entrada.chaveCaminho ? basename(entrada.chaveCaminho) : existente?.chaveNome),
    senhaCifrada: cifrarSegredo(senha),
    chaveCifrada: cifrarSegredo(chave),
    passphraseCifrada: cifrarSegredo(passphrase),
    exporAoConectar: entrada.exporAoConectar === true,
    exposicaoHost: limpar(entrada.exposicaoHost) || existente?.exposicaoHost,
    exposicaoPorta:
      Number(entrada.exposicaoPorta) || existente?.exposicaoPorta,
    jump
  }
}

function combinarSsh(atual: SshConfig, salvo?: SshConfig): SshConfig {
  const jump =
    atual.jumpAtivo === false
      ? undefined
      : atual.jump
        ? combinarSsh(atual.jump, salvo?.jump)
        : salvo?.jump

  return {
    host: limpar(atual.host) || salvo?.host || '',
    porta: Number(atual.porta) || salvo?.porta || 22,
    usuario: limpar(atual.usuario) || salvo?.usuario || '',
    autenticacao: atual.autenticacao ?? salvo?.autenticacao ?? 'chave',
    chaveNome: atual.chaveNome ?? salvo?.chaveNome,
    chaveCaminho: atual.chaveCaminho,
    senha: atual.senha !== undefined ? atual.senha : salvo?.senha,
    chave: atual.chave !== undefined ? atual.chave : salvo?.chave,
    passphrase: atual.passphrase !== undefined ? atual.passphrase : salvo?.passphrase,
    exporAoConectar:
      atual.exporAoConectar !== undefined
        ? atual.exporAoConectar
        : salvo?.exporAoConectar,
    exposicaoHost: limpar(atual.exposicaoHost) || salvo?.exposicaoHost,
    exposicaoPorta:
      Number(atual.exposicaoPorta) || salvo?.exposicaoPorta,
    jump
  }
}

/** Resolve a chave escolhida no formulário e mantém os caminhos fora da sessão. */
function resolverChave(ssh?: SshConfig): SshConfig | undefined {
  if (!ssh) return undefined

  const chave = ssh.chaveCaminho ? lerChave(ssh.chaveCaminho) : ssh.chave
  return {
    ...ssh,
    chave,
    chaveNome: ssh.chaveCaminho ? basename(ssh.chaveCaminho) : ssh.chaveNome,
    chaveCaminho: undefined,
    jump: resolverChave(ssh.jump)
  }
}

export function listarPublicos(): PerfilPublico[] {
  return carregar().map(({ senhaCifrada, protecao: _protecao, sshArmazenado, ...resto }) => ({
    ...resto,
    nome: limpar(resto.nome),
    host: limpar(resto.host),
    usuario: limpar(resto.usuario),
    base: normalizarBases(resto.base),
    senhaAntiga: resto.senhaAntiga === true,
    salvarSenha: resto.salvarSenha !== false,
    temSenha: Boolean(senhaCifrada) || senhasSessao.has(resto.id),
    ssh: sshPublico(sshArmazenado)
  }))
}

/** Uso interno: devolve o perfil com senha e segredos SSH em claro. */
export function obterComSenha(id: string): Perfil | undefined {
  const perfil = carregar().find((p) => p.id === id)
  if (!perfil) return undefined

  const { senhaCifrada: _cifrada, protecao: _protecao, sshArmazenado, ...resto } = perfil
  return {
    ...resto,
    senha: decifrar(perfil) ?? senhasSessao.get(id),
    ssh: sshComSegredos(sshArmazenado)
  }
}

/**
 * Combina os segredos digitados no formulário com os guardados no cofre. Para
 * conexões de perfis salvos, o renderer não envia a chave; o main recupera.
 */
export function completarSegredos(entrada: Perfil): Perfil {
  const salvo = entrada.id ? obterComSenha(entrada.id) : undefined

  let ssh: SshConfig | undefined
  if (entrada.sshAtivo === false) {
    ssh = undefined
  } else if (entrada.ssh) {
    ssh = combinarSsh(entrada.ssh, salvo?.ssh)
  } else {
    ssh = salvo?.ssh
  }

  return {
    ...entrada,
    senha: entrada.senha ?? salvo?.senha,
    ssh: resolverChave(ssh)
  }
}

/** Guarda a senha só na memória do processo principal (não vai para o disco). */
export function guardarSenhaSessao(id: string, senha: string): void {
  if (!id) return

  if (senha) senhasSessao.set(id, senha)
  else senhasSessao.delete(id)
}

export function salvar(entrada: Perfil): PerfilPublico {
  const lista = carregar()
  const existente = lista.find((p) => p.id === entrada.id)
  const id = entrada.id || randomUUID()
  const pretendeSalvar = entrada.salvarSenha !== false
  // O formulário não envia pasta; preserva a escolhida na tela de conexões.
  const pastaId =
    entrada.pastaId !== undefined
      ? pastaValida(entrada.pastaId)
      : existente?.pastaId

  // Sem senha nova, mantém a que já existe (no cofre ou só na memória).
  const senhaDisponivel =
    entrada.senha !== undefined
      ? entrada.senha
      : (senhasSessao.get(id) ?? (existente ? decifrar(existente) : undefined))

  let cifra: Pick<PerfilArmazenado, 'senhaCifrada' | 'protecao'>

  if (pretendeSalvar) {
    cifra = cifrar(senhaDisponivel)
    senhasSessao.delete(id)
  } else {
    if (senhaDisponivel) senhasSessao.set(id, senhaDisponivel)
    cifra = { protecao: 'safeStorage' }
  }

  const sshArmazenado =
    entrada.sshAtivo === false
      ? undefined
      : entrada.ssh
        ? sshParaArmazenado(entrada.ssh, existente?.sshArmazenado)
        : existente?.sshArmazenado

  const registro: PerfilArmazenado = {
    id,
    nome: limpar(entrada.nome),
    host: limpar(entrada.host),
    porta: Number(entrada.porta) || 3306,
    usuario: limpar(entrada.usuario),
    base: normalizarBases(entrada.base),
    ssl: Boolean(entrada.ssl),
    senhaAntiga: Boolean(entrada.senhaAntiga),
    cor: entrada.cor,
    pastaId,
    salvarSenha: pretendeSalvar,
    ...cifra,
    sshArmazenado
  }

  if (existente) {
    lista[lista.indexOf(existente)] = registro
  } else {
    lista.push(registro)
  }

  gravar()
  return listarPublicos().find((p) => p.id === id) as PerfilPublico
}

export function listarPastas(): PastaConexao[] {
  return dados().pastas
}

export function salvarPasta(entrada: EntradaPastaConexao): PastaConexao {
  const atual = dados()
  const agora = new Date().toISOString()
  const existente = entrada.id
    ? atual.pastas.find((pasta) => pasta.id === entrada.id)
    : undefined

  const pasta: PastaConexao = {
    id: existente?.id ?? randomUUID(),
    nome: entrada.nome.trim() || 'Sem nome',
    cor: corValida(entrada.cor ?? existente?.cor),
    criadoEm: existente?.criadoEm ?? agora,
    atualizadoEm: agora
  }

  atual.pastas = existente
    ? atual.pastas.map((item) => (item.id === pasta.id ? pasta : item))
    : [...atual.pastas, pasta]

  gravar()
  return pasta
}

export function removerPasta(id: string): void {
  const atual = dados()
  atual.pastas = atual.pastas.filter((pasta) => pasta.id !== id)
  atual.perfis = atual.perfis.map((perfil) =>
    perfil.pastaId === id ? { ...perfil, pastaId: undefined } : perfil
  )
  gravar()
}

export function mover(
  perfilId: string,
  pastaId: string | null
): PerfilPublico | null {
  const atual = dados()
  const existente = atual.perfis.find((perfil) => perfil.id === perfilId)
  if (!existente) return null

  const atualizado: PerfilArmazenado = {
    ...existente,
    pastaId: pastaValida(pastaId)
  }
  atual.perfis = atual.perfis.map((perfil) =>
    perfil.id === perfilId ? atualizado : perfil
  )
  gravar()
  return listarPublicos().find((perfil) => perfil.id === perfilId) ?? null
}

/** Substitui todo o arquivo de perfis (usado na importação de backup). */
export function substituir(
  entradas: Perfil[],
  pastas: PastaConexao[] = []
): void {
  cache = {
    perfis: [],
    pastas: (Array.isArray(pastas) ? pastas : []).map((pasta) => ({
      ...pasta,
      cor: corValida(pasta.cor)
    }))
  }
  gravar()

  for (const entrada of entradas) {
    salvar({ ...entrada, id: entrada.id || randomUUID() })
  }
}

export function remover(id: string): void {
  senhasSessao.delete(id)
  const atual = dados()
  atual.perfis = atual.perfis.filter((p) => p.id !== id)
  gravar()
}
