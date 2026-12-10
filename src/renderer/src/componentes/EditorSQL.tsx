import { forwardRef, useEffect, useImperativeHandle, useRef, type JSX } from 'react'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { indentUnit, syntaxTree } from '@codemirror/language'
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutter,
  keymap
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
  type Text
} from '@codemirror/state'
import { MySQL, sql } from '@codemirror/lang-sql'
import { openSearchPanel } from '@codemirror/search'
import type { ChaveI18n } from '@shared/i18n'
import type { EsquemaCompletacao } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import { declaracaoNaPosicao, intervaloDaDeclaracao } from '@shared/sql'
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
  /** Linha atual do debug (1-based no documento do editor). */
  linhaDebug?: number | null
  /** Bloqueia edição, execução, formatação e salvamento (aba em debug). */
  somenteLeitura?: boolean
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

const definirLinhaDebug = StateEffect.define<number | null>()

const campoLinhaDebug = StateField.define<number | null>({
  create: () => null,
  update(valor, transacao) {
    for (const efeito of transacao.effects) {
      if (efeito.is(definirLinhaDebug)) return efeito.value
    }
    return valor
  }
})

const decoracaoLinhaDebug = Decoration.line({ class: 'cm-linha-debug' })

const faixaLinhaDebug = EditorView.decorations.compute(
  [campoLinhaDebug],
  (estado) => {
    const linha = estado.field(campoLinhaDebug)
    if (!linha || linha < 1 || linha > estado.doc.lines) return Decoration.none
    return Decoration.set([
      decoracaoLinhaDebug.range(estado.doc.line(linha).from)
    ])
  }
)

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
    linhaDebug,
    somenteLeitura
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
  const compartimentoLinguagem = useRef(new Compartment())
  const compartimentoTema = useRef(new Compartment())
  const compartimentoFrases = useRef(new Compartment())
  const compartimentoBreakpoints = useRef(new Compartment())
  const compartimentoLeitura = useRef(new Compartment())
  const alternarBreakpointRef = useRef(aoAlternarBreakpoint)
  const somenteLeituraRef = useRef(somenteLeitura)

  executarRef.current = aoExecutar
  mudarRef.current = aoMudar
  salvarRef.current = aoSalvar
  rotinaRef.current = aoEditarRotina
  contextoRef.current = aoMudarContexto
  alternarBreakpointRef.current = aoAlternarBreakpoint
  somenteLeituraRef.current = somenteLeitura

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
        compartimentoLeitura.current.of(
          somenteLeitura
            ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
            : []
        ),
        campoLinhaDebug,
        faixaLinhaDebug,
        EditorView.lineWrapping,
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
                if (somenteLeituraRef.current) return true
                executarDoEditor(vm)
                return true
              }
            },
            {
              key: 'Mod-s',
              run: () => {
                if (somenteLeituraRef.current) return true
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
          mousemove: (evento, vm) => {
            if (!rotinaRef.current || (!evento.ctrlKey && !evento.metaKey)) {
              vm.contentDOM.style.cursor = ''
              return false
            }

            const posicao = vm.posAtCoords({ x: evento.clientX, y: evento.clientY })
            const alvo = posicao === null ? null : palavraChamada(vm.state, posicao)
            vm.contentDOM.style.cursor = alvo ? 'pointer' : ''
            return false
          },
          mouseleave: (_evento, vm) => {
            vm.contentDOM.style.cursor = ''
            return false
          },
          keyup: (evento, vm) => {
            if (evento.key === 'Control' || evento.key === 'Meta') {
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
            if (somenteLeituraRef.current) {
              if (
                evento.key === 'F12' ||
                evento.key === 'F9' ||
                evento.key === 'F8'
              ) {
                evento.preventDefault()
                evento.stopPropagation()
                return true
              }
              return false
            }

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
          if (atualizacao.docChanged) mudarRef.current(atualizacao.state.doc.toString())

          if (atualizacao.selectionSet || atualizacao.docChanged) {
            const { from, to } = atualizacao.state.selection.main
            const doc = atualizacao.state.doc.toString()
            const selecao = from === to ? '' : atualizacao.state.sliceDoc(from, to)
            const intervalo = from === to ? intervaloDaDeclaracao(doc, from) : null
            const declaracao = from === to ? (declaracaoNaPosicao(doc, from) ?? '') : ''
            const inicio = from === to ? (intervalo?.inicio ?? 0) : from
            const fim = from === to ? (intervalo?.fim ?? doc.length) : to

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
        })
      ]
    })

    visao.current = new EditorView({ state: estado, parent: recipiente.current })
    visao.current.focus()

    return () => {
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

    vm.dispatch({
      effects: compartimentoBreakpoints.current.reconfigure(
        mostrarBreakpoints
          ? [campoBreakpoints, faixaBreakpoints(alternarBreakpointRef)]
          : []
      )
    })
    vm.dispatch({ effects: definirBreakpoints.of(linhasBreakpoint ?? []) })
  }, [linhasBreakpoint, mostrarBreakpoints])

  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    vm.dispatch({
      effects: compartimentoLeitura.current.reconfigure(
        somenteLeitura
          ? [EditorState.readOnly.of(true), EditorView.editable.of(false)]
          : []
      )
    })
  }, [somenteLeitura])

  // Destaque da linha atual do debug (aba de edição em modo debug).
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    vm.dispatch({ effects: definirLinhaDebug.of(linhaDebug ?? null) })
    if (linhaDebug && linhaDebug >= 1 && linhaDebug <= vm.state.doc.lines) {
      vm.dispatch({
        effects: EditorView.scrollIntoView(
          vm.state.doc.line(linhaDebug).from,
          { y: 'nearest' }
        )
      })
    }
  }, [linhaDebug])

  // Carregar um favorito na aba atual troca o `valor` sem remontar o editor
  // (o `key` do PainelConexao é o id da aba). Sincroniza o documento.
  useEffect(() => {
    const vm = visao.current
    if (!vm) return

    const atual = vm.state.doc.toString()
    if (atual === valor) return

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
        if (somenteLeituraRef.current) return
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

