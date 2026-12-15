import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { gravarAtomico } from './fs-atomico'
import {
  inserirHistorico,
  sanearHistorico,
  sanearHistoricoItem
} from '../shared/historico'
import type { HistoricoOperacao } from '../shared/tipos'

/**
 * Histórico persistente por perfil (`historico.json` no userData, escrita
 * atômica). Fica **fora do backup**: é um registro local de sessão, como o
 * workspace — exportá-lo vazaria SQL entre máquinas.
 */

type MapaHistorico = Record<string, HistoricoOperacao[]>

let cache: MapaHistorico | null = null
let fila: Promise<void> = Promise.resolve()

function caminho(): string {
  return join(app.getPath('userData'), 'historico.json')
}

function carregar(): MapaHistorico {
  if (cache) return cache
  try {
    const arquivo = caminho()
    cache = existsSync(arquivo)
      ? sanearHistorico(JSON.parse(readFileSync(arquivo, 'utf8')))
      : {}
  } catch {
    cache = {}
  }
  return cache
}

function gravar(): Promise<void> {
  const conteudo = JSON.stringify({ versao: 1, porPerfil: cache ?? {} }, null, 2)
  fila = fila.then(() => gravarAtomico(caminho(), conteudo)).catch(() => undefined)
  return fila
}

export function listarHistorico(perfilId: string): HistoricoOperacao[] {
  return carregar()[perfilId] ?? []
}

export function anexarHistorico(
  perfilId: string,
  bruto: unknown
): HistoricoOperacao[] {
  const item = sanearHistoricoItem(bruto)
  const mapa = carregar()
  if (!item) return mapa[perfilId] ?? []

  mapa[perfilId] = inserirHistorico(mapa[perfilId] ?? [], item)
  void gravar()
  return mapa[perfilId]
}

export async function limparHistorico(perfilId: string): Promise<void> {
  delete carregar()[perfilId]
  await gravar()
}
