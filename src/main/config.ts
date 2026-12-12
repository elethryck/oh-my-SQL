import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from '../shared/i18n'
import { normalizarListaCores } from '../shared/cores'
import type { Preferencias } from '../shared/tipos'
import { FONTES_EDITOR, FONTES_INTERFACE, TAMANHO_EDITOR, TAMANHO_INTERFACE } from '../shared/fontes'

interface Config extends Preferencias {
  idioma: Idioma
  /** Versão que o usuário pediu para não avisar novamente. */
  versaoIgnorada?: string
}

const PADRAO: Preferencias = {
  salvarWorkspace: true,
  restaurarWorkspace: true,
  fonteInterface: FONTES_INTERFACE[0].valor,
  tamanhoInterface: TAMANHO_INTERFACE.padrao,
  fonteEditor: FONTES_EDITOR[0].valor,
  tamanhoEditor: TAMANHO_EDITOR.padrao,
  limiteResultados: 500,
  atalhosDebug: 'classico',
  coresPersonalizadas: []
}

function numero(valor: unknown, padrao: number, minimo: number, maximo: number): number {
  const bruto = typeof valor === 'number' && Number.isFinite(valor) ? valor : padrao
  return Math.min(maximo, Math.max(minimo, Math.round(bruto)))
}

let cache: Config | null = null

function arquivo(): string {
  return join(app.getPath('userData'), 'config.json')
}

export function lerConfig(): Config {
  if (cache) return cache

  try {
    if (existsSync(arquivo())) {
      const bruto = JSON.parse(readFileSync(arquivo(), 'utf8')) as Partial<Config>
      cache = {
        idioma: normalizarIdioma(bruto.idioma),
        salvarWorkspace: bruto.salvarWorkspace !== false,
        restaurarWorkspace: bruto.restaurarWorkspace !== false,
        fonteInterface: bruto.fonteInterface || PADRAO.fonteInterface,
        tamanhoInterface: numero(
          bruto.tamanhoInterface,
          PADRAO.tamanhoInterface,
          TAMANHO_INTERFACE.minimo,
          TAMANHO_INTERFACE.maximo
        ),
        fonteEditor: bruto.fonteEditor || PADRAO.fonteEditor,
        tamanhoEditor: numero(
          bruto.tamanhoEditor,
          PADRAO.tamanhoEditor,
          TAMANHO_EDITOR.minimo,
          TAMANHO_EDITOR.maximo
        ),
        limiteResultados: numero(bruto.limiteResultados, PADRAO.limiteResultados, 0, 10_000_000),
        atalhosDebug: bruto.atalhosDebug === 'vs' ? 'vs' : 'classico',
        coresPersonalizadas: normalizarListaCores(bruto.coresPersonalizadas),
        versaoIgnorada:
          typeof bruto.versaoIgnorada === 'string' ? bruto.versaoIgnorada : undefined
      }
    } else {
      cache = { idioma: IDIOMA_PADRAO, ...PADRAO }
    }
  } catch {
    cache = { idioma: IDIOMA_PADRAO, ...PADRAO }
  }

  return cache
}

export function idiomaAtual(): Idioma {
  return lerConfig().idioma
}

let timerGravacao: ReturnType<typeof setTimeout> | null = null

function gravarAgora(): void {
  if (timerGravacao) {
    clearTimeout(timerGravacao)
    timerGravacao = null
  }
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify(cache, null, 2), 'utf8')
}

/**
 * Grava com debounce: a roda de zoom emite uma mudança por tick, e cada uma
 * era uma escrita síncrona na thread principal. O `cache` em memória já é a
 * fonte da verdade para leitura; `gravarConfigAgora` força no encerramento.
 */
function gravar(): void {
  if (timerGravacao) clearTimeout(timerGravacao)
  timerGravacao = setTimeout(() => {
    timerGravacao = null
    try {
      gravarAgora()
    } catch {
      // A próxima mudança tenta de novo; leitura segue pelo cache.
    }
  }, 250)
}

export function gravarConfigAgora(): void {
  if (!timerGravacao || !cache) return
  gravarAgora()
}

export function definirIdioma(idioma: Idioma): void {
  cache = { ...lerConfig(), idioma: normalizarIdioma(idioma) }
  gravar()
}

export function preferencias(): Preferencias {
  const atual = lerConfig()
  return {
    salvarWorkspace: atual.salvarWorkspace,
    restaurarWorkspace: atual.restaurarWorkspace,
    fonteInterface: atual.fonteInterface,
    tamanhoInterface: atual.tamanhoInterface,
    fonteEditor: atual.fonteEditor,
    tamanhoEditor: atual.tamanhoEditor,
    limiteResultados: atual.limiteResultados,
    atalhosDebug: atual.atalhosDebug,
    coresPersonalizadas: atual.coresPersonalizadas
  }
}

export function versaoIgnorada(): string | null {
  return lerConfig().versaoIgnorada ?? null
}

export function ignorarVersao(versao: string | null): void {
  cache = { ...lerConfig(), versaoIgnorada: versao ?? undefined }
  gravar()
}

export function definirPreferencias(parcial: Partial<Preferencias>): void {
  const atual = lerConfig()
  cache = {
    ...atual,
    salvarWorkspace: parcial.salvarWorkspace ?? atual.salvarWorkspace,
    restaurarWorkspace: parcial.restaurarWorkspace ?? atual.restaurarWorkspace,
    fonteInterface: parcial.fonteInterface ?? atual.fonteInterface,
    tamanhoInterface: numero(
      parcial.tamanhoInterface ?? atual.tamanhoInterface,
      atual.tamanhoInterface,
      TAMANHO_INTERFACE.minimo,
      TAMANHO_INTERFACE.maximo
    ),
    fonteEditor: parcial.fonteEditor ?? atual.fonteEditor,
    tamanhoEditor: numero(
      parcial.tamanhoEditor ?? atual.tamanhoEditor,
      atual.tamanhoEditor,
      TAMANHO_EDITOR.minimo,
      TAMANHO_EDITOR.maximo
    ),
    limiteResultados: numero(
      parcial.limiteResultados ?? atual.limiteResultados,
      atual.limiteResultados,
      0,
      10_000_000
    ),
    atalhosDebug:
      parcial.atalhosDebug === 'vs'
        ? 'vs'
        : parcial.atalhosDebug === 'classico'
          ? 'classico'
          : atual.atalhosDebug,
    coresPersonalizadas: normalizarListaCores(
      parcial.coresPersonalizadas ?? atual.coresPersonalizadas
    )
  }
  gravar()
}
