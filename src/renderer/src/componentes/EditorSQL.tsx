import { useEffect, useRef, type JSX } from 'react'
import { basicSetup } from 'codemirror'
import { EditorView, keymap } from '@codemirror/view'
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state'
import { MySQL, sql } from '@codemirror/lang-sql'
import type { EsquemaCompletacao } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import { declaracaoNaPosicao, intervaloDaDeclaracao } from '@shared/sql'
import { formatarSql } from '@shared/formatador-sql'
import { extensaoTemaEditor } from '../editor-tema'

interface Props {
  valor: string
  tema: Tema
  banco?: string
  esquema?: EsquemaCompletacao | null
  aoMudar: (texto: string) => void
  /** Recebe a seleção atual ou, se não houver seleção, o documento inteiro. */
  aoExecutar: (sql: string) => void
  /**
   * Recebe o que está sob o cursor: a seleção (se houver) ou a instrução que
   * contém o cursor. Usado para rotular o botão e decidir o que executar.
   */
  aoMudarContexto?: (contexto: { selecao: string; declaracao: string }) => void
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

export default function EditorSQL({
  valor,
  tema,
  banco,
  esquema,
  aoMudar,
  aoExecutar,
  aoMudarContexto
}: Props): JSX.Element {
  const recipiente = useRef<HTMLDivElement>(null)
  const visao = useRef<EditorView | null>(null)
  const executarRef = useRef(aoExecutar)
  const mudarRef = useRef(aoMudar)
  const contextoRef = useRef(aoMudarContexto)
  const ultimoContexto = useRef({ selecao: '', declaracao: '' })
  const compartimentoLinguagem = useRef(new Compartment())
  const compartimentoTema = useRef(new Compartment())

  executarRef.current = aoExecutar
  mudarRef.current = aoMudar
  contextoRef.current = aoMudarContexto

  useEffect(() => {
    if (!recipiente.current) return

    function textoParaExecutar(vm: EditorView): string {
      const { from, to } = vm.state.selection.main
      if (from !== to) return vm.state.sliceDoc(from, to)

      // Sem seleção: a instrução onde o cursor está (pode ter várias linhas).
      return declaracaoNaPosicao(vm.state.doc.toString(), from) ?? vm.state.doc.toString()
    }

    function executarDoEditor(vm: EditorView): void {
      executarRef.current(textoParaExecutar(vm))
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
        compartimentoTema.current.of(extensaoTemaEditor(tema)),
        compartimentoLinguagem.current.of(linguagem(banco, esquema)),
        EditorView.lineWrapping,
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              run: (vm) => {
                executarDoEditor(vm)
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
          keydown: (evento, vm) => {
            if (evento.key === 'F12') {
              evento.preventDefault()
              evento.stopPropagation()
              formatarNoEditor(vm)
              return true
            }

            if (evento.key !== 'F9') return false
            evento.preventDefault()
            evento.stopPropagation()

            // Ctrl+Shift+F9 / Shift+F9 executa o script inteiro.
            if (evento.shiftKey) executarRef.current(vm.state.doc.toString())
            else executarDoEditor(vm)

            return true
          }
        }),
        EditorView.updateListener.of((atualizacao) => {
          if (atualizacao.docChanged) mudarRef.current(atualizacao.state.doc.toString())

          if (atualizacao.selectionSet || atualizacao.docChanged) {
            const { from, to } = atualizacao.state.selection.main
            const selecao = from === to ? '' : atualizacao.state.sliceDoc(from, to)
            const declaracao = selecao
              ? ''
              : (declaracaoNaPosicao(atualizacao.state.doc.toString(), from) ?? '')

            if (
              selecao !== ultimoContexto.current.selecao ||
              declaracao !== ultimoContexto.current.declaracao
            ) {
              ultimoContexto.current = { selecao, declaracao }
              contextoRef.current?.({ selecao, declaracao })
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

  return <div ref={recipiente} className="h-full overflow-hidden" />
}
