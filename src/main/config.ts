import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from '../shared/i18n'

interface Config {
  idioma: Idioma
  salvarWorkspace: boolean
  restaurarWorkspace: boolean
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
        restaurarWorkspace: bruto.restaurarWorkspace !== false
      }
    } else {
      cache = { idioma: IDIOMA_PADRAO, salvarWorkspace: true, restaurarWorkspace: true }
    }
  } catch {
    cache = { idioma: IDIOMA_PADRAO, salvarWorkspace: true, restaurarWorkspace: true }
  }

  return cache
}

export function idiomaAtual(): Idioma {
  return lerConfig().idioma
}

function gravar(): void {
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify(cache, null, 2), 'utf8')
}

export function definirIdioma(idioma: Idioma): void {
  cache = { ...lerConfig(), idioma: normalizarIdioma(idioma) }
  gravar()
}

export function preferencias(): { salvarWorkspace: boolean; restaurarWorkspace: boolean } {
  const atual = lerConfig()
  return { salvarWorkspace: atual.salvarWorkspace, restaurarWorkspace: atual.restaurarWorkspace }
}

export function definirPreferencias(parcial: Partial<{ salvarWorkspace: boolean; restaurarWorkspace: boolean }>): void {
  const atual = lerConfig()
  cache = {
    ...atual,
    salvarWorkspace: parcial.salvarWorkspace ?? atual.salvarWorkspace,
    restaurarWorkspace: parcial.restaurarWorkspace ?? atual.restaurarWorkspace
  }
  gravar()
}
