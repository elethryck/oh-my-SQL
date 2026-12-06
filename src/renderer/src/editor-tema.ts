import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import type { Extension } from '@codemirror/state'
import type { Tema } from '@shared/temas'

/**
 * Tema do editor derivado da paleta do tema da aplicação: o SQL usa as cores
 * de sintaxe do tema (One Monokai, Dracula, Monokai, Darcula...) e o restante
 * da interface usa a mesma família de cores.
 */
export function extensaoTemaEditor(tema: Tema): Extension {
  const editor = tema.editor
  const paleta = tema.paleta

  const estrutura = EditorView.theme(
    {
      '&': {
        backgroundColor: editor.fundo,
        color: editor.texto,
        height: '100%'
      },
      '.cm-content': { caretColor: editor.texto },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: editor.texto },
      /*
       * O CodeMirror tem um tema base escuro com o seletor
       * `&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground`
       * (especificidade 4). Sem repetir o seletor completo aqui, a seleção
       * ficaria com o cinza do tema base.
       */
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
        backgroundColor: editor.selecao
      },
      '.cm-selectionBackground': { backgroundColor: editor.selecao },
      '.cm-content ::selection': { backgroundColor: editor.selecao },
      /*
       * A camada de seleção do CodeMirror fica abaixo das linhas, então
       * qualquer preenchimento na linha ativa cobre o trecho selecionado. O
       * tema base escuro pinta `.cm-activeLine` com `#99eeff33`, que lava a
       * seleção; anulamos e deixamos o destaque só na numeração.
       */
      '.cm-line.cm-activeLine': { backgroundColor: 'transparent' },
      '.cm-activeLineGutter': { backgroundColor: editor.linhaAtiva, color: editor.texto },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: editor.gutter,
        borderRight: `1px solid ${paleta.borda}`
      },
      '.cm-selectionMatch': { backgroundColor: paleta.selecao },
      '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
        backgroundColor: paleta.selecao,
        outline: `1px solid ${paleta.marca}`
      },
      '.cm-searchMatch': { backgroundColor: `${paleta.alerta}33`, outline: `1px solid ${paleta.alerta}` },
      '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: `${paleta.marca}44` },
      '.cm-panels': { backgroundColor: paleta.painel, color: paleta.texto },
      '.cm-panels.cm-panels-bottom': { borderTop: `1px solid ${paleta.borda}` }
    },
    { dark: tema.tipo === 'escuro' }
  )

  const destaque = HighlightStyle.define([
    { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], color: editor.palavraChave },
    { tag: [t.string, t.special(t.string), t.regexp, t.character], color: editor.textoString },
    { tag: [t.number, t.bool, t.null, t.atom], color: editor.numero },
    {
      tag: [t.comment, t.lineComment, t.blockComment, t.docComment],
      color: editor.comentario,
      fontStyle: 'italic'
    },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: editor.funcao },
    { tag: [t.typeName, t.className, t.namespace, t.tagName], color: editor.tipo },
    { tag: [t.operator, t.punctuation, t.bracket, t.separator], color: editor.operador },
    { tag: [t.variableName, t.propertyName, t.attributeName], color: editor.variavel },
    { tag: [t.definitionKeyword, t.self], color: editor.palavraChave },
    { tag: t.invalid, color: paleta.erro },
    { tag: [t.name, t.standard(t.name)], color: editor.texto }
  ])

  return [estrutura, syntaxHighlighting(destaque)]
}
