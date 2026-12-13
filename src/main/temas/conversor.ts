import type { Paleta, PaletaEditor, Tema } from '../../shared/temas'
import { clarear, escurecer, lerCor, luminancia, misturar, paraHex, sobrepor, textoContraste } from './cores'

export interface TemaVSCodeBruto {
  name?: string
  type?: string
  include?: string
  colors?: Record<string, string>
  tokenColors?: Array<{ scope?: string | string[]; settings?: { foreground?: string } }> | string
}

interface Token {
  escopo: string
  cor: string
}

/** Junta o tema base (include) com o tema atual, como o VS Code faz. */
export function mesclarTemas(base: TemaVSCodeBruto, atual: TemaVSCodeBruto): TemaVSCodeBruto {
  const tokensBase = Array.isArray(base.tokenColors) ? base.tokenColors : []
  const tokensAtuais = Array.isArray(atual.tokenColors) ? atual.tokenColors : []

  return {
    ...base,
    ...atual,
    colors: { ...(base.colors ?? {}), ...(atual.colors ?? {}) },
    tokenColors: [...tokensBase, ...tokensAtuais]
  }
}

function coletarTokens(json: TemaVSCodeBruto): Token[] {
  if (!Array.isArray(json.tokenColors)) return []

  const tokens: Token[] = []

  for (const entrada of json.tokenColors) {
    const cor = entrada.settings?.foreground
    if (!cor || !entrada.scope) continue

    const escopos = Array.isArray(entrada.scope) ? entrada.scope : entrada.scope.split(',')
    for (const escopo of escopos) {
      const limpo = escopo.trim().toLowerCase()
      if (limpo) tokens.push({ escopo: limpo, cor })
    }
  }

  return tokens
}

function corDoToken(tokens: Token[], candidatos: string[]): string | null {
  for (const candidato of candidatos) {
    const exato = tokens.find((token) => token.escopo === candidato)
    if (exato) return exato.cor
  }

  // Token mais específico que o candidato (`string.quoted` para `string`).
  for (const candidato of candidatos) {
    const aproximados = tokens
      .filter((token) => token.escopo.startsWith(`${candidato}.`) || token.escopo.startsWith(`${candidato} `))
      .sort((a, b) => a.escopo.length - b.escopo.length)

    if (aproximados.length > 0) return aproximados[0].cor
  }

  // Token mais genérico que o candidato (`string` para `string.quoted.double`),
  // comum nos temas TextMate/.tmTheme.
  for (const candidato of candidatos) {
    const genericos = tokens
      .filter(
        (token) =>
          candidato.startsWith(`${token.escopo}.`) ||
          candidato.startsWith(`${token.escopo} `)
      )
      .sort((a, b) => b.escopo.length - a.escopo.length)

    if (genericos.length > 0) return genericos[0].cor
  }

  return null
}

export interface MetaTema {
  id: string
  origem: string
  origemArquivo?: string
}

/**
 * Converte um tema no formato do VS Code (workbench `colors` + `tokenColors`)
 * para o formato do oh-my-SQL. Cores ausentes são derivadas do fundo e do texto.
 */
export function converterTemaVSCode(
  json: TemaVSCodeBruto,
  nome: string,
  meta: MetaTema
): Tema {
  const cores = json.colors ?? {}
  const fundoBruto = cores['editor.background']
  const corFundo = lerCor(fundoBruto ?? null)

  /*
   * Vários temas do VS Code (inclusive o Light+ e o Visual Studio Light) não
   * declaram `type` no JSON — o VS Code usa o `uiTheme` do package.json. Sem
   * essa informação, o fundo decide: fundo claro = tema claro.
   */
  const tipoDeclarado = json.type
  const tipo: Tema['tipo'] =
    tipoDeclarado === 'light' || tipoDeclarado === 'hcLight'
      ? 'claro'
      : tipoDeclarado === 'dark' || tipoDeclarado === 'hcDark'
        ? 'escuro'
        : corFundo && luminancia(paraHex(corFundo)) > 0.45
          ? 'claro'
          : 'escuro'
  const claro = tipo === 'claro'

  // O fundo é resolvido antes de qualquer composição de alfa, porque as demais
  // cores (inclusive as com transparência) são achatadas sobre ele.
  const fundo =
    (corFundo ? sobrepor(fundoBruto, claro ? '#ffffff' : '#000000') : null) ??
    (claro ? '#ffffff' : '#1e1e1e')

  const ler = (...chaves: string[]): string | null => {
    for (const chave of chaves) {
      const valor = cores[chave]
      if (valor && lerCor(valor)) {
        const opaco = sobrepor(valor, fundo)
        if (opaco) return opaco
      }
    }
    return null
  }

  const texto = ler('editor.foreground', 'foreground') ?? (claro ? '#333333' : '#d4d4d4')

  const painel =
    ler('sideBar.background', 'activityBar.background', 'editorGroupHeader.tabsBackground') ??
    (claro ? clarear(fundo, 0.5) : escurecer(fundo, 0.08))

  const painel2 =
    ler('list.hoverBackground', 'editorWidget.background', 'editorSuggestWidget.background') ??
    misturar(fundo, texto, 0.08)

  const borda =
    ler('panel.border', 'sideBar.border', 'editorGroup.border', 'contrastBorder') ??
    misturar(fundo, texto, 0.18)

  const suave =
    ler('descriptionForeground', 'editorLineNumber.foreground', 'editorHint.foreground') ??
    misturar(texto, fundo, 0.35)

  const marca =
    ler('button.background', 'focusBorder', 'activityBarBadge.background', 'textLink.foreground') ??
    (claro ? '#4078f2' : '#4a88c7')

  const marcaForte =
    ler('button.hoverBackground', 'focusBorder') ??
    (claro ? escurecer(marca, 0.12) : clarear(marca, 0.12))

  const textoMarca = ler('button.foreground') ?? textoContraste(marca)

  const ok =
    ler('terminal.ansiGreen', 'gitDecoration.addedResourceForeground', 'charts.green') ?? '#98c379'

  const alerta =
    ler('terminal.ansiYellow', 'editorWarning.foreground', 'charts.yellow') ?? '#e5c07b'

  const erro = ler('errorForeground', 'terminal.ansiRed', 'charts.red') ?? '#e06c75'

  const selecao =
    ler('list.activeSelectionBackground', 'list.inactiveSelectionBackground') ??
    sobrepor(cores['editor.selectionBackground'], fundo) ??
    misturar(fundo, marca, 0.28)

  const tokens = coletarTokens(json)

  const paleta: Paleta = {
    fundo,
    painel,
    painel2,
    borda,
    texto,
    suave,
    marca,
    marcaForte,
    textoMarca,
    ok,
    alerta,
    erro,
    selecao
  }

  const editor: PaletaEditor = {
    fundo,
    texto,
    selecao: sobrepor(cores['editor.selectionBackground'], fundo) ?? misturar(fundo, marca, 0.3),
    linhaAtiva:
      sobrepor(cores['editor.lineHighlightBackground'], fundo) ?? misturar(fundo, texto, 0.06),
    comentario: corDoToken(tokens, ['comment', 'punctuation.definition.comment']) ?? misturar(texto, fundo, 0.45),
    palavraChave: corDoToken(tokens, ['keyword', 'storage', 'storage.type', 'storage.modifier']) ?? marca,
    textoString: corDoToken(tokens, ['string', 'string.quoted']) ?? ok,
    numero: corDoToken(tokens, ['constant.numeric', 'constant.language', 'constant']) ?? alerta,
    funcao: corDoToken(tokens, ['entity.name.function', 'support.function', 'meta.function-call']) ?? marca,
    operador: corDoToken(tokens, ['keyword.operator', 'punctuation.operator']) ?? texto,
    variavel: corDoToken(tokens, ['variable', 'variable.other', 'meta.object-literal.key']) ?? texto,
    tipo: corDoToken(tokens, ['entity.name.type', 'entity.name.class', 'support.type', 'support.class']) ?? alerta,
    gutter: ler('editorLineNumber.foreground') ?? misturar(texto, fundo, 0.45)
  }

  return {
    id: meta.id,
    nome,
    origem: meta.origem,
    origemArquivo: meta.origemArquivo,
    tipo,
    paleta,
    editor,
    importado: true
  }
}
