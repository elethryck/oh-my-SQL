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
      /*
       * O painel de busca vira um cartão flutuante no rodapé: o contêiner fica
       * transparente e o cartão ocupa só a largura necessária.
       */
      '.cm-panels.cm-panels-bottom': {
        borderTop: 'none',
        backgroundColor: 'transparent',
        padding: '4px 8px 8px',
        pointerEvents: 'none'
      },
      '.cm-panel.cm-search': {
        pointerEvents: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px',
        boxSizing: 'border-box',
        width: 'max-content',
        maxWidth: 'calc(100% - 4px)',
        margin: '0 auto',
        padding: '6px 30px 6px 8px',
        backgroundColor: paleta.painel,
        color: paleta.texto,
        border: `1px solid ${paleta.borda}`,
        borderRadius: '8px',
        boxShadow:
          tema.tipo === 'claro'
            ? '0 6px 20px rgba(0, 0, 0, .16)'
            : '0 6px 20px rgba(0, 0, 0, .35)'
      },
      // O <br> original só separava as linhas no layout de tabela antigo.
      '.cm-panel.cm-search br': { display: 'none' },
      '.cm-panel.cm-search input, .cm-panel.cm-search button, .cm-panel.cm-search label': {
        margin: '0'
      },
      '.cm-panel.cm-search label': {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        fontSize: '10.5px',
        color: paleta.suave,
        whiteSpace: 'nowrap',
        cursor: 'pointer'
      },
      '.cm-panel.cm-search input[type=checkbox]': {
        width: '12px',
        height: '12px',
        margin: '0',
        accentColor: paleta.marca,
        cursor: 'pointer'
      },
      '.cm-panel.cm-search input.cm-textfield': {
        width: '160px',
        height: '24px',
        padding: '0 7px',
        backgroundColor: editor.fundo,
        color: paleta.texto,
        border: `1px solid ${paleta.borda}`,
        borderRadius: '5px',
        fontSize: '11px',
        outline: 'none'
      },
      '.cm-panel.cm-search input.cm-textfield:focus': {
        borderColor: paleta.marca
      },
      '.cm-panel.cm-search button.cm-button': {
        minWidth: '64px',
        height: '24px',
        padding: '0 8px',
        backgroundImage: 'none',
        backgroundColor: paleta.painel2,
        color: paleta.texto,
        border: `1px solid ${paleta.borda}`,
        borderRadius: '5px',
        fontSize: '10.5px',
        lineHeight: '1',
        cursor: 'pointer',
        transition: 'border-color .15s, background-color .15s'
      },
      '.cm-panel.cm-search button.cm-button:hover': {
        backgroundColor: paleta.selecao,
        borderColor: paleta.marca
      },
      '.cm-panel.cm-search [name=close]': {
        top: '6px',
        right: '6px',
        width: '20px',
        height: '20px',
        padding: '0',
        borderRadius: '4px',
        color: paleta.suave,
        fontSize: '14px',
        lineHeight: '18px',
        textAlign: 'center',
        cursor: 'pointer'
      },
      '.cm-panel.cm-search [name=close]:hover': {
        backgroundColor: paleta.painel2,
        color: paleta.texto
      }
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
