import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Perfil, PerfilPublico } from '../shared/tipos'
import { normalizarBases } from '../shared/bancos'

interface PerfilArmazenado extends Omit<Perfil, 'senha'> {
  senhaCifrada?: string
  /** safeStorage quando o cofre do sistema está disponível; base64 como último recurso. */
  protecao: 'safeStorage' | 'base64'
}

const arquivo = (): string => join(app.getPath('userData'), 'perfis.json')

/** Remove bytes nulos/controle que às vezes vêm colados de túneis/terminais. */
function limpar(valor: string | undefined): string {
  return (valor ?? '').replace(/\0/g, '').trim()
}

let cache: PerfilArmazenado[] | null = null

/** Senhas que o usuário escolheu não gravar: vivem só nesta execução. */
const senhasSessao = new Map<string, string>()

function carregar(): PerfilArmazenado[] {
  if (cache) return cache

  try {
    if (existsSync(arquivo())) {
      const bruto = JSON.parse(readFileSync(arquivo(), 'utf8'))
      cache = Array.isArray(bruto?.perfis) ? (bruto.perfis as PerfilArmazenado[]) : []
    } else {
      cache = []
    }
  } catch (erro) {
    console.error('Falha ao ler perfis:', erro)
    cache = []
  }

  return cache
}

function gravar(): void {
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify({ perfis: carregar() }, null, 2), 'utf8')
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

export function listarPublicos(): PerfilPublico[] {
  return carregar().map(({ senhaCifrada, protecao: _protecao, ...resto }) => ({
    ...resto,
    nome: limpar(resto.nome),
    host: limpar(resto.host),
    usuario: limpar(resto.usuario),
    base: normalizarBases(resto.base),
    senhaAntiga: resto.senhaAntiga === true,
    salvarSenha: resto.salvarSenha !== false,
    temSenha: Boolean(senhaCifrada) || senhasSessao.has(resto.id)
  }))
}

/** Uso interno: devolve o perfil com a senha em claro para abrir conexões. */
export function obterComSenha(id: string): Perfil | undefined {
  const perfil = carregar().find((p) => p.id === id)
  if (!perfil) return undefined

  const { senhaCifrada: _cifrada, protecao: _protecao, ...resto } = perfil
  return { ...resto, senha: decifrar(perfil) ?? senhasSessao.get(id) }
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
    salvarSenha: pretendeSalvar,
    ...cifra
  }

  if (existente) {
    lista[lista.indexOf(existente)] = registro
  } else {
    lista.push(registro)
  }

  gravar()
  return listarPublicos().find((p) => p.id === id) as PerfilPublico
}

export function remover(id: string): void {
  senhasSessao.delete(id)
  cache = carregar().filter((p) => p.id !== id)
  gravar()
}
