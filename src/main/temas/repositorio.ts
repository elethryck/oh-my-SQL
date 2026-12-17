import { app } from 'electron'
import { abrirDialogoNativo } from '../dialogo-nativo-electron'
import { lembrarPasta, pastaInicial } from '../pastas'
import AdmZip from 'adm-zip'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import type { Paleta, PaletaEditor, Tema, TemaEncontrado, TemasDisponiveis } from '../../shared/temas'
import { converterTemaVSCode, mesclarTemas, type TemaVSCodeBruto } from './conversor'
import { luminancia } from './cores'
import { parseJsonc } from './jsonc'
import { tmThemeParaVSCode } from '../../shared/tmtheme'
import { lerPlist } from '../../shared/plist'
import { idiomaAtual } from '../config'
import { traduzir } from '../../shared/i18n'

interface PacoteExtensao {
  name?: string
  displayName?: string
  publisher?: string
  contributes?: {
    themes?: Array<{ id?: string; label?: string; path?: string; uiTheme?: string }>
  }
}

/** Lê as traduções de rótulos que o VS Code usa nos package.json (%chave%). */
function lerTraducoes(diretorio: string): Record<string, string> {
  const traducoes: Record<string, string> = {}

  for (const idioma of ['', '.pt-br', '.pt', '.en']) {
    const caminho = join(diretorio, `package.nls${idioma}.json`)
    if (!existsSync(caminho)) continue

    try {
      Object.assign(traducoes, JSON.parse(readFileSync(caminho, 'utf8')) as Record<string, string>)
    } catch {
      // Tradução inválida: segue com o que já existe.
    }
  }

  return traducoes
}

function resolverRotulo(rotulo: string | undefined, traducoes: Record<string, string>): string | undefined {
  if (!rotulo) return undefined

  const chave = /^%(.+)%$/.exec(rotulo)
  if (!chave) return rotulo

  return traducoes[chave[1]] ?? chave[1]
}

function arquivo(): string {
  return join(app.getPath('userData'), 'temas.json')
}

let cache: Tema[] | null = null

/** Descarta o cache de temas personalizados (a restauração grava o arquivo direto). */
export function invalidarCacheTemas(): void {
  cache = null
}

/**
 * Temas claros do VS Code sem `type` (Light+, Visual Studio Light, Solarized
 * Light…) foram importados como escuros por versões anteriores. O fundo é a
 * fonte da verdade, então corrigimos o tipo na leitura.
 */
function corrigirTipo(tema: Tema): Tema {
  const fundo = tema.paleta?.fundo
  if (!fundo) return tema

  const tipo: Tema['tipo'] = luminancia(fundo) > 0.45 ? 'claro' : 'escuro'
  return tema.tipo === tipo ? tema : { ...tema, tipo }
}

const NOME_MONOKAI_PRO = /monokai[\s_-]*pro/i

export function listarImportados(): Tema[] {
  if (cache) return cache

  try {
    if (existsSync(arquivo())) {
      const bruto = JSON.parse(readFileSync(arquivo(), 'utf8'))
      const temas = Array.isArray(bruto?.temas) ? (bruto.temas as Tema[]) : []
      const mantidos = temas.filter(
        (tema) => !NOME_MONOKAI_PRO.test(String(tema.nome ?? ''))
      )
      let mudou = mantidos.length !== temas.length

      cache = mantidos.map((tema) => {
        const corrigido = corrigirTipo(tema)
        if (corrigido !== tema) mudou = true
        return corrigido
      })

      // Remove do arquivo os temas com nome bloqueado e persiste correções de tipo.
      if (mudou) gravar()
    } else {
      cache = []
    }
  } catch (erro) {
    console.error('Falha ao ler temas importados:', erro)
    cache = []
  }

  return cache
}

function gravar(): void {
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify({ temas: listarImportados() }, null, 2), 'utf8')
}

export function removerImportado(id: string): void {
  cache = listarImportados().filter((tema) => tema.id !== id)
  gravar()
}

const COR_VALIDA = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

function validarCores(cores: Record<string, string>): void {
  for (const cor of Object.values(cores)) {
    if (!COR_VALIDA.test(String(cor ?? ''))) {
      throw new Error(traduzir(idiomaAtual(), 'theme.invalidColor', { color: String(cor) }))
    }
  }
}

function idUnicoPersonalizado(nome: string): string {
  const base = `personalizado:${slug(nome) || 'tema'}`
  const usados = new Set(listarImportados().map((tema) => tema.id))

  if (!usados.has(base)) return base

  let contador = 2
  while (usados.has(`${base}-${contador}`)) contador++
  return `${base}-${contador}`
}

/** Salva um tema criado no editor interno (também serve para sobrescrever um personalizado). */
export function salvarPersonalizado(entrada: Tema): Tema {
  const nome = String(entrada.nome ?? '').trim().slice(0, 80)
  if (!nome) throw new Error(traduzir(idiomaAtual(), 'theme.invalidName'))

  const paleta = { ...(entrada.paleta ?? {}) } as Paleta
  const editor = { ...(entrada.editor ?? {}) } as PaletaEditor
  validarCores(paleta as unknown as Record<string, string>)
  validarCores(editor as unknown as Record<string, string>)

  const existente = entrada.id
    ? listarImportados().find(
        (tema) => tema.id === entrada.id && tema.personalizado
      )
    : undefined
  const id = existente?.id ?? idUnicoPersonalizado(nome)

  const tema: Tema = {
    id,
    nome,
    origem: traduzir(idiomaAtual(), 'theme.customOrigin'),
    tipo: luminancia(paleta.fundo) > 0.45 ? 'claro' : 'escuro',
    paleta,
    editor,
    personalizado: true,
    base: entrada.base
  }

  cache = [...listarImportados().filter((item) => item.id !== id), tema]
  gravar()
  return tema
}

function slug(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function idUnico(nome: string): string {
  const base = `importado:${slug(nome) || 'tema'}`
  const usados = new Set(listarImportados().map((tema) => tema.id))

  if (!usados.has(base)) return base

  let contador = 2
  while (usados.has(`${base}-${contador}`)) contador++
  return `${base}-${contador}`
}

function registrar(
  json: TemaVSCodeBruto,
  nome: string,
  meta: { origem: string; origemArquivo?: string }
): Tema {
  const jaImportado = listarImportados().find(
    (tema) => tema.origemArquivo === meta.origemArquivo && tema.nome === nome
  )
  if (jaImportado) return jaImportado

  const tema = converterTemaVSCode(json, nome, { id: idUnico(nome), ...meta })

  cache = [...listarImportados(), tema]
  gravar()
  return tema
}

/* ------------------------------ leitura de arquivos ------------------------------ */

function carregarJsonFS(caminho: string, profundidade = 0): TemaVSCodeBruto {
  if (profundidade > 6) return {}

  const json = parseJsonc(readFileSync(caminho, 'utf8')) as TemaVSCodeBruto

  if (typeof json.include === 'string') {
    const caminhoBase = resolve(dirname(caminho), json.include)
    if (existsSync(caminhoBase)) {
      return mesclarTemas(carregarJsonFS(caminhoBase, profundidade + 1), json)
    }
  }

  return json
}

function carregarJsonZip(zip: AdmZip, caminho: string, profundidade = 0): TemaVSCodeBruto {
  if (profundidade > 6) return {}

  const entrada = zip.getEntry(caminho)
  if (!entrada) throw new Error(`Arquivo não encontrado dentro do .vsix: ${caminho}`)

  const json = parseJsonc(entrada.getData().toString('utf8')) as TemaVSCodeBruto

  if (typeof json.include === 'string') {
    const base = join(dirname(caminho), json.include).replace(/\\/g, '/')
    if (zip.getEntry(base)) {
      return mesclarTemas(carregarJsonZip(zip, base, profundidade + 1), json)
    }
  }

  return json
}

export function importarDeArquivo(caminho: string, nomeSugerido?: string): Tema {
  const extensao = caminho.split('.').pop()?.toLowerCase()

  if (extensao === 'vsix') {
    const zip = new AdmZip(caminho)
    const pacote = zip.getEntry('extension/package.json')
    if (!pacote) throw new Error('O .vsix não contém extension/package.json.')

    const pkg = JSON.parse(pacote.getData().toString('utf8')) as PacoteExtensao
    const declaracao = pkg.contributes?.themes?.find((tema) => tema.path)
    if (!declaracao?.path) throw new Error('A extensão não declara temas de cores.')

    const relativo = `extension/${declaracao.path.replace(/^\.\//, '').replace(/\\/g, '/')}`
    const json = carregarJsonZip(zip, relativo)
    const rotulo = resolverRotulo(declaracao.label, {})
    const nome = nomeSugerido ?? declaracao.id ?? rotulo ?? pkg.displayName ?? pkg.name ?? basename(caminho)

    return registrar(json, nome, {
      origem: pkg.publisher && pkg.name ? `Extensão ${pkg.publisher}.${pkg.name}` : 'Extensão do VS Code',
      origemArquivo: `${caminho}#${relativo}`
    })
  }

  const texto = readFileSync(caminho, 'utf8')
  const ehPlist = /^\s*(?:<\?xml|<!DOCTYPE\s+plist|<plist)/i.test(texto)

  if (ehPlist || /^(tmtheme|plist)$/i.test(extensao ?? '')) {
    const dados = lerPlist(texto) as Parameters<typeof tmThemeParaVSCode>[0]
    const json = tmThemeParaVSCode(dados ?? {})
    const nome =
      nomeSugerido ??
      json.name?.trim() ??
      basename(caminho).replace(/\.(tmtheme|plist|xml)$/i, '')
    return registrar({ ...json, name: json.name ?? nome }, nome, {
      origem: 'Tema TextMate (.tmTheme)',
      origemArquivo: caminho
    })
  }

  const json = carregarJsonFS(caminho)
  const nome = nomeSugerido ?? json.name ?? basename(caminho).replace(/\.json$/i, '')

  return registrar(json, nome, {
    origem: 'Arquivo de tema do VS Code',
    origemArquivo: caminho
  })
}

export async function importarComDialogo(): Promise<Tema | null> {
  const { canceled, filePaths } = await abrirDialogoNativo({
    title: 'Importar tema (VS Code, VSCodium, TextMate)',
    buttonLabel: 'Importar',
    defaultPath: pastaInicial('tema'),
    properties: ['openFile'],
    filters: [
      {
        name: 'Temas (VS Code, VSCodium, TextMate)',
        extensions: ['json', 'vsix', 'tmtheme', 'plist']
      },
      { name: 'Todos os arquivos', extensions: ['*'] }
    ]
  })

  if (canceled || !filePaths[0]) return null
  lembrarPasta('tema', filePaths[0])
  return importarDeArquivo(filePaths[0])
}

/* ------------------------------ detecção no VSCodium ------------------------------ */

function pastasDeTemas(): string[] {
  const pastas = [
    join(homedir(), '.vscode-oss', 'extensions'),
    join(homedir(), '.vscode', 'extensions'),
    join(homedir(), '.vscode-insiders', 'extensions'),
    '/usr/share/codium/resources/app/extensions',
    '/usr/lib/codium/resources/app/extensions',
    '/opt/vscodium/resources/app/extensions',
    '/usr/share/code/resources/app/extensions',
    '/usr/lib/code/resources/app/extensions',
    '/opt/visual-studio-code/resources/app/extensions'
  ]

  if (process.platform === 'win32') {
    const programas = process.env.ProgramFiles ?? 'C:\\Program Files'
    const programasX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
    pastas.push(
      join(programas, 'VSCodium', 'resources', 'app', 'extensions'),
      join(programas, 'Microsoft VS Code', 'resources', 'app', 'extensions'),
      join(programasX86, 'VSCodium', 'resources', 'app', 'extensions')
    )
  }

  return pastas.filter((pasta) => existsSync(pasta))
}

type ResultadoVarrida = { encontrados: TemaEncontrado[]; pastas: string[] }

// Cache de processo: a varredura lê package.json de todas as extensões do
// VSCodium/VS Code de forma síncrona; as pastas de temas não mudam com o
// uso do app (importar/remover mexe só em temas.json, fora desta varredura).
let cacheVarrida: ResultadoVarrida | null = null

export function varrerVSCodium(): ResultadoVarrida {
  if (cacheVarrida) return cacheVarrida

  const pastas = pastasDeTemas()
  const encontrados: TemaEncontrado[] = []
  const vistos = new Set<string>()

  for (const pasta of pastas) {
    let entradas

    try {
      entradas = readdirSync(pasta, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entrada of entradas) {
      if (!entrada.isDirectory()) continue

      const diretorio = join(pasta, entrada.name)
      const caminhoPacote = join(diretorio, 'package.json')
      if (!existsSync(caminhoPacote)) continue

      try {
        const pkg = JSON.parse(readFileSync(caminhoPacote, 'utf8')) as PacoteExtensao
        const temas = pkg.contributes?.themes
        if (!Array.isArray(temas)) continue

        const traducoes = lerTraducoes(diretorio)

        for (const tema of temas) {
          if (!tema.path) continue

          const caminho = resolve(diretorio, tema.path)
          if (!existsSync(caminho) || vistos.has(caminho)) continue
          vistos.add(caminho)

          const rotulo = resolverRotulo(tema.label, traducoes)

          encontrados.push({
            id: caminho,
            nome: tema.id ?? rotulo ?? pkg.displayName ?? pkg.name ?? entrada.name,
            extensao: pkg.name ?? entrada.name,
            caminho,
            tipo: tema.uiTheme?.toLowerCase().includes('light') ? 'claro' : undefined
          })
        }
      } catch {
        // Extensão com package.json inválido: apenas ignora.
      }
    }
  }

  encontrados.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  cacheVarrida = { encontrados, pastas }
  return cacheVarrida
}

export function listarDisponiveis(): TemasDisponiveis {
  const { encontrados, pastas } = varrerVSCodium()
  const importados = listarImportados()

  return {
    importados,
    encontrados: encontrados.filter(
      (tema) =>
        !NOME_MONOKAI_PRO.test(tema.nome) &&
        !importados.some((importado) => importado.origemArquivo === tema.caminho)
    ),
    pastas
  }
}
