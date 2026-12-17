import { useEffect, useState, type JSX } from 'react'
import { Download, Loader2, Undo2, Upload, X } from 'lucide-react'
import type { BackupParaRestaurar, ResumoBackup } from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import type { ChaveI18n } from '@shared/i18n'
import { confirmar } from './ProvedorMensagem'

interface Props {
  modo: 'exportar' | 'importar'
  aoFechar: () => void
}

type Concluido =
  | { tipo: 'exportar'; caminho: string }
  | { tipo: 'importar'; resumo: ResumoBackup }

export default function DialogoBackup({ modo, aoFechar }: Props): JSX.Element {
  const { t } = useI18n()
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [concluido, setConcluido] = useState<Concluido | null>(null)
  const [arquivoSel, setArquivoSel] = useState<BackupParaRestaurar | null>(null)
  const [voltando, setVoltando] = useState(false)
  const [veioDeVolta, setVeioDeVolta] = useState(false)

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape' || salvando) return
      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar, salvando])

  async function escolherArquivo(): Promise<void> {
    try {
      const escolhido = await desembrulhar(
        window.ohMySql.backup.escolherArquivoRestaurar()
      )
      if (escolhido) {
        setArquivoSel(escolhido)
        setSenha('')
        setErro(null)
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  async function executar(): Promise<void> {
    if (modo === 'exportar') {
      if (senha && senha.trim().length < 8) {
        setErro(t('backup.weakPassword'))
        return
      }

      if (senha && senha !== confirmacao) {
        setErro(t('backup.passwordMismatch'))
        return
      }

      // Exportar sem senha é permitido, com o aviso antes.
      if (!senha) {
        const semSenha = await confirmar(t('backup.noPasswordWarning'), {
          confirmar: t('backup.exportWithoutPassword'),
          perigo: true
        })
        if (!semSenha) return
      }

      setSalvando(true)
      setErro(null)
      try {
        const resultado = await desembrulhar(window.ohMySql.backup.exportar(senha))
        if (resultado) setConcluido({ tipo: 'exportar', caminho: resultado.caminho })
      } catch (falha) {
        setErro(mensagemDe(falha))
      } finally {
        setSalvando(false)
      }
      return
    }

    // Importar: o arquivo já foi escolhido e o cabeçalho lido — a senha só
    // é pedida (e usada) quando o backup é protegido. Sem arquivo ainda, o
    // botão Importar abre o seletor (nunca um clique silencioso).
    if (!arquivoSel) {
      await escolherArquivo()
      return
    }
    if (arquivoSel.protegido && !senha) {
      setErro(t('backup.needPassword'))
      document.getElementById('backup-senha')?.focus()
      return
    }
    if (!(await confirmar(t('backup.confirmImport'), { perigo: true }))) {
      return
    }

    setSalvando(true)
    setErro(null)
    try {
      const resumo = await desembrulhar(
        window.ohMySql.backup.importarArquivo(
          arquivoSel.caminho,
          arquivoSel.protegido ? senha : ''
        )
      )
      setConcluido({ tipo: 'importar', resumo })
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setSalvando(false)
    }
  }

  async function voltarAoAnterior(): Promise<void> {
    setVoltando(true)
    setErro(null)
    try {
      const resumo = await desembrulhar(window.ohMySql.backup.preRestauracaoVoltar())
      setConcluido({ tipo: 'importar', resumo })
      setVeioDeVolta(true)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setVoltando(false)
    }
  }

  const campo =
    'w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca'
  const rotulo = 'mb-1 block text-[11px] font-medium uppercase tracking-wide text-suave'

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !salvando) aoFechar()
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          {modo === 'exportar' ? (
            <Download size={16} className="text-marca" />
          ) : (
            <Upload size={16} className="text-marca" />
          )}
          <h2 className="text-sm font-semibold">
            {modo === 'exportar' ? t('backup.exportTitle') : t('backup.importTitle')}
          </h2>
          <button
            onClick={aoFechar}
            disabled={salvando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4">
          {!concluido && (
            <>
              {modo === 'exportar' && (
                <p className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-[11px] leading-relaxed text-suave">
                  {t('backup.secretsWarning')}
                </p>
              )}

              {modo === 'importar' && (
                <div>
                  <button
                    type="button"
                    onClick={() => void escolherArquivo()}
                    disabled={salvando}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-borda bg-fundo px-3 py-2 text-xs text-texto transition hover:border-marca disabled:opacity-50"
                  >
                    <Upload size={13} /> {t('backup.selectFile')}
                  </button>
                  {arquivoSel && (
                    <p
                      className="mt-1.5 truncate font-mono text-[11px] text-suave"
                      title={arquivoSel.caminho}
                    >
                      {arquivoSel.caminho}
                    </p>
                  )}
                  {arquivoSel && !arquivoSel.protegido && (
                    <p className="mt-1 text-[11px] leading-relaxed text-suave">
                      {t('backup.noPasswordFile')}
                    </p>
                  )}
                </div>
              )}

              {(modo === 'exportar' || arquivoSel?.protegido) && (
                <div>
                  <label className={rotulo} htmlFor="backup-senha">
                    {t('backup.password')}
                  </label>
                  <input
                    id="backup-senha"
                    type="password"
                    className={campo}
                    value={senha}
                    onChange={(evento) => setSenha(evento.target.value)}
                    autoFocus={modo === 'exportar'}
                  />
                  <p className="mt-1 text-[10px] leading-relaxed text-suave/70">
                    {t(
                      modo === 'exportar'
                        ? 'backup.passwordHint'
                        : 'backup.importPasswordHint'
                    )}
                  </p>
                </div>
              )}

              {modo === 'exportar' && (
                <div>
                  <label className={rotulo} htmlFor="backup-confirmacao">
                    {t('backup.confirmPassword')}
                  </label>
                  <input
                    id="backup-confirmacao"
                    type="password"
                    className={campo}
                    value={confirmacao}
                    onChange={(evento) => setConfirmacao(evento.target.value)}
                    onKeyDown={(evento) => {
                      if (evento.key === 'Enter') {
                        evento.preventDefault()
                        void executar()
                      }
                    }}
                  />
                </div>
              )}

              {erro && (
                <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
                  {erro}
                </p>
              )}
            </>
          )}

          {concluido?.tipo === 'exportar' && (
            <p className="text-xs leading-relaxed text-suave">
              {t('backup.exported', { path: concluido.caminho })}
            </p>
          )}

          {concluido?.tipo === 'importar' && (
            <div className="space-y-2 text-xs leading-relaxed text-suave">
              {veioDeVolta ? (
                <p>{t('backup.reverted')}</p>
              ) : (
                <p>
                  {t('backup.restored', {
                    resumo: ([
                      [
                        concluido.resumo.perfis,
                        'backup.countConnectionsOne',
                        'backup.countConnectionsMany'
                      ],
                      [
                        concluido.resumo.favoritos,
                        'backup.countFavoritesOne',
                        'backup.countFavoritesMany'
                      ],
                      [
                        concluido.resumo.pastas,
                        'backup.countFoldersOne',
                        'backup.countFoldersMany'
                      ]
                    ] as Array<[number, ChaveI18n, ChaveI18n]>)
                      .map(([quantidade, um, muitos]) =>
                        quantidade === 1
                          ? `${quantidade} ${t(um)}`
                          : `${quantidade} ${t(muitos)}`
                      )
                      .join(', ')
                  })}
                </p>
              )}
              <p className="text-alerta">{t('backup.restartHint')}</p>
              {erro && <p className="text-erro">{erro}</p>}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          {concluido?.tipo === 'importar' ? (
            <>
              <button
                data-backup-voltar
                onClick={() => void voltarAoAnterior()}
                disabled={voltando || veioDeVolta}
                className="mr-auto flex items-center gap-1.5 rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-50"
              >
                {voltando ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Undo2 size={12} />
                )}
                {t('backup.restorePrevious')}
              </button>
              <button
                onClick={aoFechar}
                className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
              >
                {t('settings.close')}
              </button>
              <button
                onClick={() => window.ohMySql.app.reiniciar()}
                className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
              >
                {t('backup.restart')}
              </button>
            </>
          ) : concluido ? (
            <button
              onClick={aoFechar}
              className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
            >
              {t('settings.close')}
            </button>
          ) : (
            <>
              <button
                onClick={aoFechar}
                disabled={salvando}
                className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
              >
                {t('form.cancel')}
              </button>
              <button
                onClick={() => void executar()}
                disabled={salvando}
                className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
              >
                {salvando && <Loader2 size={12} className="animate-spin" />}
                {modo === 'exportar'
                  ? t('backup.exportAction')
                  : t('backup.importAction')}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
