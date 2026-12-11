import type { AcaoDebug } from './tipos'

/** Presets de atalhos do debugger. */
export type ModoAtalhosDebug = 'classico' | 'vs'

export interface AtalhosDebug {
  stepIn: string
  stepOver: string
  stepOut: string
  continue: string
  runCursor: string
  stop: string
}

export function atalhosDebug(modo: ModoAtalhosDebug): AtalhosDebug {
  if (modo === 'vs') {
    return {
      stepIn: 'F11',
      stepOver: 'F10',
      stepOut: 'Shift+F11',
      continue: 'F5',
      runCursor: 'Ctrl+F10',
      stop: 'Shift+F5'
    }
  }

  return {
    stepIn: 'F7',
    stepOver: 'F8',
    stepOut: 'Shift+F8',
    continue: 'F9',
    runCursor: 'F10',
    stop: 'Shift+F5'
  }
}

interface TeclaDebug {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
}

/** Converte a tecla pressionada na ação de debug do modo escolhido. */
export function acaoAtalhoDebug(
  evento: TeclaDebug,
  modo: ModoAtalhosDebug
): AcaoDebug | null {
  const ctrl = evento.ctrlKey || evento.metaKey
  const tecla = evento.key

  if (modo === 'vs') {
    if (tecla === 'F5') return evento.shiftKey ? 'stop' : 'continue'
    if (tecla === 'F10') {
      if (ctrl) return 'run_cursor'
      return evento.shiftKey ? null : 'step_over'
    }
    if (tecla === 'F11') {
      return evento.shiftKey ? 'step_out' : 'step'
    }
    return null
  }

  if (ctrl) return null
  if (tecla === 'F7') return 'step'
  if (tecla === 'F8') return evento.shiftKey ? 'step_out' : 'step_over'
  if (tecla === 'F9') return 'continue'
  if (tecla === 'F10') return 'run_cursor'
  if (tecla === 'F5' && evento.shiftKey) return 'stop'
  return null
}
