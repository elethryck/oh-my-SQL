import { app, safeStorage } from 'electron'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  ConfigBackupAutomatico,
  DefinirConfigBackupAutomatico
} from '../shared/tipos'
import { traduzir } from '../shared/i18n'
import { idiomaAtual } from './config'
import { exportarParaArquivo } from './backup'

const COPIAS_PADRAO = 30
const COPIAS_MINIMO = 1
const COPIAS_MAXIMO = 500

function normalizarCopias(valor: unknown): number {
  const numero = typeof valor === 'number' ? valor : Number(valor)
  if (!Number.isFinite(numero)) return COPIAS_PADRAO
  return Math.min(COPIAS_MAXIMO, Math.max(COPIAS_MINIMO, Math.trunc(numero)))
}

const PREFIXO = 'oh-my-sql-automatico-'

interface Armazenado {
  ativo?: boolean
  pasta?: string | null
  manterCopias?: number
  /** Senha do backup cifrada com safeStorage (`s1:`) ou base64 (`b64:`). */
  senhaCifrada?: string
  ultimaExecucao?: string | null
  ultimoErro?: string | null
}

function arquivo(): string {
  return join(app.getPath('userData'), 'backup-automatico.json')
}

function ler(): Armazenado {
  try {
    if (!existsSync(arquivo())) return {}
    return JSON.parse(readFileSync(arquivo(), 'utf8')) as Armazenado
  } catch {
    return {}
  }
}

function gravar(dados: Armazenado): void {
  const alvo = arquivo()
  mkdirSync(dirname(alvo), { recursive: true })
  writeFileSync(alvo, JSON.stringify(dados, null, 2), 'utf8')
}

async function cofreDisponivel(): Promise<boolean> {
  try {
    return await safeStorage.isAsyncEncryptionAvailable()
  } catch {
    return false
  }
}

async function cifrarSenha(senha: string): Promise<string> {
  if (await cofreDisponivel()) {
    return `s1:${(await safeStorage.encryptStringAsync(senha)).toString('base64')}`
  }
  console.warn('Cofre do sistema indisponível: senha do backup automático guardada com ofuscação fraca (base64).')
  return `b64:${Buffer.from(senha, 'utf8').toString('base64')}`
}

/**
 * Decifra a senha guardada. Erro aqui é fatal de propósito: gravar um backup
 * "sem senha" porque a decifragem falhou seria pior do que falhar o backup.
 */
async function decifrarSenha(valor: string | undefined): Promise<string> {
  if (!valor) return ''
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

export function obterConfigBackupAutomatico(): ConfigBackupAutomatico {
  const dados = ler()
  return {
    ativo: dados.ativo === true && Boolean(dados.pasta),
    pasta: dados.pasta ?? null,
    manterCopias: normalizarCopias(dados.manterCopias),
    temSenha: Boolean(dados.senhaCifrada),
    ultimaExecucao: dados.ultimaExecucao ?? null,
    ultimoErro: dados.ultimoErro ?? null
  }
}

export function backupAutomaticoAtivo(): boolean {
  return obterConfigBackupAutomatico().ativo
}

export async function definirConfigBackupAutomatico(
  parcial: DefinirConfigBackupAutomatico
): Promise<ConfigBackupAutomatico> {
  const dados = ler()
  if (parcial.ativo !== undefined) dados.ativo = parcial.ativo
  if (parcial.pasta !== undefined) {
    dados.pasta = parcial.pasta
    if (!parcial.pasta) dados.ativo = false
  }
  if (parcial.manterCopias !== undefined) {
    dados.manterCopias = normalizarCopias(parcial.manterCopias)
  }
  if (parcial.limparSenha) {
    delete dados.senhaCifrada
  } else if (parcial.senha) {
    dados.senhaCifrada = await cifrarSenha(parcial.senha)
  }
  gravar(dados)
  return obterConfigBackupAutomatico()
}

function nomeArquivoAutomatico(data = new Date()): string {
  const dois = (valor: number): string => String(valor).padStart(2, '0')
  const dia = `${data.getFullYear()}${dois(data.getMonth() + 1)}${dois(data.getDate())}`
  const hora = `${dois(data.getHours())}${dois(data.getMinutes())}${dois(data.getSeconds())}`
  const milis = String(data.getMilliseconds()).padStart(3, '0')
  const sufixo = randomBytes(3).toString('hex')
  return `${PREFIXO}${dia}-${hora}${milis}-${sufixo}.ohmysql`
}

/** Mantém só as cópias automáticas mais recentes (backup manual não entra). */
function podarCopiasAntigas(pasta: string, manter: number): void {
  try {
    const copias = readdirSync(pasta)
      .filter((nome) => nome.startsWith(PREFIXO) && nome.endsWith('.ohmysql'))
      .map((nome) => {
        try {
          return { nome, tempo: statSync(join(pasta, nome)).mtimeMs }
        } catch {
          return { nome, tempo: 0 }
        }
      })
      .sort((a, b) => b.tempo - a.tempo)
    for (const copia of copias.slice(manter)) {
      rmSync(join(pasta, copia.nome), { force: true })
    }
  } catch {
    // Limpeza é best-effort: falhar nela não invalida o backup recém-feito.
  }
}

let execucaoAtual: Promise<string> | null = null

/**
 * Gera um backup na pasta configurada (com a senha guardada, ou sem senha
 * quando nenhuma foi definida). Uso do fechamento do app e do botão
 * "Fazer backup agora". Chamadas concorrentes compartilham a mesma escrita.
 */
export function executarBackupAutomatico(): Promise<string> {
  if (execucaoAtual) return execucaoAtual
  execucaoAtual = (async (): Promise<string> => {
    const dados = ler()
    try {
      if (!dados.pasta) {
        throw new Error(traduzir(idiomaAtual(), 'backup.automaticNoFolder'))
      }
      const senha = await decifrarSenha(dados.senhaCifrada)
      const destino = join(dados.pasta, nomeArquivoAutomatico())
      const { caminho } = await exportarParaArquivo(destino, senha || null)
      podarCopiasAntigas(dados.pasta, normalizarCopias(dados.manterCopias))
      dados.ultimaExecucao = new Date().toISOString()
      dados.ultimoErro = null
      gravar(dados)
      return caminho
    } catch (erro) {
      dados.ultimoErro =
        erro instanceof Error ? erro.message : String(erro)
      gravar(dados)
      throw erro
    } finally {
      execucaoAtual = null
    }
  })()
  return execucaoAtual
}

/** Backup do fechamento: ativo → gera; erro só vai para o log/registro. */
export async function executarBackupAoFechar(): Promise<void> {
  if (!backupAutomaticoAtivo()) return
  try {
    await executarBackupAutomatico()
  } catch (erro) {
    console.error('Backup automático ao fechar falhou:', erro)
  }
}
