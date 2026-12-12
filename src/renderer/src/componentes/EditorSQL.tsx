import { forwardRef, useEffect, useImperativeHandle, useRef, type JSX } from 'react'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { indentUnit, syntaxTree } from '@codemirror/language'
import {
  Decoration,
  EditorView,
  GutterMarker,
  ViewPlugin,
  gutter,
  keymap,
  type DecorationSet,
  type PluginValue,
  type ViewUpdate
} from '@codemirror/view'
import {
  Annotation,
  Compartment,
  EditorState,
  Prec,
  RangeSet,
  StateEffect,
  StateField,
  type Extension,
  type Range,
  type Text
} from '@codemirror/state'
import { MySQL, sql } from '@codemirror/lang-sql'
import { openSearchPanel } from '@codemirror/search'
import type { ChaveI18n } from '@shared/i18n'
import type { EsquemaCompletacao } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import { declaracaoComIntervalo, intervaloDaDeclaracao } from '@shared/sql'
import { formatarSql, maiusculaPalavraSql } from '@shared/formatador-sql'
import type { ContextoEditor } from '../tipos-ui'
import { extensaoTemaEditor } from '../editor-tema'
import { useI18n } from '../i18n'

export interface EditorSQLHandle {
  /** Seleciona e centraliza um intervalo no documento. */
  selecionar: (inicio: number, fim: number) => void
  /** Insere texto na seleção/cursor, preservando o histórico. */
  inserir: (texto: string) => void
  /** Devolve o foco ao editor. */
  focar: () => void
}

interface Props {
  valor: string
  tema: Tema
  banco?: string
  esquema?: EsquemaCompletacao | null
  aoMudar: (texto: string) => void
  /** Recebe a seleção atual ou, se não houver seleção, o documento inteiro. */
  aoExecutar: (sql: string, intervalo: { inicio: number; fim: number }, edicao?: boolean) => void
  /**
   * Recebe o que está sob o cursor: a seleção (se houver) ou a instrução que
   * contém o cursor. Usado para rotular o botão e decidir o que executar.
   */
  aoMudarContexto?: (contexto: ContextoEditor) => void
  /** Ctrl/Cmd + roda do mouse: +1 aumenta, -1 diminui o tamanho da fonte. */
  aoAjustarZoom?: (delta: number) => void
  /** Ctrl/Cmd+S: salva a aba ativa (arquivo ou favorito). */
  aoSalvar?: () => void
  /** Ctrl/Cmd+clique em `rotina(`: abre a rotina para edição. */
  aoEditarRotina?: (nome: string, banco?: string) => void
  /** Linhas (1-based, no documento do editor) com breakpoint. */
  linhasBreakpoint?: number[]
  /** Alterna o breakpoint da linha clicada no gutter. */
  aoAlternarBreakpoint?: (linha: number) => void
  /** Mostra o gutter de breakpoints (aba com procedure). */
  mostrarBreakpoints?: boolean
  /** Linha atual do debug (1-based no documento) para destacar. */
  linhaDebug?: number | null
}

/** Traduz os rótulos do painel de busca/substituição do CodeMirror. */
function frasesEditor(t: (chave: ChaveI18n) => string): Extension {
  return EditorState.phrases.of({
    Find: t('editor.search.find'),
    Replace: t('editor.search.replace'),
    next: t('editor.search.next'),
    previous: t('editor.search.previous'),
    all: t('editor.search.all'),
    'match case': t('editor.search.matchCase'),
    regexp: t('editor.search.regexp'),
    'by word': t('editor.search.byWord'),
    replace: t('editor.search.replaceOne'),
    'replace all': t('editor.search.replaceAll'),
    close: t('editor.search.close'),
    'current match': t('editor.search.currentMatch'),
    'on line': t('editor.search.onLine'),
    'Go to line': t('editor.search.gotoLine'),
    go: t('editor.search.go'),
    'replaced $ matches': t('editor.search.replacedMatches'),
    'replaced match on line $': t('editor.search.replacedLine')
  })
}

function linguagem(banco?: string, esquema?: EsquemaCompletacao | null): Extension {
  const base = { dialect: MySQL, upperCaseKeywords: true }

  if (!banco || !esquema || Object.keys(esquema).length === 0) {
    return sql(base)
  }

  return sql({
    ...base,
    // Permite completar `banco.tabela.coluna` e também nomes soltos.
    schema: { [banco]: esquema },
    defaultSchema: banco
  })
}

class MarcadorBreakpoint extends GutterMarker {
  toDOM(): HTMLElement {
    const elemento = document.createElement('span')
    elemento.className = 'cm-breakpoint-dot'
    return elemento
  }
}

const marcadorBreakpoint = new MarcadorBreakpoint()

class MarcadorEspaco extends GutterMarker {
  toDOM(): HTMLElement {
    const elemento = document.createElement('span')
    elemento.className = 'cm-breakpoint-spacer'
    return elemento
  }
}

const marcadorEspaco = new MarcadorEspaco()

const definirLinhaDebug = StateEffect.define<number | null>()

const campoLinhaDebug = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(valor, transacao) {
    for (const efeito of transacao.effects) {
      if (!efeito.is(definirLinhaDebug)) continue
      const linha = efeito.value
      if (!linha || linha < 1 || linha > transacao.state.doc.lines) {
        return Decoration.none
      }
      return Decoration.set([
        Decoration.line({ class: 'cm-linha-debug' }).range(
          transacao.state.doc.line(linha).from
        )
      ])
    }
    return valor.map(transacao.changes)
  },
  provide: (campo) => EditorView.decorations.from(campo)
})

// Guias de indentação por blocos do SQL, à maneira do Code Structure
// Highlight do CnPack (Delphi): BEGIN…END, IF…END IF, WHILE, REPEAT, LOOP e
// CASE viram pares abertura/fechamento com um fio de 1px na coluna do par
// (a menor coluna entre abertura e fechamento), cantos horizontais de uma
// célula na abertura/fechamento e conector pontilhado até ELSE/ELSEIF/WHEN.
// O par sob o cursor fica destacado. Strings/comentários são ignorados
// pela árvore de sintaxe; a posição é snapada em pixel inteiro a partir do
// avanço real do espaço medido no DOM.
interface BlocoSql {
  abertura: number
  fechamento: number | null
  colunaGuia: number
  colunaAbertura: number
  colunaFechamento: number
  meios: Array<{ linha: number; coluna: number }>
}

function extrairBlocos(view: EditorView): BlocoSql[] {
  const doc = view.state.doc
  if (doc.length > 2_000_000) return []
  const mascaras: Array<[number, number]> = []
  syntaxTree(view.state).iterate({
    enter(no) {
      if (/string|comment/i.test(no.type.name)) {
        mascaras.push([no.from, no.to])
      }
    }
  })

  interface Palavra {
    texto: string
    pos: number
    fim: number
  }
  const texto = doc.toString()
  const palavras: Palavra[] = []
  let indiceMascara = 0
  for (const casamento of texto.matchAll(/[A-Za-z_][A-Za-z0-9_$]*/g)) {
    const pos = casamento.index
    while (
      indiceMascara < mascaras.length &&
      mascaras[indiceMascara][1] <= pos
    ) {
      indiceMascara++
    }
    const mascara = mascaras[indiceMascara]
    if (mascara && pos >= mascara[0] && pos < mascara[1]) continue
    palavras.push({ texto: casamento[0].toUpperCase(), pos, fim: pos + casamento[0].length })
  }

  const proximoNaoEspaco = (pos: number): string => {
    let i = pos
    while (i < texto.length && /\s/.test(texto[i])) i++
    return texto[i] ?? ''
  }
  const linhaDe = (pos: number): number => doc.lineAt(pos).number
  const colunaDe = (palavra: Palavra): number =>
    palavra.pos - doc.lineAt(palavra.pos).from

  interface Aberto extends BlocoSql {
    tipo: string
    rotulo: string | null
  }
  const blocos: BlocoSql[] = []
  const pilha: Aberto[] = []

  const fechar = (tipo: string | null, rotulo: string | null, linha: number, coluna: number) => {
    for (let i = pilha.length - 1; i >= 0; i--) {
      const alvo = pilha[i]
      if (
        (tipo !== null && alvo.tipo === tipo) ||
        (rotulo !== null && alvo.rotulo === rotulo) ||
        (tipo === null && rotulo === null)
      ) {
        alvo.fechamento = linha
        alvo.colunaFechamento = coluna
        alvo.colunaGuia = Math.min(alvo.colunaAbertura, coluna)
        pilha.length = i
        return
      }
    }
  }

  const tipoPorPalavra: Record<string, string> = {
    BEGIN: 'begin',
    IF: 'if',
    WHILE: 'while',
    REPEAT: 'repeat',
    LOOP: 'loop',
    CASE: 'case'
  }

  for (let i = 0; i < palavras.length; i++) {
    const palavra = palavras[i]
    const linha = linhaDe(palavra.pos)
    const coluna = colunaDe(palavra)

    if (palavra.texto === 'END') {
      const proxima = palavras[i + 1]
      const tipoProxima = proxima ? tipoPorPalavra[proxima.texto] : undefined
      if (proxima && tipoProxima) {
        fechar(tipoProxima, null, linha, coluna)
        i++
      } else if (proxima && proximoNaoEspaco(proxima.fim) === ';') {
        // END <rotulo>; — só é rótulo se o próximo sinal for ';'
        // (senão é a instrução seguinte: END; SELECT ...).
        fechar(null, proxima.texto.toLowerCase(), linha, coluna)
        i++
      } else {
        fechar(null, null, linha, coluna)
      }
      continue
    }

    if (palavra.texto === 'ELSEIF' || palavra.texto === 'ELSE' || palavra.texto === 'WHEN') {
      const topo = pilha[pilha.length - 1]
      if (topo && (topo.tipo === 'if' || topo.tipo === 'case')) {
        topo.meios.push({ linha, coluna })
      }
      continue
    }

    const tipo = tipoPorPalavra[palavra.texto]
    if (!tipo) continue
    if (palavra.texto === 'BEGIN' && proximoNaoEspaco(palavra.fim) === ';') {
      continue // BEGIN de transação, não abre bloco
    }
    if (palavra.texto === 'IF' && proximoNaoEspaco(palavra.fim) === '(') {
      continue // função IF(...)
    }
    const anterior = palavras[i - 1]
    const rotulo =
      anterior && texto.slice(anterior.fim, palavra.pos).trim() === ':'
        ? anterior.texto.toLowerCase()
        : null
    const bloco: Aberto = {
      abertura: linha,
      fechamento: null,
      colunaGuia: coluna,
      colunaAbertura: coluna,
      colunaFechamento: coluna,
      meios: [],
      tipo,
      rotulo
    }
    blocos.push(bloco)
    pilha.push(bloco)
  }
  return blocos
}

interface MedicaoCaractere {
  avanco: number
  deslocamento: number
}

/** Avanço real do espaço e deslocamento do padding, medidos no DOM.
 *  O `defaultCharacterWidth` do CodeMirror subestima o avanço nesta fonte
 *  e o gradiente nasce na borda do elemento, não no início do texto. */
function medirCaractere(view: EditorView): MedicaoCaractere {
  type NoTexto = ReturnType<typeof document.createTextNode>
  const doc = view.state.doc
  const reserva: MedicaoCaractere = {
    avanco: view.defaultCharacterWidth || 8,
    deslocamento: 0
  }
  for (const faixa of view.visibleRanges) {
    let pos = faixa.from
    while (pos <= faixa.to) {
      const linha = doc.lineAt(pos)
      let recuo = 0
      while (recuo < linha.text.length && linha.text[recuo] === ' ') recuo++
      if (recuo >= 2 && recuo < linha.text.length) {
        let noInicial: Node
        try {
          noInicial = view.domAtPos(linha.from).node
        } catch {
          // View ainda em construção: domAtPos não é seguro no construtor.
          return reserva
        }
        const elemento = (
          noInicial.nodeType === 1
            ? (noInicial as HTMLElement)
            : (noInicial.parentElement as HTMLElement | null)
        )?.closest('.cm-line') as HTMLElement | null
        if (elemento) {
          const walker = document.createTreeWalker(
            elemento,
            NodeFilter.SHOW_TEXT
          )
          let restante = recuo
          let fimNo: NoTexto | null = null
          let fimOff = 0
          let no = walker.nextNode() as NoTexto | null
          while (no) {
            if (restante <= no.length) {
              fimNo = no
              fimOff = restante
              break
            }
            restante -= no.length
            no = walker.nextNode() as NoTexto | null
          }
          if (fimNo) {
            const range = document.createRange()
            range.setStart(elemento, 0)
            range.setEnd(fimNo, fimOff)
            const rect = range.getBoundingClientRect()
            const rectEl = elemento.getBoundingClientRect()
            if (rect.width > 0) {
              return {
                avanco: rect.width / recuo,
                deslocamento: rect.x - rectEl.x
              }
            }
          }
        }
      }
      pos = linha.to + 1
    }
  }
  return reserva
}

function construirGuias(
  view: EditorView,
  medicao: MedicaoCaractere,
  blocos: BlocoSql[]
): DecorationSet {
  const doc = view.state.doc
  const cursor = doc.lineAt(view.state.selection.main.head).number
  let blocoAtivo: BlocoSql | null = null
  let menorSpan = Number.POSITIVE_INFINITY
  for (const bloco of blocos) {
    const fim = bloco.fechamento ?? doc.lines
    if (bloco.abertura <= cursor && cursor <= fim && fim - bloco.abertura < menorSpan) {
      menorSpan = fim - bloco.abertura
      blocoAtivo = bloco
    }
  }

  const px = (coluna: number): number =>
    Math.round(medicao.deslocamento + coluna * medicao.avanco)

  const ranges: Array<Range<Decoration>> = []
  for (const faixa of view.visibleRanges) {
    let pos = faixa.from
    while (pos <= faixa.to) {
      const linha = doc.lineAt(pos)
      const imagens: string[] = []
      const tamanhos: string[] = []
      const posicoes: string[] = []
      const repeticoes: string[] = []
      const vertical = (coluna: number, cor: string) => {
        const ate = px(coluna)
        imagens.push(
          `linear-gradient(to right, transparent ${ate - 1}px, ${cor} ${ate - 1}px, ${cor} ${ate}px, transparent ${ate}px)`
        )
        tamanhos.push('100% 100%')
        posicoes.push('0 0')
        repeticoes.push('no-repeat')
      }
      const horizontal = (
        coluna: number,
        ateColuna: number,
        cor: string,
        noTopo: boolean,
        pontilhado: boolean
      ) => {
        const inicio = px(coluna)
        const largura = Math.max(1, px(ateColuna) - inicio)
        imagens.push(
          pontilhado
            ? `repeating-linear-gradient(to right, ${cor} 0 1px, transparent 1px 3px)`
            : `linear-gradient(to right, ${cor}, ${cor})`
        )
        tamanhos.push(`${largura}px 1px`)
        posicoes.push(`${inicio}px ${noTopo ? '0' : 'calc(100% - 1px)'}`)
        repeticoes.push('no-repeat')
      }

      for (const bloco of blocos) {
        const cor =
          bloco === blocoAtivo
            ? 'var(--guia-indentacao-ativa)'
            : 'var(--guia-indentacao)'
        const fim = bloco.fechamento ?? doc.lines + 1
        if (linha.number === bloco.abertura && bloco.fechamento !== null) {
          // Canto da abertura: tick no topo + vertical na coluna-guia.
          horizontal(bloco.colunaGuia, bloco.colunaGuia + 1, cor, true, false)
          vertical(bloco.colunaGuia, cor)
        } else if (linha.number === bloco.fechamento) {
          // Canto do fechamento: vertical só se as colunas coincidirem,
          // tick na base a partir da coluna-guia.
          if (bloco.colunaFechamento === bloco.colunaGuia) {
            vertical(bloco.colunaGuia, cor)
          }
          horizontal(bloco.colunaGuia, bloco.colunaFechamento + 1, cor, false, false)
        } else if (bloco.abertura < linha.number && linha.number < fim) {
          vertical(bloco.colunaGuia, cor)
        } else {
          continue
        }
        for (const meio of bloco.meios) {
          if (meio.linha === linha.number && meio.coluna > bloco.colunaGuia) {
            horizontal(bloco.colunaGuia, meio.coluna, cor, false, true)
          }
        }
      }

      if (imagens.length > 0) {
        ranges.push(
          Decoration.line({
            attributes: {
              style:
                `background-image: ${imagens.join(', ')}; ` +
                `background-size: ${tamanhos.join(', ')}; ` +
                `background-position: ${posicoes.join(', ')}; ` +
                `background-repeat: ${repeticoes.join(', ')}`
            }
          }).range(linha.from)
        )
      }
      pos = linha.to + 1
    }
  }
  return Decoration.set(ranges)
}

class GuiasIndentacao implements PluginValue {
  decorations: DecorationSet
  blocos: BlocoSql[]

  constructor(view: EditorView) {
    this.blocos = extrairBlocos(view)
    // Sem medir no construtor: domAtPos ainda não é seguro durante o
    // new EditorView (o plugin é criado na construção). O primeiro
    // update já roda com a view pronta e mede de verdade.
    this.decorations = construirGuias(view, {
      avanco: view.defaultCharacterWidth || 8,
      deslocamento: 0
    }, this.blocos)
  }

  update(atualizacao: ViewUpdate): void {
    if (atualizacao.docChanged) {
      this.blocos = extrairBlocos(atualizacao.view)
    }
    if (
      atualizacao.docChanged ||
      atualizacao.selectionSet ||
      atualizacao.viewportChanged
    ) {
      this.decorations = construirGuias(
        atualizacao.view,
        medirCaractere(atualizacao.view),
        this.blocos
      )
    }
  }
}

const pluginGuiasIndentacao = [
  ViewPlugin.fromClass(GuiasIndentacao, {
    decorations: (valor) => valor.decorations
  }),
  EditorView.baseTheme({
    '.cm-content': {
      '--guia-indentacao':
        'color-mix(in srgb, currentColor 11%, transparent)',
      '--guia-indentacao-ativa':
        'color-mix(in srgb, currentColor 30%, transparent)'
    }
  })
]

const definirBreakpoints = StateEffect.define<number[]>()

const campoBreakpoints = StateField.define<number[]>({
  create: () => [],
  update(valor, transacao) {
    for (const efeito of transacao.effects) {
      if (efeito.is(definirBreakpoints)) return efeito.value
    }
    return valor
  }
})

function rangesBreakpoint(
  linhas: number[],
  doc: Text
): RangeSet<GutterMarker> {
  const ordenadas = [...linhas].sort((a, b) => a - b)
  const ranges = []
  for (const linha of ordenadas) {
    if (linha < 1 || linha > doc.lines) continue
    ranges.push(marcadorBreakpoint.range(doc.line(linha).from))
  }
  return RangeSet.of(ranges)
}

function faixaBreakpoints(alternarRef: {
  current?: (linha: number) => void
}): Extension {
  return gutter({
    class: 'cm-breakpoint-gutter',
    markers: (view) =>
      rangesBreakpoint(view.state.field(campoBreakpoints), view.state.doc),
    initialSpacer: () => marcadorEspaco,
    domEventHandlers: {
      mousedown(view, line) {
        alternarRef.current?.(view.state.doc.lineAt(line.from).number)
        return true
      }
    }
  })
}

const maiusculas = Annotation.define<boolean>()

/** Evita mexer em palavras dentro de strings, comentários e identificadores. */
function emTextoOuComentario(estado: EditorState, posicao: number): boolean {
  let no: import('@lezer/common').SyntaxNode | null = syntaxTree(estado).resolveInner(
    posicao,
    1
  )
  while (no) {
    if (/String|Comment|QuotedIdentifier/.test(no.name)) return true
    no = no.parent
  }
  return false
}

/** Palavra imediatamente antes de `fim`, se for uma palavra-chave SQL. */
function palavraAntes(
  estado: EditorState,
  fim: number
): { inicio: number; maiuscula: string } | null {
  let inicio = fim
  while (inicio > 0 && /[A-Za-z0-9_$]/.test(estado.sliceDoc(inicio - 1, inicio))) inicio--
  if (inicio === fim) return null

  const palavra = estado.sliceDoc(inicio, fim)
  const maiuscula = maiusculaPalavraSql(palavra)
  if (!maiuscula || maiuscula === palavra) return null
  if (emTextoOuComentario(estado, inicio)) return null

  return { inicio, maiuscula }
}

/** Palavra chamada como função/procedure na posição do clique (`nome(`). */
function palavraChamada(
  estado: EditorState,
  posicao: number
): { nome: string; inicio: number; fim: number; banco?: string } | null {
  const limite = estado.doc.length
  const ponto = Math.max(0, Math.min(posicao, limite))
  let inicio = ponto
  let fim = ponto

  while (inicio > 0 && /[A-Za-z0-9_$]/.test(estado.sliceDoc(inicio - 1, inicio))) inicio--
  while (fim < limite && /[A-Za-z0-9_$]/.test(estado.sliceDoc(fim, fim + 1))) fim++

  if (inicio === fim) return null

  const nome = estado.sliceDoc(inicio, fim)
  if (!/^[A-Za-z_$]/.test(nome)) return null
  if (!/^\s*\(/.test(estado.sliceDoc(fim, Math.min(limite, fim + 8)))) return null
  if (emTextoOuComentario(estado, inicio)) return null

  let banco: string | undefined
  if (inicio > 0 && estado.sliceDoc(inicio - 1, inicio) === '.') {
    const fimBanco = inicio - 1
    let inicioBanco = fimBanco
    while (
      inicioBanco > 0 &&
      /[A-Za-z0-9_$]/.test(estado.sliceDoc(inicioBanco - 1, inicioBanco))
    ) {
      inicioBanco--
    }
    banco = estado.sliceDoc(inicioBanco, fimBanco) || undefined
  }

  return { nome, inicio, fim, banco }
}

/** Ao digitar um delimitador, coloca a palavra-chave anterior em maiúsculas. */
function maiusculizarDelimitador(
  view: EditorView,
  from: number,
  to: number,
  texto: string
): boolean {
  if (from !== to || texto.length !== 1) return false
  if (!/[\s(),;.*+=<>!|&/%\-]/.test(texto)) return false

  const alvo = palavraAntes(view.state, from)
  if (!alvo) return false

  view.dispatch({
    changes: {
      from: alvo.inicio,
      to: from,
      insert: alvo.maiuscula + texto
    },
    selection: { anchor: alvo.inicio + alvo.maiuscula.length + texto.length },
    annotations: maiusculas.of(true),
    userEvent: 'input.type'
  })
  return true
}

const EditorSQL = forwardRef<EditorSQLHandle, Props>(function EditorSQL(
  {
    valor,
    tema,
    banco,
    esquema,
    aoMudar,
    aoExecutar,
    aoMudarContexto,
    aoAjustarZoom,
    aoSalvar,
    aoEditarRotina,
    linhasBreakpoint,
    aoAlternarBreakpoint,
    mostrarBreakpoints,
    linhaDebug
  },
  ref
): JSX.Element {
  const { t } = useI18n()
  const recipiente = useRef<HTMLDivElement>(null)
  const visao = useRef<EditorView | null>(null)
  const executarRef = useRef(aoExecutar)
  const mudarRef = useRef(aoMudar)
  const salvarRef = useRef(aoSalvar)
  const rotinaRef = useRef(aoEditarRotina)
  const contextoRef = useRef(aoMudarContexto)
  const ultimoContexto = useRef<ContextoEditor>({ selecao: '', declaracao: '', inicio: 0, fim: 0 })
  /** Último texto vindo do próprio documento (sincronia rápida de `valor`). */
  const ultimoValorRef = useRef<string>('')
  /** Últimos breakpoints despachados ao gutter (evita transação repetida). */
  const breakpointsDespachadosRef = useRef<{ linhas: number[]; mostrar: boolean } | null>(null)
  const compartimentoLinguagem = useRef(new Compartment())
  const compartimentoTema = useRef(new Compartment())
  const compartimentoFrases = useRef(new Compartment())
  const compartimentoBreakpoints = useRef(new Compartment())
  const alternarBreakpointRef = useRef(aoAlternarBreakpoint)

  executarRef.current = aoExecutar
  mudarRef.current = aoMudar
  salvarRef.current = aoSalvar
  rotinaRef.current = aoEditarRotina
  contextoRef.current = aoMudarContexto
  alternarBreakpointRef.current = aoAlternarBreakpoint

  useEffect(() => {
    const elemento = recipiente.current
    if (!elemento || !aoAjustarZoom) return

    function aoRolar(evento: WheelEvent): void {
      if (!evento.ctrlKey && !evento.metaKey) return
      evento.preventDefault()
      aoAjustarZoom?.(evento.deltaY < 0 ? 1 : -1)
    }

    elemento.addEventListener('wheel', aoRolar, { passive: false })
    return () => elemento.removeEventListener('wheel', aoRolar)
  }, [aoAjustarZoom])

  useEffect(() => {
    if (!recipiente.current) return

    function alvoExecucao(vm: EditorView): { texto: string; inicio: number; fim: number } {
      const { from, to } = vm.state.selection.main
      if (from !== to) {
        return { texto: vm.state.sliceDoc(from, to), inicio: from, fim: to }
      }

      // Sem seleção: a instrução onde o cursor está (pode ter várias linhas).
      const intervalo = intervaloDaDeclaracao(vm.state.doc.toString(), from)
      if (intervalo) {
        return {
          texto: vm.state.sliceDoc(intervalo.inicio, intervalo.fim),
          inicio: intervalo.inicio,
          fim: intervalo.fim
        }
      }

      return { texto: vm.state.doc.toString(), inicio: 0, fim: vm.state.doc.length }
    }

    function executarDoEditor(vm: EditorView, edicao = false): void {
      const alvo = alvoExecucao(vm)
      executarRef.current(alvo.texto, { inicio: alvo.inicio, fim: alvo.fim }, edicao)
    }

    function formatarNoEditor(vm: EditorView): void {
      const doc = vm.state.doc.toString()
      const { from, to } = vm.state.selection.main

      let inicio = from
      let fim = to

      if (from === to) {
        const intervalo = intervaloDaDeclaracao(doc, from)
        if (!intervalo) return
        inicio = intervalo.inicio
        fim = intervalo.fim
      }

      const trecho = vm.state.sliceDoc(inicio, fim)
      if (!trecho.trim()) return

      const formatado = formatarSql(trecho)
      if (!formatado) return

      // Mantém a linha em branco antes da instrução e garante que a próxima
      // instrução (se houver) comece em uma linha nova.
      const brancos = (trecho.match(/^\s*/)?.[0].match(/\n/g) ?? []).length
      const restante = doc.slice(fim)
      const precisaQuebra = restante.length > 0 && !/^\s*\n/.test(restante)

      // Ao quebrar, consome os espaços/tabs logo após a instrução para a
      // próxima não começar com recuo perdido.
      let fimInsercao = fim
      if (precisaQuebra) {
        while (fimInsercao < doc.length && /[ \t]/.test(doc[fimInsercao])) fimInsercao++
      }

      const inserir = (brancos >= 2 ? '\n' : '') + formatado + (precisaQuebra ? '\n' : '')

      vm.dispatch({
        changes: { from: inicio, to: fimInsercao, insert: inserir },
        selection: { anchor: inicio + inserir.length }
      })
    }

    // Contexto (instrução sob o cursor) é usado para o rótulo do botão e o
    // F9 global; varrer o documento a cada tecla custa O(n) por tecla — em
    // script de MBs, domina a digitação. A varredura de cursor agora é
    // trailing (100 ms após parar) com flush no blur; seleção é imediata
    // (sem varredura) e o F9 dentro do editor lê o documento na hora.
    let timerContexto: ReturnType<typeof setTimeout> | null = null

    function emitirContexto(estadoAtual: EditorState, from: number, to: number): void {
      const selecao = from === to ? '' : estadoAtual.sliceDoc(from, to)
      const { intervalo, declaracao } =
        from === to
          ? declaracaoComIntervalo(estadoAtual.doc.toString(), from)
          : { intervalo: null, declaracao: '' }
      const inicio = from === to ? (intervalo?.inicio ?? 0) : from
      const fim = from === to ? (intervalo?.fim ?? estadoAtual.doc.length) : to

      if (
        selecao !== ultimoContexto.current.selecao ||
        declaracao !== ultimoContexto.current.declaracao ||
        inicio !== ultimoContexto.current.inicio ||
        fim !== ultimoContexto.current.fim
      ) {
        ultimoContexto.current = { selecao, declaracao, inicio, fim }
        contextoRef.current?.({ selecao, declaracao, inicio, fim })
      }
    }

    function recalcularContexto(): void {
      const vm = visao.current
      if (!vm) return
      const { from, to } = vm.state.selection.main
      emitirContexto(vm.state, from, to)
    }

    function agendarContexto(): void {
      if (timerContexto) clearTimeout(timerContexto)
      timerContexto = setTimeout(() => {
        timerContexto = null
        recalcularContexto()
      }, 100)
    }

    function limparContextoPendente(): void {
      if (timerContexto) {
        clearTimeout(timerContexto)
        timerContexto = null
      }
    }

    // Hover (Ctrl+clique em rotina): no máximo uma leitura de layout por
    // frame, e o cursor só é escrito quando o estado muda — antes eram um
    // `posAtCoords` + caminhada na árvore sintática por evento de mouse.
    let hoverQuadro = 0
    let hoverX = 0
    let hoverY = 0
    let hoverComModificador = false
    let cursorHoverAtual = ''

    const estado = EditorState.create({
      doc: valor,
      extensions: [
        basicSetup,
        compartimentoFrases.current.of(frasesEditor(t)),
        EditorState.tabSize.of(4),
        indentUnit.of('    '),
        compartimentoTema.current.of(extensaoTemaEditor(tema)),
        compartimentoLinguagem.current.of(linguagem(banco, esquema)),
        compartimentoBreakpoints.current.of(
          mostrarBreakpoints
            ? [campoBreakpoints, faixaBreakpoints(alternarBreakpointRef)]
            : []
        ),
        campoLinhaDebug,
        pluginGuiasIndentacao,
        EditorView.inputHandler.of((view, from, to, texto) =>
          maiusculizarDelimitador(view, from, to, texto)
        ),
        EditorView.updateListener.of((atualizacao) => {
          if (!atualizacao.docChanged) return

          const head = atualizacao.state.selection.main.head
          if (atualizacao.state.selection.main.from !== head) return

          const antes = atualizacao.state.sliceDoc(Math.max(0, head - 32), head)
          const quebra = /(?:\n|\t)[ \t]*$/.exec(antes)
          if (!quebra) return

          const fim = head - quebra[0].length
          const alvo = palavraAntes(atualizacao.state, fim)
          if (!alvo) return

          atualizacao.view.dispatch({
            changes: {
              from: alvo.inicio,
              to: fim,
              insert: alvo.maiuscula
            },
            annotations: maiusculas.of(true),
            userEvent: 'input.type'
          })
        }),
        /*
         * O closeBrackets do basicSetup intercepta `(` antes do nosso
         * inputHandler; depois que ele insere `()`, colocamos a função anterior
         * em maiúsculas (`count(` → `COUNT()`).
         */
        EditorView.updateListener.of((atualizacao) => {
          if (!atualizacao.docChanged) return
          if (atualizacao.transactions.some((tr) => tr.annotation(maiusculas))) return

          let inseriuParentese = false
          for (const transacao of atualizacao.transactions) {
            transacao.changes.iterChanges((_a, _b, _c, _d, inserido) => {
              if (inserido.toString().includes('(')) inseriuParentese = true
            })
          }
          if (!inseriuParentese) return

          const head = atualizacao.state.selection.main.head
          const inicio = Math.max(0, head - 80)
          const antes = atualizacao.state.sliceDoc(inicio, head)
          const encontrado = /([A-Za-z0-9_$]+)\($/.exec(antes)
          if (!encontrado) return

          const palavra = encontrado[1]
          const maiuscula = maiusculaPalavraSql(palavra)
          if (!maiuscula || maiuscula === palavra) return

          const de = head - 1 - palavra.length
          if (emTextoOuComentario(atualizacao.state, de)) return

          atualizacao.view.dispatch({
            changes: { from: de, to: de + palavra.length, insert: maiuscula },
            annotations: maiusculas.of(true)
          })
        }),
        Prec.highest(
          keymap.of([
            indentWithTab,
            {
              key: 'Mod-Enter',
              run: (vm) => {
                executarDoEditor(vm)
                return true
              }
            },
            {
              key: 'Mod-s',
              run: () => {
                salvarRef.current?.()
                return true
              }
            },
            {
              // Abre a busca já no campo de substituição.
              key: 'Mod-h',
              run: (vm) => {
                openSearchPanel(vm)
                const campo = vm.dom.querySelector<HTMLInputElement>(
                  'input[name="replace"]'
                )
                campo?.focus()
                campo?.select()
                return true
              }
            }
          ])
        ),
        /*
         * F9 é tratado no DOM (e não no keymap) para poder interromper a
         * propagação: sem isso, o atalho global do app também dispararia e a
         * consulta rodaria duas vezes.
         */
        EditorView.domEventHandlers({
          // Ao sair do editor (ex.: clicar em Executar), o contexto pendente
          // é calculado na hora para a ação seguinte não usar texto velho.
          focusout: (_evento, vm) => {
            if (timerContexto) {
              limparContextoPendente()
              const { from, to } = vm.state.selection.main
              emitirContexto(vm.state, from, to)
            }
            return false
          },
          mousemove: (evento, vm) => {
            hoverX = evento.clientX
            hoverY = evento.clientY
            hoverComModificador = evento.ctrlKey || evento.metaKey
            if (!hoverQuadro) {
              hoverQuadro = window.requestAnimationFrame(() => {
                hoverQuadro = 0
                let cursor = ''
                if (rotinaRef.current && hoverComModificador) {
                  const posicao = vm.posAtCoords({ x: hoverX, y: hoverY })
                  const alvo = posicao === null ? null : palavraChamada(vm.state, posicao)
                  cursor = alvo ? 'pointer' : ''
                }
                if (cursor !== cursorHoverAtual) {
                  cursorHoverAtual = cursor
                  vm.contentDOM.style.cursor = cursor
                }
              })
            }
            return false
          },
          mouseleave: (_evento, vm) => {
            if (hoverQuadro) {
              window.cancelAnimationFrame(hoverQuadro)
              hoverQuadro = 0
            }
            cursorHoverAtual = ''
            vm.contentDOM.style.cursor = ''
            return false
          },
          keyup: (evento, vm) => {
            if (evento.key === 'Control' || evento.key === 'Meta') {
              cursorHoverAtual = ''
              vm.contentDOM.style.cursor = ''
            }
            return false
          },
          mousedown: (evento, vm) => {
            if (
              !rotinaRef.current ||
              evento.button !== 0 ||
              (!evento.ctrlKey && !evento.metaKey)
            ) {
              return false
            }

            const posicao = vm.posAtCoords({ x: evento.clientX, y: evento.clientY })
            if (posicao === null) return false

            const alvo = palavraChamada(vm.state, posicao)
            if (!alvo) return false

            evento.preventDefault()
            evento.stopPropagation()
            rotinaRef.current(alvo.nome, alvo.banco)
            return true
          },
          keydown: (evento, vm) => {
            if (evento.key === 'F12') {
              evento.preventDefault()
              evento.stopPropagation()
              formatarNoEditor(vm)
              return true
            }

            if (evento.key !== 'F9' && evento.key !== 'F8') return false
            evento.preventDefault()
            evento.stopPropagation()

            // F8 executa igual ao F9, mas já entra no modo de edição da grade.
            const edicao = evento.key === 'F8'

            // Ctrl+Shift+F9 / Shift+F9 (ou Shift+F8) executa o script inteiro.
            if (evento.shiftKey) {
              const doc = vm.state.doc.toString()
              executarRef.current(doc, { inicio: 0, fim: doc.length }, edicao)
            } else {
              executarDoEditor(vm, edicao)
            }

            return true
          }
        }),
        EditorView.updateListener.of((atualizacao) => {
          if (!atualizacao.docChanged && !atualizacao.selectionSet) return

          // Uma cópia do documento por tecla (reutilizada pela sincronização
          // de `valor`); a varredura para o contexto é adiada — ver acima.
          const doc = atualizacao.state.doc.toString()
          if (atualizacao.docChanged) {
            ultimoValorRef.current = doc
            mudarRef.current(doc)
          }

          const { from, to } = atualizacao.state.selection.main
          if (from !== to) {
            limparContextoPendente()
            const selecao = atualizacao.state.sliceDoc(from, to)
            if (
              selecao !== ultimoContexto.current.selecao ||
              ultimoContexto.current.inicio !== from ||
              ultimoContexto.current.fim !== to
            ) {
              ultimoContexto.current = { selecao, declaracao: '', inicio: from, fim: to }
              contextoRef.current?.({ selecao, declaracao: '', inicio: from, fim: to })
            }
          } else {
            agendarContexto()
          }
        })
      ]
    })

    visao.current = new EditorView({ state: estado, parent: recipiente.current })
    visao.current.focus()

    return () => {
      limparContextoPendente()
      if (hoverQuadro) window.cancelAnimationFrame(hoverQuadro)
      visao.current?.destroy()
      visao.current = null
    }
    // `valor` é intencionalmente omitido: a troca de aba remonta o editor via key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Breakpoints do gutter (inclui os definidos no painel de debug).
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    const linhas = linhasBreakpoint ?? []
    const mostrar = mostrarBreakpoints ?? false
    const anterior = breakpointsDespachadosRef.current
    const iguais =
      anterior !== null &&
      anterior.mostrar === mostrar &&
      anterior.linhas.length === linhas.length &&
      anterior.linhas.every((linha, indice) => linha === linhas[indice])
    if (iguais) return
    breakpointsDespachadosRef.current = { linhas, mostrar }

    vm.dispatch({
      effects: compartimentoBreakpoints.current.reconfigure(
        mostrarBreakpoints
          ? [campoBreakpoints, faixaBreakpoints(alternarBreakpointRef)]
          : []
      )
    })
    vm.dispatch({ effects: definirBreakpoints.of(linhas) })
  }, [linhasBreakpoint, mostrarBreakpoints])

  // Linha pausada no debugger (janela separada) destacada no editor.
  useEffect(() => {
    const vm = visao.current
    if (!vm) return
    vm.dispatch({ effects: definirLinhaDebug.of(linhaDebug ?? null) })
  }, [linhaDebug])

  // Carregar um favorito na aba atual troca o `valor` sem remontar o editor
  // (o `key` do PainelConexao é o id da aba). Sincroniza o documento.
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    // Caminho quente (digitação): `valor` é a string que o próprio documento
    // emitiu, então a igualdade por referência dispensa copiar o documento.
    if (valor === ultimoValorRef.current) return

    const atual = vm.state.doc.toString()
    if (atual === valor) return
    ultimoValorRef.current = valor

    vm.dispatch({
      changes: { from: 0, to: atual.length, insert: valor },
      selection: { anchor: 0 }
    })
  }, [valor])

  // Traduções do painel de busca acompanham o idioma da interface.
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    vm.dispatch({
      effects: compartimentoFrases.current.reconfigure(frasesEditor(t))
    })
  }, [t])

  // Troca de tema sem recriar o documento (mantém texto, cursor e histórico).
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    vm.dispatch({
      effects: compartimentoTema.current.reconfigure(extensaoTemaEditor(tema))
    })
  }, [tema])

  // O esquema chega depois do editor montado (consulta ao information_schema),
  // então a extensão de linguagem é trocada sem recriar o documento.
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    vm.dispatch({
      effects: compartimentoLinguagem.current.reconfigure(linguagem(banco, esquema))
    })
  }, [banco, esquema])

  useImperativeHandle(
    ref,
    () => ({
      selecionar(inicio: number, fim: number): void {
        const vm = visao.current
        if (!vm) return

        const limite = vm.state.doc.length
        const de = Math.max(0, Math.min(inicio, limite))
        const ate = Math.max(de, Math.min(fim, limite))

        vm.dispatch({
          selection: { anchor: de, head: ate },
          effects: EditorView.scrollIntoView(de, { y: 'center' })
        })
        vm.focus()
      },
      inserir(texto: string): void {
        const vm = visao.current
        if (!vm) return

        const { from, to } = vm.state.selection.main
        vm.dispatch({
          changes: { from, to, insert: texto },
          selection: { anchor: from + texto.length },
          effects: EditorView.scrollIntoView(from, { y: 'center' })
        })
        vm.focus()
      },
      focar(): void {
        visao.current?.focus()
      }
    }),
    []
  )

  return <div ref={recipiente} className="h-full overflow-hidden" />
})

export default EditorSQL

