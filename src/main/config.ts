import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from '../shared/i18n'

interface Config {
  idioma: Idioma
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
      cache = { idioma: normalizarIdioma(bruto.idioma) }
    } else {
      cache = { idioma: IDIOMA_PADRAO }
    }
  } catch {
    cache = { idioma: IDIOMA_PADRAO }
  }

  return cache
}

export function idiomaAtual(): Idioma {
  return lerConfig().idioma
}

export function definirIdioma(idioma: Idioma): void {
  cache = { ...lerConfig(), idioma: normalizarIdioma(idioma) }

  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify(cache, null, 2), 'utf8')
}
