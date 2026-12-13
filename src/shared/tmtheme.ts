/**
 * Tradução de um tema TextMate/Sublime (`.tmTheme`, plist) para o formato do
 * VS Code (`colors` + `tokenColors`), que o conversor de temas do app já
 * entende. Puro: a leitura do plist e a conversão final ficam fora.
 */

export interface TmThemeBruto {
  name?: string
  settings?: Array<{
    scope?: string
    settings?: Record<string, string | undefined>
  }>
}

export interface TemaVSCodeBasico {
  name?: string
  colors: Record<string, string>
  tokenColors: Array<{ scope: string; settings: { foreground: string } }>
}

/** Chaves globais do tmTheme que o conversor do VS Code entende. */
const CORES_GLOBAIS: Record<string, string> = {
  background: 'editor.background',
  foreground: 'editor.foreground',
  caret: 'editorCursor.foreground',
  selection: 'editor.selectionBackground',
  selectionBorder: 'editor.selectionHighlightBorder',
  lineHighlight: 'editor.lineHighlightBackground',
  invisibles: 'editorWhitespace.foreground',
  gutter: 'editorGutter.foreground',
  gutterForeground: 'editorLineNumber.foreground',
  guide: 'editorIndentGuide.background',
  activeGuide: 'editorIndentGuide.activeBackground',
  findHighlight: 'editor.findMatchBackground'
}

export function tmThemeParaVSCode(dados: TmThemeBruto): TemaVSCodeBasico {
  const entradas = Array.isArray(dados.settings) ? dados.settings : []
  const global = entradas[0]?.settings ?? {}

  const colors: Record<string, string> = {}
  for (const [origem, destino] of Object.entries(CORES_GLOBAIS)) {
    const valor = global[origem]
    if (typeof valor === 'string' && valor.trim()) {
      colors[destino] = valor.trim()
    }
  }

  const tokenColors: TemaVSCodeBasico['tokenColors'] = []
  for (const entrada of entradas.slice(1)) {
    const escopo = entrada.scope?.trim()
    const cor = entrada.settings?.foreground?.trim()
    if (!escopo || !cor) continue
    tokenColors.push({ scope: escopo, settings: { foreground: cor } })
  }

  return { name: dados.name, colors, tokenColors }
}
