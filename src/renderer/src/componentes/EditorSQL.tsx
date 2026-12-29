import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type JSX
} from 'react'
import { basicSetup } from 'codemirror'
import { indentLess, indentMore, redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { indentUnit, syntaxTree } from '@codemirror/language'
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutter,
  keymap,
  type DecorationSet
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
import { MySQL, keywordCompletionSource, sql, type SQLConfig } from '@codemirror/lang-sql'
import { acceptCompletion, autocompletion, type CompletionSource } from '@codemirror/autocomplete'
import { openSearchPanel } from '@codemirror/search'
import type { ChaveI18n } from '@shared/i18n'
import type { EsquemaCompletacao, RotinaCompletacao } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import { declaracaoComIntervalo, intervaloDaDeclaracao } from '@shared/sql'
import {
  formatarSql,
  maiusculaPalavraSql,
  separadorEntreInstrucoes
} from '@shared/formatador-sql'
import type { ContextoEditor } from '../tipos-ui'
import {
  declaracoes,
  identificadorEm,
  nomeValido,
  ocorrencias
} from '../editor-renomear'
import { assinaturaRotina, insercaoRotina } from '@shared/completar-rotina'
import {
  completarSql,
  prepararIndiceEsquema,
  type IndiceEsquema
} from '@shared/completar-sql'
import { extensaoTemaEditor } from '../editor-tema'
import {
  ClipboardPaste,
  Copy,
  ListTree,
  Maximize2,
  Minimize2,
  Play,
  Redo2,
  Rows3,
  Scissors,
  Search,
  Undo2,
  WandSparkles
} from 'lucide-react'
import MenuContexto, { type ItemMenu } from './MenuContexto'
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
  /** Editor em tela cheia (menu de contexto). */
  expandido?: boolean
  /** Procedures/functions do banco para completar CALL e chamadas. */
  rotinas?: RotinaCompletacao[]
  /** Parâmetros por rotina (nome → nomes), para inserir a assinatura. */
  parametrosRotinas?: Record<string, string[]>
  aoAlternarExpandir?: () => void
  /** Menu de contexto: EXPLAIN visual sobre seleção/instrução. */
  aoExplain?: (sql: string) => void
  /**
   * Identidade usada para preservar rolagem, cursor e seleção quando o editor
   * é remontado (troca de aba). Sem chave, o estado não é guardado.
   */
  chavePosicao?: string
}

interface PosicaoEditor {
  snapshot: StateEffect<unknown>
  anchor: number
  head: number
  tamanhoDoc: number
}

/** Posição de rolagem/cursor por aba; a view é recriada ao trocar de aba. */
const posicoesEditor = new Map<string, PosicaoEditor>()
const LIMITE_POSICOES_EDITOR = 200

function guardarPosicaoEditor(chave: string, view: EditorView): void {
  posicoesEditor.delete(chave)
  posicoesEditor.set(chave, {
    snapshot: view.scrollSnapshot(),
    anchor: view.state.selection.main.anchor,
    head: view.state.selection.main.head,
    tamanhoDoc: view.state.doc.length
  })
  if (posicoesEditor.size > LIMITE_POSICOES_EDITOR) {
    const primeira = posicoesEditor.keys().next().value
    if (primeira !== undefined) posicoesEditor.delete(primeira)
  }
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

/**
 * Completa procedures/functions do banco: CALL (só procedures), antes de `(`
 * (funções) e, com prioridade menor, qualquer palavra — para `SELECT fn_...`
 * sugerir antes de o usuário digitar o parêntese.
 */
function fonteRotinas(
  rotinas: RotinaCompletacao[],
  banco: string | undefined,
  parametrosRotinas?: Record<string, string[]>
): CompletionSource {
  return (contexto) => {
    const palavra = contexto.matchBefore(/[\w$]+/)
    if (!palavra && !contexto.explicit) return null

    const de = palavra?.from ?? contexto.pos
    const ate = contexto.pos
    const textoDigitado = palavra?.text ?? ''
    const doc = contexto.state.doc
    const antes = doc.sliceString(Math.max(0, de - 80), de)
    const depois = doc.sliceString(ate, ate + 4)

    const chamada = /(?:^|[^\w$`])CALL\s+(?:(`[^`]+`|[\w$]+)\s*\.\s*)?$/i.exec(antes)
    const qualificador = chamada?.[1]?.replace(/`/g, '')

    let candidatas: RotinaCompletacao[]
    let boost: number
    if (chamada && (!qualificador || !banco || qualificador === banco)) {
      candidatas = rotinas.filter((rotina) => rotina.tipo === 'procedimento')
      boost = 2
    } else if (/^\s*\(/.test(depois)) {
      candidatas = rotinas.filter((rotina) => rotina.tipo === 'funcao')
      boost = 2
    } else {
      candidatas = rotinas
      boost = -1
    }

    const prefixo = textoDigitado.toLowerCase()
    const temParenteses = /^\s*\(/.test(depois)
    const opcoes = candidatas
      .filter((rotina) => rotina.nome.toLowerCase().startsWith(prefixo))
      .map((rotina) => {
        const parametros = parametrosRotinas?.[rotina.nome]
        return {
          label: rotina.nome,
          type: 'function' as const,
          detail: assinaturaRotina(rotina.nome, parametros),
          boost,
          apply: (
            view: EditorView,
            _completion: unknown,
            de: number,
            ate: number
          ) => {
            const insercao = insercaoRotina(rotina.nome, parametros, temParenteses)
            view.dispatch({
              changes: { from: de, to: ate, insert: insercao.texto },
              selection: {
                anchor: de + insercao.selecaoInicio,
                head: de + insercao.selecaoFim
              },
              scrollIntoView: true
            })
            view.focus()
          }
        }
      })

    if (opcoes.length === 0) return null
    return { from: de, options: opcoes, validFor: /^\w*$/ }
  }
}

/**
 * Fonte própria de colunas/tabelas: a `schemaCompletionSource` do lang-sql
 * só sugere colunas depois de `tabela.`/`alias.` e procura o nome em
 * minúsculas exatas no schema; aqui campos soltos em SELECT/WHERE/ORDER BY,
 * aliases e tabelas do FROM/JOIN (inclusive com caixa diferente) completam.
 */
function fonteEsquema(indice: IndiceEsquema): CompletionSource {
  return (contexto) => {
    const no = syntaxTree(contexto.state).resolveInner(contexto.pos, -1)
    if (/Comment|String|QuotedIdentifier/.test(no.name)) return null
    const resultado = completarSql(
      contexto.state.doc.toString(),
      contexto.pos,
      indice,
      contexto.explicit
    )
    if (!resultado) return null
    return {
      from: resultado.from,
      options: resultado.opcoes.map((opcao) => ({
        label: opcao.label,
        ...(opcao.detail ? { detail: opcao.detail } : {}),
        type: opcao.type,
        ...(opcao.boost !== undefined ? { boost: opcao.boost } : {}),
        ...(opcao.apply ? { apply: opcao.apply } : {})
      }))
    }
  }
}

/**
 * Tab no editor: aceita a sugestão do autocomplete (como Enter) e só indenta
 * quando há seleção ativa ou o cursor está no início da linha (inclusive nas
 * tabulações/espaços iniciais). No meio da linha sem seleção, Tab não altera a
 * linha; Shift+Tab segue a mesma regra para remover recuo.
 */
function podeTabularLinha(vm: EditorView): boolean {
  const { state } = vm
  if (state.selection.ranges.some((range) => !range.empty)) return true
  return state.selection.ranges.every((range) => {
    const linha = state.doc.lineAt(range.head)
    return /^[ \t]*$/.test(state.sliceDoc(linha.from, range.head))
  })
}

function aceitarOuTabular(vm: EditorView): boolean {
  if (acceptCompletion(vm)) return true
  if (!podeTabularLinha(vm)) return true
  return indentMore(vm)
}

function recuarSeNoInicio(vm: EditorView): boolean {
  if (!podeTabularLinha(vm)) return true
  return indentLess(vm)
}

function linguagem(
  banco?: string,
  esquema?: EsquemaCompletacao | null,
  rotinas?: RotinaCompletacao[],
  parametrosRotinas?: Record<string, string[]>
): Extension {
  const base: SQLConfig = { dialect: MySQL, upperCaseKeywords: true }
  const fontes: CompletionSource[] = []

  // Rotinas primeiro para ranquear no CALL e nas chamadas de função.
  if (rotinas?.length) {
    fontes.push(fonteRotinas(rotinas, banco, parametrosRotinas))
  }
  if (banco && esquema && Object.keys(esquema).length > 0) {
    fontes.push(fonteEsquema(prepararIndiceEsquema(banco, esquema)))
  }
  fontes.push(keywordCompletionSource(MySQL, true))

  return [sql(base), autocompletion({ override: fontes })]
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
    linhaDebug,
    expandido,
    aoAlternarExpandir,
    aoExplain,
    rotinas,
    parametrosRotinas,
    chavePosicao
  },
  ref
): JSX.Element {
  const { t } = useI18n()
  const recipiente = useRef<HTMLDivElement>(null)
  /** Renomear variável (F2): nome atual e posição do campo inline. */
  const [renomeando, setRenomeando] = useState<{
    nome: string
    topo: number
    esquerda: number
    erro: string | null
  } | null>(null)
  const [novoNome, setNovoNome] = useState('')
  const [menu, setMenu] = useState<{
    x: number
    y: number
    temSelecao: boolean
    podeDesfazer: boolean
    podeRefazer: boolean
  } | null>(null)
  /**
   * Ações que dependem da view montada (executar/formatar); o efeito de
   * montagem as registra aqui para o menu de contexto poder chamá-las.
   */
  const explicarRef = useRef(aoExplain)
  explicarRef.current = aoExplain
  const alternarExpandirRef = useRef(aoAlternarExpandir)
  alternarExpandirRef.current = aoAlternarExpandir
  const acoesMenuRef = useRef<{
    explicarAlvo: () => void
    executarAlvo: () => void
    executarScript: () => void
    formatar: () => void
    formatarScript: () => void
  } | null>(null)
  const campoRename = useRef<HTMLInputElement>(null)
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

  /** Abre o campo de renomear para o identificador sob o cursor. */
  function abrirRenomeacao(vm: EditorView): void {
    const texto = vm.state.doc.toString()
    const achado = identificadorEm(texto, vm.state.selection.main.head)
    if (!achado) return
    // Só variáveis/parâmetros declarados nesta aba: renomear objeto de banco
    // aqui seria perigoso (vaza para outras rotinas/views).
    if (!declaracoes(texto).has(achado.nome.toLowerCase())) return

    const coords = vm.coordsAtPos(achado.inicio)
    const caixa = recipiente.current?.getBoundingClientRect()
    setNovoNome(achado.nome)
    setRenomeando({
      nome: achado.nome,
      topo: coords && caixa ? coords.top - caixa.top - 6 : 8,
      esquerda: coords && caixa ? Math.max(8, coords.left - caixa.left - 8) : 8,
      erro: null
    })
    requestAnimationFrame(() => {
      campoRename.current?.focus()
      campoRename.current?.select()
    })
  }

  function fecharRenomeacao(): void {
    setRenomeando(null)
    requestAnimationFrame(() => visao.current?.focus())
  }

  function aplicarRenomeacao(): void {
    const vm = visao.current
    if (!vm || !renomeando) return
    const novo = novoNome.trim()
    if (!nomeValido(novo)) {
      setRenomeando({ ...renomeando, erro: 'Nome inválido' })
      return
    }
    if (novo === renomeando.nome) {
      fecharRenomeacao()
      return
    }
    const texto = vm.state.doc.toString()
    const declarados = declaracoes(texto)
    // Já existe outra variável/parâmetro com esse nome: renomear criaria
    // ambiguidade dentro da rotina.
    if (declarados.has(novo.toLowerCase())) {
      setRenomeando({ ...renomeando, erro: 'Já existe nesta rotina' })
      return
    }

    const lista = ocorrencias(texto, renomeando.nome)
    if (lista.length === 0) {
      fecharRenomeacao()
      return
    }
    vm.dispatch({
      changes: lista.map((item) => ({
        from: item.inicio,
        to: item.fim,
        insert: novo
      }))
    })
    fecharRenomeacao()
  }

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

      // Preserva as linhas em branco antes da instrução e garante que a próxima
      // instrução (se houver) comece em uma linha nova.
      const separador = separadorEntreInstrucoes(trecho, doc.slice(0, inicio))
      const restante = doc.slice(fim)
      const precisaQuebra = restante.length > 0 && !/^\s*\n/.test(restante)

      // Ao quebrar, consome os espaços/tabs logo após a instrução para a
      // próxima não começar com recuo perdido.
      let fimInsercao = fim
      if (precisaQuebra) {
        while (fimInsercao < doc.length && /[ \t]/.test(doc[fimInsercao])) fimInsercao++
      }

      const inserir =
        separador + formatado + (precisaQuebra ? '\n' : '')

      vm.dispatch({
        changes: { from: inicio, to: fimInsercao, insert: inserir },
        selection: { anchor: inicio + inserir.length }
      })
    }

    function formatarScript(vm: EditorView): void {
      const doc = vm.state.doc.toString()
      if (!doc.trim()) return
      const formatado = formatarSql(doc)
      if (!formatado || formatado === doc) return
      const alvo = Math.min(vm.state.selection.main.head, formatado.length)
      vm.dispatch({
        changes: { from: 0, to: doc.length, insert: formatado },
        selection: { anchor: alvo }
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

    function agendarContexto(atraso = 100): void {
      if (timerContexto) clearTimeout(timerContexto)
      timerContexto = setTimeout(() => {
        timerContexto = null
        recalcularContexto()
      }, atraso)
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

    const salva = chavePosicao ? posicoesEditor.get(chavePosicao) : undefined
    const mesmoDoc = salva?.tamanhoDoc === valor.length
    const selecaoInicial =
      salva && mesmoDoc
        ? {
            anchor: Math.max(0, Math.min(salva.anchor, valor.length)),
            head: Math.max(0, Math.min(salva.head, valor.length))
          }
        : undefined
    const rolagemInicial = salva && mesmoDoc ? salva.snapshot : null

    const estado = EditorState.create({
      doc: valor,
      selection: selecaoInicial,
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
            {
              key: 'Tab',
              run: aceitarOuTabular,
              shift: recuarSeNoInicio
            },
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
              // Renomear variável/parâmetro declarado na aba.
              key: 'F2',
              run: (vm) => {
                abrirRenomeacao(vm)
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
          contextmenu: (evento, vm) => {
            evento.preventDefault()
            evento.stopPropagation()

            // Clique fora da seleção move o cursor para o ponto clicado,
            // como no menu de contexto de um editor comum.
            const posicao = vm.posAtCoords({ x: evento.clientX, y: evento.clientY })
            const selecao = vm.state.selection.main
            if (
              posicao !== null &&
              (posicao < selecao.from || posicao > selecao.to)
            ) {
              vm.dispatch({ selection: { anchor: posicao } })
            }

            const atual = vm.state.selection.main
            setMenu({
              x: evento.clientX,
              y: evento.clientY,
              temSelecao: !atual.empty,
              podeDesfazer: undoDepth(vm.state) > 0,
              podeRefazer: redoDepth(vm.state) > 0
            })
            return true
          },
          keydown: (evento, vm) => {
            // F11 puro: expandir/restaurar o editor (tela cheia, como nos
            // navegadores). Ctrl+F11 continua sendo o fullscreen do app
            // (menu principal), por isso exige ausência de modificadores.
            if (
              evento.key === 'F11' &&
              !evento.ctrlKey &&
              !evento.metaKey &&
              !evento.altKey &&
              alternarExpandirRef.current
            ) {
              evento.preventDefault()
              evento.stopPropagation()
              alternarExpandirRef.current()
              return true
            }

            // Ctrl+Shift+E (principal) ou Ctrl/Cmd+F1 (apelido): EXPLAIN
            // visual da seleção/instrução (não executa). O Ctrl+Shift+E
            // existe porque ambientes gráficos capturam Ctrl+F1 antes do app.
            if (
              (evento.key === 'F1' && (evento.ctrlKey || evento.metaKey)) ||
              (evento.shiftKey &&
                (evento.ctrlKey || evento.metaKey) &&
                evento.key.toLowerCase() === 'e')
            ) {
              evento.preventDefault()
              evento.stopPropagation()
              explicarRef.current?.(alvoExecucao(vm).texto)
              return true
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

            // Shift+F9 (ou Shift+F8) executa o script inteiro. Combinações com
            // Ctrl/Meta/Alt (ex.: o antigo Ctrl+Shift+F9) são ignoradas para
            // manter um único atalho de script.
            if (evento.ctrlKey || evento.metaKey || evento.altKey) {
              return true
            }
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

    const vm = new EditorView({ state: estado, parent: recipiente.current })
    visao.current = vm
    if (rolagemInicial) {
      // Posiciona já no bloco/linha salvo (não no pixel absoluto): a altura
      // estimada antes da primeira medição é diferente da real, e a correção
      // de âncora do CodeMirror termina levando ao mesmo trecho do script.
      const alvo = rolagemInicial.value as {
        range: { head: number }
        yMargin: number
        xMargin: number
      }
      const bloco = vm.lineBlockAt(alvo.range.head)
      vm.scrollDOM.scrollTop = Math.max(0, bloco.top - alvo.yMargin)
      vm.scrollDOM.scrollLeft = alvo.xMargin
    }
    vm.focus()
    // O contexto da aba é zerado ao trocar de aba; reemite o do cursor
    // restaurado depois desse efeito para o rótulo/F9 acompanharem a aba.
    agendarContexto(0)

    acoesMenuRef.current = {
      explicarAlvo: () => {
        const vm = visao.current
        if (vm) explicarRef.current?.(alvoExecucao(vm).texto)
      },
      executarAlvo: () => executarDoEditor(visao.current!),
      executarScript: () => {
        const vm = visao.current
        if (!vm) return
        const doc = vm.state.doc.toString()
        executarRef.current(doc, { inicio: 0, fim: doc.length })
      },
      formatar: () => {
        if (visao.current) formatarNoEditor(visao.current)
      },
      formatarScript: () => {
        if (visao.current) formatarScript(visao.current)
      }
    }

    return () => {
      acoesMenuRef.current = null
      limparContextoPendente()
      if (hoverQuadro) window.cancelAnimationFrame(hoverQuadro)
      visao.current?.destroy()
      visao.current = null
    }
    // `valor` é intencionalmente omitido: a troca de aba remonta o editor via key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Guarda scroll/cursor antes de o DOM ser removido (o cleanup passivo roda
  // depois e o elemento desanexado pode já não ter a posição de rolagem).
  useLayoutEffect(() => {
    return () => {
      if (chavePosicao && visao.current) {
        guardarPosicaoEditor(chavePosicao, visao.current)
      }
    }
  }, [chavePosicao])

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

  // Linha pausada no debugger (janela separada) destacada no editor. Rola até
  // ela quando muda — o Monitor/step não deve exigir procurar a linha.
  useEffect(() => {
    const vm = visao.current
    if (!vm) return
    vm.dispatch({ effects: definirLinhaDebug.of(linhaDebug ?? null) })
    if (!linhaDebug || linhaDebug < 1) return
    if (linhaDebug > vm.state.doc.lines) return
    vm.dispatch({
      effects: EditorView.scrollIntoView(vm.state.doc.line(linhaDebug).from, {
        y: 'center'
      })
    })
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
      effects: compartimentoLinguagem.current.reconfigure(
        linguagem(banco, esquema, rotinas, parametrosRotinas)
      )
    })
  }, [banco, esquema, rotinas, parametrosRotinas])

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


  function textoDaSelecao(): string {
    const vm = visao.current
    if (!vm) return ''
    const { from, to } = vm.state.selection.main
    return vm.state.sliceDoc(from, to)
  }

  function copiarSelecao(): void {
    const texto = textoDaSelecao()
    if (texto) {
      void window.ohMySql.areaTransferencia.escreverTexto(texto).catch(() => undefined)
    }
  }

  function recortarSelecao(): void {
    const vm = visao.current
    if (!vm) return
    const { from, to } = vm.state.selection.main
    if (from === to) return
    copiarSelecao()
    vm.dispatch({
      changes: { from, to, insert: '' },
      selection: { anchor: from }
    })
    vm.focus()
  }

  async function colarTexto(): Promise<void> {
    const vm = visao.current
    if (!vm) return
    const texto = await window.ohMySql.areaTransferencia
      .lerTexto()
      .catch(() => '')
    if (!texto) return
    const { from, to } = vm.state.selection.main
    vm.dispatch({
      changes: { from, to, insert: texto },
      selection: { anchor: from + texto.length }
    })
    vm.focus()
  }

  function selecionarTudo(): void {
    const vm = visao.current
    if (!vm) return
    vm.dispatch({
      selection: { anchor: 0, head: vm.state.doc.length }
    })
    vm.focus()
  }

  const itensMenuEditor: ItemMenu[] = menu
    ? [
        ...(aoAlternarExpandir
          ? [
              {
                rotulo: t(expandido ? 'query.restoreEditor' : 'query.expandEditor'),
                icone: expandido ? Minimize2 : Maximize2,
                atalho: 'F11',
                aoClicar: aoAlternarExpandir
              } satisfies ItemMenu
            ]
          : []),
        {
          rotulo: t('menu.cut'),
          icone: Scissors,
          atalho: 'Ctrl+X',
          desabilitado: !menu.temSelecao,
          separadorAntes: Boolean(aoAlternarExpandir),
          aoClicar: recortarSelecao
        },
        {
          rotulo: t('menu.copy'),
          icone: Copy,
          atalho: 'Ctrl+C',
          desabilitado: !menu.temSelecao,
          aoClicar: copiarSelecao
        },
        {
          rotulo: t('menu.paste'),
          icone: ClipboardPaste,
          atalho: 'Ctrl+V',
          aoClicar: () => void colarTexto()
        },
        {
          rotulo: t('menu.selectAll'),
          icone: Rows3,
          atalho: 'Ctrl+A',
          aoClicar: selecionarTudo
        },
        {
          rotulo: t('menu.undo'),
          icone: Undo2,
          atalho: 'Ctrl+Z',
          desabilitado: !menu.podeDesfazer,
          separadorAntes: true,
          aoClicar: () => {
            if (visao.current) undo(visao.current)
          }
        },
        {
          rotulo: t('menu.redo'),
          icone: Redo2,
          atalho: 'Ctrl+Y',
          desabilitado: !menu.podeRefazer,
          aoClicar: () => {
            if (visao.current) redo(visao.current)
          }
        },
        {
          rotulo: menu.temSelecao
            ? t('query.runSelection')
            : t('query.runStatement'),
          icone: Play,
          atalho: 'F9',
          separadorAntes: true,
          aoClicar: () => acoesMenuRef.current?.executarAlvo()
        },
        {
          rotulo: t('query.runAll'),
          icone: Play,
          atalho: 'Shift+F9',
          aoClicar: () => acoesMenuRef.current?.executarScript()
        },
        {
          rotulo: menu.temSelecao
            ? t('editor.formatSelection')
            : t('editor.formatStatement'),
          icone: WandSparkles,
          atalho: 'F12',
          separadorAntes: true,
          aoClicar: () => acoesMenuRef.current?.formatar()
        },
        {
          rotulo: t('editor.formatScript'),
          icone: WandSparkles,
          aoClicar: () => acoesMenuRef.current?.formatarScript()
        },
        {
          rotulo: t('editor.explain'),
          icone: ListTree,
          atalho: 'Ctrl+Shift+E',
          separadorAntes: true,
          aoClicar: () => acoesMenuRef.current?.explicarAlvo()
        },
        {
          rotulo: t('editor.search.find'),
          icone: Search,
          atalho: 'Ctrl+F',
          separadorAntes: true,
          aoClicar: () => {
            const vm = visao.current
            if (vm) openSearchPanel(vm)
          }
        }
      ]
    : []

  return (
    <div className="relative h-full overflow-hidden">
      <div ref={recipiente} className="h-full" />
      {menu && (
        <MenuContexto
          x={menu.x}
          y={menu.y}
          itens={itensMenuEditor}
          aoFechar={() => setMenu(null)}
        />
      )}
      {renomeando && (
        <div
          className="absolute z-30 flex flex-col gap-0.5"
          style={{ top: renomeando.topo, left: renomeando.esquerda }}
        >
          <div className="flex items-center gap-1 rounded-md border border-marca bg-painel px-1.5 py-1 shadow-lg">
            <span className="font-mono text-[10px] text-suave">
              {renomeando.nome} →
            </span>
            <input
              ref={campoRename}
              value={novoNome}
              onChange={(evento) => setNovoNome(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter') {
                  evento.preventDefault()
                  aplicarRenomeacao()
                } else if (evento.key === 'Escape') {
                  evento.preventDefault()
                  fecharRenomeacao()
                }
              }}
              onBlur={() => fecharRenomeacao()}
              className={`w-40 rounded border bg-fundo px-1 py-0.5 font-mono text-[11px] text-texto outline-none ${
                renomeando.erro ? 'border-erro' : 'border-borda focus:border-marca'
              }`}
            />
          </div>
          {renomeando.erro && (
            <span className="w-full rounded border border-erro/60 bg-white/90 px-1.5 py-0.5 text-center text-[9px] font-medium text-erro shadow-md backdrop-blur-sm">
              {renomeando.erro}
            </span>
          )}
        </div>
      )}
    </div>
  )
})

export default EditorSQL

