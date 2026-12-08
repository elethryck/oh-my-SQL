import { app, BrowserWindow, shell } from 'electron'
import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater'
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

function notas(info: UpdateInfo): string | undefined {
  const bruto = info.releaseNotes
  if (!bruto) return undefined
  if (typeof bruto === 'string') return bruto

  return bruto
    .map((item) => (typeof item.note === 'string' ? item.note : ''))
    .filter(Boolean)
    .join('\n\n')
}

function normalizarInfo(info: UpdateInfo): InfoAtualizacao {
  return {
    versao: info.version,
    notas: notas(info),
    data: info.releaseDate,
    tamanho: info.files?.[0]?.size,
    // AppImage atualiza sozinho; pacotes .deb (e outros) precisam do download
    // manual da release.
    manual: process.platform === 'linux' && !process.env.APPIMAGE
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
  definir({
    fase: 'baixando',
    info,
    progresso: { percentual: 0, transferido: 0, total: info.tamanho ?? 0 },
    manual
  })

  try {
    await autoUpdater.downloadUpdate()
  } catch (erro) {
    definir({ fase: 'erro', erro: mensagemErro(erro), manual: true })
  }
}

export function instalarAtualizacao(): void {
  if (estado.fase !== 'pronta') return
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
