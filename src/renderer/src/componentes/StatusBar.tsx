import type { JSX } from 'react'
import { Bug, Loader2, Unlink } from 'lucide-react'
import type { ResumoDebug } from '@shared/tipos'
import type { ConexaoAberta } from '../tipos-ui'
import { useI18n } from '../i18n'

interface Props {
  conexao: ConexaoAberta | null
  totalConexoes: number
  debug?: ResumoDebug | null
}

export default function StatusBar({
  conexao,
  totalConexoes,
  debug
}: Props): JSX.Element {
  const { t } = useI18n()
  const corDebug =
    debug?.status === 'paused'
      ? 'text-alerta'
      : debug?.status === 'running'
        ? 'text-marca'
        : debug?.status === 'done'
          ? 'text-ok'
          : 'text-erro'

  return (
    <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-borda bg-painel px-3 text-[10.5px] text-suave">
      {conexao ? (
        <>
          <span className="flex items-center gap-1.5">
            {conexao.estado === 'conectando' ? (
              <Loader2 size={10} className="animate-spin text-suave" />
            ) : (
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: conexao.sessao ? 'var(--ok)' : 'var(--erro)' }}
              />
            )}
            {conexao.perfil.nome}
          </span>
          <span>·</span>
          <span>{conexao.perfil.host}:{conexao.perfil.porta}</span>
          {conexao.estado === 'conectando' ? (
            <span className="text-suave">{t('conn.connecting')}</span>
          ) : conexao.sessao ? (
            <>
              <span>·</span>
              <span>{conexao.sessao.versao}</span>
              <span>·</span>
              <span className="text-marca">
                {conexao.bancoSelecionado ?? t('status.noDatabase')}
              </span>
              <span>·</span>
              <span>{t('status.thread', { n: conexao.sessao.threadId })}</span>
              <span>·</span>
              <span>
                {conexao.abas.length === 1
                  ? t('status.tabOne')
                  : t('status.tabMany', { n: conexao.abas.length })}
              </span>
            </>
          ) : (
            <span className="flex items-center gap-1.5 text-erro">
              <Unlink size={11} /> {t('conn.closed')}
            </span>
          )}
        </>
      ) : (
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-suave/50" />
          {t('status.disconnected')}
        </span>
      )}

      {debug && (
        <>
          <span>·</span>
          <span
            className={`flex min-w-0 items-center gap-1 ${corDebug}`}
            title={debug.rotulo}
          >
            <Bug size={10} className="shrink-0" />
            <span className="max-w-[18rem] truncate font-mono text-[10px]">
              {debug.rotulo}
            </span>
            <span className="shrink-0 rounded bg-painel2 px-1 py-px text-[9px] font-semibold uppercase tracking-wide">
              {t(
                `debug.status.${debug.status}` as Parameters<typeof t>[0]
              )}
            </span>
          </span>
        </>
      )}

      <span className="ml-auto">
        {totalConexoes === 1
          ? t('status.connOne')
          : t('status.connMany', { n: totalConexoes })}
      </span>
    </footer>
  )
}
