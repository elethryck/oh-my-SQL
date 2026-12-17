import { app, safeStorage } from 'electron'
import { abrirDialogoNativo, salvarDialogoNativo } from './dialogo-nativo-electron'
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { gzip, gunzip } from 'node:zlib'
import type {
  AbasConexaoSalvas,
  Favorito,
  PastaConexao,
  PastaFavorito,
  Perfil,
  ResumoBackup,
  WorkspaceSalvo
} from '../shared/tipos'
import { sanearAbasConexao } from '../shared/abas-conexao'
import {
  lerAbasConexaoParaBackup,
  substituirAbasConexao
} from './abas-conexao'
import type { ChaveI18n } from '../shared/i18n'
import { traduzir } from '../shared/i18n'
import { idiomaAtual, invalidarCacheConfig } from './config'
import { invalidarCacheTemas } from './temas/repositorio'
import { marcarSupressaoSaveWorkspace } from './reinicio'
import { caminhoInicial, lembrarPasta, pastaInicial } from './pastas'
import * as favoritos from './favoritos'
import * as perfis from './perfis'

const FORMATO_BACKUP = 'oh-my-sql-backup'
const FORMATO_DADOS = 'oh-my-sql-dados'
const VERSAO = 1
const SENHA_MINIMA = 8

interface DadosBackup {
  formato: string
  versao: number
  criadoEm: string
  versaoApp: string
  perfis: Perfil[]
  /** Pastas da tela de conexões; ausente em backups antigos. */
  pastasConexoes?: PastaConexao[]
  favoritos: Favorito[]
  pastas: PastaFavorito[]
  workspace: WorkspaceSalvo | null
  /** Abas salvas por conexão; ausente em backups antigos. */
  abasConexao?: { versao: number; porPerfil: Record<string, AbasConexaoSalvas> }
  config: unknown
  temas: unknown
}

interface EnvelopeBackup {
  formato: string
  versao: number
  /** `none` = sem senha: dados só em gzip+base64 (exportação sem proteção). */
  kdf: 'scrypt' | 'none'
  salt: string
  iv: string
  tag: string
  dados: string
  criadoEm: string
  versaoApp: string
}

function t(chave: ChaveI18n): string {
  return traduzir(idiomaAtual(), chave)
}

function caminho(nome: string): string {
  return join(app.getPath('userData'), nome)
}

function lerJson<T>(nome: string): T | null {
  try {
    const alvo = caminho(nome)
    if (!existsSync(alvo)) return null
    return JSON.parse(readFileSync(alvo, 'utf8')) as T
  } catch {
    return null
  }
}

function gravarJson(nome: string, valor: unknown): void {
  const alvo = caminho(nome)
  mkdirSync(dirname(alvo), { recursive: true })
  writeFileSync(alvo, JSON.stringify(valor, null, 2), 'utf8')
}

function remover(nome: string): void {
  rmSync(caminho(nome), { force: true })
}

const scryptAsync = promisify(scrypt) as (
  senha: string,
  salt: Buffer,
  keylen: number,
  opcoes: { N: number; r: number; p: number; maxmem: number }
) => Promise<Buffer>
const gzipAsync = promisify(gzip) as (dados: Buffer) => Promise<Buffer>
const gunzipAsync = promisify(gunzip) as (dados: Buffer) => Promise<Buffer>

// Assíncronos: scrypt/gzip síncronos travavam a thread do processo
// principal durante a exportação/importação.
async function derivar(senha: string, salt: Buffer): Promise<Buffer> {
  return scryptAsync(senha.normalize('NFKC'), salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024
  })
}

function sanearWorkspace(workspace: WorkspaceSalvo | null): WorkspaceSalvo | null {
  if (!workspace || workspace.versao !== 1 || !Array.isArray(workspace.conexoes)) {
    return null
  }

  // Um backup de outro computador pode citar arquivos .sql que não existem.
  return {
    ...workspace,
    conexoes: workspace.conexoes.map((conexao) => ({
      ...conexao,
      abas: Array.isArray(conexao.abas)
        ? conexao.abas.map((aba) =>
            aba.arquivo && !existsSync(aba.arquivo)
              ? { ...aba, arquivo: undefined }
              : aba
          )
        : []
    }))
  }
}

async function coletarDados(): Promise<DadosBackup> {
  const listaPerfis = (
    await Promise.all(perfis.listarPublicos().map((perfil) => perfis.obterComSenha(perfil.id)))
  ).filter((perfil): perfil is Perfil => Boolean(perfil))

  return {
    formato: FORMATO_DADOS,
    versao: VERSAO,
    criadoEm: new Date().toISOString(),
    versaoApp: app.getVersion(),
    perfis: listaPerfis,
    pastasConexoes: perfis.listarPastas(),
    favoritos: favoritos.listar(),
    pastas: favoritos.listarPastas(),
    workspace: lerJson<WorkspaceSalvo>('workspace.json'),
    abasConexao: lerAbasConexaoParaBackup(),
    config: lerJson<Record<string, unknown>>('config.json'),
    temas: lerJson<Record<string, unknown>>('temas.json')
  }
}

/**
 * Grava o backup em `destino` já resolvido (cria a pasta-pai). Senha vazia
 * grava `kdf: 'none'` (só gzip+base64) — uso do backup automático sem senha
 * e da exportação manual confirmada pelo usuário.
 */
export async function exportarParaArquivo(
  destino: string,
  senha: string | null
): Promise<{ caminho: string }> {
  const dados = await gzipAsync(
    Buffer.from(JSON.stringify(await coletarDados()), 'utf8')
  )

  let envelope: EnvelopeBackup
  if (senha) {
    const salt = randomBytes(16)
    const iv = randomBytes(12)
    const chave = await derivar(senha, salt)
    const cipher = createCipheriv('aes-256-gcm', chave, iv)
    const cifrado = Buffer.concat([cipher.update(dados), cipher.final()])
    envelope = {
      formato: FORMATO_BACKUP,
      versao: VERSAO,
      kdf: 'scrypt',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      dados: cifrado.toString('base64'),
      criadoEm: new Date().toISOString(),
      versaoApp: app.getVersion()
    }
  } else {
    envelope = {
      formato: FORMATO_BACKUP,
      versao: VERSAO,
      kdf: 'none',
      salt: '',
      iv: '',
      tag: '',
      dados: dados.toString('base64'),
      criadoEm: new Date().toISOString(),
      versaoApp: app.getVersion()
    }
  }

  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, JSON.stringify(envelope, null, 2), 'utf8')
  return { caminho: destino }
}

export async function exportar(
  senha: string
): Promise<{ caminho: string } | null> {
  if (senha && senha.trim().length < SENHA_MINIMA) {
    throw new Error(t('backup.weakPassword'))
  }

  const data = new Date().toISOString().slice(0, 10)
  const resultado = await salvarDialogoNativo({
    title: t('backup.saveTitle'),
    defaultPath: caminhoInicial('backup', `oh-my-sql-backup-${data}.ohmysql`),
    filters: [{ name: t('backup.filter'), extensions: ['ohmysql'] }]
  })

  if (resultado.canceled || !resultado.filePath) return null

  lembrarPasta('backup', resultado.filePath)
  let destino = resultado.filePath
  if (!extname(destino)) destino += '.ohmysql'

  return exportarParaArquivo(destino, senha || null)
}

function lerEnvelope(origem: string): EnvelopeBackup {
  const envelope = JSON.parse(readFileSync(origem, 'utf8')) as EnvelopeBackup
  if (
    envelope?.formato !== FORMATO_BACKUP ||
    envelope.versao !== VERSAO ||
    (envelope.kdf !== 'scrypt' && envelope.kdf !== 'none')
  ) {
    throw new Error('formato inválido')
  }
  return envelope
}

/**
 * Escolhe o arquivo e lê só o cabeçalho do envelope (sem decifrar): a tela
 * de restauração só pede senha quando `protegido` é `true`.
 */
export async function escolherArquivoRestaurar(): Promise<{
  caminho: string
  nome: string
  protegido: boolean
  criadoEm?: string
  versaoApp?: string
} | null> {
  const resultado = await abrirDialogoNativo({
    title: t('backup.openTitle'),
    defaultPath: pastaInicial('backup'),
    properties: ['openFile'],
    filters: [{ name: t('backup.filter'), extensions: ['ohmysql'] }]
  })

  const origem = resultado.canceled ? undefined : resultado.filePaths[0]
  if (!origem) return null

  let envelope: EnvelopeBackup
  try {
    envelope = lerEnvelope(origem)
  } catch {
    throw new Error(t('backup.invalid'))
  }
  lembrarPasta('backup', origem)
  return {
    caminho: origem,
    nome: origem.split(/[\\/]/).pop() ?? origem,
    protegido: envelope.kdf === 'scrypt',
    criadoEm: envelope.criadoEm,
    versaoApp: envelope.versaoApp
  }
}

const PRE_RESTAURACOES_MANTIDAS = 1

interface PreRestauracao {
  nome: string
  senhaCifrada: string
  criadoEm: string
}

function pastaPreRestauracoes(): string {
  return join(app.getPath('userData'), 'pre-restauracao')
}

function lerIndicePreRestauracoes(): PreRestauracao[] {
  try {
    const alvo = join(pastaPreRestauracoes(), 'indice.json')
    if (!existsSync(alvo)) return []
    const bruto = JSON.parse(readFileSync(alvo, 'utf8')) as PreRestauracao[]
    return Array.isArray(bruto) ? bruto : []
  } catch {
    return []
  }
}

function gravarIndicePreRestauracoes(lista: PreRestauracao[]): void {
  const pasta = pastaPreRestauracoes()
  mkdirSync(pasta, { recursive: true })
  writeFileSync(
    join(pasta, 'indice.json'),
    JSON.stringify(lista, null, 2),
    'utf8'
  )
}

async function cofreDisponivel(): Promise<boolean> {
  try {
    return await safeStorage.isAsyncEncryptionAvailable()
  } catch {
    return false
  }
}

async function cifrarTextoSeguro(valor: string): Promise<string> {
  if (await cofreDisponivel()) {
    return `s1:${(await safeStorage.encryptStringAsync(valor)).toString('base64')}`
  }
  return `b64:${Buffer.from(valor, 'utf8').toString('base64')}`
}

async function decifrarTextoSeguro(valor: string): Promise<string> {
  if (valor.startsWith('s1:')) {
    const dados = Buffer.from(valor.slice(3), 'base64')
    try {
      const primeira = await safeStorage.decryptStringAsync(dados)
      if (!primeira.shouldReEncrypt) return primeira.result
      const segunda = await safeStorage.decryptStringAsync(dados)
      return segunda.result
    } catch {
      return safeStorage.decryptString(dados)
    }
  }
  if (valor.startsWith('b64:')) {
    return Buffer.from(valor.slice(4), 'base64').toString('utf8')
  }
  return ''
}

function nomePreRestauracao(data = new Date()): string {
  const dois = (valor: number): string => String(valor).padStart(2, '0')
  const dia = `${data.getFullYear()}${dois(data.getMonth() + 1)}${dois(data.getDate())}`
  const hora = `${dois(data.getHours())}${dois(data.getMinutes())}${dois(data.getSeconds())}`
  const milis = String(data.getMilliseconds()).padStart(3, '0')
  const sufixo = randomBytes(3).toString('hex')
  return `pre-restauracao-${dia}-${hora}${milis}-${sufixo}.ohmysql`
}

/**
 * Salva o estado atual (cifrado com senha aleatória guardada no cofre do
 * sistema) antes de qualquer substituição — restaurar o backup errado não
 * perde o que estava aqui. Mantém os 5 snapshots mais recentes.
 */
async function criarPreRestauracao(): Promise<void> {
  const pasta = pastaPreRestauracoes()
  mkdirSync(pasta, { recursive: true })
  const nome = nomePreRestauracao()
  const senhaAleatoria = randomBytes(32).toString('base64')
  await exportarParaArquivo(join(pasta, nome), senhaAleatoria)

  const lista = lerIndicePreRestauracoes().filter((item) => item.nome !== nome)
  lista.unshift({
    nome,
    senhaCifrada: await cifrarTextoSeguro(senhaAleatoria),
    criadoEm: new Date().toISOString()
  })
  const mantidas = lista.slice(0, PRE_RESTAURACOES_MANTIDAS)
  for (const antiga of lista.slice(PRE_RESTAURACOES_MANTIDAS)) {
    rmSync(join(pasta, antiga.nome), { force: true })
  }
  gravarIndicePreRestauracoes(mantidas)
}

export function listarPreRestauracoes(): Array<{ nome: string; criadoEm: string }> {
  // Só o snapshot mais recente conta: importar de novo substitui o anterior
  // e voltar consome tudo — nada de aviso de restaurações já resolvidas.
  return lerIndicePreRestauracoes()
    .filter((item) => existsSync(join(pastaPreRestauracoes(), item.nome)))
    .slice(0, 1)
    .map((item) => ({ nome: item.nome, criadoEm: item.criadoEm }))
}

function limparPreRestauracoes(): void {
  const pasta = pastaPreRestauracoes()
  for (const item of lerIndicePreRestauracoes()) {
    rmSync(join(pasta, item.nome), { force: true })
  }
  gravarIndicePreRestauracoes([])
}

/**
 * Volta ao estado salvo antes da última restauração e limpa TODOS os
 * snapshots: refeita a volta, o aviso sai da tela (não fica sugerindo de
 * novo o que já foi feito, nem snapshots de restaurações antigas). Não
 * fotografa o estado atual antes — a volta é a operação única de desfazer.
 */
export async function voltarPreRestauracao(): Promise<ResumoBackup> {
  const lista = lerIndicePreRestauracoes().filter((item) =>
    existsSync(join(pastaPreRestauracoes(), item.nome))
  )
  const alvo = lista[0]
  if (!alvo) throw new Error(t('backup.noPreRestore'))
  const senha = await decifrarTextoSeguro(alvo.senhaCifrada)
  const resumo = await aplicarBackup(
    join(pastaPreRestauracoes(), alvo.nome),
    senha
  )
  limparPreRestauracoes()
  return resumo
}

export async function importarDeArquivo(
  origem: string,
  senha: string
): Promise<ResumoBackup> {
  try {
    await criarPreRestauracao()
  } catch {
    throw new Error(t('backup.snapshotFailed'))
  }
  return aplicarBackup(origem, senha)
}

async function aplicarBackup(
  origem: string,
  senha: string
): Promise<ResumoBackup> {
  let dados: DadosBackup

  try {
    const envelope = lerEnvelope(origem)

    let texto: Buffer
    if (envelope.kdf === 'none') {
      texto = Buffer.from(envelope.dados, 'base64')
    } else {
      const salt = Buffer.from(envelope.salt, 'base64')
      const iv = Buffer.from(envelope.iv, 'base64')
      const tag = Buffer.from(envelope.tag, 'base64')
      const chave = await derivar(senha, salt)
      const decipher = createDecipheriv('aes-256-gcm', chave, iv)
      decipher.setAuthTag(tag)
      texto = Buffer.concat([
        decipher.update(Buffer.from(envelope.dados, 'base64')),
        decipher.final()
      ])
    }
    dados = JSON.parse((await gunzipAsync(texto)).toString('utf8')) as DadosBackup
  } catch {
    throw new Error(t('backup.invalid'))
  }

  if (dados?.formato !== FORMATO_DADOS || dados.versao !== VERSAO) {
    throw new Error(t('backup.invalid'))
  }

  await perfis.substituir(
    Array.isArray(dados.perfis) ? dados.perfis : [],
    Array.isArray(dados.pastasConexoes) ? dados.pastasConexoes : []
  )
  favoritos.substituir(
    Array.isArray(dados.favoritos) ? dados.favoritos : [],
    Array.isArray(dados.pastas) ? dados.pastas : []
  )

  if (dados.config && typeof dados.config === 'object') {
    gravarJson('config.json', dados.config)
  } else {
    remover('config.json')
  }

  if (dados.temas && typeof dados.temas === 'object') {
    gravarJson('temas.json', dados.temas)
  } else {
    remover('temas.json')
  }

  const workspace = sanearWorkspace(dados.workspace)
  if (workspace) {
    gravarJson('workspace.json', workspace)
  } else {
    remover('workspace.json')
  }

  // Abas por conexão: como o workspace, um arquivo .sql que não existe no
  // destino sai do vínculo (o SQL guardado continua). Backup antigo sem o
  // campo limpa o arquivo, acompanhando a substituição total da restauração.
  const abasSaneadas = sanearAbasConexao(dados.abasConexao)
  const abasSemArquivosMortos: Record<string, AbasConexaoSalvas> = {}
  for (const [perfilId, entrada] of Object.entries(abasSaneadas)) {
    abasSemArquivosMortos[perfilId] = {
      ...entrada,
      abas: entrada.abas.map((aba) =>
        aba.arquivo && !existsSync(aba.arquivo) ? { ...aba, arquivo: undefined } : aba
      )
    }
  }
  await substituirAbasConexao(abasSemArquivosMortos)

  // A importação substitui a sessão; não deixa o marcador de queda abrupta.
  remover('sessao-ativa')

  // O renderer atual continua com o estado PRÉ-restauração em memória: sem
  // isto, o próximo save (debounce ou `beforeunload` ao fechar sem clicar em
  // Reiniciar) regrava o workspace antigo por cima do restaurado — e o
  // `gravarConfigAgora` do encerramento faria o mesmo com o config. A
  // supressão dura até o `app:pronto` do processo/janela seguinte ler o
  // estado restaurado do disco.
  marcarSupressaoSaveWorkspace(true)
  invalidarCacheConfig()
  invalidarCacheTemas()

  return {
    perfis: Array.isArray(dados.perfis) ? dados.perfis.length : 0,
    favoritos: Array.isArray(dados.favoritos) ? dados.favoritos.length : 0,
    pastas: Array.isArray(dados.pastas) ? dados.pastas.length : 0,
    workspace: Boolean(workspace)
  }
}
