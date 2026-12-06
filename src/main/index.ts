import { app, BrowserWindow, Menu, shell } from 'electron'
import { join } from 'node:path'
import { registrarIpc } from './ipc'
import { fecharTodas } from './db/sessoes'

let janela: BrowserWindow | null = null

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

  let exibida = false
  const mostrar = (): void => {
    if (exibida || !janela) return
    exibida = true
    janela.show()
  }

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
