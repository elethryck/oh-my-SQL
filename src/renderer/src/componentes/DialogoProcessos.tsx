import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX
} from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CircleCheck,
  CircleX,
  Loader2,
  RefreshCw,
  Search,
  Square,
  X
} from 'lucide-react'
import { filtrarProcessos, sqlKillProcesso } from '@shared/processos'
import type {
  ProcessoLista,
  ResultadoKillProcesso,
  TipoKillProcesso
} from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  conexaoId: string
  nomeConexao?: string
  producao?: boolean
  /** threadId da sessão principal desta conexão (marcada na lista). */
  threadIdAtual?: number
  aoFechar: () => void
}

interface ConfirmacaoKill {
  tipo: TipoKillProcesso
  processo: ProcessoLista
}

const BOTAO =
  'flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:cursor-default disabled:opacity-40 disabled:hover:border-borda disabled:hover:text-suave'
const BOTAO_PERIGO =
  'flex items-center gap-1.5 rounded-md border border-erro/40 bg-erro/10 px-2.5 py-1.5 text-[11px] font-medium text-erro transition hover:bg-erro/20 disabled:cursor-default disabled:opacity-40'

export default function DialogoProcessos({
  conexaoId,
  nomeConexao,
  producao,
  threadIdAtual,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [processos, setProcessos] = useState<ProcessoLista[]>([])
  const [carregando, setCarregando] = useState(true)
  const [atualizando, setAtualizando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState('')
  const [ocultarSleep, setOcultarSleep] = useState(false)
  const [autoAtualizar, setAutoAtualizar] = useState(false)
  const [selecionadoId, setSelecionadoId] = useState<number | null>(null)
  const [confirmacao, setConfirmacao] = useState<ConfirmacaoKill | null>(null)
  const [confirmadoProducao, setConfirmadoProducao] = useState(false)
  const [executando, setExecutando] = useState(false)
  const [resultadoKill, setResultadoKill] = useState<ResultadoKillProcesso | null>(
    null
  )

  const inicioRef = useRef(false)
  const pedidoRef = useRef(0)

  const carregar = useCallback(
    async (silencioso = false): Promise<void> => {
      const pedido = ++pedidoRef.current
      if (silencioso) setAtualizando(true)
      else setCarregando(true)
      setErro(null)
      try {
        const lista = await desembrulhar(
          window.ohMySql.processos.listar(conexaoId)
        )
        if (pedido !== pedidoRef.current) return
        setProcessos(lista)
        setSelecionadoId((atual) =>
          atual !== null && lista.some((processo) => processo.id === atual)
            ? atual
            : null
        )
      } catch (falha) {
        if (pedido === pedidoRef.current) setErro(mensagemDe(falha))
      } finally {
        if (pedido === pedidoRef.current) {
          setCarregando(false)
          setAtualizando(false)
        }
      }
    },
    [conexaoId]
  )

  useEffect(() => {
    if (inicioRef.current) return
    inicioRef.current = true
    void carregar()
  }, [carregar])

  useEffect(() => {
    if (!autoAtualizar) return
    const timer = window.setInterval(() => {
      if (executando || confirmacao) return
      void carregar(true)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [autoAtualizar, carregar, executando, confirmacao])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      if (confirmacao) {
        evento.preventDefault()
        if (!executando) setConfirmacao(null)
        return
      }
      if (!executando) {
        evento.preventDefault()
        aoFechar()
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, confirmacao, executando])

  const processosVisiveis = useMemo(
    () => filtrarProcessos(processos, filtro, ocultarSleep),
    [processos, filtro, ocultarSleep]
  )

  const selecionado = useMemo(
    () =>
      selecionadoId === null
        ? null
        : processos.find((processo) => processo.id === selecionadoId) ?? null,
    [processos, selecionadoId]
  )

  const temProgresso = useMemo(
    () => processos.some((processo) => processo.progresso !== null),
    [processos]
  )

  const ocupado = carregando || executando

  function recarregar(): void {
    if (ocupado) return
    setResultadoKill(null)
    void carregar(false)
  }

  function pedirKill(tipo: TipoKillProcesso): void {
    if (!selecionado || executando) return
    setConfirmadoProducao(false)
    setConfirmacao({ tipo, processo: selecionado })
  }

  async function executarKill(): Promise<void> {
    if (!confirmacao || executando) return
    const { tipo, processo } = confirmacao
    setConfirmacao(null)
    setExecutando(true)
    setErro(null)
    setResultadoKill(null)
    try {
      const resposta = await desembrulhar(
        window.ohMySql.processos.matar({
          conexaoId,
          id: processo.id,
          tipo,
          confirmadoProducao: producao === true && confirmadoProducao
        })
      )
      setResultadoKill(resposta)
      await carregar(true)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExecutando(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 p-4"
      data-processos
      onMouseDown={(evento) => {
        if (
          evento.target === evento.currentTarget &&
          !executando &&
          !confirmacao
        ) {
          aoFechar()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('processlist.title')}
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
          <Activity size={17} className="shrink-0 text-marca" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold">
                {t('processlist.title')}
              </h2>
              {producao && (
                <span className="shrink-0 rounded border border-erro/40 bg-erro/10 px-1.5 py-0.5 text-[9px] font-semibold text-erro">
                  {t('conn.productionBadge')}
                </span>
              )}
            </div>
            <p className="truncate text-[10px] text-suave">
              {[nomeConexao, 'SHOW FULL PROCESSLIST']
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-processos-recarregar
              onClick={recarregar}
              disabled={ocupado}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('processlist.refresh')}
              aria-label={t('processlist.refresh')}
            >
              <RefreshCw
                size={14}
                className={atualizando ? 'animate-spin' : ''}
              />
            </button>
            <button
              type="button"
              data-processos-fechar
              onClick={aoFechar}
              disabled={executando}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('processlist.close')}
              aria-label={t('processlist.close')}
            >
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-borda px-5 py-2.5">
          <div className="relative min-w-[180px] max-w-[300px] flex-1">
            <Search
              size={12}
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-suave"
            />
            <input
              data-processos-filtro
              value={filtro}
              onChange={(evento) => setFiltro(evento.target.value)}
              disabled={carregando}
              placeholder={t('processlist.searchPlaceholder')}
              className="h-8 w-full rounded-md border border-borda bg-fundo pl-7 pr-7 text-xs text-texto outline-none transition focus:border-marca disabled:opacity-50"
            />
            {filtro && (
              <button
                type="button"
                onClick={() => setFiltro('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('processlist.clearFilter')}
                aria-label={t('processlist.clearFilter')}
              >
                <X size={12} />
              </button>
            )}
          </div>

          <label className="flex items-center gap-1.5 text-[10.5px] text-suave">
            <input
              type="checkbox"
              data-processos-ocultar-sleep
              checked={ocultarSleep}
              onChange={(evento) => setOcultarSleep(evento.target.checked)}
              className="size-3.5 accent-[var(--marca)]"
            />
            {t('processlist.hideSleep')}
          </label>

          <label className="flex items-center gap-1.5 text-[10.5px] text-suave">
            <input
              type="checkbox"
              data-processos-auto
              checked={autoAtualizar}
              onChange={(evento) => setAutoAtualizar(evento.target.checked)}
              className="size-3.5 accent-[var(--marca)]"
            />
            {t('processlist.autoRefresh')}
          </label>

          <span className="ml-auto font-mono text-[10px] text-suave">
            {t('processlist.count', {
              visiveis: processosVisiveis.length,
              total: processos.length
            })}
          </span>
        </div>

        {erro && (
          <div className="flex shrink-0 items-start gap-2 border-b border-erro/40 bg-erro/10 px-5 py-2 text-[11px] text-erro">
            <AlertCircle size={13} className="mt-0.5 shrink-0" />
            <span className="break-words">{erro}</span>
          </div>
        )}

        {resultadoKill && (
          <div
            data-processos-resultado
            className="flex shrink-0 items-start gap-2 border-b border-ok/40 bg-ok/5 px-5 py-2 text-[11px] text-ok"
          >
            <CircleCheck size={13} className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium">
                {t('processlist.killDone', { sql: resultadoKill.sql })}
              </p>
              {resultadoKill.mensagens.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[10px] leading-snug text-alerta">
                  {resultadoKill.mensagens.map((mensagem, indice) => (
                    <li key={indice} className="break-words">
                      {mensagem}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {executando && (
          <div
            data-processos-executando
            className="flex shrink-0 items-center gap-2 border-b border-borda bg-painel2/60 px-5 py-2 text-[11px] text-suave"
          >
            <Loader2 size={13} className="animate-spin text-marca" />
            {t('processlist.running')}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {carregando ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-[11px] text-suave">
              <Loader2 size={18} className="animate-spin text-marca" />
              {t('processlist.loading')}
            </div>
          ) : processos.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-[11px] text-suave">
              {t('processlist.empty')}
            </div>
          ) : processosVisiveis.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-[11px] text-suave">
              {t('processlist.noMatch')}
            </div>
          ) : (
            <table className="w-full min-w-[820px] table-fixed border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-painel2 text-[10px] uppercase tracking-wide text-suave">
                <tr className="border-b border-borda">
                  <th className="w-[68px] px-2 py-2 font-medium">
                    {t('processlist.col.id')}
                  </th>
                  <th className="w-[88px] px-2 py-2 font-medium">
                    {t('processlist.col.user')}
                  </th>
                  <th className="w-[112px] px-2 py-2 font-medium">
                    {t('processlist.col.host')}
                  </th>
                  <th className="w-[84px] px-2 py-2 font-medium">
                    {t('processlist.col.db')}
                  </th>
                  <th className="w-[82px] px-2 py-2 font-medium">
                    {t('processlist.col.command')}
                  </th>
                  <th className="w-[58px] px-2 py-2 text-right font-medium">
                    {t('processlist.col.time')}
                  </th>
                  <th className="w-[100px] px-2 py-2 font-medium">
                    {t('processlist.col.state')}
                  </th>
                  {temProgresso && (
                    <th className="w-[58px] px-2 py-2 text-right font-medium">
                      {t('processlist.col.progress')}
                    </th>
                  )}
                  <th className="px-2 py-2 font-medium">
                    {t('processlist.col.info')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {processosVisiveis.map((processo) => {
                  const ativo = processo.id === selecionadoId
                  const infoLinha = processo.info
                    ? processo.info.replace(/\s+/g, ' ')
                    : null
                  return (
                    <tr
                      key={processo.id}
                      data-processo-id={processo.id}
                      data-processo-selecionado={ativo ? 'true' : 'false'}
                      aria-selected={ativo}
                      onClick={() => {
                        if (!executando) setSelecionadoId(processo.id)
                      }}
                      className={`cursor-pointer border-b border-borda/50 align-top transition ${
                        ativo
                          ? 'bg-marca/10 text-texto'
                          : 'hover:bg-painel2/40'
                      } ${executando ? 'cursor-default' : ''}`}
                    >
                      <td className="px-2 py-2 font-mono text-[10px] text-suave">
                        <span className="inline-flex items-center gap-1">
                          {processo.id}
                          {processo.id === threadIdAtual && (
                            <span
                              className="size-1.5 rounded-full bg-marca"
                              title={t('processlist.currentConnection')}
                            />
                          )}
                        </span>
                      </td>
                      <td className="truncate px-2 py-2 text-texto" title={processo.usuario}>
                        {processo.usuario || '—'}
                      </td>
                      <td className="truncate px-2 py-2 text-suave" title={processo.host}>
                        {processo.host || '—'}
                      </td>
                      <td className="truncate px-2 py-2 text-suave" title={processo.banco ?? '—'}>
                        {processo.banco ?? '—'}
                      </td>
                      <td className="truncate px-2 py-2 text-texto" title={processo.comando}>
                        {processo.comando || '—'}
                      </td>
                      <td className="truncate px-2 py-2 text-right font-mono text-[10px] text-suave">
                        {processo.tempo}
                      </td>
                      <td className="truncate px-2 py-2 text-suave" title={processo.estado}>
                        {processo.estado || '—'}
                      </td>
                      {temProgresso && (
                        <td className="truncate px-2 py-2 text-right font-mono text-[10px] text-suave">
                          {processo.progresso === null
                            ? '—'
                            : `${processo.progresso}%`}
                        </td>
                      )}
                      <td
                        className="truncate px-2 py-2 font-mono text-[10px] text-suave"
                        title={processo.info ?? undefined}
                      >
                        {infoLinha ?? '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-start gap-3 border-t border-borda bg-fundo/40 px-5 py-3">
          {!selecionado ? (
            <p className="my-2 text-[11px] text-suave">
              {t('processlist.selectHint')}
            </p>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-texto">
                  <span className="font-mono">
                    #{selecionado.id}
                  </span>
                  <span>
                    {selecionado.usuario}@{selecionado.host}
                  </span>
                  {selecionado.banco && (
                    <span className="text-suave">· {selecionado.banco}</span>
                  )}
                  {selecionado.id === threadIdAtual && (
                    <span className="rounded border border-marca/40 bg-marca/10 px-1 py-0.5 text-[9px] font-medium text-marca">
                      {t('processlist.currentConnection')}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-suave">
                  {[selecionado.comando, `${selecionado.tempo}s`, selecionado.estado]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {selecionado.info && (
                  <pre className="mt-1.5 max-h-20 overflow-auto whitespace-pre-wrap break-words rounded-md border border-borda bg-painel px-2 py-1.5 font-mono text-[10px] leading-snug text-texto">
                    {selecionado.info}
                  </pre>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-processos-kill="query"
                  disabled={ocupado}
                  onClick={() => pedirKill('query')}
                  title={t('processlist.killQueryHint')}
                  className={BOTAO}
                >
                  <Square size={11} />
                  {t('processlist.killQuery')}
                </button>
                <button
                  type="button"
                  data-processos-kill="conexao"
                  disabled={ocupado}
                  onClick={() => pedirKill('conexao')}
                  title={t('processlist.killConnectionHint')}
                  className={BOTAO_PERIGO}
                >
                  <CircleX size={12} />
                  {t('processlist.killConnection')}
                </button>
              </div>
            </>
          )}
        </footer>
      </div>

      {confirmacao && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          data-processos-confirmacao
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget && !executando) {
              setConfirmacao(null)
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={t('processlist.confirm.title')}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
          >
            <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
              <AlertTriangle size={16} className="shrink-0 text-alerta" />
              <h3 className="text-sm font-semibold">
                {t('processlist.confirm.title')}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmacao(null)}
                disabled={executando}
                className="ml-auto grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
                aria-label={t('processlist.close')}
                title={t('processlist.close')}
              >
                <X size={15} />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[12px] leading-relaxed text-suave">
              {producao && (
                <div className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-erro">
                  {t('processlist.confirm.production')}
                </div>
              )}
              <p>
                {t(
                  confirmacao.tipo === 'query'
                    ? 'processlist.confirm.query'
                    : 'processlist.confirm.conexao',
                  { id: confirmacao.processo.id }
                )}
              </p>
              {confirmacao.processo.id === threadIdAtual && (
                <div className="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-[11px] text-alerta">
                  {t('processlist.confirm.currentConnection')}
                </div>
              )}
              <div className="rounded-md border border-borda bg-fundo px-3 py-2 text-[11px]">
                <p className="font-mono text-texto">
                  #{confirmacao.processo.id} · {confirmacao.processo.usuario}@
                  {confirmacao.processo.host}
                  {confirmacao.processo.banco
                    ? ` · ${confirmacao.processo.banco}`
                    : ''}
                </p>
                <p className="mt-0.5 text-suave">
                  {[
                    confirmacao.processo.comando,
                    `${confirmacao.processo.tempo}s`,
                    confirmacao.processo.estado
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {confirmacao.processo.info && (
                  <pre className="mt-1.5 max-h-24 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-snug text-texto">
                    {confirmacao.processo.info}
                  </pre>
                )}
              </div>
              <pre className="overflow-x-auto rounded-md border border-erro/40 bg-fundo px-2.5 py-2 font-mono text-[11px] leading-snug text-erro">
                {sqlKillProcesso(
                  confirmacao.tipo,
                  confirmacao.processo.id
                )}
              </pre>
              {producao && (
                <label className="flex items-start gap-2 rounded-md border border-borda bg-fundo px-3 py-2 text-[11px] text-texto">
                  <input
                    type="checkbox"
                    data-processos-producao-ack
                    checked={confirmadoProducao}
                    onChange={(evento) =>
                      setConfirmadoProducao(evento.target.checked)
                    }
                    className="mt-0.5 size-3.5 accent-[var(--marca)]"
                  />
                  {t('processlist.confirm.productionAck')}
                </label>
              )}
            </div>
            <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-borda px-5 py-3">
              <button
                type="button"
                onClick={() => setConfirmacao(null)}
                disabled={executando}
                className={BOTAO}
              >
                {t('processlist.confirm.cancel')}
              </button>
              <button
                type="button"
                data-processos-confirmar-kill
                onClick={() => void executarKill()}
                disabled={
                  executando ||
                  (producao === true && !confirmadoProducao)
                }
                className="flex items-center gap-1.5 rounded-md border border-erro/60 bg-erro/15 px-3.5 py-1.5 text-[11px] font-medium text-erro transition hover:bg-erro/25 disabled:cursor-default disabled:opacity-40"
              >
                {t('processlist.confirm.run')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
