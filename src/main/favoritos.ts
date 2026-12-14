import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  EntradaFavorito,
  EntradaPastaFavorito,
  Favorito,
  PastaFavorito
} from '../shared/tipos'

interface DadosFavoritos {
  favoritos: Favorito[]
  pastas: PastaFavorito[]
}

const COR_PADRAO_PASTA = '#61afef'

function corValida(cor: string | undefined): string {
  return cor && /^#[0-9a-f]{6}$/i.test(cor) ? cor : COR_PADRAO_PASTA
}

function arquivo(): string {
  return join(app.getPath('userData'), 'favoritos.json')
}

let cache: DadosFavoritos | null = null

function dados(): DadosFavoritos {
  if (cache) return cache

  try {
    if (!existsSync(arquivo())) {
      cache = { favoritos: [], pastas: [] }
      return cache
    }

    const bruto = JSON.parse(readFileSync(arquivo(), 'utf8'))
    const favoritos = Array.isArray(bruto?.favoritos)
      ? (bruto.favoritos as Favorito[])
      : []
    const pastas = (Array.isArray(bruto?.pastas)
      ? (bruto.pastas as PastaFavorito[])
      : []
    ).map((pasta) => ({ ...pasta, cor: corValida(pasta.cor) }))

    // Limpa vínculos com pastas que não existem mais (arquivo editado à mão).
    const ids = new Set(pastas.map((pasta) => pasta.id))
    cache = {
      favoritos: favoritos.map((favorito) =>
        favorito.pastaId && !ids.has(favorito.pastaId)
          ? { ...favorito, pastaId: undefined }
          : favorito
      ),
      pastas
    }
  } catch (erro) {
    console.error('Falha ao ler os favoritos:', erro)
    cache = { favoritos: [], pastas: [] }
  }

  return cache
}

function gravar(): void {
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  const atual = dados()
  writeFileSync(caminho, JSON.stringify(atual, null, 2), 'utf8')
}

function pastaValida(pastaId: string | null | undefined): string | undefined {
  if (!pastaId) return undefined
  return dados().pastas.some((pasta) => pasta.id === pastaId) ? pastaId : undefined
}

export function listar(): Favorito[] {
  return dados().favoritos
}

export function listarPastas(): PastaFavorito[] {
  return dados().pastas
}

export function salvarPasta(entrada: EntradaPastaFavorito): PastaFavorito {
  const atual = dados()
  const agora = new Date().toISOString()
  const existente = entrada.id
    ? atual.pastas.find((pasta) => pasta.id === entrada.id)
    : undefined

  const pasta: PastaFavorito = {
    id: existente?.id ?? randomUUID(),
    nome: entrada.nome.trim() || 'Sem nome',
    cor:
      entrada.cor !== undefined
        ? corValida(entrada.cor)
        : corValida(existente?.cor),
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
  atual.favoritos = atual.favoritos.map((favorito) =>
    favorito.pastaId === id ? { ...favorito, pastaId: undefined } : favorito
  )
  gravar()
}

export function salvar(entrada: EntradaFavorito): Favorito {
  const atual = dados()
  const agora = new Date().toISOString()
  const existente = entrada.id
    ? atual.favoritos.find((item) => item.id === entrada.id)
    : undefined

  const favorito: Favorito = {
    id: existente?.id ?? randomUUID(),
    titulo: entrada.titulo.trim() || 'Sem título',
    observacoes: entrada.observacoes?.trim() ?? '',
    sql: entrada.sql,
    pastaId:
      entrada.pastaId === undefined
        ? existente?.pastaId
        : pastaValida(entrada.pastaId),
    criadoEm: existente?.criadoEm ?? agora,
    atualizadoEm: agora
  }

  atual.favoritos = existente
    ? atual.favoritos.map((item) => (item.id === favorito.id ? favorito : item))
    : [...atual.favoritos, favorito]

  gravar()
  return favorito
}

/** Atualiza só o SQL de um favorito, preservando título/observações/pasta. */
export function atualizarSql(id: string, sql: string): Favorito | null {
  const atual = dados()
  const existente = atual.favoritos.find((item) => item.id === id)
  if (!existente) return null

  const atualizado: Favorito = {
    ...existente,
    sql: String(sql ?? ''),
    atualizadoEm: new Date().toISOString()
  }

  atual.favoritos = atual.favoritos.map((item) =>
    item.id === id ? atualizado : item
  )
  gravar()
  return atualizado
}

export function mover(favoritoId: string, pastaId: string | null): Favorito | null {
  const atual = dados()
  const existente = atual.favoritos.find((item) => item.id === favoritoId)
  if (!existente) return null

  const atualizado: Favorito = { ...existente, pastaId: pastaValida(pastaId) }
  atual.favoritos = atual.favoritos.map((item) =>
    item.id === favoritoId ? atualizado : item
  )
  gravar()
  return atualizado
}

/** Substitui favoritos e pastas (usado na importação de backup). */
export function substituir(
  favoritos: Favorito[],
  pastas: PastaFavorito[]
): void {
  const ids = new Set(pastas.map((pasta) => pasta.id))
  cache = {
    favoritos: (Array.isArray(favoritos) ? favoritos : []).map((favorito) =>
      favorito.pastaId && !ids.has(favorito.pastaId)
        ? { ...favorito, pastaId: undefined }
        : favorito
    ),
    pastas: (Array.isArray(pastas) ? pastas : []).map((pasta) => ({
      ...pasta,
      cor: corValida(pasta.cor)
    }))
  }
  gravar()
}

export function remover(id: string): void {
  const atual = dados()
  atual.favoritos = atual.favoritos.filter((item) => item.id !== id)
  gravar()
}
