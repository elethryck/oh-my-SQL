import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type {
  EntradaPastaConexao,
  EncaminhamentoSsh,
  ModoTls,
  PastaConexao,
  Perfil,
  PerfilPublico,
  SshConfig,
  SshConfigPublico,
  TlsConfig,
  TlsPublico
} from '../shared/tipos'
import { normalizarBases } from '../shared/bancos'
import { normalizarEncaminhamentos } from '../shared/tunel'
import { normalizarHex } from '../shared/cores'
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
  encaminhamentos?: EncaminhamentoSsh[]
  jump?: SshArmazenado
}

interface TlsArmazenado {
  modo: ModoTls
  ca?: string
  certificado?: string
  chaveCifrada?: string
  senhaChaveCifrada?: string
  nomeServidor?: string
  caNome?: string
  certificadoNome?: string
  chaveNome?: string
}

interface PerfilArmazenado
  extends Omit<Perfil, 'senha' | 'ssh' | 'sshAtivo' | 'tls'> {
  senhaCifrada?: string
  sshArmazenado?: SshArmazenado
  tlsArmazenado?: TlsArmazenado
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

async function cofreDisponivel(): Promise<boolean> {
  try {
    return await safeStorage.isAsyncEncryptionAvailable()
  } catch {
    return false
  }
}

async function decifrarComCofre(dados: Buffer): Promise<string> {
  try {
    const primeira = await safeStorage.decryptStringAsync(dados)
    // Chave rotacionada no cofre: a segunda chamada já vem com a chave nova.
    if (!primeira.shouldReEncrypt) return primeira.result
    const segunda = await safeStorage.decryptStringAsync(dados)
    return segunda.result
  } catch {
    // Legado da API síncrona: no Linux (kwallet/libsecret) as chaves das duas
    // APIs não são intercambiáveis — dado antigo só abre pela síncrona. O
    // próximo salvar regrava o segredo já com a async, migrando o perfil.
    return safeStorage.decryptString(dados)
  }
}

async function cifrar(senha: string | undefined): Promise<Pick<PerfilArmazenado, 'senhaCifrada' | 'protecao'>> {
  if (!senha) return { protecao: 'safeStorage' }

  if (await cofreDisponivel()) {
    return { senhaCifrada: (await safeStorage.encryptStringAsync(senha)).toString('base64'), protecao: 'safeStorage' }
  }

  console.warn('Cofre do sistema indisponível: senha guardada com ofuscação fraca (base64).')
  return { senhaCifrada: Buffer.from(senha, 'utf8').toString('base64'), protecao: 'base64' }
}

async function decifrar(perfil: PerfilArmazenado): Promise<string | undefined> {
  if (!perfil.senhaCifrada) return undefined

  try {
    const dados = Buffer.from(perfil.senhaCifrada, 'base64')
    return perfil.protecao === 'safeStorage'
      ? await decifrarComCofre(dados)
      : dados.toString('utf8')
  } catch (erro) {
    console.error(`Não foi possível decifrar a senha do perfil "${perfil.nome}":`, erro)
    return undefined
  }
}

/** Cada segredo de SSH guarda o próprio método de cifra no prefixo. */
async function cifrarSegredo(valor: string | undefined): Promise<string | undefined> {
  if (!valor) return undefined

  if (await cofreDisponivel()) {
    return `s1:${(await safeStorage.encryptStringAsync(valor)).toString('base64')}`
  }

  console.warn('Cofre do sistema indisponível: segredo SSH guardado com ofuscação fraca (base64).')
  return `b64:${Buffer.from(valor, 'utf8').toString('base64')}`
}

async function decifrarSegredo(valor: string | undefined): Promise<string | undefined> {
  if (!valor) return undefined

  try {
    if (valor.startsWith('s1:')) {
      return await decifrarComCofre(Buffer.from(valor.slice(3), 'base64'))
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
    encaminhamentos:
      ssh.encaminhamentos === undefined
        ? undefined
        : normalizarEncaminhamentos(ssh.encaminhamentos),
    jump: sshPublico(ssh.jump)
  }
}

async function sshComSegredos(ssh?: SshArmazenado): Promise<SshConfig | undefined> {
  if (!ssh) return undefined

  const [senha, chave, passphrase, jump] = await Promise.all([
    decifrarSegredo(ssh.senhaCifrada),
    decifrarSegredo(ssh.chaveCifrada),
    decifrarSegredo(ssh.passphraseCifrada),
    sshComSegredos(ssh.jump)
  ])

  return {
    host: ssh.host,
    porta: ssh.porta,
    usuario: ssh.usuario,
    autenticacao: ssh.autenticacao,
    chaveNome: ssh.chaveNome,
    senha,
    chave,
    passphrase,
    exporAoConectar: ssh.exporAoConectar,
    exposicaoHost: ssh.exposicaoHost,
    exposicaoPorta: ssh.exposicaoPorta,
    encaminhamentos:
      ssh.encaminhamentos === undefined
        ? undefined
        : normalizarEncaminhamentos(ssh.encaminhamentos),
    jump
  }
}

async function sshParaArmazenado(
  entrada: SshConfig,
  existente?: SshArmazenado
): Promise<SshArmazenado> {
  const chaveExistente = await decifrarSegredo(existente?.chaveCifrada)
  let chave = entrada.chave

  if (entrada.chaveCaminho) {
    chave = lerChave(entrada.chaveCaminho)
  } else if (chave === undefined) {
    chave = chaveExistente
  }

  const senha =
    entrada.senha !== undefined
      ? entrada.senha
      : await decifrarSegredo(existente?.senhaCifrada)
  const passphrase =
    entrada.passphrase !== undefined
      ? entrada.passphrase
      : await decifrarSegredo(existente?.passphraseCifrada)

  const jump =
    entrada.jumpAtivo === false
      ? undefined
      : entrada.jump
        ? await sshParaArmazenado(entrada.jump, existente?.jump)
        : existente?.jump

  const [senhaCifrada, chaveCifrada, passphraseCifrada] = await Promise.all([
    cifrarSegredo(senha),
    cifrarSegredo(chave),
    cifrarSegredo(passphrase)
  ])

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
    senhaCifrada,
    chaveCifrada,
    passphraseCifrada,
    exporAoConectar: entrada.exporAoConectar === true,
    exposicaoHost: limpar(entrada.exposicaoHost) || existente?.exposicaoHost,
    exposicaoPorta:
      Number(entrada.exposicaoPorta) || existente?.exposicaoPorta,
    encaminhamentos:
      entrada.encaminhamentos !== undefined
        ? normalizarEncaminhamentos(entrada.encaminhamentos)
        : existente?.encaminhamentos,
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
    encaminhamentos:
      atual.encaminhamentos !== undefined
        ? atual.encaminhamentos
        : salvo?.encaminhamentos,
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

/* ------------------------------- TLS do MySQL ------------------------------ */

function lerPem(
  caminho: string,
  rotulo: 'ca' | 'certificado' | 'chave'
): string {
  try {
    const conteudo = readFileSync(caminho, 'utf8')
    if (!conteudo.trim()) {
      throw new Error(traduzir(idiomaAtual(), 'error.pemEmpty', { tipo: rotulo }))
    }
    if (Buffer.byteLength(conteudo, 'utf8') > 512 * 1024) {
      throw new Error(traduzir(idiomaAtual(), 'error.pemLarge', { tipo: rotulo }))
    }
    return conteudo
  } catch (erro) {
    if (
      erro instanceof Error &&
      (erro.message === traduzir(idiomaAtual(), 'error.pemEmpty', { tipo: rotulo }) ||
        erro.message === traduzir(idiomaAtual(), 'error.pemLarge', { tipo: rotulo }))
    ) {
      throw erro
    }
    throw new Error(
      traduzir(idiomaAtual(), 'error.pemRead', { tipo: rotulo, path: caminho })
    )
  }
}

function tlsPublico(tls?: TlsArmazenado): TlsPublico | undefined {
  if (!tls) return undefined
  return {
    modo: tls.modo ?? 'desligado',
    caNome: tls.caNome,
    certificadoNome: tls.certificadoNome,
    chaveNome: tls.chaveNome,
    temCa: Boolean(tls.ca),
    temCertificado: Boolean(tls.certificado),
    temChave: Boolean(tls.chaveCifrada),
    temSenhaChave: Boolean(tls.senhaChaveCifrada),
    nomeServidor: tls.nomeServidor
  }
}

async function tlsComSegredos(tls?: TlsArmazenado): Promise<TlsConfig | undefined> {
  if (!tls) return undefined
  return {
    modo: tls.modo ?? 'desligado',
    ca: tls.ca,
    certificado: tls.certificado,
    chave: await decifrarSegredo(tls.chaveCifrada),
    senhaChave: await decifrarSegredo(tls.senhaChaveCifrada),
    nomeServidor: tls.nomeServidor,
    caNome: tls.caNome,
    certificadoNome: tls.certificadoNome,
    chaveNome: tls.chaveNome
  }
}

/**
 * Resolve os caminhos escolhidos no formulário (usado pelo teste de conexão
 * antes de salvar e por `completarSegredos`).
 */
function resolverTls(
  entrada?: TlsConfig,
  salvo?: TlsConfig
): TlsConfig | undefined {
  if (!entrada || entrada.modo === 'desligado') return undefined
  // Caminho vazio (`''`) significa "remover o arquivo salvo".
  return {
    modo: entrada.modo,
    ca:
      entrada.caCaminho === ''
        ? undefined
        : entrada.caCaminho
          ? lerPem(entrada.caCaminho, 'ca')
          : (entrada.ca ?? salvo?.ca),
    certificado:
      entrada.certificadoCaminho === ''
        ? undefined
        : entrada.certificadoCaminho
          ? lerPem(entrada.certificadoCaminho, 'certificado')
          : (entrada.certificado ?? salvo?.certificado),
    chave:
      entrada.chaveCaminho === ''
        ? undefined
        : entrada.chaveCaminho
          ? lerPem(entrada.chaveCaminho, 'chave')
          : (entrada.chave ?? salvo?.chave),
    senhaChave: entrada.senhaChave ?? salvo?.senhaChave,
    nomeServidor: limpar(entrada.nomeServidor) || salvo?.nomeServidor,
    caNome: entrada.caCaminho
      ? basename(entrada.caCaminho)
      : (entrada.caNome ?? salvo?.caNome),
    certificadoNome: entrada.certificadoCaminho
      ? basename(entrada.certificadoCaminho)
      : (entrada.certificadoNome ?? salvo?.certificadoNome),
    chaveNome: entrada.chaveCaminho
      ? basename(entrada.chaveCaminho)
      : (entrada.chaveNome ?? salvo?.chaveNome)
  }
}

async function tlsParaArmazenado(
  entrada?: TlsConfig,
  existente?: TlsArmazenado
): Promise<TlsArmazenado | undefined> {
  if (!entrada || entrada.modo === 'desligado') return undefined

  const resolvido = resolverTls(
    entrada,
    existente
      ? {
          modo: existente.modo,
          ca: existente.ca,
          certificado: existente.certificado,
          nomeServidor: existente.nomeServidor,
          caNome: existente.caNome,
          certificadoNome: existente.certificadoNome,
          chaveNome: existente.chaveNome,
          chave: await decifrarSegredo(existente.chaveCifrada),
          senhaChave: await decifrarSegredo(existente.senhaChaveCifrada)
        }
      : undefined
  )
  if (!resolvido) return undefined

  const [chaveCifrada, senhaChaveCifrada] = await Promise.all([
    cifrarSegredo(resolvido.chave),
    cifrarSegredo(resolvido.senhaChave)
  ])

  return {
    modo: resolvido.modo,
    ca: resolvido.ca?.trim() ? resolvido.ca : undefined,
    certificado: resolvido.certificado?.trim()
      ? resolvido.certificado
      : undefined,
    chaveCifrada,
    senhaChaveCifrada,
    nomeServidor: resolvido.nomeServidor,
    caNome: resolvido.caNome,
    certificadoNome: resolvido.certificadoNome,
    chaveNome: resolvido.chaveNome
  }
}

export function listarPublicos(): PerfilPublico[] {
  return carregar().map(
    ({ senhaCifrada, protecao: _protecao, sshArmazenado, tlsArmazenado, ...resto }) => ({
      ...resto,
      nome: limpar(resto.nome),
      host: limpar(resto.host),
      usuario: limpar(resto.usuario),
      base: normalizarBases(resto.base),
      senhaAntiga: resto.senhaAntiga === true,
      salvarSenha: resto.salvarSenha !== false,
      temSenha: Boolean(senhaCifrada) || senhasSessao.has(resto.id),
      ssh: sshPublico(sshArmazenado),
      tls: tlsPublico(tlsArmazenado)
    })
  )
}

/** Uso interno: devolve o perfil com senha e segredos SSH em claro. */
export async function obterComSenha(id: string): Promise<Perfil | undefined> {
  const perfil = carregar().find((p) => p.id === id)
  if (!perfil) return undefined

  const {
    senhaCifrada: _cifrada,
    protecao: _protecao,
    sshArmazenado,
    tlsArmazenado,
    ...resto
  } = perfil
  return {
    ...resto,
    senha: (await decifrar(perfil)) ?? senhasSessao.get(id),
    ssh: await sshComSegredos(sshArmazenado),
    tls: await tlsComSegredos(tlsArmazenado)
  }
}

/**
 * Combina os segredos digitados no formulário com os guardados no cofre. Para
 * conexões de perfis salvos, o renderer não envia a chave; o main recupera.
 */
export async function completarSegredos(entrada: Perfil): Promise<Perfil> {
  const salvo = entrada.id ? await obterComSenha(entrada.id) : undefined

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
    ssh: resolverChave(ssh),
    tls: resolverTls(entrada.tls, salvo?.tls)
  }
}

/** Guarda a senha só na memória do processo principal (não vai para o disco). */
export function guardarSenhaSessao(id: string, senha: string): void {
  if (!id) return

  if (senha) senhasSessao.set(id, senha)
  else senhasSessao.delete(id)
}

export async function salvar(entrada: Perfil): Promise<PerfilPublico> {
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
      : (senhasSessao.get(id) ?? (existente ? await decifrar(existente) : undefined))

  let cifra: Pick<PerfilArmazenado, 'senhaCifrada' | 'protecao'>

  if (pretendeSalvar) {
    cifra = await cifrar(senhaDisponivel)
    senhasSessao.delete(id)
  } else {
    if (senhaDisponivel) senhasSessao.set(id, senhaDisponivel)
    cifra = { protecao: 'safeStorage' }
  }

  const sshArmazenado =
    entrada.sshAtivo === false
      ? undefined
      : entrada.ssh
        ? await sshParaArmazenado(entrada.ssh, existente?.sshArmazenado)
        : existente?.sshArmazenado

  const tlsArmazenado = entrada.tls
    ? await tlsParaArmazenado(entrada.tls, existente?.tlsArmazenado)
    : existente?.tlsArmazenado

  const registro: PerfilArmazenado = {
    id,
    nome: limpar(entrada.nome),
    host: limpar(entrada.host),
    porta: Number(entrada.porta) || 3306,
    usuario: limpar(entrada.usuario),
    base: normalizarBases(entrada.base),
    ssl: Boolean(entrada.ssl) || Boolean(tlsArmazenado),
    senhaAntiga: Boolean(entrada.senhaAntiga),
    cor: entrada.cor,
    pastaId,
    salvarSenha: pretendeSalvar,
    producao: Boolean(entrada.producao),
    arvoreFundo: normalizarHex(entrada.arvoreFundo ?? '') ?? undefined,
    arvoreCor: normalizarHex(entrada.arvoreCor ?? '') ?? undefined,
    ...cifra,
    sshArmazenado,
    tlsArmazenado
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

/**
 * Migração única dos segredos cifrados pela API síncrona (`decryptString`):
 * no Linux (kwallet/libsecret) a assíncrona não abre ciphertext da síncrona.
 * Cada segredo que falha na assíncrona é decifrado pela síncrona uma vez e
 * regravado já cifrado pela assíncrona; depois disso o fallback de leitura
 * nunca é acionado (segue como rede de segurança). Falhas individuais são
 * ignoradas — o segredo continua legível pelo fallback.
 */
async function migrarSegredo(valor: string): Promise<string | null> {
  try {
    await safeStorage.decryptStringAsync(Buffer.from(valor, 'base64'))
    return null
  } catch {
    try {
      const claro = safeStorage.decryptString(Buffer.from(valor, 'base64'))
      return (await safeStorage.encryptStringAsync(claro)).toString('base64')
    } catch {
      return null
    }
  }
}

async function migrarSegredoSsh(valor: string | undefined): Promise<string | undefined> {
  if (!valor?.startsWith('s1:')) return valor
  const migrado = await migrarSegredo(valor.slice(3))
  return migrado ? `s1:${migrado}` : valor
}

export async function migrarSegredosLegados(): Promise<void> {
  const lista = carregar()
  let mudou = false

  for (const perfil of lista) {
    if (perfil.senhaCifrada && perfil.protecao === 'safeStorage') {
      const migrada = await migrarSegredo(perfil.senhaCifrada)
      if (migrada) {
        perfil.senhaCifrada = migrada
        mudou = true
      }
    }

    const ssh = perfil.sshArmazenado
    if (ssh) {
      const senhaCifrada = await migrarSegredoSsh(ssh.senhaCifrada)
      const chaveCifrada = await migrarSegredoSsh(ssh.chaveCifrada)
      const passphraseCifrada = await migrarSegredoSsh(ssh.passphraseCifrada)
      const jump = ssh.jump ? await migrarSshLegado(ssh.jump) : ssh.jump
      if (
        senhaCifrada !== ssh.senhaCifrada ||
        chaveCifrada !== ssh.chaveCifrada ||
        passphraseCifrada !== ssh.passphraseCifrada ||
        jump !== ssh.jump
      ) {
        perfil.sshArmazenado = { ...ssh, senhaCifrada, chaveCifrada, passphraseCifrada, jump }
        mudou = true
      }
    }
  }

  if (mudou) gravar()
}

async function migrarSshLegado(ssh: SshArmazenado): Promise<SshArmazenado> {
  return {
    ...ssh,
    senhaCifrada: await migrarSegredoSsh(ssh.senhaCifrada),
    chaveCifrada: await migrarSegredoSsh(ssh.chaveCifrada),
    passphraseCifrada: await migrarSegredoSsh(ssh.passphraseCifrada),
    jump: ssh.jump ? await migrarSshLegado(ssh.jump) : ssh.jump
  }
}

/** Substitui todo o arquivo de perfis (usado na importação de backup). */
export async function substituir(
  entradas: Perfil[],
  pastas: PastaConexao[] = []
): Promise<void> {
  cache = {
    perfis: [],
    pastas: (Array.isArray(pastas) ? pastas : []).map((pasta) => ({
      ...pasta,
      cor: corValida(pasta.cor)
    }))
  }
  gravar()

  for (const entrada of entradas) {
    await salvar({ ...entrada, id: entrada.id || randomUUID() })
  }
}

/** Nome da cópia: `Nome (cópia)`, `Nome (cópia 2)`… conforme o que já existe. */
export function nomeParaCopia(nome: string, existentes: string[]): string {
  const base = nome.trim() || 'Conexão'
  let candidato = `${base} (cópia)`
  let numero = 2
  while (existentes.includes(candidato)) {
    candidato = `${base} (cópia ${numero})`
    numero++
  }
  return candidato
}

/**
 * Duplica uma conexão salva: clone interno (segredos SSH/TLS e senha
 * decifradas apenas aqui, no processo principal) com id novo, logo abaixo
 * da origem na lista. O renderer só recebe o perfil público da cópia —
 * a senha/chave não cruzam a ponte, então duplicar SSH por aqui mantém
 * a autenticação sem redigitar nada.
 */
export function duplicar(id: string): PerfilPublico {
  const atual = dados()
  const indice = atual.perfis.findIndex((p) => p.id === id)
  if (indice < 0) {
    throw new Error(traduzir(idiomaAtual(), 'error.profileNotFound'))
  }

  const copia: PerfilArmazenado = structuredClone(atual.perfis[indice])
  copia.id = randomUUID()
  copia.nome = nomeParaCopia(copia.nome, atual.perfis.map((p) => p.nome))

  const senhaSessao = senhasSessao.get(id)
  if (senhaSessao) senhasSessao.set(copia.id, senhaSessao)

  atual.perfis.splice(indice + 1, 0, copia)
  gravar()

  const publica = listarPublicos().find((p) => p.id === copia.id)
  if (!publica) throw new Error(traduzir(idiomaAtual(), 'error.profileNotFound'))
  return publica
}

export function remover(id: string): void {
  senhasSessao.delete(id)
  const atual = dados()
  atual.perfis = atual.perfis.filter((p) => p.id !== id)
  gravar()
}
