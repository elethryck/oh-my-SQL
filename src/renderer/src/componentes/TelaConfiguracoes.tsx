import { useEffect, useMemo, useState, type JSX } from 'react'
import {
  Archive,
  Bug,
  Check,
  CircleHelp,
  Download,
  FolderOpen,
  Languages,
  Loader2,
  Undo2,
  LayoutGrid,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Settings,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import { IDIOMAS, type ChaveI18n } from '@shared/i18n'
import type {
  ConfigBackupAutomatico,
  DefinirConfigBackupAutomatico,
  PreRestauracaoInfo,
  Preferencias
} from '@shared/tipos'
import {
  FONTES_EDITOR,
  FONTES_INTERFACE,
  TAMANHO_EDITOR,
  TAMANHO_INTERFACE
} from '@shared/fontes'
import { useI18n } from '../i18n'
import { desembrulhar, mensagemDe } from '../lib/api'
import SeletorPesquisavel from './SeletorPesquisavel'
import { confirmar } from './ProvedorMensagem'

interface Props {
  preferencias: Preferencias
  aoMudarPreferencias: (preferencias: Preferencias) => void
  aoLimparWorkspace: () => void
  aoExportarBackup: () => void
  aoImportarBackup: () => void
  aoEditarTema: () => void
  aoAjudaTela: () => void
  aoNovidades: () => void
  aoFechar: () => void
}

type CategoriaConfig =
  | 'geral'
  | 'aparencia'
  | 'workspace'
  | 'backup'
  | 'debug'
  | 'atualizacoes'

interface Categoria {
  id: CategoriaConfig
  titulo: ChaveI18n
  descricao: ChaveI18n
  icone: JSX.Element
}

interface Ajuste {
  categoria: CategoriaConfig
  titulo: ChaveI18n
  detalhe?: ChaveI18n
}

const CATEGORIAS: Categoria[] = [
  {
    id: 'geral',
    titulo: 'settings.general',
    descricao: 'settings.generalDesc',
    icone: <Languages size={14} />
  },
  {
    id: 'aparencia',
    titulo: 'settings.appearance',
    descricao: 'settings.appearanceDesc',
    icone: <Palette size={14} />
  },
  {
    id: 'workspace',
    titulo: 'settings.workspace',
    descricao: 'settings.workspaceDesc',
    icone: <LayoutGrid size={14} />
  },
  {
    id: 'backup',
    titulo: 'settings.backup',
    descricao: 'settings.backupDesc',
    icone: <Archive size={14} />
  },
  {
    id: 'debug',
    titulo: 'settings.debug',
    descricao: 'settings.debugDesc',
    icone: <Bug size={14} />
  },
  {
    id: 'atualizacoes',
    titulo: 'settings.updates',
    descricao: 'settings.updatesDesc',
    icone: <RefreshCw size={14} />
  }
]

const AJUSTES: Ajuste[] = [
  {
    categoria: 'geral',
    titulo: 'settings.language',
    detalhe: 'settings.languageHint'
  },
  {
    categoria: 'geral',
    titulo: 'settings.confirmExit'
  },
  {
    categoria: 'geral',
    titulo: 'settings.connectionsSidebar',
    detalhe: 'settings.connectionsSidebarHint'
  },
  {
    categoria: 'aparencia',
    titulo: 'settings.uiFont'
  },
  {
    categoria: 'aparencia',
    titulo: 'settings.editorFont'
  },
  {
    categoria: 'aparencia',
    titulo: 'settings.themeEditor',
    detalhe: 'settings.themeEditorHint'
  },
  {
    categoria: 'backup',
    titulo: 'settings.autoBackup',
    detalhe: 'settings.autoBackupHint'
  },
  {
    categoria: 'workspace',
    titulo: 'settings.saveOnExit',
    detalhe: 'settings.saveOnExitHint'
  },
  {
    categoria: 'workspace',
    titulo: 'settings.restoreOnStart',
    detalhe: 'settings.restoreOnStartHint'
  },
  {
    categoria: 'workspace',
    titulo: 'settings.clearWorkspace',
    detalhe: 'settings.clearWorkspaceHint'
  },
  {
    categoria: 'backup',
    titulo: 'settings.exportBackup',
    detalhe: 'settings.backupHint'
  },
  {
    categoria: 'backup',
    titulo: 'settings.importBackup',
    detalhe: 'settings.backupHint'
  },
  {
    categoria: 'debug',
    titulo: 'settings.debugShortcuts',
    detalhe: 'settings.debugShortcutsHint'
  },
  {
    categoria: 'atualizacoes',
    titulo: 'settings.versionTitle',
    detalhe: 'settings.updatesHint'
  },
  {
    categoria: 'atualizacoes',
    titulo: 'settings.checkUpdates',
    detalhe: 'settings.updatesHint'
  }
]

export default function TelaConfiguracoes({
  preferencias,
  aoMudarPreferencias,
  aoLimparWorkspace,
  aoExportarBackup,
  aoImportarBackup,
  aoEditarTema,
  aoAjudaTela,
  aoNovidades,
  aoFechar
}: Props): JSX.Element {
  const { idioma, definirIdioma, t } = useI18n()
  const [categoria, setCategoria] = useState<CategoriaConfig>('geral')
  const [busca, setBusca] = useState('')
  const [autoBackup, setAutoBackup] = useState<ConfigBackupAutomatico | null>(null)
  const [senhaAuto, setSenhaAuto] = useState('')
  const [copiasTexto, setCopiasTexto] = useState<string | null>(null)
  const [preRestauracoes, setPreRestauracoes] = useState<PreRestauracaoInfo[]>([])
  const [erroAuto, setErroAuto] = useState<string | null>(null)
  const [salvandoAuto, setSalvandoAuto] = useState(false)

  async function recarregarPre(): Promise<void> {
    try {
      const lista = await desembrulhar(
        window.ohMySql.backup.preRestauracoesObter()
      )
      setPreRestauracoes(lista)
    } catch {
      // Sem snapshots salvos a linha simplesmente não aparece.
    }
  }

  async function voltarPreRestauracao(): Promise<void> {
    const confirmado = await confirmar(
      t('settings.restorePreviousConfirm'),
      { perigo: true }
    )
    if (!confirmado) return
    setSalvandoAuto(true)
    setErroAuto(null)
    try {
      await desembrulhar(window.ohMySql.backup.preRestauracaoVoltar())
      // Restaurou: reinicia já, sem esperar clique (o aviso foi na confirmação).
      window.ohMySql.app.reiniciar()
      return
    } catch (falha) {
      setErroAuto(mensagemDe(falha))
    } finally {
      setSalvandoAuto(false)
    }
  }

  async function recarregarAuto(): Promise<ConfigBackupAutomatico | null> {
    try {
      const atualizada = await desembrulhar(
        window.ohMySql.backup.automaticoObter()
      )
      setAutoBackup(atualizada)
      return atualizada
    } catch {
      return null
    }
  }

  useEffect(() => {
    let ativo = true
    void (async () => {
      const atualizada = await recarregarAuto()
      if (ativo) setAutoBackup(atualizada)
      if (ativo) await recarregarPre()
    })()
    return () => {
      ativo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function definirAuto(
    parcial: DefinirConfigBackupAutomatico
  ): Promise<ConfigBackupAutomatico | null> {
    try {
      const resposta = await desembrulhar(
        window.ohMySql.backup.automaticoDefinir(parcial)
      )
      setAutoBackup(resposta)
      setErroAuto(null)
      return resposta
    } catch (falha) {
      setErroAuto(mensagemDe(falha))
      return null
    }
  }

  async function escolherPastaAuto(): Promise<string | null> {
    try {
      return await desembrulhar(window.ohMySql.backup.escolherPasta())
    } catch (falha) {
      setErroAuto(mensagemDe(falha))
      return null
    }
  }

  async function alternarAutoBackup(): Promise<void> {
    if (!autoBackup || salvandoAuto) return
    if (autoBackup.ativo) {
      await definirAuto({ ativo: false })
      return
    }

    let pasta = autoBackup.pasta
    if (!pasta) {
      pasta = await escolherPastaAuto()
      if (!pasta) return
    }

    // Sem senha o aviso é só o texto inline da seção — nada de modal ao
    // escolher a pasta/ativar (a confirmação sem senha continua na
    // exportação manual, quando o arquivo é gravado na hora).
    const senhaDigitada = senhaAuto.trim()
    const resposta = await definirAuto({
      ativo: true,
      pasta,
      ...(senhaDigitada ? { senha: senhaDigitada } : {})
    })
    if (resposta) setSenhaAuto('')
  }

  async function salvarSenhaAuto(): Promise<void> {
    const senha = senhaAuto.trim()
    if (!senha) return
    const resposta = await definirAuto({ senha })
    if (resposta) setSenhaAuto('')
  }

  async function salvarCopiasAuto(): Promise<void> {
    const numero = Number.parseInt(copiasTexto ?? '', 10)
    setCopiasTexto(null)
    if (Number.isFinite(numero)) {
      await definirAuto({ manterCopias: numero })
    }
  }

  async function fazerBackupAgora(): Promise<void> {
    setSalvandoAuto(true)
    setErroAuto(null)
    try {
      if (senhaAuto.trim()) {
        const salva = await definirAuto({ senha: senhaAuto.trim() })
        if (!salva) return
        setSenhaAuto('')
      }
      await desembrulhar(window.ohMySql.backup.automaticoExecutarAgora())
      await recarregarAuto()
    } catch (falha) {
      setErroAuto(mensagemDe(falha))
      await recarregarAuto()
    } finally {
      setSalvandoAuto(false)
    }
  }

  const ajuste = 'text-xs font-medium'
  const detalhe = 'mt-0.5 text-[11px] leading-relaxed text-suave'
  const linha = 'flex items-start justify-between gap-6 py-3'
  const botaoAcao =
    'flex shrink-0 items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto'

  const categoriaAtual =
    CATEGORIAS.find((item) => item.id === categoria) ?? CATEGORIAS[0]
  const termo = busca.trim().toLowerCase()
  const resultados = useMemo(() => {
    if (!termo) return []
    return AJUSTES.filter((item) => {
      const grupo = CATEGORIAS.find((g) => g.id === item.categoria)
      const partes = [
        t(item.titulo),
        item.detalhe ? t(item.detalhe) : '',
        grupo ? t(grupo.titulo) : ''
      ]
      return partes.join(' ').toLowerCase().includes(termo)
    })
  }, [termo, t])

  const contagemPorCategoria = useMemo(() => {
    const mapa = new Map<CategoriaConfig, number>()
    if (!termo) return mapa
    for (const item of resultados) {
      mapa.set(item.categoria, (mapa.get(item.categoria) ?? 0) + 1)
    }
    return mapa
  }, [resultados, termo])

  function alternar(chave: keyof Preferencias): void {
    aoMudarPreferencias({ ...preferencias, [chave]: !preferencias[chave] })
  }

  function abrirCategoria(id: CategoriaConfig): void {
    setCategoria(id)
    setBusca('')
  }

  const campo =
    'min-w-0 flex-1 rounded border border-borda bg-fundo px-2 py-1 text-xs outline-none focus:border-marca'
  const numero =
    'w-16 rounded border border-borda bg-fundo px-2 py-1 text-xs outline-none focus:border-marca'

  const conteudoGeral = (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border border-borda">
        {IDIOMAS.map((opcao) => (
          <button
            key={opcao.id}
            onClick={() => definirIdioma(opcao.id)}
            className="flex w-full items-center gap-2 border-b border-borda/50 px-3 py-2.5 text-left text-xs transition last:border-0 hover:bg-painel2"
          >
            <span className="flex-1">{opcao.nome}</span>
            {idioma === opcao.id && <Check size={13} className="text-marca" />}
          </button>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-suave">
        {t('settings.languageHint')}
      </p>
      <label className="flex cursor-pointer items-center justify-between gap-6 rounded-lg border border-borda px-3 py-2.5">
        <span className={`${ajuste} min-w-0 flex-1`}>
          {t('settings.confirmExit')}
        </span>
        <input
          type="checkbox"
          data-confirmar-saida
          checked={preferencias.confirmarSaida}
          onChange={(evento) =>
            aoMudarPreferencias({
              ...preferencias,
              confirmarSaida: evento.target.checked
            })
          }
          className="size-4 shrink-0 accent-[var(--marca)]"
        />
      </label>
      <label className="flex cursor-pointer items-start justify-between gap-6 rounded-lg border border-borda px-3 py-2.5">
        <span className="min-w-0 flex-1">
          <span className={`${ajuste} block`}>
            {t('settings.connectionsSidebar')}
          </span>
          <span className={`${detalhe} block`}>
            {t('settings.connectionsSidebarHint')}
          </span>
        </span>
        <input
          type="checkbox"
          data-conexoes-lateral
          checked={preferencias.conexoesLateral}
          onChange={(evento) =>
            aoMudarPreferencias({
              ...preferencias,
              conexoesLateral: evento.target.checked
            })
          }
          className="mt-0.5 size-4 shrink-0 accent-[var(--marca)]"
        />
      </label>
    </div>
  )

  const conteudoAparencia = (
    <div className="space-y-3">
      <div className="space-y-4 rounded-lg border border-borda p-3">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className={ajuste}>{t('settings.uiFont')}</span>
            <span className="text-[10px] text-suave">{t('settings.size')}</span>
          </div>
          <div className="flex items-center gap-2">
            <SeletorPesquisavel
              valor={preferencias.fonteInterface}
              opcoes={FONTES_INTERFACE.map((fonte) => ({
                valor: fonte.valor,
                rotulo: fonte.nome
              }))}
              aoMudar={(valor) =>
                aoMudarPreferencias({
                  ...preferencias,
                  fonteInterface: valor
                })
              }
              containerClassName="min-w-0 flex-1"
              className={`${campo} w-full`}
            />
            <input
              type="number"
              min={TAMANHO_INTERFACE.minimo}
              max={TAMANHO_INTERFACE.maximo}
              value={preferencias.tamanhoInterface}
              onChange={(evento) =>
                aoMudarPreferencias({
                  ...preferencias,
                  tamanhoInterface:
                    Number(evento.target.value) || TAMANHO_INTERFACE.padrao
                })
              }
              className={numero}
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
            <span className={ajuste}>{t('settings.editorFont')}</span>
            <span className="text-[10px] text-suave">{t('settings.size')}</span>
          </div>
          <div className="flex items-center gap-2">
            <SeletorPesquisavel
              valor={preferencias.fonteEditor}
              opcoes={FONTES_EDITOR.map((fonte) => ({
                valor: fonte.valor,
                rotulo: fonte.nome
              }))}
              aoMudar={(valor) =>
                aoMudarPreferencias({
                  ...preferencias,
                  fonteEditor: valor
                })
              }
              containerClassName="min-w-0 flex-1"
              className={`${campo} w-full`}
            />
            <input
              type="number"
              min={TAMANHO_EDITOR.minimo}
              max={TAMANHO_EDITOR.maximo}
              value={preferencias.tamanhoEditor}
              onChange={(evento) =>
                aoMudarPreferencias({
                  ...preferencias,
                  tamanhoEditor:
                    Number(evento.target.value) || TAMANHO_EDITOR.padrao
                })
              }
              className={numero}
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
              <p className={ajuste}>{t('settings.themeEditor')}</p>
              <p className={detalhe}>{t('settings.themeEditorHint')}</p>
            </div>
            <button onClick={aoEditarTema} className={botaoAcao}>
              {t('settings.themeEditorOpen')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  const conteudoWorkspace = (
    <div className="divide-y divide-borda rounded-lg border border-borda px-3">
      <div className={linha}>
        <div>
          <p className={ajuste}>{t('settings.saveOnExit')}</p>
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
              preferencias.salvarWorkspace
                ? 'translate-x-[18px]'
                : 'translate-x-[3px]'
            }`}
          />
        </button>
      </div>

      <div className={linha}>
        <div>
          <p className={ajuste}>{t('settings.restoreOnStart')}</p>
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
              preferencias.restaurarWorkspace
                ? 'translate-x-[18px]'
                : 'translate-x-[3px]'
            }`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between gap-6 py-3">
        <div>
          <p className={ajuste}>{t('settings.clearWorkspace')}</p>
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
  )

  const conteudoBackup = (
    <div className="space-y-3">
      <div className="rounded-lg border border-borda p-3">
        <p className={detalhe}>{t('settings.backupHint')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={aoExportarBackup} className={botaoAcao}>
            <Download size={12} /> {t('settings.exportBackup')}
          </button>
          <button onClick={aoImportarBackup} className={botaoAcao}>
            <Upload size={12} /> {t('settings.importBackup')}
          </button>
        </div>
      </div>

      <div className="divide-y divide-borda rounded-lg border border-borda px-3">
        <div className={linha}>
          <div>
            <p className={ajuste}>{t('settings.autoBackup')}</p>
            <p className={detalhe}>{t('settings.autoBackupHint')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoBackup?.ativo ?? false}
            disabled={!autoBackup}
            onClick={() => void alternarAutoBackup()}
            className={`mt-0.5 h-5 w-9 shrink-0 rounded-full border transition disabled:opacity-40 ${
              autoBackup?.ativo
                ? 'border-marca bg-marca'
                : 'border-borda bg-painel2'
            }`}
          >
            <span
              className={`block size-3.5 rounded-full bg-white transition ${
                autoBackup?.ativo
                  ? 'translate-x-[18px]'
                  : 'translate-x-[3px]'
              }`}
            />
          </button>
        </div>

        <div className="py-3">
          <p className={ajuste}>{t('settings.autoBackupFolder')}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span
              className="min-w-0 flex-1 truncate font-mono text-[11px] text-suave"
              title={autoBackup?.pasta ?? undefined}
            >
              {autoBackup?.pasta ?? '—'}
            </span>
            <button
              type="button"
              disabled={!autoBackup}
              onClick={async () => {
                const pasta = await escolherPastaAuto()
                if (pasta) await definirAuto({ pasta })
              }}
              className={botaoAcao}
            >
              <FolderOpen size={12} /> {t('settings.chooseFolder')}
            </button>
          </div>
        </div>

        <div className="py-3">
          <label className={ajuste} htmlFor="backup-auto-copias">
            {t('settings.autoBackupKeepCopies')}
          </label>
          <input
            id="backup-auto-copias"
            data-auto-backup-copias
            type="number"
            min={1}
            max={500}
            value={copiasTexto ?? String(autoBackup?.manterCopias ?? 30)}
            disabled={!autoBackup}
            onChange={(evento) => setCopiasTexto(evento.target.value)}
            onBlur={() => void salvarCopiasAuto()}
            onKeyDown={(evento) => {
              if (evento.key === 'Enter') {
                evento.preventDefault()
                void salvarCopiasAuto()
              }
            }}
            className={`${numero} mt-1.5 block`}
          />
        </div>

        <div className="py-3">
          <label className={ajuste} htmlFor="backup-auto-senha">
            {t('settings.autoBackupPassword')}
          </label>
          <input
            id="backup-auto-senha"
            data-auto-backup-senha
            type="password"
            value={senhaAuto}
            onChange={(evento) => setSenhaAuto(evento.target.value)}
            onBlur={() => void salvarSenhaAuto()}
            onKeyDown={(evento) => {
              if (evento.key === 'Enter') {
                evento.preventDefault()
                void salvarSenhaAuto()
              }
            }}
            className={`${campo} mt-1.5 w-full`}
          />
          <p className={detalhe}>{t('settings.autoBackupPasswordHint')}</p>
          {autoBackup?.temSenha ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-suave">
                {t('settings.autoBackupPasswordSaved')}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await definirAuto({ limparSenha: true })
                }}
                className="text-[11px] text-erro transition hover:underline"
              >
                {t('settings.removePassword')}
              </button>
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] leading-relaxed text-alerta">
              {t('settings.autoBackupNoPassword')}
            </p>
          )}
        </div>

        <div className={linha}>
          <div className="min-w-0">
            {autoBackup?.ultimoErro ? (
              <p className="text-[11px] leading-relaxed text-erro">
                {t('settings.lastBackupError', {
                  error: autoBackup.ultimoErro
                })}
              </p>
            ) : autoBackup?.ultimaExecucao ? (
              <p className={detalhe}>
                {t('settings.lastBackup', {
                  when: new Date(autoBackup.ultimaExecucao).toLocaleString()
                })}
              </p>
            ) : (
              <p className={detalhe}>{t('settings.lastBackupNever')}</p>
            )}
          </div>
          <button
            type="button"
            disabled={!autoBackup?.pasta || salvandoAuto}
            onClick={() => void fazerBackupAgora()}
            className={botaoAcao}
          >
            {salvandoAuto && <Loader2 size={12} className="animate-spin" />}
            <Download size={12} /> {t('settings.backupNow')}
          </button>
        </div>

        {preRestauracoes[0] && (
          <div className={linha}>
            <div className="min-w-0">
              <p className={detalhe}>
                {t('settings.lastPreRestore', {
                  when: new Date(preRestauracoes[0].criadoEm).toLocaleString()
                })}
              </p>
            </div>
            <button
              type="button"
              data-auto-voltar
              disabled={salvandoAuto}
              onClick={() => void voltarPreRestauracao()}
              className={botaoAcao}
            >
              {salvandoAuto && <Loader2 size={12} className="animate-spin" />}
              <Undo2 size={12} /> {t('backup.restorePrevious')}
            </button>
          </div>
        )}

        {erroAuto && (
          <p className="py-2 text-[11px] text-erro">{erroAuto}</p>
        )}
      </div>
    </div>
  )

  const conteudoDebug = (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border border-borda">
        {(['classico', 'vs'] as const).map((opcao) => {
          const ativa = preferencias.atalhosDebug === opcao
          return (
            <button
              key={opcao}
              onClick={() =>
                aoMudarPreferencias({ ...preferencias, atalhosDebug: opcao })
              }
              className="flex w-full items-start gap-3 border-b border-borda/50 px-3 py-3 text-left text-xs transition last:border-0 hover:bg-painel2"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-texto">
                  {t(
                    opcao === 'classico'
                      ? 'settings.debugClassic'
                      : 'settings.debugVs'
                  )}
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-suave">
                  {t(
                    opcao === 'classico'
                      ? 'settings.debugClassicHint'
                      : 'settings.debugVsHint'
                  )}
                </span>
              </span>
              {ativa && <Check size={13} className="mt-0.5 shrink-0 text-marca" />}
            </button>
          )
        })}
      </div>
      <p className="text-[11px] leading-relaxed text-suave">
        {t('settings.debugShortcutsHint')}
      </p>
    </div>
  )

  const conteudoAtualizacoes = (
    <div className="rounded-lg border border-borda p-3">
      <div className="flex items-center justify-between gap-6">
        <div>
          <p className={ajuste}>
            {t('settings.version', { versao: window.ohMySql.app.versao })}
          </p>
          <p className={detalhe}>{t('settings.updatesHint')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button onClick={aoNovidades} className={botaoAcao}>
            <Sparkles size={12} /> {t('settings.whatsNew')}
          </button>
          <button
            onClick={() => {
              void window.ohMySql.atualizacoes.verificar().catch(() => undefined)
            }}
            className={botaoAcao}
          >
            <RefreshCw size={12} /> {t('settings.checkUpdates')}
          </button>
        </div>
      </div>
    </div>
  )

  const conteudos: Record<CategoriaConfig, JSX.Element> = {
    geral: conteudoGeral,
    aparencia: conteudoAparencia,
    workspace: conteudoWorkspace,
    backup: conteudoBackup,
    debug: conteudoDebug,
    atualizacoes: conteudoAtualizacoes
  }

  const resultadosBusca = (
    <div className="space-y-1">
      {resultados.length === 0 ? (
        <p className="rounded-lg border border-borda bg-fundo/40 px-3 py-6 text-center text-[11px] text-suave">
          {t('settings.searchEmpty')}
        </p>
      ) : (
        resultados.map((item) => {
          const grupo = CATEGORIAS.find((g) => g.id === item.categoria)
          return (
            <button
              key={`${item.categoria}:${item.titulo}`}
              onClick={() => abrirCategoria(item.categoria)}
              className="flex w-full items-start gap-3 rounded-lg border border-transparent px-3 py-2 text-left transition hover:border-borda hover:bg-painel2"
            >
              <span className="mt-0.5 text-suave/70">
                {grupo?.icone}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-texto">
                  {t(item.titulo)}
                </span>
                {item.detalhe && (
                  <span className="mt-0.5 block truncate text-[10px] text-suave/70">
                    {t(item.detalhe)}
                  </span>
                )}
              </span>
              {grupo && (
                <span className="shrink-0 rounded bg-painel2 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-suave/70">
                  {t(grupo.titulo)}
                </span>
              )}
            </button>
          )
        })
      )}
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 lg:p-8"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault()
          evento.stopPropagation()
          aoFechar()
        }
      }}
      tabIndex={-1}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-60 shrink-0 flex-col border-r border-borda bg-painel2/40">
            <div className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
              <Settings size={16} className="text-marca" />
              <h2 className="text-sm font-semibold">{t('settings.title')}</h2>
              <button
                onClick={aoAjudaTela}
                className="ml-auto rounded-md p-1 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('help.screenOpen')}
                aria-label={t('help.screenOpen')}
              >
                <CircleHelp size={14} />
              </button>
            </div>

            <div className="border-b border-borda p-2">
              <div className="relative">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-suave/60"
                />
                <input
                  autoFocus
                  value={busca}
                  onChange={(evento) => setBusca(evento.target.value)}
                  placeholder={t('settings.searchPlaceholder')}
                  className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-7 pr-7 text-xs text-texto outline-none placeholder:text-suave/50 focus:border-marca"
                />
                {busca && (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    aria-label={t('settings.searchClear')}
                    className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-texto"
                  >
                    <X size={10} />
                  </button>
                )}
              </div>
            </div>

            <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
              {CATEGORIAS.map((item) => {
                const ativa = item.id === categoria
                const contagem = contagemPorCategoria.get(item.id) ?? 0
                return (
                  <button
                    key={item.id}
                    onClick={() => abrirCategoria(item.id)}
                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                      ativa
                        ? 'bg-marca/10 font-medium text-texto'
                        : 'text-suave hover:bg-painel2 hover:text-texto'
                    }`}
                  >
                    <span className={ativa ? 'text-marca' : 'text-suave/70'}>
                      {item.icone}
                    </span>
                    <span className="flex-1">{t(item.titulo)}</span>
                    {termo && contagem > 0 && (
                      <span className="rounded bg-painel px-1 font-mono text-[9px] text-suave/70">
                        {contagem}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>

            <div className="space-y-1 border-t border-borda px-4 py-3 text-[10px] leading-relaxed text-suave/70">
              <p>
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
              </p>
              <p className="font-mono text-[9px] text-suave/50">
                v{window.ohMySql.app.versao}
              </p>
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-start justify-between gap-4 border-b border-borda px-5 py-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">
                  {termo
                    ? t('settings.searchResults', { n: resultados.length })
                    : t(categoriaAtual.titulo)}
                </h3>
                <p className="mt-0.5 text-[11px] text-suave">
                  {termo
                    ? t('settings.searchHint')
                    : t(categoriaAtual.descricao)}
                </p>
              </div>
              <button
                onClick={aoFechar}
                className="shrink-0 rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('settings.close')}
                aria-label={t('settings.close')}
              >
                <X size={16} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="mx-auto w-full max-w-2xl">
                {termo ? resultadosBusca : conteudos[categoria]}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
