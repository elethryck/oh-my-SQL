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

// Guias de indentação (estilo VS Code): linha vertical fina (1px) na coluna
// de cada nível, atravessando inclusive linhas em branco dentro do bloco; a
// do nível do cursor fica mais forte. A largura do nível é detectada do
// documento pelo delta mais comum entre linhas consecutivas (2 no SQL
// colado, 4 no formatado pelo F12), e cada coluna é snapada em pixel
// inteiro a partir da largura real do espaço medida no DOM — posição fracionária em
// `ch` fazia o fio borrar em 2px em algumas colunas. Só as linhas visíveis
// são decoradas, então o custo não cresce com o documento.
function detectarUnidadeIndentacao(doc: Text): number {
  const deltas = new Map<number, number>()
  const limite = Math.min(doc.lines, 3000)
  let anterior: number | null = null
  for (let numero = 1; numero <= limite; numero++) {
    const texto = doc.line(numero).text
    if (texto.trim() === '') continue
    let espacos = 0
    while (espacos < texto.length && texto[espacos] === ' ') espacos++
    if (anterior !== null && espacos > anterior) {
      const delta = espacos - anterior
      if (delta >= 2 && delta <= 8) {
        deltas.set(delta, (deltas.get(delta) ?? 0) + 1)
      }
    }
    anterior = espacos
  }
  let unidade = 4
  let melhorContagem = 0
  for (const [delta, contagem] of deltas) {
    if (contagem > melhorContagem) {
      melhorContagem = contagem
      unidade = delta
    }
  }
  return unidade
}

/** Largura do recuo em colunas (espaço = 1; tab até o próximo múltiplo de 4). */
function larguraIndentacao(texto: string): number {
  let largura = 0
  for (const caractere of texto) {
    if (caractere === ' ') largura++
    else if (caractere === '\t') largura += 4 - (largura % 4)
    else break
  }
  return largura
}

interface MedicaoCaractere {
  avanco: number
  deslocamento: number
}

/** Avanço real do espaço e deslocamento do padding, medidos no DOM.
 *  O `defaultCharacterWidth` do CodeMirror subestima o avanço nesta fonte
 *  (7,0px contra 7,83px reais) e o gradiente nasce na borda do elemento,
 *  não no início do texto — os dois erros jogavam as guias ~1 caractere
 *  para a esquerda (posições 3, 7, 11 em vez de 4, 8, 12). */
function medirCaractere(view: EditorView): MedicaoCaractere {
  type NoTexto = ReturnType<typeof document.createTextNode>
  const doc = view.state.doc
  for (const faixa of view.visibleRanges) {
    let pos = faixa.from
    while (pos <= faixa.to) {
      const linha = doc.lineAt(pos)
      let recuo = 0
      while (recuo < linha.text.length && linha.text[recuo] === ' ') recuo++
      if (recuo >= 2 && recuo < linha.text.length) {
        const noInicial = view.domAtPos(linha.from).node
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
  return { avanco: view.defaultCharacterWidth || 8, deslocamento: 0 }
}

interface BlocoSql {
  abertura: number
  fechamento: number | null
  coluna: number
}

/** Blocos do SQL (BEGIN, IF, WHILE, REPEAT, LOOP, CASE) com sua coluna-guia,
 *  calculada do recuo da linha de abertura + uma unidade. Strings e
 *  comentários são mascarados pela árvore de sintaxe. */
function extrairBlocos(view: EditorView, unidade: number): BlocoSql[] {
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

  interface Aberto extends BlocoSql {
    tipo: string
    rotulo: string | null
  }
  const blocos: BlocoSql[] = []
  const pilha: Aberto[] = []

  const fechar = (tipo: string | null, rotulo: string | null, linha: number) => {
    for (let i = pilha.length - 1; i >= 0; i--) {
      const alvo = pilha[i]
      if (
        (tipo !== null && alvo.tipo === tipo) ||
        (rotulo !== null && alvo.rotulo === rotulo) ||
        (tipo === null && rotulo === null)
      ) {
        for (let j = pilha.length - 1; j >= i; j--) pilha.pop()!.fechamento = linha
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
    const linha = doc.lineAt(palavra.pos).number
    const tipo = tipoPorPalavra[palavra.texto]

    if (palavra.texto === 'END') {
      const proxima = palavras[i + 1]
      const tipoProxima = proxima ? tipoPorPalavra[proxima.texto] : undefined
      if (proxima && tipoProxima) {
        fechar(tipoProxima, null, linha)
        i++
      } else if (proxima && proximoNaoEspaco(proxima.fim) === ';') {
        // END <rotulo>; — só é rótulo se o próximo sinal for o ponto-e-vírgula
        // (senão é a instrução seguinte: END; SELECT ...).
        fechar(null, proxima.texto.toLowerCase(), linha)
        i++
      } else {
        fechar(null, null, linha)
      }
      continue
    }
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
      coluna: larguraIndentacao(doc.line(linha).text) + unidade,
      tipo,
      rotulo
    }
    blocos.push(bloco)
    pilha.push(bloco)
  }
  return blocos
}

function construirGuias(
  view: EditorView,
  unidade: number,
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

  const ranges: Array<Range<Decoration>> = []
  for (const faixa of view.visibleRanges) {
    let pos = faixa.from
    while (pos <= faixa.to) {
      const linha = doc.lineAt(pos)
      const fundos: string[] = []
      for (const bloco of blocos) {
        if (
          bloco.abertura < linha.number &&
          (bloco.fechamento === null || linha.number < bloco.fechamento)
        ) {
          const cor =
            bloco === blocoAtivo
              ? 'var(--guia-indentacao-ativa)'
              : 'var(--guia-indentacao)'
          const ate =
            Math.round(medicao.deslocamento + bloco.coluna * medicao.avanco)
          fundos.push(
            `linear-gradient(to right, transparent ${ate - 1}px, ${cor} ${ate - 1}px, ${cor} ${ate}px, transparent ${ate}px)`
          )
        }
      }
      if (fundos.length > 0) {
        ranges.push(
          Decoration.line({
            attributes: {
              style: `background-image: ${fundos.join(', ')}`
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
  unidade: number
  blocos: BlocoSql[]

  constructor(view: EditorView) {
    this.unidade = detectarUnidadeIndentacao(view.state.doc)
    this.blocos = extrairBlocos(view, this.unidade)
    this.decorations = construirGuias(
      view,
      this.unidade,
      medirCaractere(view),
      this.blocos
    )
  }

  update(atualizacao: ViewUpdate): void {
    if (atualizacao.docChanged) {
      this.unidade = detectarUnidadeIndentacao(atualizacao.state.doc)
      this.blocos = extrairBlocos(atualizacao.view, this.unidade)
    }
    if (
      atualizacao.docChanged ||
      atualizacao.selectionSet ||
      atualizacao.viewportChanged
    ) {
      this.decorations = construirGuias(
        atualizacao.view,
        this.unidade,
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

