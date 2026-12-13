import { app, BrowserWindow, shell } from 'electron'
import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  EstadoAtualizacao,
  InfoAtualizacao,
  ProgressoAtualizacao
} from '../shared/tipos'
import { traduzir } from '../shared/i18n'
import { idiomaAtual, ignorarVersao, versaoIgnorada } from './config'

const PAGINA_RELEASE = 'https://github.com/elethryck/oh-my-SQL/releases/latest'
const INTERVALO_CHECAGEM = 24 * 60 * 60 * 1000

let estado: EstadoAtualizacao = { fase: 'ocioso' }
let manual = false
let configurado = false
let instalarAposBaixar = false

function emitir(): void {
  for (const janela of BrowserWindow.getAllWindows()) {
    if (!janela.isDestroyed()) {
      janela.webContents.send('atualizacoes:estado', estado)
    }
  }
}

function definir(novo: EstadoAtualizacao): void {
  estado = novo
  emitir()
}

const ENTIDADES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, decimal: string) =>
      String.fromCodePoint(Number(decimal))
    )
    .replace(/&([a-z]+);/gi, (original, nome: string) => ENTIDADES[nome.toLowerCase()] ?? original)
}

/**
 * O feed do GitHub entrega as notas como HTML. A interface mostra texto puro,
 * então removemos as tags (preservando quebras, listas e o endereço dos links)
 * antes de exibir. A linha automática "Full Changelog" é descartada.
 */
export function notasEmTexto(bruto: string): string {
  const blocos: string[] = []

  // Marcadores internos: \u0000 quebra de item, \u0003 fim de bloco (parágrafo
  // ou título) e \u0001...\u0001 para preservar o conteúdo de <pre>.
  const html = bruto
    .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_original, dentro: string) => {
      blocos.push(decodificarEntidades(dentro.replace(/<[^>]+>/g, '')).trim())
      return `\u0001${blocos.length - 1}\u0001`
    })
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_original, titulo: string) => {
      return `\u0003${decodificarEntidades(titulo.replace(/<[^>]+>/g, '')).trim()}\u0003`
    })
    // No feed, o GitHub transforma as quebras de linha do Markdown em <br>.
    // Como elas são apenas quebras de parágrafo, viram espaço.
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|tr|blockquote)>/gi, '\u0003')
    .replace(/<\/li>/gi, '\u0000')
    .replace(/<li[^>]*>/gi, '\u0000- ')
    .replace(
      /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_original, href: string, rotulo: string) => {
        const limpo = decodificarEntidades(rotulo.replace(/<[^>]+>/g, '')).trim()
        return !limpo || limpo === href ? href : `${limpo} (${href})`
      }
    )
    .replace(/<[^>]+>/g, '')

  return decodificarEntidades(html)
    .replace(/\s+/g, ' ')
    .replace(/(?: ?\u0000 ?)+/g, '\n')
    .replace(/(?: ?\u0003 ?)+/g, '\n\n')
    .replace(/\u0001(\d+)\u0001/g, (_original, indice: string) => {
      return `\n\n${blocos[Number(indice)]}\n\n`
    })
    .replace(/^Full Changelog:.*$/gim, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Teto para não trafegar notas gigantes para o renderer. */
const LIMITE_NOTAS = 20_000

/**
 * Notas entregues ao diálogo no formato rico (Markdown mínimo ou HTML): o
 * renderer interpreta com `analisarNotas` e mostra títulos/bullets. O
 * `notasEmTexto` continua existindo para resumos em texto puro.
 */
function notas(info: UpdateInfo): string | undefined {
  const bruto = info.releaseNotes
  if (!bruto) return undefined

  if (typeof bruto === 'string') {
    return bruto.slice(0, LIMITE_NOTAS) || undefined
  }

  // Com `fullChangelog`, o electron-updater devolve uma entrada por versão
  // entre a instalada e a mais recente. Mostramos todas, com o número da
  // versão, para o usuário saber o que mudou em cada salto.
  const entradas = bruto
    .map((item) => ({
      versao: item.version,
      texto: typeof item.note === 'string' ? item.note : ''
    }))
    .filter((item) => item.texto)

  return (
    entradas
      .map((item) =>
        entradas.length > 1
          ? `## ${traduzir(idiomaAtual(), 'update.version', {
              version: item.versao
            })}\n\n${item.texto}`
          : item.texto
      )
      .join('\n\n')
      .slice(0, LIMITE_NOTAS) || undefined
  )
}

/**
 * Alvos que o electron-updater consegue instalar sozinho: AppImage e pacotes
 * gerenciados (deb/rpm/pacman, que elevam com pkexec/sudo). O electron-builder
 * grava o tipo de pacote em `resources/package-type`; sem esse arquivo, o app
 * foi instalado de outra forma e o download precisa ser manual.
 */
function suportaAutoInstalacao(): boolean {
  if (process.platform !== 'linux') return true
  if (process.env.APPIMAGE) return true

  try {
    const tipo = readFileSync(
      join(process.resourcesPath, 'package-type'),
      'utf8'
    ).trim()
    return tipo === 'deb' || tipo === 'rpm' || tipo === 'pacman'
  } catch {
    return false
  }
}

function normalizarInfo(info: UpdateInfo): InfoAtualizacao {
  return {
    versao: info.version,
    notas: notas(info),
    data: info.releaseDate,
    tamanho: info.files?.[0]?.size,
    manual: !suportaAutoInstalacao()
  }
}

function mensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro)
}

function configurar(): void {
  if (configurado) return
  configurado = true

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  // Inclui as notas de todas as versões entre a instalada e a mais recente.
  autoUpdater.fullChangelog = true
  // Builds beta (versão com sufixo) enxergam releases prerelease; builds
  // estáveis continuam apenas no canal stable.
  autoUpdater.allowPrerelease = app.getVersion().includes('-')

  autoUpdater.on('checking-for-update', () => {
    definir({ fase: 'verificando', manual })
  })

  autoUpdater.on('update-available', (info) => {
    const detalhes = normalizarInfo(info)

    // Uma verificação automática não reabre o aviso de uma versão já pulada.
    if (!manual && versaoIgnorada() === info.version) {
      definir({ fase: 'ocioso', info: detalhes })
      return
    }

    definir({ fase: 'disponivel', info: detalhes, manual })
  })

  autoUpdater.on('update-not-available', () => {
    definir({ fase: 'atualizado', manual })
  })

  autoUpdater.on('download-progress', (progresso: ProgressInfo) => {
    const dados: ProgressoAtualizacao = {
      percentual: Math.max(0, Math.min(100, Math.round(progresso.percent))),
      transferido: progresso.transferred,
      total: progresso.total
    }

    definir({
      fase: 'baixando',
      info: estado.info,
      progresso: dados,
      manual
    })
  })

  autoUpdater.on('update-downloaded', () => {
    // O usuário já aceitou baixar e instalar: não abre um segundo prompt.
    if (instalarAposBaixar) {
      instalarAposBaixar = false
      setTimeout(() => {
        try {
          autoUpdater.quitAndInstall(false, true)
        } catch (erro) {
          definir({ fase: 'erro', erro: mensagemErro(erro), manual: true })
        }
      }, 250)
      return
    }

    definir({ fase: 'pronta', info: estado.info, manual })
  })

  autoUpdater.on('error', (erro) => {
    console.error('[atualizações]', erro)
    definir({ fase: 'erro', erro: mensagemErro(erro), manual })
  })
}

export function estadoAtualizacoes(): EstadoAtualizacao {
  return estado
}

export function verificarAtualizacoes(manualCheck: boolean): EstadoAtualizacao {
  configurar()
  manual = manualCheck

  if (!app.isPackaged) {
    definir({
      fase: 'erro',
      erro: traduzir(idiomaAtual(), 'update.devOnly'),
      manual: manualCheck
    })
    return estado
  }

  if (estado.fase === 'verificando' || estado.fase === 'baixando') return estado

  definir({ fase: 'verificando', manual: manualCheck })

  void autoUpdater.checkForUpdates().catch((erro) => {
    // O evento `error` normalmente já publica o estado; este catch evita uma
    // rejeição não tratada se o evento não disparar.
    if (estado.fase === 'verificando') {
      definir({ fase: 'erro', erro: mensagemErro(erro), manual: manualCheck })
    }
  })

  return estado
}

export async function baixarAtualizacao(): Promise<void> {
  configurar()

  if (!app.isPackaged) {
    definir({
      fase: 'erro',
      erro: traduzir(idiomaAtual(), 'update.devOnly'),
      manual: true
    })
    return
  }

  if (!estado.info || estado.info.manual) {
    await abrirPaginaAtualizacao()
    return
  }

  if (estado.fase !== 'disponivel') return

  const info = estado.info
  instalarAposBaixar = true
  definir({
    fase: 'baixando',
    info,
    progresso: { percentual: 0, transferido: 0, total: info.tamanho ?? 0 },
    manual
  })

  try {
    await autoUpdater.downloadUpdate()
  } catch (erro) {
    instalarAposBaixar = false
    definir({ fase: 'erro', erro: mensagemErro(erro), manual: true })
  }
}

export function instalarAtualizacao(): void {
  if (estado.fase !== 'pronta') return

  // No Windows o NSIS oneClick não tem páginas, mas mostra a janela de
  // progresso da instalação; --force-run reabre o app na versão nova. No Linux
  // o AppImage troca o arquivo e no .rpm/.deb o electron-updater chama
  // dnf/dpkg via pkexec/sudo antes de relançar.
  autoUpdater.quitAndInstall(false, true)
}

export function pularVersao(versao: string): void {
  ignorarVersao(versao)
  definir({ fase: 'ocioso' })
}

export async function abrirPaginaAtualizacao(): Promise<void> {
  await shell.openExternal(PAGINA_RELEASE)
}

/** Agenda a checagem automática (silenciosa) no app empacotado. */
export function iniciarAtualizacoes(): void {
  configurar()
  if (!app.isPackaged) return

  setTimeout(() => verificarAtualizacoes(false), 15_000)
  setInterval(() => verificarAtualizacoes(false), INTERVALO_CHECAGEM)
}
