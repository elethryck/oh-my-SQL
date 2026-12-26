import { useEffect, useRef, useState, type JSX } from 'react'
import { AlertTriangle, Check, FileCode, Loader2, Upload, X } from 'lucide-react'
import type {
  ArquivoImportacao,
  ProgressoImportacao,
  ResultadoImportacao
} from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'

interface ConexaoUI {
  perfilId: string
  nome: string
}

interface Props {
  conexoes: ConexaoUI[]
  perfilInicial?: string
  aoConcluir: (perfilId: string, banco?: string) => void
  aoFechar: () => void
}

function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function AnaliseArquivo({
  arquivo,
  bancoEfetivo,
  novoBanco
}: {
  arquivo: ArquivoImportacao
  bancoEfetivo: string
  novoBanco: boolean
}): JSX.Element {
  const { t } = useI18n()
  const analise = arquivo.analise
  if (!analise) return <></>

  const lista = (nomes: string[]): string =>
    nomes.length > 0 ? nomes.map((nome) => `\`${nome}\``).join(', ') : t('import.analysisNone')

  const mesmoDoArquivo =
    Boolean(bancoEfetivo) && analise.bancosUse[0] === bancoEfetivo
  const efeito = novoBanco
    ? t('import.targetNewHint')
    : !bancoEfetivo
      ? analise.bancosUse.length > 0 || analise.bancosCriados.length > 0
        ? t('import.targetFileHint')
        : t('import.targetNoUse')
      : mesmoDoArquivo
        ? t('import.targetSameAsFile', { banco: bancoEfetivo })
        : t('import.targetSelectedWins', { banco: bancoEfetivo })

  // Qualificados dos bancos do próprio arquivo são reescritos para o
  // destino na importação; só os de outros bancos merecem o aviso.
  const doArquivo = new Set(
    [...analise.bancosUse, ...analise.bancosCriados, ...analise.bancosApagados].map(
      (nome) => nome.toLowerCase()
    )
  )
  const qualificados = analise.bancosQualificados.filter(
    (nome) => !doArquivo.has(nome.toLowerCase())
  )
  const extras = [
    arquivo.modificadoEm
      ? `${t('import.analysisModified')}: ${new Date(arquivo.modificadoEm).toLocaleString()}`
      : null,
    analise.charset ? `${t('import.analysisCharset')}: \`${analise.charset}\`` : null,
    analise.versaoServidor
      ? `${t('import.analysisServerVersion')}: \`${analise.versaoServidor}\``
      : null,
    analise.temDelimiter ? t('import.analysisDelimiter') : null
  ].filter(Boolean)

  return (
    <div className="space-y-1 rounded-md border border-borda bg-fundo/60 px-3 py-2 text-[11px] leading-relaxed text-suave">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-texto">
        {t('import.analysis')}
      </p>
      <p>
        {t('import.analysisUse')}: <span className="font-mono text-texto">{lista(analise.bancosUse)}</span>
      </p>
      <p>
        {t('import.analysisCreate')}:{' '}
        <span className="font-mono text-texto">{lista(analise.bancosCriados)}</span>
      </p>
      {analise.bancosApagados.length > 0 && (
        <p className="text-erro">
          {t('import.analysisDrop')}:{' '}
          <span className="font-mono font-medium">{lista(analise.bancosApagados)}</span>
        </p>
      )}
      {extras.length > 0 && <p>{extras.join(' · ')}</p>}
      {qualificados.length > 0 && (
        <p className="text-alerta">
          {t('import.analysisQualified', { bancos: qualificados.join(', ') })}
        </p>
      )}
      <p className="font-medium text-texto">{efeito}</p>
    </div>
  )
}

export default function DialogoImportarSql({
  conexoes,
  perfilInicial,
  aoConcluir,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [arquivo, setArquivo] = useState<ArquivoImportacao | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  const [perfilDestino, setPerfilDestino] = useState(
    perfilInicial ?? conexoes[0]?.perfilId ?? ''
  )
  const [bancos, setBancos] = useState<string[]>([])
  const [banco, setBanco] = useState('')
  const [novoBanco, setNovoBanco] = useState(false)
  const [nomeNovoBanco, setNomeNovoBanco] = useState('')
  // Escolha manual do select de banco: sem ela, o USE detectado no arquivo
  // é pré-selecionado quando existe no servidor.
  const bancoManualRef = useRef(false)
  const [pararNoErro, setPararNoErro] = useState(true)

  const [importando, setImportando] = useState(false)
  const [progresso, setProgresso] = useState<ProgressoImportacao | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let ativo = true

    if (!perfilDestino) {
      setBancos([])
      return
    }

    desembrulhar(window.ohMySql.schema.bancos(perfilDestino))
      .then((lista) => {
        if (ativo) setBancos(lista)
      })
      .catch(() => {
        if (ativo) setBancos([])
      })

    return () => {
      ativo = false
    }
  }, [perfilDestino])

  useEffect(() => {
    if (
      bancoManualRef.current ||
      novoBanco ||
      banco ||
      !arquivo?.analise?.bancosUse.length
    ) {
      return
    }
    const detectado = arquivo.analise.bancosUse[0]
    if (bancos.includes(detectado)) setBanco(detectado)
  }, [arquivo, bancos, banco, novoBanco])

  useEffect(() => window.ohMySql.importar.aoProgresso(setProgresso), [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !importando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, importando])

  async function escolher(): Promise<void> {
    if (escolhendo || importando) return

    setEscolhendo(true)
    setErro(null)

    try {
      const escolhido = await desembrulhar(window.ohMySql.importar.escolherArquivo())
      if (escolhido) {
        setArquivo(escolhido)
        setResultado(null)
        bancoManualRef.current = false
        setBanco('')
        setNovoBanco(false)
        setNomeNovoBanco('')
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setEscolhendo(false)
    }
  }

  async function importar(): Promise<void> {
    if (importando) return

    if (!arquivo) {
      setErro(t('import.noFile'))
      return
    }

    if (!perfilDestino) {
      setErro(t('import.noConnection'))
      return
    }

    const bancoEfetivo = novoBanco ? nomeNovoBanco.trim() : banco
    if (novoBanco && !bancoEfetivo) {
      setErro(t('import.newDatabaseRequired'))
      return
    }
    if (novoBanco && /[/\\.\u0000-\u001f]/.test(bancoEfetivo)) {
      setErro(t('import.invalidDatabaseName'))
      return
    }

    setImportando(true)
    setErro(null)
    setResultado(null)
    setProgresso({ etapa: 'lendo', bytes: 0, total: arquivo.tamanho, comandos: 0 })

    try {
      const resposta = await desembrulhar(
        window.ohMySql.importar.sql({
          perfilId: perfilDestino,
          banco: bancoEfetivo || undefined,
          caminho: arquivo.caminho,
          pararNoErro
        })
      )

      setResultado(resposta)
      if (!resposta.cancelado) {
        aoConcluir(perfilDestino, resposta.bancoUtilizado ?? (bancoEfetivo || undefined))
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setImportando(false)
      setProgresso(null)
    }
  }

  async function cancelar(): Promise<void> {
    await window.ohMySql.importar.cancelar(perfilDestino)
  }

  const percentual =
    progresso && progresso.total > 0
      ? Math.min(100, Math.round((progresso.bytes / progresso.total) * 100))
      : 0

  const progressoTexto = (): string => {
    if (!progresso) return ''
    if (progresso.etapa === 'lendo') return t('import.reading')
    if (progresso.etapa === 'finalizando') return t('import.finishing')
    if (progresso.etapa === 'cancelado') return t('import.canceled')
    return t('import.progress', {
      n: progresso.comandos,
      percent: percentual
    })
  }

  const caixa =
    'flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-suave'
  const campo =
    'w-full rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] text-texto outline-none transition focus:border-marca'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !importando) aoFechar()
      }}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Upload size={16} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('import.title')}</h2>
            <p className="truncate text-[11px] text-suave">{t('import.subtitle')}</p>
          </div>
          <button
            onClick={aoFechar}
            disabled={importando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-suave">
              {t('import.file')}
            </p>
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-borda bg-fundo px-2.5 py-1.5">
                <FileCode size={13} className="shrink-0 text-suave" />
                <span className="min-w-0 flex-1 truncate text-[11px]">
                  {arquivo ? arquivo.nome : t('import.noFile')}
                </span>
                {arquivo && (
                  <span className="shrink-0 text-[10px] text-suave/60">
                    {tamanho(arquivo.tamanho)}
                  </span>
                )}
              </div>
              <button
                onClick={() => void escolher()}
                disabled={escolhendo || importando}
                className="shrink-0 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-50"
              >
                {escolhendo ? <Loader2 size={12} className="animate-spin" /> : t('import.chooseFile')}
              </button>
            </div>
          </div>

          {arquivo?.analise && (
            <AnaliseArquivo
              arquivo={arquivo}
              bancoEfetivo={novoBanco ? nomeNovoBanco.trim() : banco}
              novoBanco={novoBanco}
            />
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('import.connection')}
              </label>
              <SeletorPesquisavel
                valor={perfilDestino}
                opcoes={conexoes.map((conexao) => ({
                  valor: conexao.perfilId,
                  rotulo: conexao.nome
                }))}
                aoMudar={(valor) => {
                  setPerfilDestino(valor)
                  setBanco('')
                  setNovoBanco(false)
                  setNomeNovoBanco('')
                  bancoManualRef.current = false
                }}
                disabled={importando}
                className={campo}
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('import.database')}
              </label>
              <SeletorPesquisavel
                valor={novoBanco ? '__novo__' : banco}
                opcoes={[
                  { valor: '', rotulo: t('import.noneDatabase') },
                  ...bancos.map((nome) => ({ valor: nome, rotulo: nome })),
                  { valor: '__novo__', rotulo: t('import.newDatabase') }
                ]}
                aoMudar={(valor) => {
                  bancoManualRef.current = true
                  if (valor === '__novo__') {
                    setNovoBanco(true)
                    const detectado =
                      arquivo?.analise?.bancosUse[0] ??
                      arquivo?.analise?.bancosCriados[0] ??
                      ''
                    setNomeNovoBanco((atual) =>
                      atual.trim()
                        ? atual
                        : detectado && bancos.includes(detectado)
                          ? `${detectado}_import`
                          : detectado
                    )
                  } else {
                    setNovoBanco(false)
                    setBanco(valor)
                  }
                }}
                disabled={importando}
                className={campo}
              />
              {novoBanco && (
                <input
                  autoFocus
                  value={nomeNovoBanco}
                  onChange={(evento) => setNomeNovoBanco(evento.target.value)}
                  disabled={importando}
                  placeholder={t('import.newDatabaseName')}
                  aria-label={t('import.newDatabaseName')}
                  className={`${campo} mt-2`}
                />
              )}
            </div>
          </div>

          <p className="text-[10px] leading-snug text-suave/70">{t('import.targetHint')}</p>

          <label className={caixa}>
            <input
              type="checkbox"
              checked={pararNoErro}
              onChange={(evento) => setPararNoErro(evento.target.checked)}
              disabled={importando}
              className="mt-0.5 accent-[var(--marca)]"
            />
            {t('import.stopOnError')}
          </label>
        </div>

        {(erro || importando || resultado) && (
          <div className="max-h-[34vh] shrink-0 overflow-y-auto border-t border-borda px-5 py-2.5">
            {erro && (
              <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                {erro}
              </p>
            )}

            {importando && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px] text-suave">
                  <Loader2 size={13} className="animate-spin text-marca" />
                  <span className="min-w-0 flex-1 truncate">{progressoTexto()}</span>
                  <span className="shrink-0 text-[10px] text-suave/60">{percentual}%</span>
                  <button
                    onClick={() => void cancelar()}
                    className="shrink-0 rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-erro hover:text-erro"
                  >
                    {t('import.cancelImport')}
                  </button>
                </div>
                <div className="h-1 overflow-hidden rounded bg-borda/50">
                  <div
                    className="h-full bg-marca transition-all"
                    style={{ width: `${percentual}%` }}
                  />
                </div>
              </div>
            )}

            {resultado && !resultado.cancelado && (
              <div className="rounded-md border border-ok/40 bg-ok/10 px-3 py-2 text-[11px] text-ok">
                <p className="flex items-center gap-1.5">
                  <Check size={12} />
                  {t('import.completed', { n: resultado.comandos })}
                </p>
                {resultado.erros.length > 0 && (
                  <div className="mt-1 text-alerta">
                    <p className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle size={11} /> {t('import.errors')} ({resultado.erros.length})
                    </p>
                    <ul className="ml-4 max-h-40 list-disc space-y-0.5 overflow-y-auto pr-1">
                      {resultado.erros.map((item, indice) => (
                        <li key={indice} className="whitespace-pre-wrap">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {resultado?.cancelado && !erro && (
              <p className="text-[11px] text-suave">{t('import.canceled')}</p>
            )}
          </div>
        )}

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          <button
            onClick={aoFechar}
            disabled={importando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={() => void importar()}
            disabled={importando || !arquivo || !perfilDestino}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {importando ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            {importando ? t('import.importing') : t('import.import')}
          </button>
        </footer>
      </div>
    </div>
  )
}
