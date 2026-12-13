import { useCallback, useEffect, useState, type JSX } from 'react'
import {
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Loader2,
  Upload,
  X
} from 'lucide-react'
import type {
  ArquivoCsv,
  ObjetoBanco,
  OpcoesCsv,
  PreviaCsv,
  ProgressoImportacaoCsv,
  ResultadoImportacaoCsv
} from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { formatarDuracao } from '../lib/estimativa-progresso'
import { useI18n } from '../i18n'

interface ConexaoUI {
  perfilId: string
  nome: string
}

interface Props {
  conexoes: ConexaoUI[]
  perfilInicial?: string
  bancoInicial?: string
  aoConcluir: (perfilId: string, banco: string, tabela: string) => void
  aoFechar: () => void
}

const OPCOES_INICIAIS: OpcoesCsv = {
  delimitador: '',
  cabecalho: true,
  nuloVazio: true,
  codificacao: 'utf8',
  truncar: false,
  criarTabela: true,
  tipoAuto: true,
  pararNoErro: true
}

function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function nomeTabelaSugerido(nomeArquivo: string): string {
  return nomeArquivo
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

export default function DialogoImportarCsv({
  conexoes,
  perfilInicial,
  bancoInicial,
  aoConcluir,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [arquivo, setArquivo] = useState<ArquivoCsv | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  const [perfilDestino, setPerfilDestino] = useState(
    perfilInicial ?? conexoes[0]?.perfilId ?? ''
  )
  const [bancos, setBancos] = useState<string[]>([])
  const [banco, setBanco] = useState(bancoInicial ?? '')
  const [tabelas, setTabelas] = useState<string[]>([])
  const [tabela, setTabela] = useState('')
  const [novaTabela, setNovaTabela] = useState('')
  const [opcoes, setOpcoes] = useState<OpcoesCsv>(OPCOES_INICIAIS)

  const [previa, setPrevia] = useState<PreviaCsv | null>(null)
  const [carregandoPrevia, setCarregandoPrevia] = useState(false)
  const [previaErro, setPreviaErro] = useState<string | null>(null)

  const [importando, setImportando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [progresso, setProgresso] = useState<ProgressoImportacaoCsv | null>(
    null
  )
  const [iniciadoEm, setIniciadoEm] = useState<number | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacaoCsv | null>(
    null
  )
  const [erro, setErro] = useState<string | null>(null)

  const definir = useCallback((mudanca: Partial<OpcoesCsv>) => {
    setOpcoes((atuais) => ({ ...atuais, ...mudanca }))
  }, [])

  /* --------------------------------- conexões -------------------------------- */

  useEffect(() => {
    let ativo = true
    if (!perfilDestino) {
      setBancos([])
      return
    }
    desembrulhar(window.ohMySql.schema.bancos(perfilDestino))
      .then((lista) => {
        if (!ativo) return
        setBancos(lista)
        setBanco((atual) => atual || lista[0] || '')
      })
      .catch(() => {
        if (ativo) setBancos([])
      })
    return () => {
      ativo = false
    }
  }, [perfilDestino])

  useEffect(() => {
    let ativo = true
    if (!perfilDestino || !banco) {
      setTabelas([])
      return
    }
    desembrulhar(window.ohMySql.schema.objetos(perfilDestino, banco))
      .then((objetos: ObjetoBanco[]) => {
        if (!ativo) return
        setTabelas(
          objetos
            .filter((objeto) => objeto.tipo === 'tabela')
            .map((objeto) => objeto.nome)
            .sort()
        )
      })
      .catch(() => {
        if (ativo) setTabelas([])
      })
    return () => {
      ativo = false
    }
  }, [perfilDestino, banco])

  useEffect(() => {
    setTabela('')
    setNovaTabela('')
  }, [perfilDestino, banco])

  /* --------------------------------- prévia --------------------------------- */

  const carregarPrevia = useCallback(async () => {
    if (!arquivo) return
    setCarregandoPrevia(true)
    setPreviaErro(null)
    try {
      const dados = await desembrulhar(
        window.ohMySql.importar.previaCsv({
          caminho: arquivo.caminho,
          codificacao: opcoes.codificacao,
          delimitador: opcoes.delimitador || undefined,
          cabecalho: opcoes.cabecalho,
          linhas: 12
        })
      )
      setPrevia(dados)
      if (!opcoes.delimitador) {
        setOpcoes((atuais) => ({ ...atuais, delimitador: dados.delimitador }))
      }
    } catch (falha) {
      setPrevia(null)
      setPreviaErro(mensagemDe(falha))
    } finally {
      setCarregandoPrevia(false)
    }
  }, [arquivo, opcoes.codificacao, opcoes.delimitador, opcoes.cabecalho])

  useEffect(() => {
    if (!arquivo) return
    void carregarPrevia()
    // Recarrega quando o arquivo ou as opções de leitura mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivo?.caminho, opcoes.codificacao, opcoes.delimitador, opcoes.cabecalho])

  useEffect(() => window.ohMySql.importar.aoProgressoCsv(setProgresso), [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !importando) aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, importando])

  /* --------------------------------- ações ---------------------------------- */

  async function escolher(): Promise<void> {
    if (escolhendo || importando) return
    setEscolhendo(true)
    setErro(null)
    try {
      const escolhido = await desembrulhar(
        window.ohMySql.importar.escolherArquivoCsv()
      )
      if (escolhido) {
        setArquivo(escolhido)
        setResultado(null)
        setPrevia(null)
        const sugerida = nomeTabelaSugerido(escolhido.nome)
        setNovaTabela(sugerida)
      }
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setEscolhendo(false)
    }
  }

  const destino = novaTabela.trim() ? novaTabela.trim() : tabela
  const tabelaExiste = Boolean(tabela) && !novaTabela.trim()

  async function importar(): Promise<void> {
    if (importando) return
    if (!arquivo) {
      setErro(t('import.noFile'))
      return
    }
    if (!perfilDestino || !banco) {
      setErro(t('import.noConnection'))
      return
    }
    if (!destino) {
      setErro(t('import.csv.noTable'))
      return
    }

    setImportando(true)
    setErro(null)
    setResultado(null)
    setIniciadoEm(Date.now())
    setProgresso({
      etapa: 'lendo',
      bytes: 0,
      total: arquivo.tamanho,
      linhas: 0
    })

    try {
      const resposta = await desembrulhar(
        window.ohMySql.importar.csv({
          perfilId: perfilDestino,
          banco,
          tabela: destino,
          caminho: arquivo.caminho,
          opcoes: {
            ...opcoes,
            delimitador: opcoes.delimitador || previa?.delimitador || ',',
            // Tabela nova já é criada pelo importador; "criar" fica implícito.
            criarTabela: !tabelaExiste,
            truncar: tabelaExiste ? opcoes.truncar : false
          }
        })
      )
      setResultado(resposta)
      if (!resposta.cancelado) aoConcluir(perfilDestino, banco, destino)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setImportando(false)
      setCancelando(false)
      setProgresso(null)
      setIniciadoEm(null)
    }
  }

  async function cancelar(): Promise<void> {
    setCancelando(true)
    await window.ohMySql.importar.cancelarCsv(perfilDestino)
  }

  const textoProgresso = (): string => {
    if (!progresso) return t('import.csv.preparing')
    if (progresso.etapa === 'finalizando') return t('dump.finishing')
    if (progresso.etapa === 'cancelado') return t('dump.canceled')

    const partes = [
      t('import.csv.rowsDone', { n: progresso.linhas.toLocaleString() })
    ]
    if (progresso.total > 0) {
      const porcento = Math.min(
        100,
        Math.round((progresso.bytes / progresso.total) * 100)
      )
      partes.push(`${porcento}%`)
      partes.push(
        `${tamanho(progresso.bytes)} / ${tamanho(progresso.total)}`
      )
    }
    return partes.join(' · ')
  }

  // ETA da importação é por bytes (o total de linhas é desconhecido).
  const etaCsv = (): string | null => {
    if (!iniciadoEm || !progresso || progresso.bytes <= 0) return null
    if (!progresso.total || progresso.bytes >= progresso.total) return null
    const decorrido = (Date.now() - iniciadoEm) / 1000
    if (decorrido < 0.6) return null
    const taxa = progresso.bytes / decorrido
    const restante = (progresso.total - progresso.bytes) / taxa
    return restante < 60
      ? t('dump.etaLessThanMinute')
      : t('dump.eta', { tempo: formatarDuracao(restante) })
  }

  const colunasCabecalho = previa?.colunas ?? []

  const rotuloBotao = importando
    ? t('import.csv.importing')
    : t('import.csv.import')

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !importando) aoFechar()
      }}
    >
      <div className="flex h-[min(92vh,780px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <FileSpreadsheet size={17} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('import.csv.title')}</h2>
            <p className="truncate text-[11px] text-suave">
              {t('import.csv.subtitle')}
            </p>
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

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {/* arquivo */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void escolher()}
              disabled={escolhendo || importando}
              className="flex items-center gap-1.5 rounded-md border border-borda px-3 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
            >
              {escolhendo ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <FileSpreadsheet size={12} />
              )}
              {t('import.csv.chooseFile')}
            </button>
            {arquivo ? (
              <span className="min-w-0 truncate text-[11px]">
                <span className="font-medium">{arquivo.nome}</span>
                <span className="ml-2 text-suave">
                  {tamanho(arquivo.tamanho)}
                </span>
              </span>
            ) : (
              <span className="text-[11px] text-suave/70">
                {t('import.csv.noFile')}
              </span>
            )}
          </div>

          {/* destino */}
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-suave/70">
              {t('import.connection')}
              <select
                value={perfilDestino}
                onChange={(evento) => setPerfilDestino(evento.target.value)}
                disabled={importando}
                className="rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] normal-case tracking-normal text-texto outline-none focus:border-marca"
              >
                {conexoes.map((conexao) => (
                  <option key={conexao.perfilId} value={conexao.perfilId}>
                    {conexao.nome}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-suave/70">
              {t('import.database')}
              <select
                value={banco}
                onChange={(evento) => setBanco(evento.target.value)}
                disabled={importando}
                className="rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] normal-case tracking-normal text-texto outline-none focus:border-marca"
              >
                <option value="">—</option>
                {bancos.map((nome) => (
                  <option key={nome} value={nome}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-suave/70">
              {t('import.csv.table')}
              <select
                value={tabela}
                onChange={(evento) => {
                  setTabela(evento.target.value)
                  if (evento.target.value) setNovaTabela('')
                }}
                disabled={importando || Boolean(novaTabela.trim())}
                className="rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] normal-case tracking-normal text-texto outline-none focus:border-marca disabled:opacity-50"
              >
                <option value="">{t('import.csv.newTable')}</option>
                {tabelas.map((nome) => (
                  <option key={nome} value={nome}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-suave/70">
              {t('import.csv.newTableName')}
              <input
                value={novaTabela}
                onChange={(evento) => {
                  setNovaTabela(evento.target.value)
                  if (evento.target.value) setTabela('')
                }}
                disabled={importando}
                placeholder={arquivo ? nomeTabelaSugerido(arquivo.nome) : 'tabela'}
                className="rounded-md border border-borda bg-fundo px-2 py-1.5 font-mono text-[11px] normal-case tracking-normal text-texto outline-none focus:border-marca"
              />
            </label>
          </div>

          {/* opções */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-suave/70">
              {t('import.csv.delimiter')}
              <select
                value={opcoes.delimitador}
                onChange={(evento) => definir({ delimitador: evento.target.value })}
                disabled={importando}
                className="rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] normal-case tracking-normal text-texto outline-none focus:border-marca"
              >
                <option value="">{t('import.csv.auto')}</option>
                <option value=",">,</option>
                <option value=";">;</option>
                <option value={'\t'}>Tab</option>
                <option value="|">|</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wide text-suave/70">
              {t('import.csv.encoding')}
              <select
                value={opcoes.codificacao}
                onChange={(evento) =>
                  definir({
                    codificacao:
                      evento.target.value === 'latin1' ? 'latin1' : 'utf8'
                  })
                }
                disabled={importando}
                className="rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] normal-case tracking-normal text-texto outline-none focus:border-marca"
              >
                <option value="utf8">UTF-8</option>
                <option value="latin1">Latin-1 / Windows-1252</option>
              </select>
            </label>

            <Caixa
              rotulo={t('import.csv.header')}
              marcado={opcoes.cabecalho}
              aoMudar={(valor) => definir({ cabecalho: valor })}
              desabilitado={importando}
            />
            <Caixa
              rotulo={t('import.csv.emptyNull')}
              marcado={opcoes.nuloVazio}
              aoMudar={(valor) => definir({ nuloVazio: valor })}
              desabilitado={importando}
            />
            <Caixa
              rotulo={t('import.csv.autoTypes')}
              marcado={opcoes.tipoAuto}
              aoMudar={(valor) => definir({ tipoAuto: valor })}
              desabilitado={importando || tabelaExiste}
            />
            <Caixa
              rotulo={t('import.csv.stopOnError')}
              marcado={opcoes.pararNoErro}
              aoMudar={(valor) => definir({ pararNoErro: valor })}
              desabilitado={importando}
            />
            {tabelaExiste && (
              <Caixa
                rotulo={t('import.csv.truncate')}
                marcado={opcoes.truncar}
                aoMudar={(valor) => definir({ truncar: valor })}
                desabilitado={importando}
                perigo
              />
            )}
          </div>

          {/* prévia */}
          <div className="mt-3 rounded-lg border border-borda bg-fundo/40">
            <div className="flex flex-wrap items-center gap-2 border-b border-borda px-3 py-2 text-[10px] text-suave/70">
              <span className="font-semibold uppercase tracking-wide">
                {t('import.csv.preview')}
              </span>
              {carregandoPrevia && <Loader2 size={11} className="animate-spin" />}
              {previa && (
                <>
                  <span>
                    {t('import.csv.detected', {
                      separador:
                        previa.delimitador === '\t'
                          ? 'Tab'
                          : previa.delimitador
                    })}
                  </span>
                  <span>
                    {t('import.csv.columns', { n: previa.totalColunas })}
                  </span>
                  {previa.cabecalho && (
                    <span>{t('import.csv.headerDetected')}</span>
                  )}
                </>
              )}
            </div>

            {previaErro && (
              <p className="px-3 py-3 text-[11px] text-erro">{previaErro}</p>
            )}

            {!previaErro && previa && previa.linhas.length > 0 && (
              <div className="max-h-56 overflow-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead className="sticky top-0 bg-painel2 text-[10px] uppercase tracking-wide text-suave">
                    <tr>
                      {colunasCabecalho.map((nome, indice) => (
                        <th
                          key={`${nome}-${indice}`}
                          className="border-b border-r border-borda px-2 py-1 text-left font-semibold"
                        >
                          {nome}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previa.linhas.slice(0, 8).map((linha, indiceLinha) => (
                      <tr key={indiceLinha} className="odd:bg-painel/40">
                        {colunasCabecalho.map((_, indice) => (
                          <td
                            key={indice}
                            className="max-w-[18rem] truncate border-b border-r border-borda/60 px-2 py-0.5 font-mono"
                            title={linha[indice] ?? ''}
                          >
                            {linha[indice] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!previaErro && previa && previa.linhas.length === 0 && (
              <p className="px-3 py-3 text-[11px] text-suave">
                {t('import.csv.noRows')}
              </p>
            )}
          </div>
        </div>

        <footer className="border-t border-borda px-5 py-3">
          {erro && (
            <p className="mb-2 rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
              {erro}
            </p>
          )}

          {importando && (
            <div className="mb-2 flex items-center gap-2 text-[11px] text-suave">
              <Loader2 size={13} className="animate-spin text-marca" />
              <span className="min-w-0 flex-1 truncate">
                {textoProgresso()}
                {etaCsv() ? ` · ${etaCsv()}` : ''}
              </span>
              <button
                onClick={() => void cancelar()}
                disabled={cancelando}
                className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-erro hover:text-erro disabled:opacity-50"
              >
                {cancelando ? t('dump.canceling') : t('import.csv.cancel')}
              </button>
            </div>
          )}

          {resultado && (
            <div
              className={`mb-2 rounded-md border px-3 py-2 text-[11px] ${
                resultado.erros.length > 0
                  ? 'border-alerta/40 bg-alerta/10 text-alerta'
                  : 'border-ok/40 bg-ok/10 text-ok'
              }`}
            >
              <p className="flex items-center gap-1.5">
                {resultado.erros.length > 0 ? (
                  <AlertTriangle size={12} />
                ) : (
                  <Check size={12} />
                )}
                {t('import.csv.done', {
                  linhas: resultado.linhas.toLocaleString(),
                  tabela: `${resultado.banco}.${resultado.tabela}`
                })}
                {resultado.criada ? ` · ${t('import.csv.created')}` : ''}
              </p>
              {resultado.erros.length > 0 && (
                <ul className="ml-4 mt-1 max-h-24 list-disc overflow-auto">
                  {resultado.erros.map((mensagem, indice) => (
                    <li key={indice}>{mensagem}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              onClick={aoFechar}
              disabled={importando}
              className="rounded-md border border-borda px-3 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
            >
              {t('form.close')}
            </button>
            <button
              onClick={() => void importar()}
              disabled={importando || !arquivo || !destino || !banco}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3 py-1.5 text-[11px] font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-40"
            >
              {importando ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Upload size={12} />
              )}
              {rotuloBotao}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

function Caixa({
  rotulo,
  marcado,
  aoMudar,
  desabilitado,
  perigo
}: {
  rotulo: string
  marcado: boolean
  aoMudar: (valor: boolean) => void
  desabilitado?: boolean
  perigo?: boolean
}): JSX.Element {
  return (
    <label
      className={`flex items-center gap-1.5 whitespace-nowrap text-[11px] normal-case tracking-normal ${
        perigo ? 'text-alerta' : 'text-suave'
      } ${desabilitado ? 'opacity-50' : ''}`}
    >
      <input
        type="checkbox"
        checked={marcado}
        onChange={(evento) => aoMudar(evento.target.checked)}
        disabled={desabilitado}
        className="size-3.5 accent-[var(--marca)]"
      />
      {rotulo}
    </label>
  )
}
