import type { JSX } from 'react'
import { Check, Download, RefreshCw, Settings, Trash2, Upload, X } from 'lucide-react'
import { IDIOMAS } from '@shared/i18n'
import type { Preferencias } from '@shared/tipos'
import {
  FONTES_EDITOR,
  FONTES_INTERFACE,
  TAMANHO_EDITOR,
  TAMANHO_INTERFACE
} from '@shared/fontes'
import { marca } from '../marca'
import { useI18n } from '../i18n'

interface Props {
  preferencias: Preferencias
  aoMudarPreferencias: (preferencias: Preferencias) => void
  aoLimparWorkspace: () => void
  aoExportarBackup: () => void
  aoImportarBackup: () => void
  aoEditarTema: () => void
  aoFechar: () => void
}

export default function TelaConfiguracoes({
  preferencias,
  aoMudarPreferencias,
  aoLimparWorkspace,
  aoExportarBackup,
  aoImportarBackup,
  aoEditarTema,
  aoFechar
}: Props): JSX.Element {
  const { idioma, definirIdioma, t } = useI18n()

  const secao = 'mb-1 text-[10px] font-semibold uppercase tracking-wider text-suave/80'
  const linha = 'flex items-start justify-between gap-6 py-3'
  const titulo = 'text-xs font-medium'
  const detalhe = 'mt-0.5 text-[11px] leading-relaxed text-suave'

  function alternar(chave: keyof Preferencias): void {
    aoMudarPreferencias({ ...preferencias, [chave]: !preferencias[chave] })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="flex h-[min(82vh,640px)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Settings size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('settings.title')}</h2>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <p className={secao}>{t('settings.language')}</p>

          <div className="mb-4 overflow-hidden rounded-md border border-borda">
            {IDIOMAS.map((opcao) => (
              <button
                key={opcao.id}
                onClick={() => definirIdioma(opcao.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-painel2"
              >
                <span className="flex-1">{opcao.nome}</span>
                {idioma === opcao.id && <Check size={13} className="text-marca" />}
              </button>
            ))}
          </div>

          <p className={secao}>{t('settings.appearance')}</p>

          <div className="mb-4 space-y-4 rounded-md border border-borda p-3">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <span className="text-xs">{t('settings.uiFont')}</span>
                <span className="text-[10px] text-suave">{t('settings.size')}</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={preferencias.fonteInterface}
                  onChange={(evento) =>
                    aoMudarPreferencias({ ...preferencias, fonteInterface: evento.target.value })
                  }
                  className="min-w-0 flex-1 rounded border border-borda bg-fundo px-2 py-1 text-xs outline-none focus:border-marca"
                >
                  {FONTES_INTERFACE.map((fonte) => (
                    <option key={fonte.valor} value={fonte.valor}>
                      {fonte.nome}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={TAMANHO_INTERFACE.minimo}
                  max={TAMANHO_INTERFACE.maximo}
                  value={preferencias.tamanhoInterface}
                  onChange={(evento) =>
                    aoMudarPreferencias({
                      ...preferencias,
                      tamanhoInterface: Number(evento.target.value) || TAMANHO_INTERFACE.padrao
                    })
                  }
                  className="w-16 rounded border border-borda bg-fundo px-2 py-1 text-xs outline-none focus:border-marca"
                />
              </div>
              <p
                className="mt-2 truncate rounded bg-fundo px-2 py-1.5 text-texto"
                style={{
                  fontFamily: preferencias.fonteInterface,
                  fontSize: preferencias.tamanhoInterface
                }}
              >
                {t('settings.uiSample')}
              </p>
            </div>

            <div className="border-t border-borda/60 pt-3">
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <span className="text-xs">{t('settings.editorFont')}</span>
                <span className="text-[10px] text-suave">{t('settings.size')}</span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={preferencias.fonteEditor}
                  onChange={(evento) =>
                    aoMudarPreferencias({ ...preferencias, fonteEditor: evento.target.value })
                  }
                  className="min-w-0 flex-1 rounded border border-borda bg-fundo px-2 py-1 text-xs outline-none focus:border-marca"
                >
                  {FONTES_EDITOR.map((fonte) => (
                    <option key={fonte.valor} value={fonte.valor}>
                      {fonte.nome}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={TAMANHO_EDITOR.minimo}
                  max={TAMANHO_EDITOR.maximo}
                  value={preferencias.tamanhoEditor}
                  onChange={(evento) =>
                    aoMudarPreferencias({
                      ...preferencias,
                      tamanhoEditor: Number(evento.target.value) || TAMANHO_EDITOR.padrao
                    })
                  }
                  className="w-16 rounded border border-borda bg-fundo px-2 py-1 text-xs outline-none focus:border-marca"
                />
              </div>
              <p
                className="mt-2 truncate rounded bg-fundo px-2 py-1.5 text-texto"
                style={{
                  fontFamily: preferencias.fonteEditor,
                  fontSize: preferencias.tamanhoEditor
                }}
              >
                {t('settings.editorSample')}
              </p>
            </div>

            <div className="border-t border-borda/60 pt-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className={titulo}>{t('settings.themeEditor')}</p>
                  <p className={detalhe}>{t('settings.themeEditorHint')}</p>
                </div>
                <button
                  onClick={aoEditarTema}
                  className="shrink-0 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
                >
                  {t('settings.themeEditorOpen')}
                </button>
              </div>
            </div>
          </div>

          <p className={secao}>{t('settings.objectTree')}</p>

          <div className="mb-4 rounded-md border border-borda px-3">
            <div className={linha}>
              <div>
                <p className={titulo}>{t('settings.autoMetadata')}</p>
                <p className={detalhe}>{t('settings.autoMetadataHint')}</p>
              </div>
              <button
                role="switch"
                aria-checked={preferencias.carregarMetadadosAutomatico}
                onClick={() => alternar('carregarMetadadosAutomatico')}
                className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
                  preferencias.carregarMetadadosAutomatico
                    ? 'border-marca bg-marca'
                    : 'border-borda bg-painel2'
                }`}
              >
                <span
                  className={`block size-3.5 rounded-full bg-white transition ${
                    preferencias.carregarMetadadosAutomatico
                      ? 'translate-x-[18px]'
                      : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
          </div>

          <p className={secao}>{t('settings.workspace')}</p>

          <div className="mb-4 divide-y divide-borda rounded-md border border-borda px-3">
            <div className={linha}>
              <div>
                <p className={titulo}>{t('settings.saveOnExit')}</p>
                <p className={detalhe}>{t('settings.saveOnExitHint')}</p>
              </div>
              <button
                role="switch"
                aria-checked={preferencias.salvarWorkspace}
                onClick={() => alternar('salvarWorkspace')}
                className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
                  preferencias.salvarWorkspace
                    ? 'border-marca bg-marca'
                    : 'border-borda bg-painel2'
                }`}
              >
                <span
                  className={`block size-3.5 rounded-full bg-white transition ${
                    preferencias.salvarWorkspace ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            <div className={linha}>
              <div>
                <p className={titulo}>{t('settings.restoreOnStart')}</p>
                <p className={detalhe}>{t('settings.restoreOnStartHint')}</p>
              </div>
              <button
                role="switch"
                aria-checked={preferencias.restaurarWorkspace}
                onClick={() => alternar('restaurarWorkspace')}
                className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${
                  preferencias.restaurarWorkspace
                    ? 'border-marca bg-marca'
                    : 'border-borda bg-painel2'
                }`}
              >
                <span
                  className={`block size-3.5 rounded-full bg-white transition ${
                    preferencias.restaurarWorkspace ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <div>
                <p className={titulo}>{t('settings.clearWorkspace')}</p>
                <p className={detalhe}>{t('settings.clearWorkspaceHint')}</p>
              </div>
              <button
                onClick={aoLimparWorkspace}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-erro hover:text-erro"
              >
                <Trash2 size={12} /> {t('settings.clearWorkspaceAction')}
              </button>
            </div>
          </div>

          <p className={secao}>{t('settings.backup')}</p>

          <div className="mb-4 rounded-md border border-borda p-3">
            <p className={detalhe}>{t('settings.backupHint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                onClick={aoExportarBackup}
                className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
              >
                <Download size={12} /> {t('settings.exportBackup')}
              </button>
              <button
                onClick={aoImportarBackup}
                className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
              >
                <Upload size={12} /> {t('settings.importBackup')}
              </button>
            </div>
          </div>

          <p className={secao}>{t('settings.updates')}</p>

          <div className="mb-4 rounded-md border border-borda p-3">
            <div className="flex items-center justify-between gap-6">
              <div>
                <p className={titulo}>
                  {t('settings.version', { versao: marca.versao })}
                </p>
                <p className={detalhe}>{t('settings.updatesHint')}</p>
              </div>
              <button
                onClick={() => {
                  void window.ohMySql.atualizacoes.verificar().catch(() => undefined)
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
              >
                <RefreshCw size={12} /> {t('settings.checkUpdates')}
              </button>
            </div>
          </div>
        </div>

        <footer className="flex items-center gap-3 border-t border-borda bg-painel2/40 px-4 py-2.5">
          <span className="mr-auto text-[10px] text-suave/70">
            © 2026{' '}
            <a
              href="https://github.com/elethryck/oh-my-SQL"
              target="_blank"
              rel="noreferrer"
              title="GitHub · elethryck/oh-my-SQL"
              className="underline-offset-2 transition hover:text-texto hover:underline"
            >
              elethryck
            </a>{' '}
            · Apache-2.0
          </span>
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
