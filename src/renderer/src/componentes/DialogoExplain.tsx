import { useEffect, type JSX } from 'react'
import { ListTree, X } from 'lucide-react'
import type { NoExplain } from '@shared/explain'
import { useI18n } from '../i18n'

interface Props {
  aoFechar: () => void
  carregando: boolean
  erro: string | null
  arvore: NoExplain | null
  /** Consulta realmente explicada, quando difere da digitada (DML → SELECT). */
  consultaExplicada: string | null
  /** Aviso de modo (ex.: EXPLAIN nativo da instrução original). */
  avisoTexto: string | null
  tabular: boolean
}

function cartesianos(no: NoExplain, saida: NoExplain[] = []): NoExplain[] {
  if (no.cartesianSuspeito) saida.push(no)
  for (const filho of no.filhos) cartesianos(filho, saida)
  return saida
}

function primeiraMensagem(no: NoExplain): string | undefined {
  if (no.mensagem) return no.mensagem
  for (const filho of no.filhos) {
    const achada = primeiraMensagem(filho)
    if (achada) return achada
  }
  return undefined
}

function seloSeveridade(no: NoExplain): { texto: string; classe: string } | null {
  const acesso = no.detalhes.find((item) => item.chave === 'access_type' || item.chave === 'type')
  if (no.severidade === 'critica') return { texto: acesso?.valor ?? 'ALL', classe: 'bg-erro/15 text-erro' }
  if (no.severidade === 'alerta') return { texto: acesso?.valor ?? '', classe: 'bg-alerta/15 text-alerta' }
  if (no.severidade === 'ok' && acesso) return { texto: acesso.valor, classe: 'bg-marca/15 text-marca' }
  return null
}

function NoArvore({ no, profundidade }: { no: NoExplain; profundidade: number }): JSX.Element {
  const { t } = useI18n()
  const selo = seloSeveridade(no)
  return (
    <li>
      <div
        className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1"
        style={{ paddingLeft: profundidade * 18 }}
      >
        <span className="font-mono text-[12px] font-semibold text-texto">{no.rotulo}</span>
        {no.subtitulo && <span className="font-mono text-[11px] text-suave">({no.subtitulo})</span>}
        {selo && (
          <span className={`rounded px-1.5 py-px font-mono text-[10px] font-semibold ${selo.classe}`}>
            {selo.texto}
          </span>
        )}
        {no.detalhes.some(
          (item) =>
            (item.chave === 'join_type' && item.valor === 'BNL') ||
            (item.chave === 'using_join_buffer' && item.valor !== '')
        ) && (
          <span className="rounded bg-alerta/15 px-1.5 py-px text-[10px] font-semibold text-alerta">
            {t('explain.joinBuffer')}
          </span>
        )}
        {no.cartesianSuspeito && (
          <span className="rounded bg-erro/15 px-1.5 py-px text-[10px] font-semibold text-erro">
            {t('explain.cartesian')}
          </span>
        )}
        <span className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-suave">
          {no.detalhes
            .filter((item) => item.chave !== 'access_type' && item.chave !== 'type' && item.chave !== 'table_name' && item.chave !== 'table' && item.chave !== 'alias')
            .map((item, indice) => (
              <span key={indice}>
                <span className="text-suave/70">{item.chave}=</span>
                {item.valor}
              </span>
            ))}
        </span>
      </div>
      {no.filhos.length > 0 && (
        <ul className="border-l border-borda/50">
          {no.filhos.map((filho, indice) => (
            <NoArvore key={indice} no={filho} profundidade={profundidade + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

export default function DialogoExplain({
  aoFechar,
  carregando,
  erro,
  arvore,
  consultaExplicada,
  avisoTexto,
  tabular
}: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      role="dialog"
      aria-label={t('explain.title')}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
          <ListTree size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('explain.title')}</h2>
          {tabular && !carregando && (
            <span className="rounded bg-alerta/15 px-2 py-0.5 text-[11px] font-semibold text-alerta">
              {t('explain.tabular')}
            </span>
          )}
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('common.close')}
          >
            <X size={16} />
          </button>
        </header>

        {consultaExplicada && (
          <div className="shrink-0 border-b border-borda/60 px-5 py-2 text-[11px] text-suave">
            <span className="font-semibold text-alerta">{t('explain.converted')}</span>{' '}
            <span className="font-mono break-all">{consultaExplicada}</span>
          </div>
        )}
        {avisoTexto && !consultaExplicada && (
          <div className="shrink-0 border-b border-borda/60 px-5 py-2 text-[11px] text-suave">
            <span className="font-semibold">{avisoTexto}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
          {carregando ? (
            <p className="text-[12px] text-suave">{t('explain.loading')}</p>
          ) : erro ? (
            <p className="text-[12px] text-erro">{erro}</p>
          ) : arvore ? (
            <>
              {cartesianos(arvore).length > 0 && (
                <div className="mb-3 rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[12px] text-erro">
                  <span className="font-semibold">
                    {t('explain.cartesianTables', {
                      tables: cartesianos(arvore).map((item) => item.rotulo).join(', ')
                    })}
                  </span>
                </div>
              )}
              {primeiraMensagem(arvore) && (
                <div className="mb-3 rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-[12px] text-alerta">
                  <span className="font-semibold">{primeiraMensagem(arvore)}</span>{' '}
                  <span>{t('explain.impossible')}</span>
                </div>
              )}
              <ul>
                <NoArvore no={arvore} profundidade={0} />
              </ul>
            </>
          ) : (
            <p className="text-[12px] text-suave">{t('explain.empty')}</p>
          )}
        </div>
      </div>
    </div>
  )
}
