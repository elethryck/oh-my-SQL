import { useEffect, type JSX } from 'react'
import { CircleHelp, X } from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'
import { useI18n } from '../i18n'

interface Props {
  aoFechar: () => void
}

interface Item {
  acao: ChaveI18n
  teclas: string[]
}

interface Secao {
  titulo: ChaveI18n
  itens: Item[]
}

const SECOES: Secao[] = [
  {
    titulo: 'help.general',
    itens: [
      { acao: 'help.openConnections', teclas: ['Ctrl+K'] },
      { acao: 'help.newQuery', teclas: ['Ctrl+T'] },
      { acao: 'help.closeTab', teclas: ['Ctrl+W'] },
      { acao: 'help.helpKey', teclas: ['F1'] },
      { acao: 'help.escape', teclas: ['Esc'] }
    ]
  },
  {
    titulo: 'help.editor',
    itens: [
      { acao: 'help.run', teclas: ['F9', 'Ctrl+Enter'] },
      { acao: 'help.runScript', teclas: ['Ctrl+Shift+F9', 'Shift+F9'] },
      { acao: 'help.runEdit', teclas: ['F8'] },
      { acao: 'help.runScriptEdit', teclas: ['Shift+F8'] },
      { acao: 'help.format', teclas: ['F12'] },
      { acao: 'help.search', teclas: ['Ctrl+F'] },
      { acao: 'help.replace', teclas: ['Ctrl+H'] },
      { acao: 'help.save', teclas: ['Ctrl+S'] },
      { acao: 'help.editRoutine', teclas: ['Ctrl+click'] },
      { acao: 'help.indent', teclas: ['Tab', 'Shift+Tab'] },
      { acao: 'help.zoomEditor', teclas: ['Ctrl+scroll'] }
    ]
  },
  {
    titulo: 'help.tree',
    itens: [
      { acao: 'help.treeOpen', teclas: ['Enter'] },
      { acao: 'help.editObject', teclas: ['F6'] },
      { acao: 'help.treeCopy', teclas: ['Ctrl+C'] },
      { acao: 'help.treeDelete', teclas: ['Del'] },
      { acao: 'help.treeSearch', teclas: ['Ctrl+F'] },
      { acao: 'help.typeFilter', teclas: ['A–Z'] },
      { acao: 'help.treeNavigate', teclas: ['↑', '↓'] },
      { acao: 'help.treeExpand', teclas: ['→', '←'] },
      { acao: 'help.zoomTree', teclas: ['Ctrl+scroll'] }
    ]
  },
  {
    titulo: 'help.debug',
    itens: [
      { acao: 'help.debugStepIn', teclas: ['F7'] },
      { acao: 'help.debugStepOver', teclas: ['F8'] },
      { acao: 'help.debugStepOut', teclas: ['Shift+F8'] },
      { acao: 'help.debugContinue', teclas: ['F9'] },
      { acao: 'help.debugRunCursor', teclas: ['F10'] }
    ]
  },
  {
    titulo: 'help.grid',
    itens: [
      { acao: 'help.gridNavigate', teclas: ['↑', '↓', '←', '→'] },
      { acao: 'help.gridHome', teclas: ['Home', 'End'] },
      { acao: 'help.gridHomeAll', teclas: ['Ctrl+Home', 'Ctrl+End'] },
      { acao: 'help.gridPage', teclas: ['PageUp', 'PageDown'] },
      { acao: 'help.gridTab', teclas: ['Tab', 'Shift+Tab'] },
      { acao: 'help.gridEdit', teclas: ['Enter', 'F2'] },
      { acao: 'help.gridCopy', teclas: ['Ctrl+C'] }
    ]
  }
]

export default function DialogoAjuda({ aoFechar }: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar])

  const tecla =
    'rounded border border-borda bg-fundo px-1.5 py-0.5 font-mono text-[10px] text-texto'

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex max-h-[min(88vh,760px)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <CircleHelp size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('help.title')}</h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <p className="mb-4 text-[11px] leading-relaxed text-suave">
            {t('help.subtitle')}
          </p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {SECOES.map((secao) => (
              <section
                key={secao.titulo}
                className="rounded-lg border border-borda/70 bg-painel2/25 p-3"
              >
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
                  {t(secao.titulo)}
                </p>

                <ul className="space-y-1.5">
                  {secao.itens.map((item) => (
                    <li
                      key={item.acao}
                      className="flex items-start justify-between gap-3 text-[11px]"
                    >
                      <span className="min-w-0 text-suave">{t(item.acao)}</span>
                      <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                        {item.teclas.map((valor, indice) => (
                          <span key={`${item.acao}:${valor}`} className="flex items-center gap-1">
                            {indice > 0 && <span className="text-[9px] text-suave/40">/</span>}
                            <kbd className={tecla}>{valor}</kbd>
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>

        <footer className="flex justify-end border-t border-borda bg-painel2/40 px-4 py-2.5">
          <button
            onClick={aoFechar}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            {t('settings.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
