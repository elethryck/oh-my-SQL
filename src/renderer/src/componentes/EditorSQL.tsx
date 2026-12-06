import { useEffect, useRef, type JSX } from 'react'
import { basicSetup } from 'codemirror'
import { EditorView, keymap } from '@codemirror/view'
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state'
import { MySQL, sql } from '@codemirror/lang-sql'
import type { EsquemaCompletacao } from '@shared/tipos'
import type { Tema } from '@shared/temas'
import { extensaoTemaEditor } from '../editor-tema'

interface Props {
  valor: string
  tema: Tema
  banco?: string
  esquema?: EsquemaCompletacao | null
  aoMudar: (texto: string) => void
  /** Recebe a seleção atual ou, se não houver seleção, o documento inteiro. */
  aoExecutar: (sql: string) => void
  /** Recebe o texto selecionado (string vazia quando não há seleção). */
  aoMudarSelecao?: (textoSelecionado: string) => void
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
  aoMudarSelecao
}: Props): JSX.Element {
  const recipiente = useRef<HTMLDivElement>(null)
  const visao = useRef<EditorView | null>(null)
  const executarRef = useRef(aoExecutar)
  const mudarRef = useRef(aoMudar)
  const selecaoRef = useRef(aoMudarSelecao)
  const ultimaSelecao = useRef('')
  const compartimentoLinguagem = useRef(new Compartment())
  const compartimentoTema = useRef(new Compartment())

  executarRef.current = aoExecutar
  mudarRef.current = aoMudar
  selecaoRef.current = aoMudarSelecao

  useEffect(() => {
    if (!recipiente.current) return

    function executarDoEditor(vm: EditorView): void {
      const { from, to } = vm.state.selection.main
      executarRef.current(vm.state.sliceDoc(from, to) || vm.state.doc.toString())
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
            if (evento.key !== 'F9') return false
            evento.preventDefault()
            evento.stopPropagation()
            executarDoEditor(vm)
            return true
          }
        }),
        EditorView.updateListener.of((atualizacao) => {
          if (atualizacao.docChanged) mudarRef.current(atualizacao.state.doc.toString())

          if (atualizacao.selectionSet || atualizacao.docChanged) {
            const { from, to } = atualizacao.state.selection.main
            const texto = from === to ? '' : atualizacao.state.sliceDoc(from, to)

            if (texto !== ultimaSelecao.current) {
              ultimaSelecao.current = texto
              selecaoRef.current?.(texto)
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
