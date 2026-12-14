import { BrowserWindow, Menu } from 'electron'
import { traduzir, type Idioma } from '../shared/i18n'
import { verificarAtualizacoes } from './atualizacoes'

/** Monta o menu da aplicação no idioma atual. */
export function montarMenu(idioma: Idioma): void {
  const t = (chave: Parameters<typeof traduzir>[1]): string => traduzir(idioma, chave)

  const menu = Menu.buildFromTemplate([
    {
      label: t('menu.file'),
      submenu: [{ label: t('menu.quit'), role: 'quit' }]
    },
    {
      label: t('menu.edit'),
      submenu: [
        { label: t('menu.undo'), role: 'undo' },
        { label: t('menu.redo'), role: 'redo' },
        { type: 'separator' },
        { label: t('menu.cut'), role: 'cut' },
        { label: t('menu.copy'), role: 'copy' },
        { label: t('menu.paste'), role: 'paste' },
        { label: t('menu.selectAll'), role: 'selectAll' }
      ]
    },
    {
      label: t('menu.view'),
      submenu: [
        { label: t('menu.reload'), role: 'reload' },
        { label: t('menu.devTools'), role: 'toggleDevTools' },
        { type: 'separator' },
        { label: t('menu.zoomIn'), role: 'zoomIn' },
        { label: t('menu.zoomOut'), role: 'zoomOut' },
        { label: t('menu.resetZoom'), role: 'resetZoom' },
        { type: 'separator' },
        {
          label: t('menu.fullscreen'),
          role: 'togglefullscreen',
          // F11 fica livre para o modo VS-like do debugger.
          accelerator: 'Ctrl+F11'
        }
      ]
    },
    {
      label: t('menu.help'),
      submenu: [
        {
          label: t('menu.whatsNew'),
          click: () => avisarNovidades()
        },
        { type: 'separator' },
        {
          label: t('menu.checkUpdates'),
          click: () => {
            verificarAtualizacoes(true)
          }
        }
      ]
    }
  ])

  Menu.setApplicationMenu(menu)
}

/** Abre "O que há de novo?" na janela principal (não na janela de debug). */
function avisarNovidades(): void {
  const janela =
    BrowserWindow.getAllWindows().find((candidata) => {
      if (candidata.isDestroyed()) return false
      const url = candidata.webContents.getURL()
      return !url.includes('/debug.html') && !url.includes('splash.html')
    }) ?? null
  if (!janela) return
  if (janela.isMinimized()) janela.restore()
  janela.show()
  janela.focus()
  janela.webContents.send('atualizacoes:novidades-abrir')
}
