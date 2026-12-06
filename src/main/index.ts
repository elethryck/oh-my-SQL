import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { registrarIpc } from './ipc'
import { idiomaAtual } from './config'
import { montarMenu } from './menu'
import { fecharTodas } from './db/sessoes'

let janela: BrowserWindow | null = null
let splash: BrowserWindow | null = null
let inicioAbertura = Date.now()

const SPLASH_MINIMO = 1000

function criarSplash(): void {
  splash = new BrowserWindow({
    width: 720,
    height: 480,
    frame: false,
    resizable: false,
    movable: false,
    show: true,
    center: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })

  splash.on('closed', () => {
    splash = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void splash.loadURL(`${process.env.ELECTRON_RENDERER_URL}/splash.html`)
  } else {
    void splash.loadFile(join(__dirname, '../renderer/splash.html'))
  }
}

let splashFechado = false

/** Fecha a splash depois do tempo mínimo; o renderer avisa quando restaurou. */
function fecharSplash(): void {
  if (splashFechado) return
  splashFechado = true

  const restante = Math.max(0, SPLASH_MINIMO - (Date.now() - inicioAbertura))
  setTimeout(() => splash?.destroy(), restante)
}

/*
 * Ambientes sem aceleração 3D (máquinas virtuais, Wayland sem DMA-BUF) podem
 * não compor a primeira pintura, e aí `ready-to-show` nunca dispara. A flag
 * `--sem-gpu` força renderização por software, suficiente para esta interface.
 */
if (process.argv.includes('--sem-gpu') || process.env.OH_MY_SQL_SEM_GPU === '1') {
  app.disableHardwareAcceleration()
}

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 620,
    show: false,
    title: `oh-my-SQL v${app.getVersion()}`,
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    backgroundColor: '#0b0e14',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  let exibida = false
  const mostrar = (): void => {
    if (exibida || !janela) return
    exibida = true
    janela.show()
  }

  // A página tem seu próprio <title>; aqui o caption é fixo com a versão.
  janela.on('page-title-updated', (evento) => evento.preventDefault())

  janela.once('ready-to-show', mostrar)

  // Rede de segurança: se o evento não chegar (composição falhou), mostra mesmo
  // assim, para o processo não ficar invisível sem qualquer feedback.
  const prazo = setTimeout(mostrar, 2500)

  janela.webContents.on('did-fail-load', (_evento, codigo, descricao) => {
    console.error(`Falha ao carregar a interface (${codigo}): ${descricao}`)
    mostrar()
  })

  janela.on('closed', () => {
    clearTimeout(prazo)
    janela = null
  })

  janela.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void janela.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void janela.loadFile(join(__dirname, '../renderer/index.html'))
  }
}


app.whenReady().then(() => {
  inicioAbertura = Date.now()
  registrarIpc()
  montarMenu(idiomaAtual())
  criarSplash()
  criarJanela()

  // A splash fica até o renderer terminar de restaurar o workspace.
  ipcMain.on('app:pronto', () => fecharSplash())
  setTimeout(fecharSplash, 25_000)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void fecharTodas()
})
