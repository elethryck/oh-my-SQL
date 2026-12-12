import { useState, type JSX } from 'react'
import { Cable, X } from 'lucide-react'
import { useI18n } from '../i18n'

export interface TunelAtivo {
  conexaoId: string
  nome: string
  host: string
  porta: number
}

interface Props {
  tuneis: TunelAtivo[]
  aoSelecionar: (conexaoId: string) => void
  aoAbrir: (conexaoId: string) => void
}

export default function DockTuneis({
  tuneis,
  aoSelecionar,
  aoAbrir
}: Props): JSX.Element {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(true)

  if (!aberto) {
    return (
      <button
        onClick={() => setAberto(true)}
        className="flex w-8 shrink-0 flex-col items-center gap-1 border-l border-borda bg-painel py-2 text-suave transition hover:bg-painel2 hover:text-ok"
        data-tip={t('ssh.showDock')}
        aria-label={t('ssh.showDock')}
      >
        <Cable size={13} />
        <span className="text-[9px]">{tuneis.length}</span>
      </button>
    )
  }

  return (
    <aside className="flex w-56 shrink-0 flex-col border-l border-borda bg-painel">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-borda px-2.5">
        <Cable size={13} className="text-ok" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-suave">
          {t('ssh.activeTunnels')}
        </span>
        <span className="ml-auto rounded bg-painel2 px-1.5 py-px text-[9px] text-suave">
          {tuneis.length}
        </span>
        <button
          onClick={() => setAberto(false)}
          className="rounded p-0.5 text-suave/70 transition hover:bg-painel2 hover:text-texto"
          data-tip={t('ssh.hideDock')}
          aria-label={t('ssh.hideDock')}
        >
          <X size={12} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {tuneis.map((tunel) => (
          <button
            key={tunel.conexaoId}
            onClick={() => {
              aoSelecionar(tunel.conexaoId)
              aoAbrir(tunel.conexaoId)
            }}
            className="mb-1 flex w-full items-center gap-2 rounded-md border border-borda/70 bg-fundo/60 px-2 py-1.5 text-left transition hover:border-marca hover:bg-painel2"
            data-tip={t('ssh.openTunnelName', { name: tunel.nome })}
          >
            <span className="font-mono text-[11px] font-semibold text-ok">
              {tunel.porta}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] text-texto">{tunel.nome}</span>
              <span className="block truncate text-[9px] text-suave/80">
                {tunel.host}
              </span>
            </span>
          </button>
        ))}
      </div>
    </aside>
  )
}
