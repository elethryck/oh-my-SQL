import { useState, type JSX } from 'react'
import { Check, FileKey2, Loader2, ShieldCheck, X } from 'lucide-react'
import type {
  DiagnosticoTls,
  ModoTls,
  TlsConfig
} from '@shared/tipos'
import { mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  tls: TlsConfig
  aoMudar: (mudanca: Partial<TlsConfig>) => void
  /** Abre uma conexão de teste com o perfil atual e devolve o diagnóstico. */
  aoTestar: () => Promise<DiagnosticoTls>
}

const MODOS: ModoTls[] = [
  'desligado',
  'preferir',
  'exigir',
  'verificar_ca',
  'verificar_identidade'
]

const rotulo = 'mb-1 block text-[10px] uppercase tracking-wide text-suave/70'
const campo =
  'w-full rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] outline-none transition focus:border-marca'

/** Seção SSL/TLS do formulário de conexão (modo, CA, mTLS e teste). */
export default function CamposTls({
  tls,
  aoMudar,
  aoTestar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [testando, setTestando] = useState(false)
  const [diagnostico, setDiagnostico] = useState<DiagnosticoTls | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const modo = tls.modo ?? 'desligado'
  const verifica =
    modo === 'verificar_ca' || modo === 'verificar_identidade'
  const ativo = modo !== 'desligado'

  async function escolher(
    tipo: 'ca' | 'certificado' | 'chave'
  ): Promise<void> {
    try {
      const escolhido = await window.ohMySql.conexoes.escolherPem()
      if (!escolhido.ok || !escolhido.dados) return
      const { caminho, nome } = escolhido.dados
      if (tipo === 'ca') {
        aoMudar({ caCaminho: caminho, caNome: nome })
      } else if (tipo === 'certificado') {
        aoMudar({ certificadoCaminho: caminho, certificadoNome: nome })
      } else {
        aoMudar({ chaveCaminho: caminho, chaveNome: nome })
      }
      setDiagnostico(null)
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  async function testar(): Promise<void> {
    setTestando(true)
    setErro(null)
    setDiagnostico(null)
    try {
      setDiagnostico(await aoTestar())
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setTestando(false)
    }
  }

  return (
    <div className="space-y-2.5" data-campos-tls="true">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-suave">
        <ShieldCheck size={12} />
        {t('form.ssl')}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className={rotulo}>{t('tls.mode')}</label>
          <select
            className={campo}
            value={modo}
            onChange={(evento) =>
              aoMudar({ modo: evento.target.value as ModoTls })
            }
          >
            {MODOS.map((item) => (
              <option key={item} value={item}>
                {t(`tls.mode.${item}` as Parameters<typeof t>[0])}
              </option>
            ))}
          </select>
        </div>

        {modo === 'verificar_identidade' && (
          <div>
            <label className={rotulo}>{t('tls.serverName')}</label>
            <input
              className={campo}
              value={tls.nomeServidor ?? ''}
              placeholder="db.cliente.com"
              onChange={(evento) => aoMudar({ nomeServidor: evento.target.value })}
            />
          </div>
        )}
      </div>

      <p className="text-[10px] leading-relaxed text-suave/80">
        {t(`tls.hint.${modo}` as Parameters<typeof t>[0])}
      </p>
      {modo === 'verificar_identidade' && (
        <p className="text-[10px] leading-relaxed text-suave/60">
          {t('tls.serverNameHint')}
        </p>
      )}

      {ativo && (
        <div className="space-y-2 rounded-md border border-borda/60 bg-fundo/40 p-2.5">
          {verifica && (
            <ArquivoPem
              rotulo={t('tls.ca')}
              nome={tls.caNome}
              selecionado={Boolean(tls.caCaminho || tls.caNome)}
              aoEscolher={() => void escolher('ca')}
              aoRemover={() => aoMudar({ caCaminho: '', caNome: '' })}
            />
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <ArquivoPem
              rotulo={`${t('tls.clientCert')} · ${t('tls.optional')}`}
              nome={tls.certificadoNome}
              selecionado={Boolean(tls.certificadoCaminho || tls.certificadoNome)}
              aoEscolher={() => void escolher('certificado')}
              aoRemover={() =>
                aoMudar({ certificadoCaminho: '', certificadoNome: '' })
              }
            />
            <ArquivoPem
              rotulo={`${t('tls.clientKey')} · ${t('tls.optional')}`}
              nome={tls.chaveNome}
              selecionado={Boolean(tls.chaveCaminho || tls.chaveNome)}
              aoEscolher={() => void escolher('chave')}
              aoRemover={() => aoMudar({ chaveCaminho: '', chaveNome: '' })}
            />
          </div>

          {(tls.chaveCaminho || tls.chaveNome) && (
            <div>
              <label className={rotulo}>{t('tls.keyPassphrase')}</label>
              <input
                type="password"
                className={campo}
                value={tls.senhaChave ?? ''}
                onChange={(evento) => aoMudar({ senhaChave: evento.target.value })}
              />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void testar()}
          disabled={testando}
          className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-50"
        >
          {testando ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <FileKey2 size={12} />
          )}
          {testando ? t('tls.testing') : t('tls.test')}
        </button>

        {diagnostico && (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-suave">
            {diagnostico.versao ? (
              <Check size={11} className="text-ok" />
            ) : (
              <X size={11} className="text-alerta" />
            )}
            {diagnostico.versao ? (
              <>
                <span className="font-mono text-texto">
                  {t('tls.negotiated', {
                    versao: diagnostico.versao,
                    cifra: diagnostico.cifra ?? '—'
                  })}
                </span>
                {diagnostico.sujeito && (
                  <span className="truncate" title={diagnostico.sujeito}>
                    {t('tls.certificate')}: {diagnostico.sujeito}
                  </span>
                )}
                {diagnostico.emissor && (
                  <span className="truncate" title={diagnostico.emissor}>
                    {t('tls.issuer')}: {diagnostico.emissor}
                  </span>
                )}
                {diagnostico.validoAte && (
                  <span>
                    {t('tls.validUntil')}: {diagnostico.validoAte}
                  </span>
                )}
              </>
            ) : (
              <span className="text-alerta">{diagnostico.aviso ?? t('tls.noTls')}</span>
            )}
          </span>
        )}

        {erro && <span className="text-[10px] text-erro">{erro}</span>}
      </div>
    </div>
  )
}

function ArquivoPem({
  rotulo: titulo,
  nome,
  selecionado,
  aoEscolher,
  aoRemover
}: {
  rotulo: string
  nome?: string
  selecionado: boolean
  aoEscolher: () => void
  aoRemover: () => void
}): JSX.Element {
  const { t } = useI18n()
  return (
    <div>
      <label className={rotulo}>{titulo}</label>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={aoEscolher}
          className="min-w-0 flex-1 truncate rounded-md border border-borda bg-fundo px-2 py-1.5 text-left text-[11px] text-suave transition hover:border-marca hover:text-texto"
          title={nome}
        >
          {selecionado ? nome || '—' : t('tls.choose')}
        </button>
        {selecionado && (
          <button
            type="button"
            onClick={aoRemover}
            className="rounded p-1 text-suave transition hover:bg-painel2 hover:text-erro"
            aria-label={t('tls.remove')}
            data-tip={t('tls.remove')}
          >
            <X size={11} />
          </button>
        )}
      </div>
    </div>
  )
}
