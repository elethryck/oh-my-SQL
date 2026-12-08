import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { EntradaFavorito, Favorito } from '../shared/tipos'

function arquivo(): string {
  return join(app.getPath('userData'), 'favoritos.json')
}

let cache: Favorito[] | null = null

export function listar(): Favorito[] {
  if (cache) return cache

  try {
    if (existsSync(arquivo())) {
      const bruto = JSON.parse(readFileSync(arquivo(), 'utf8'))
      cache = Array.isArray(bruto?.favoritos) ? (bruto.favoritos as Favorito[]) : []
    } else {
      cache = []
    }
  } catch (erro) {
    console.error('Falha ao ler os favoritos:', erro)
    cache = []
  }

  return cache
}

function gravar(): void {
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify({ favoritos: listar() }, null, 2), 'utf8')
}

export function salvar(entrada: EntradaFavorito): Favorito {
  const lista = listar()
  const agora = new Date().toISOString()
  const existente = entrada.id ? lista.find((item) => item.id === entrada.id) : undefined

  const favorito: Favorito = {
    id: existente?.id ?? randomUUID(),
    titulo: entrada.titulo.trim() || 'Sem título',
    observacoes: entrada.observacoes?.trim() ?? '',
    sql: entrada.sql,
    criadoEm: existente?.criadoEm ?? agora,
    atualizadoEm: agora
  }

  cache = existente
    ? lista.map((item) => (item.id === favorito.id ? favorito : item))
    : [...lista, favorito]

  gravar()
  return favorito
}

/** Atualiza só o SQL de um favorito, preservando título/observações. */
export function atualizarSql(id: string, sql: string): Favorito | null {
  const lista = listar()
  const existente = lista.find((item) => item.id === id)
  if (!existente) return null

  const atualizado: Favorito = {
    ...existente,
    sql: String(sql ?? ''),
    atualizadoEm: new Date().toISOString()
  }

  cache = lista.map((item) => (item.id === id ? atualizado : item))
  gravar()
  return atualizado
}

export function remover(id: string): void {
  cache = listar().filter((item) => item.id !== id)
  gravar()
}
