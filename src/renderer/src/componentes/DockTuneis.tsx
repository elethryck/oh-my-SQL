import { useState, type JSX } from 'react'
import { Cable, Copy, Plus, Search, Terminal, X } from 'lucide-react'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import MenuContexto, { type ItemMenu } from './MenuContexto'

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export interface TunelAtivo {
  conexaoId: string
  nome: string
  host: string
  porta: number
  tipo?: 'L' | 'R'
  destinoHost?: string
  destinoPorta?: number
}

interface Props {
  tuneis: TunelAtivo[]
  aoSelecionar: (conexaoId: string) => void
  aoAbrir: (conexaoId: string) => void
  aoAvisar?: (tipo: 'erro' | 'info' | 'alerta', texto: string) => void
}

export default function DockTuneis({
  tuneis,
  aoSelecionar,
  aoAbrir,
  aoAvisar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(true)
  const [menu, setMenu] = useState<{ x: number; y: number; conexaoId: string } | null>(null)
  const [filtro, setFiltro] = useState('')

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

  // Um card por conexão, com os túneis dela dentro (ordem da primeira aparição).
  const grupos: Array<{ conexaoId: string; nome: string; itens: TunelAtivo[] }> = []
  for (const tunel of tuneis) {
    let grupo = grupos.find((item) => item.conexaoId === tunel.conexaoId)
    if (!grupo) {
      grupo = {
        conexaoId: tunel.conexaoId,
        nome: tunel.nome.replace(/ -[LR]$/, ''),
        itens: []
      }
      grupos.push(grupo)
    }
    grupo.itens.push(tunel)
  }

  const abrir = (conexaoId: string): void => {
    aoSelecionar(conexaoId)
    aoAbrir(conexaoId)
  }

  const termo = normalizar(filtro)
  const gruposVisiveis = grupos
    .map((grupo) => {
      const nomeCombina = !termo || normalizar(grupo.nome).includes(termo)
      const itens = nomeCombina
        ? grupo.itens
        : grupo.itens.filter((tunel) =>
            normalizar(
              [
                `-${tunel.tipo ?? 'L'}`,
                `${tunel.host}:${tunel.porta}`,
                tunel.destinoHost && tunel.destinoPorta
                  ? `${tunel.destinoHost}:${tunel.destinoPorta}`
                  : ''
              ].join(' ')
            ).includes(termo)
          )
      return { ...grupo, itens }
    })
    .filter((grupo) => grupo.itens.length > 0)
  const totalVisivel = gruposVisiveis.reduce(
    (soma, grupo) => soma + grupo.itens.length,
    0
  )

  // Notação clássica do SSH: -L[escuta:]porta:destino:porta (a escuta sai
  // quando é loopback, o padrão histórico do `ssh -L`).
  const especificacao = (tunel: TunelAtivo): string => {
    const prefixo = tunel.tipo === 'R' ? '-R' : '-L'
    const escuta =
      tunel.host === '127.0.0.1' || tunel.host === 'localhost'
        ? `${tunel.porta}`
        : `${tunel.host}:${tunel.porta}`
    return tunel.destinoHost && tunel.destinoPorta
      ? `${prefixo}${escuta}:${tunel.destinoHost}:${tunel.destinoPorta}`
      : `${prefixo}${escuta}`
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-l border-borda bg-painel">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-borda px-2.5">
        <Cable size={13} className="text-ok" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-suave">
          {t('ssh.activeTunnels')}
        </span>
        <span className="ml-auto rounded bg-painel2 px-1.5 py-px text-[9px] text-suave">
          {termo ? `${totalVisivel}/${tuneis.length}` : tuneis.length}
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

      <div className="relative mx-1.5 mt-1.5 shrink-0">
        <Search
          size={11}
          className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-suave/60"
        />
        <input
          value={filtro}
          onChange={(evento) => setFiltro(evento.target.value)}
          placeholder={t('ssh.filterTunnels')}
          aria-label={t('ssh.filterTunnels')}
          spellCheck={false}
          data-tuneis-filtro
          className="h-6 w-full rounded-md border border-borda bg-fundo pl-6 pr-6 text-[10px] text-texto outline-none placeholder:text-suave/50 focus:border-marca"
        />
        {filtro && (
          <button
            type="button"
            onClick={() => setFiltro('')}
            aria-label={t('dump.clearFilter')}
            className="absolute right-1.5 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition hover:bg-painel2 hover:text-texto"
          >
            <X size={10} />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {gruposVisiveis.length === 0 && (
          <p className="px-2 py-3 text-center text-[10px] leading-relaxed text-suave/70">
            {t('ssh.noTunnelFound')}
          </p>
        )}
        {gruposVisiveis.map((grupo) => (
          <div
            key={grupo.conexaoId}
            className="mb-1.5 overflow-hidden rounded-md border border-borda/70 bg-fundo/60"
            onContextMenu={(evento) => {
              evento.preventDefault()
              setMenu({
                x: evento.clientX,
                y: evento.clientY,
                conexaoId: grupo.conexaoId
              })
            }}
          >
            <div className="flex items-center gap-1.5 border-b border-borda/50 px-2 py-1.5">
              <button
                type="button"
                onClick={() => abrir(grupo.conexaoId)}
                data-tip={t('ssh.openTunnelName', { name: grupo.nome })}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                <Cable size={11} className="shrink-0 text-ok" />
                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-texto">
                  {grupo.nome}
                </span>
                <span className="rounded bg-painel2 px-1 py-px text-[9px] text-suave">
                  {grupo.itens.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => abrir(grupo.conexaoId)}
                aria-label={t('ssh.openTunnel')}
                title={t('ssh.openTunnel')}
                className="rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
              >
                <Plus size={12} />
              </button>
            </div>
            <div className="px-2 py-1">
              {grupo.itens.map((tunel) => (
                <button
                  key={`${tunel.conexaoId}:${tunel.tipo ?? 'L'}:${tunel.porta}`}
                  onClick={() => abrir(tunel.conexaoId)}
                  data-tip={t('ssh.openTunnelName', { name: grupo.nome })}
                  title={especificacao(tunel)}
                  className="flex w-full items-center gap-1.5 rounded px-1 py-1 text-left transition hover:bg-painel2"
                >
                  <span className="shrink-0 rounded bg-painel2 px-1 py-px font-mono text-[9px] font-semibold text-suave">
                    {tunel.tipo === 'R' ? '-R' : '-L'}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                    {tunel.host !== '127.0.0.1' && tunel.host !== 'localhost' && (
                      <span className="text-suave">{tunel.host}:</span>
                    )}
                    <span className="font-semibold text-ok">{tunel.porta}</span>
                    {tunel.destinoHost && tunel.destinoPorta ? (
                      <span className="text-suave">
                        {' → '}
                        {tunel.destinoHost}:
                        <span className="font-semibold text-ok">{tunel.destinoPorta}</span>
                      </span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {menu && (
        <MenuContexto
          x={menu.x}
          y={menu.y}
          aoFechar={() => setMenu(null)}
          itens={
            [
              {
                rotulo: t('ssh.openInTerminal'),
                icone: Terminal,
                aoClicar: () => {
                  void window.ohMySql.ssh
                    .abrirTerminal(menu.conexaoId)
                    .then((resposta) => {
                      if (!resposta.ok) aoAvisar?.('erro', resposta.erro ?? '')
                    })
                    .catch(() => undefined)
                }
              },
              {
                rotulo: t('ssh.copyCommand'),
                icone: Copy,
                aoClicar: () => {
                  void (async () => {
                    try {
                      const comando = await desembrulhar(
                        window.ohMySql.ssh.comandoTerminal(menu.conexaoId)
                      )
                      await window.ohMySql.areaTransferencia.escreverTexto(comando)
                      aoAvisar?.('info', t('ssh.commandCopied'))
                    } catch (falha) {
                      aoAvisar?.('erro', mensagemDe(falha))
                    }
                  })()
                }
              }
            ] satisfies ItemMenu[]
          }
        />
      )}
    </aside>
  )
}
