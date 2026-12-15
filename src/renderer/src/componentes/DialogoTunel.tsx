import { useEffect, useState, type JSX } from 'react'
import { Cable, Check, Copy, Loader2, X } from 'lucide-react'
import type { EncaminhamentoAtivo, EncaminhamentoSsh } from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { TUNEL_HOST_PADRAO, TUNEL_PORTA_PADRAO } from '@shared/tunel'
import { useI18n } from '../i18n'

interface Props {
  conexaoId: string
  perfilId: string
  /** Endereço/porta configurados no perfil para a exposição automática. */
  padrao?: Endpoint
  /** Banco do perfil: destino sugerido do túnel manual. */
  destinoPadrao?: Endpoint
  /** Motivo da falha ao expor automaticamente; o diálogo abre com ele visível. */
  erroInicial?: string
  /** Encaminhamentos pré-cadastrados do perfil (lista com liga/desliga). */
  registrados?: EncaminhamentoSsh[]
  ativosRegistrados?: EncaminhamentoAtivo[]
  errosRegistrados?: Array<{ id: string; mensagem: string }>
  aoAlternarRegistrado?: (id: string, ligar: boolean) => Promise<void>
  aoFechar: () => void
  aoMudar: (
    endpoint: { host: string; porta: number } | null,
    detalhe?: import('@shared/tipos').EncaminhamentoAtivo | null
  ) => void
}

interface Endpoint {
  host: string
  porta: number
}

export default function DialogoTunel({
  conexaoId,
  perfilId,
  padrao,
  destinoPadrao,
  erroInicial,
  registrados,
  ativosRegistrados,
  errosRegistrados,
  aoAlternarRegistrado,
  aoFechar,
  aoMudar
}: Props): JSX.Element {
  const { t } = useI18n()
  const chave = `oh-my-sql:tunel:${perfilId}`
  const salvo = (() => {
    try {
      return JSON.parse(localStorage.getItem(chave) ?? 'null') as Endpoint | null
    } catch {
      return null
    }
  })()

  // Sem falha, mantém o último endereço usado manualmente; com falha, começa
  // pelo que está no perfil para o usuário só ajustar a porta.
  const inicial = erroInicial ? (padrao ?? salvo) : (salvo ?? padrao)
  const [host, setHost] = useState(inicial?.host ?? TUNEL_HOST_PADRAO)
  const [porta, setPorta] = useState(String(inicial?.porta ?? TUNEL_PORTA_PADRAO))
  const salvoCompleto = salvo as (Endpoint & {
    destinoHost?: string
    destinoPorta?: number
  }) | null
  const [destinoHost, setDestinoHost] = useState(
    salvoCompleto?.destinoHost ?? destinoPadrao?.host ?? ''
  )
  const [destinoPorta, setDestinoPorta] = useState(
    String(salvoCompleto?.destinoPorta ?? destinoPadrao?.porta ?? '')
  )
  const [ativo, setAtivo] = useState<Endpoint | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    let vigente = true

    void window.ohMySql.ssh
      .estadoEncaminhamento(conexaoId)
      .then((resposta) => {
        if (!vigente || !resposta.ok) return
        setAtivo(resposta.dados)
        if (resposta.dados) {
          setHost(resposta.dados.host)
          setPorta(String(resposta.dados.porta))
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (vigente) setCarregando(false)
      })

    return () => {
      vigente = false
    }
  }, [conexaoId])

  async function ativar(): Promise<void> {
    const numero = Number(porta)
    const destinoNumero = Number(destinoPorta)
    if (
      !host.trim() ||
      !Number.isInteger(numero) ||
      numero < 1 ||
      numero > 65535 ||
      !destinoHost.trim() ||
      !Number.isInteger(destinoNumero) ||
      destinoNumero < 1 ||
      destinoNumero > 65535
    ) {
      setErro(t('ssh.invalidPort'))
      return
    }

    setOcupado(true)
    setErro(null)

    try {
      const endpoint = await desembrulhar(
        window.ohMySql.ssh.iniciarEncaminhamento(conexaoId, {
          host: host.trim(),
          porta: numero,
          destinoHost: destinoHost.trim(),
          destinoPorta: destinoNumero
        })
      )
      setAtivo(endpoint)
      aoMudar(endpoint, {
        id: '__exposicao__',
        tipo: 'L',
        escutaHost: endpoint.host,
        escutaPorta: endpoint.porta,
        portaEscuta: endpoint.porta,
        destinoHost: destinoHost.trim(),
        destinoPorta: destinoNumero
      })
      localStorage.setItem(
        chave,
        JSON.stringify({
          host: host.trim(),
          porta: numero,
          destinoHost: destinoHost.trim(),
          destinoPorta: destinoNumero
        })
      )
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setOcupado(false)
    }
  }

  async function desativar(): Promise<void> {
    setOcupado(true)
    setErro(null)

    try {
      await desembrulhar(window.ohMySql.ssh.pararEncaminhamento(conexaoId))
      setAtivo(null)
      aoMudar(null, null)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setOcupado(false)
    }
  }

  const [ocupadoId, setOcupadoId] = useState<string | null>(null)

  async function alternarRegistrado(item: EncaminhamentoSsh, ativo: boolean): Promise<void> {
    if (!aoAlternarRegistrado) return
    setOcupadoId(item.id)
    setErro(null)
    try {
      await aoAlternarRegistrado(item.id, !ativo)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setOcupadoId(null)
    }
  }

  async function copiar(): Promise<void> {
    if (!ativo) return
    await navigator.clipboard.writeText(`${ativo.host}:${ativo.porta}`).catch(() => undefined)
    setCopiado(true)
    window.setTimeout(() => setCopiado(false), 1500)
  }

  const campo =
    'w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca'

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-6">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Cable size={16} className="text-marca" />
          <h3 className="text-sm font-semibold">{t('ssh.title')}</h3>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('ssh.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-3 px-4 py-3 text-[11px] leading-relaxed text-suave">
          <p>{t('ssh.description')}</p>

          {registrados && registrados.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-semibold text-texto">{t('form.forwards')}</p>
              {registrados.map((item) => {
                const ativoInfo = ativosRegistrados?.find((a) => a.id === item.id)
                const falha = errosRegistrados?.find((e) => e.id === item.id)
                return (
                  <div
                    key={item.id}
                    className="rounded-md border border-borda/60 bg-fundo/40 px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-px font-mono text-[10px] font-semibold ${
                          ativoInfo
                            ? 'bg-ok/15 text-ok'
                            : 'bg-painel2 text-suave'
                        }`}
                      >
                        {item.tipo === 'L' ? t('form.forwardLocal') : t('form.forwardRemote')}
                      </span>
                      <code className="min-w-0 flex-1 truncate font-mono text-xs">
                        <span className="text-suave">{item.escutaHost}:</span>
                        <span className="font-semibold text-ok">
                          {ativoInfo ? ativoInfo.portaEscuta : item.escutaPorta}
                        </span>
                        <span className="text-suave">
                          {' → '}
                          {item.destinoHost}:
                        </span>
                        <span className="font-semibold text-ok">{item.destinoPorta}</span>
                      </code>
                      <button
                        type="button"
                        disabled={!aoAlternarRegistrado || ocupadoId === item.id}
                        onClick={() => void alternarRegistrado(item, Boolean(ativoInfo))}
                        className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition disabled:opacity-50 ${
                          ativoInfo
                            ? 'text-erro hover:bg-erro/10'
                            : 'text-marca hover:bg-marca/10'
                        }`}
                      >
                        {ocupadoId === item.id && (
                          <Loader2 size={11} className="animate-spin" />
                        )}
                        {ativoInfo ? t('ssh.disable') : t('ssh.enable')}
                      </button>
                    </div>
                    {falha && <p className="mt-1 text-[10px] text-erro">{falha.mensagem}</p>}
                    {ativoInfo && item.escutaPorta !== 0 && ativoInfo.portaEscuta !== item.escutaPorta && (
                      <p className="mt-1 text-[10px] text-alerta">
                        {t('ssh.portAdjusted', { porta: String(ativoInfo.portaEscuta) })}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {carregando ? (
            <p className="flex items-center gap-2">
              <Loader2 size={13} className="animate-spin text-marca" />
              {t('ssh.checking')}
            </p>
          ) : ativo ? (
            <div className="rounded-md border border-ok/40 bg-ok/10 p-2.5 text-ok">
              <p className="mb-1 font-semibold">{t('ssh.active')}</p>
              <div className="flex items-center gap-2">
                <code className="rounded bg-fundo/60 px-2 py-1 font-mono text-xs text-texto">
                  {ativo.host}:{ativo.porta}
                </code>
                <button
                  onClick={() => void copiar()}
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-suave transition hover:bg-painel2 hover:text-texto"
                  title={t('ssh.copy')}
                >
                  {copiado ? <Check size={11} /> : <Copy size={11} />}
                  {copiado ? t('ssh.copied') : t('ssh.copy')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-[1fr_120px] gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-suave">
                    {t('ssh.bindHost')}
                  </label>
                  <input
                    className={campo}
                    value={host}
                    onChange={(evento) => setHost(evento.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-suave">
                    {t('ssh.bindPort')}
                  </label>
                  <input
                    className={campo}
                    value={porta}
                    inputMode="numeric"
                    onChange={(evento) => setPorta(evento.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[1fr_120px] gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-suave">
                    {t('form.forwardDestHost')}
                  </label>
                  <input
                    className={campo}
                    value={destinoHost}
                    onChange={(evento) => setDestinoHost(evento.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-suave">
                    {t('form.forwardDestPort')}
                  </label>
                  <input
                    className={campo}
                    value={destinoPorta}
                    inputMode="numeric"
                    onChange={(evento) => setDestinoPorta(evento.target.value)}
                  />
                </div>
              </div>
              <p className="text-[10px] text-suave/80">{t('ssh.portHint')}</p>
              {host.trim() !== '127.0.0.1' && host.trim() !== 'localhost' && (
                <p className="rounded-md border border-alerta/40 bg-alerta/10 p-2 text-[10px] text-alerta">
                  {t('ssh.warning')}
                </p>
              )}
            </>
          )}
          {erro && (
            <p className="rounded-md border border-erro/40 bg-erro/10 p-2 text-erro">
              {erro}
            </p>
          )}

          {erroInicial && !ativo && !erro && (
            <p className="rounded-md border border-erro/40 bg-erro/10 p-2 text-erro">
              {t('ssh.tunnelInactive', { motivo: erroInicial })}
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-borda px-4 py-2.5">
          <button
            onClick={aoFechar}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
          >
            {t('ssh.close')}
          </button>
          {ativo ? (
            <button
              onClick={() => void desativar()}
              disabled={ocupado}
              className="flex items-center gap-1.5 rounded-md border border-erro/50 px-3 py-1.5 text-xs text-erro transition hover:bg-erro/10 disabled:opacity-60"
            >
              {ocupado && <Loader2 size={12} className="animate-spin" />}
              {t('ssh.disable')}
            </button>
          ) : (
            <button
              onClick={() => void ativar()}
              disabled={carregando || ocupado}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
            >
              {ocupado && <Loader2 size={12} className="animate-spin" />}
              {t('ssh.enable')}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
