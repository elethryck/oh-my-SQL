import { app } from 'electron'

let aoReiniciarJanela: (() => void) | null = null
let suprimirSaveWorkspace = false

/** Registrado pelo index.ts: recria a janela principal no mesmo processo. */
export function registrarReinicioJanela(funcao: () => void): void {
  aoReiniciarJanela = funcao
}

/**
 * Durante o restart soft, os saves do renderer antigo (debounce e
 * `beforeunload`) são ignorados: eles regravariam o estado pré-restauração
 * por cima do workspace recém-importado.
 */
export function marcarSupressaoSaveWorkspace(suprimir: boolean): void {
  suprimirSaveWorkspace = suprimir
}

export function saveWorkspaceSuprimido(): boolean {
  return suprimirSaveWorkspace
}

/**
 * Reinicia o app após a restauração. No empacotado, relaunch + exit (o
 * processo novo carrega o renderer do bundle). Em dev (`electron-vite`),
 * sair do processo mata o servidor do renderer junto e o relançado abre
 * preto — lá o restart recria a janela no mesmo processo.
 */
export function reiniciarAplicacao(): void {
  if (process.env.ELECTRON_RENDERER_URL && aoReiniciarJanela) {
    suprimirSaveWorkspace = true
    aoReiniciarJanela()
    return
  }
  const executavelPortatil = process.env.PORTABLE_EXECUTABLE_FILE
  setImmediate(() => {
    // Portátil do electron-builder: `process.execPath` é o exe extraído em
    // %TEMP%, que some ao sair — relançar esse caminho fecha sem abrir nada.
    // O caminho do .exe portátil de verdade vem em PORTABLE_EXECUTABLE_FILE.
    if (executavelPortatil) {
      app.relaunch({ execPath: executavelPortatil, args: [] })
    } else {
      app.relaunch()
    }
    app.exit(0)
  })
}
