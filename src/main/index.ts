import { app, BrowserWindow, Menu, shell } from 'electron'
import { join } from 'node:path'
import { registrarIpc } from './ipc'
import { fecharTodas } from './db/sessoes'

let janela: BrowserWindow | null = null

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 620,
    show: false,
    title: 'oh-my-SQL',
    backgroundColor: '#0b0e14',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  janela.on('ready-to-show', () => janela?.show())
  janela.on('closed', () => {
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

function montarMenu(): void {
  const menu = Menu.buildFromTemplate([
    {
      label: 'Arquivo',
      submenu: [{ label: 'Sair', role: 'quit' }]
    },
    {
      label: 'Editar',
      submenu: [
        { label: 'Desfazer', role: 'undo' },
        { label: 'Refazer', role: 'redo' },
        { type: 'separator' },
        { label: 'Recortar', role: 'cut' },
        { label: 'Copiar', role: 'copy' },
        { label: 'Colar', role: 'paste' },
        { label: 'Selecionar tudo', role: 'selectAll' }
      ]
    },
    {
      label: 'Exibir',
      submenu: [
        { label: 'Recarregar', role: 'reload' },
        { label: 'Ferramentas do desenvolvedor', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Ampliar', role: 'zoomIn' },
        { label: 'Reduzir', role: 'zoomOut' },
        { label: 'Tamanho normal', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Tela cheia', role: 'togglefullscreen' }
      ]
    }
  ])

  Menu.setApplicationMenu(menu)
}

app.whenReady().then(() => {
  registrarIpc()
  montarMenu()
  criarJanela()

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
