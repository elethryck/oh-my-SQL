import { useState, type JSX } from 'react'
import {
  BookMarked,
  BookmarkCheck,
  Bug,
  Cable,
  Copy,
  Database,
  Loader2,
  Plug,
  Plus,
  Search,
  Terminal,
  Unlink,
  X
} from 'lucide-react'
import type { ConexaoAberta } from '../tipos-ui'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import MenuContexto, { type ItemMenu } from './MenuContexto'

interface Props {
  conexoes: ConexaoAberta[]
  ativa: string | null
  aoSelecionar: (perfilId: string) => void
  /** Reordena arrastando uma aba de conexão sobre outra. */
  aoMover: (origemId: string, destinoId: string) => void
  aoEditar: (conexao: ConexaoAberta) => void
  aoFechar: (perfilId: string) => void
  aoAbrirTela: () => void
  aoAbrirTunel: (conexaoId: string) => void
  aoAvisar?: (tipo: 'erro' | 'info' | 'alerta', texto: string) => void
  /** Grava as abas atuais da conexão para reabri-las com ela. */
  aoSalvarAbas: (conexaoId: string) => void
  /** Esquece as abas gravadas da conexão (não mexe nas abertas). */
  aoEsquecerAbas: (conexaoId: string) => void
  /** perfilId → data em que as abas foram salvas (selo na aba). */
  abasSalvas: Record<string, string>
  tuneis: Record<string, { host: string; porta: number }>
  tuneisErros: Record<string, string>
  debugConexaoId?: string | null
  debugTravado?: boolean
  /** Topo (padrão) ou sidebar vertical ao lado da árvore. */
  variante?: 'barra' | 'lateral'
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export default function BarraConexoes({
  conexoes,
  ativa,
  aoSelecionar,
  aoMover,
  aoEditar,
  aoFechar,
  aoAbrirTela,
  aoAbrirTunel,
  aoAvisar,
  aoSalvarAbas,
  aoEsquecerAbas,
  abasSalvas,
  tuneis,
  tuneisErros,
  debugConexaoId,
  debugTravado,
  variante = 'barra'
}: Props): JSX.Element {
  const { t } = useI18n()
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ conexaoId: string; x: number; y: number } | null>(null)
  const [filtro, setFiltro] = useState('')

  function nomeConexao(conexao: ConexaoAberta): string {
    const iguais = conexoes.filter(
      (item) => item.perfil.id === conexao.perfil.id
    )
    const indice = iguais.findIndex((item) => item.id === conexao.id) + 1
    return iguais.length > 1
      ? `${conexao.perfil.nome} (${indice})`
      : conexao.perfil.nome
  }

  function dicaTunel(conexaoId: string): string {
    return tuneis[conexaoId]
      ? t('ssh.activeAt', {
          host: tuneis[conexaoId].host,
          porta: tuneis[conexaoId].porta
        })
      : tuneisErros[conexaoId]
        ? t('ssh.tunnelInactiveHint', {
            motivo: tuneisErros[conexaoId]
          })
        : t('ssh.openTunnel')
  }

  function statusConexao(conexao: ConexaoAberta): JSX.Element {
    if (conexao.estado === 'conectando') {
      return <Loader2 size={11} className="shrink-0 animate-spin text-suave" />
    }
    if (conexao.sessao) {
      return (
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: conexao.perfil.cor }}
        />
      )
    }
    return <Unlink size={12} className="shrink-0 text-erro" />
  }

  function itensDoMenu(conexao: ConexaoAberta): ItemMenu[] {
    const temAbas = conexao.abas.some((aba) => aba.tipo !== 'historico')
    const itens: ItemMenu[] = [
      {
        rotulo: t('tab.saveToConnection'),
        icone: BookmarkCheck,
        dica: t('tab.saveToConnectionHint'),
        desabilitado: !temAbas,
        aoClicar: () => aoSalvarAbas(conexao.id)
      }
    ]
    if (abasSalvas[conexao.perfil.id]) {
      itens.push({
        rotulo: t('tab.forgetSaved'),
        icone: BookMarked,
        aoClicar: () => aoEsquecerAbas(conexao.id)
      })
    }
    if (conexao.perfil.ssh?.host?.trim()) {
      itens.push(
        {
          rotulo: t('ssh.openInTerminal'),
          icone: Terminal,
          separadorAntes: true,
          aoClicar: () => {
            void window.ohMySql.ssh
              .abrirTerminal(conexao.id, conexao.perfil.id)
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
                  window.ohMySql.ssh.comandoTerminal(
                    conexao.id,
                    conexao.perfil.id
                  )
                )
                await window.ohMySql.areaTransferencia.escreverTexto(comando)
                aoAvisar?.('info', t('ssh.commandCopied'))
              } catch (falha) {
                aoAvisar?.('erro', mensagemDe(falha))
              }
            })()
          }
        }
      )
    }
    itens.push({
      rotulo: t('tab.closeConnection'),
      icone: X,
      separadorAntes: true,
      aoClicar: () => aoFechar(conexao.id)
    })
    return itens
  }

  const conexaoMenu = menu
    ? (conexoes.find((conexao) => conexao.id === menu.conexaoId) ?? null)
    : null

  function soltar(evento: React.DragEvent<HTMLDivElement>, destinoId: string): void {
    evento.preventDefault()
    const origemId = evento.dataTransfer.getData('text/plain') || arrastando
    if (origemId && origemId !== destinoId) aoMover(origemId, destinoId)
    setArrastando(null)
    setSobre(null)
  }

  if (variante === 'lateral') {
    const termo = normalizar(filtro)
    const visiveis = conexoes.filter((conexao) => {
      if (!termo) return true
      const conteudo = [
        nomeConexao(conexao),
        `${conexao.perfil.usuario}@${conexao.perfil.host}:${conexao.perfil.porta}`,
        conexao.perfil.producao ? t('conn.productionBadge') : '',
        conexao.perfil.ssh?.host?.trim() ? 'ssh' : ''
      ]
        .join(' ')
      return normalizar(conteudo).includes(termo)
    })

    return (
      <aside
        data-conexoes-lateral
        aria-label={t('app.connections')}
        className="flex w-[180px] shrink-0 flex-col border-r border-borda bg-painel"
      >
        <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-borda px-2.5 text-[10px] font-semibold uppercase tracking-wider text-suave">
          <Database size={11} />
          <span className="min-w-0 flex-1 truncate">{t('app.connections')}</span>
          <span className="rounded bg-painel2 px-1.5 py-px text-[9px] font-normal tracking-normal text-suave">
            {termo ? `${visiveis.length}/${conexoes.length}` : conexoes.length}
          </span>
        </div>

        <div className="relative mx-1.5 mt-1.5 shrink-0">
          <Search
            size={11}
            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-suave/60"
          />
          <input
            value={filtro}
            onChange={(evento) => setFiltro(evento.target.value)}
            placeholder={t('tab.filterConnections')}
            aria-label={t('tab.filterConnections')}
            spellCheck={false}
            data-conexoes-filtro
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

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
          {visiveis.length === 0 && (
            <p className="px-2 py-3 text-center text-[10px] leading-relaxed text-suave/70">
              {t('tab.noConnectionFound')}
            </p>
          )}
          {visiveis.map((conexao) => {
            const selecionada = conexao.id === ativa
            const nome = nomeConexao(conexao)
            const emDebug = Boolean(debugTravado && debugConexaoId === conexao.id)
            const temSsh = Boolean(conexao.perfil.ssh?.host?.trim())
            return (
              <div
                key={conexao.id}
                data-conexao-aba={conexao.id}
                draggable
                onDragStart={(evento) => {
                  evento.dataTransfer.effectAllowed = 'move'
                  evento.dataTransfer.setData('text/plain', conexao.id)
                  setArrastando(conexao.id)
                }}
                onDragOver={(evento) => {
                  if (!arrastando || arrastando === conexao.id) return
                  evento.preventDefault()
                  evento.dataTransfer.dropEffect = 'move'
                  setSobre(conexao.id)
                }}
                onDragLeave={() =>
                  setSobre((atual) => (atual === conexao.id ? null : atual))
                }
                onDrop={(evento) => soltar(evento, conexao.id)}
                onDragEnd={() => {
                  setArrastando(null)
                  setSobre(null)
                }}
                onContextMenu={(evento) => {
                  evento.preventDefault()
                  setMenu({
                    conexaoId: conexao.id,
                    x: evento.clientX,
                    y: evento.clientY
                  })
                }}
                onClick={(evento) => {
                  if ((evento.target as HTMLElement).closest('button')) return
                  aoSelecionar(conexao.id)
                }}
                onDoubleClick={(evento) => {
                  if ((evento.target as HTMLElement).closest('button')) return
                  aoEditar(conexao)
                }}
                className={`group relative flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-2 text-left transition-colors ${
                  selecionada
                    ? 'bg-selecao text-texto'
                    : 'text-suave hover:bg-painel2 hover:text-texto'
                } ${sobre === conexao.id ? 'shadow-[inset_2px_0_0_0_var(--marca)]' : ''} ${
                  arrastando === conexao.id ? 'opacity-60' : ''
                }`}
              >
                {selecionada && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-marca" />
                )}
                {statusConexao(conexao)}
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1">
                    <span
                      className={`min-w-0 flex-1 truncate text-[11px] ${
                        selecionada ? 'font-semibold' : ''
                      }`}
                      title={nome}
                    >
                      {nome}
                    </span>
                    {temSsh &&
                      (conexao.sessao ? (
                        <button
                          type="button"
                          onClick={(evento) => {
                            evento.stopPropagation()
                            aoAbrirTunel(conexao.id)
                          }}
                          onDoubleClick={(evento) => evento.stopPropagation()}
                          className="shrink-0 rounded p-0.5 transition hover:bg-painel2"
                          data-tip={dicaTunel(conexao.id)}
                          aria-label={t('ssh.openTunnel')}
                        >
                          <Plug
                            size={11}
                            className={
                              tuneisErros[conexao.id]
                                ? 'text-suave/60'
                                : tuneis[conexao.id]
                                  ? 'text-ok'
                                  : 'text-marca'
                            }
                          />
                        </button>
                      ) : (
                        <span
                          className="shrink-0 p-0.5 text-suave/50"
                          data-tip={t('ssh.openTunnel')}
                          aria-label={t('ssh.openTunnel')}
                        >
                          <Plug size={11} />
                        </span>
                      ))}
                    {conexao.perfil.producao && (
                      <span className="shrink-0 rounded border border-erro/40 bg-erro/10 px-1 py-px text-[8px] font-semibold text-erro">
                        {t('conn.productionBadge')}
                      </span>
                    )}
                    {abasSalvas[conexao.perfil.id] && (
                      <BookmarkCheck
                        size={10}
                        className="shrink-0 text-marca"
                        data-tip={t('tab.savedTabsBadge')}
                        aria-label={t('tab.savedTabsBadge')}
                      />
                    )}
                    {emDebug && (
                      <Bug
                        size={10}
                        className="shrink-0 text-alerta"
                        aria-label={t('debug.connectionBadge')}
                      />
                    )}
                  </span>
                  <span
                    className={`mt-0.5 block truncate text-[9px] ${
                      conexao.estado === 'fechada'
                        ? 'text-erro/90'
                        : 'text-suave/70'
                    }`}
                  >
                    {conexao.perfil.usuario}@{conexao.perfil.host}:
                    {conexao.perfil.porta}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={(evento) => {
                    evento.stopPropagation()
                    aoFechar(conexao.id)
                  }}
                  onDoubleClick={(evento) => evento.stopPropagation()}
                  className="shrink-0 rounded p-0.5 text-suave/60 opacity-0 transition hover:bg-painel2 hover:text-texto group-hover:opacity-100"
                  data-tip={t('tab.closeConnection')}
                  aria-label={t('tab.closeConnection')}
                >
                  <X size={11} />
                </button>
              </div>
            )
          })}
        </div>

        <div className="border-t border-borda p-1.5">
          <button
            type="button"
            onClick={aoAbrirTela}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] text-suave transition hover:bg-painel2 hover:text-texto"
            data-tip={t('conn.newHint')}
          >
            <span className="grid size-5 shrink-0 place-items-center rounded border border-dashed border-borda text-marca">
              <Plus size={11} />
            </span>
            {t('conn.new')}
          </button>
        </div>

        {menu && conexaoMenu && (
          <MenuContexto
            x={menu.x}
            y={menu.y}
            itens={itensDoMenu(conexaoMenu)}
            aoFechar={() => setMenu(null)}
          />
        )}
      </aside>
    )
  }

  return (
    <div
      className="flex h-9 shrink-0 items-stretch gap-px overflow-x-auto border-b border-borda bg-painel"
      onDoubleClick={(evento) => {
        if (evento.target === evento.currentTarget) aoAbrirTela()
      }}
    >
      {conexoes.map((conexao) => {
        const selecionada = conexao.id === ativa
        const nome = nomeConexao(conexao)
        const emDebug = Boolean(
          debugTravado && debugConexaoId === conexao.id
        )

        return (
          <div
            key={conexao.id}
            data-conexao-aba={conexao.id}
            draggable
            onDragStart={(evento) => {
              evento.dataTransfer.effectAllowed = 'move'
              evento.dataTransfer.setData('text/plain', conexao.id)
              setArrastando(conexao.id)
            }}
            onDragOver={(evento) => {
              if (!arrastando || arrastando === conexao.id) return
              evento.preventDefault()
              evento.dataTransfer.dropEffect = 'move'
              setSobre(conexao.id)
            }}
            onDragLeave={() =>
              setSobre((atual) => (atual === conexao.id ? null : atual))
            }
            onDrop={(evento) => soltar(evento, conexao.id)}
            onDragEnd={() => {
              setArrastando(null)
              setSobre(null)
            }}
            onContextMenu={(evento) => {
              evento.preventDefault()
              setMenu({ conexaoId: conexao.id, x: evento.clientX, y: evento.clientY })
            }}
            // Área clicável = aba inteira (o hover acende o div todo), exceto
            // os botões de túnel/fechar; o duplo clique no padding edita o
            // perfil como o duplo clique no texto.
            onClick={(evento) => {
              if ((evento.target as HTMLElement).closest('button')) return
              aoSelecionar(conexao.id)
            }}
            onDoubleClick={(evento) => {
              if ((evento.target as HTMLElement).closest('button')) return
              aoEditar(conexao)
            }}
            className={`group flex min-w-0 shrink-0 items-center gap-2 border-r border-borda px-3 text-xs transition-colors ${
              selecionada
                ? 'bg-fundo text-texto shadow-[inset_0_2px_0_0_var(--marca)]'
                : 'text-suave hover:bg-painel2'
            } ${
              sobre === conexao.id
                ? 'shadow-[inset_2px_0_0_0_var(--marca)]'
                : ''
            } ${arrastando === conexao.id ? 'opacity-60' : ''}`}
          >
            <button
              onClick={() => aoSelecionar(conexao.id)}
              onDoubleClick={() => aoEditar(conexao)}
              className="flex min-w-0 items-center gap-2"
              data-tip={
                conexao.estado === 'conectando'
                  ? `${conexao.perfil.host}:${conexao.perfil.porta} — ${t('conn.connecting')}`
                  : conexao.sessao
                    ? `${conexao.perfil.usuario}@${conexao.perfil.host}:${conexao.perfil.porta}`
                    : `${t('conn.closed')}: ${conexao.erro ?? ''}`
              }
            >
              {statusConexao(conexao)}
              <span
                className={`max-w-[170px] truncate ${
                  conexao.estado === 'fechada' ? 'text-erro/90' : ''
                }`}
              >
                {nome}
              </span>
              {abasSalvas[conexao.perfil.id] && (
                <BookmarkCheck
                  size={11}
                  className="shrink-0 text-marca"
                  data-tip={t('tab.savedTabsBadge')}
                  aria-label={t('tab.savedTabsBadge')}
                />
              )}
              {emDebug && (
                <Bug
                  size={10}
                  className="shrink-0 text-alerta"
                  aria-label={t('debug.connectionBadge')}
                />
              )}
            </button>

            {conexao.perfil.ssh && conexao.sessao && (
              <button
                onClick={() => aoAbrirTunel(conexao.id)}
                className="rounded p-0.5 text-suave/60 transition-colors hover:bg-painel2 hover:text-marca"
                data-tip={dicaTunel(conexao.id)}
                aria-label={t('ssh.openTunnel')}
              >
                {tuneisErros[conexao.id] ? (
                  <Unlink size={11} className="text-suave/60" />
                ) : (
                  <Cable
                    size={11}
                    className={tuneis[conexao.id] ? 'text-ok' : 'text-suave/60'}
                  />
                )}
              </button>
            )}

            <button
              onClick={() => aoFechar(conexao.id)}
              className="rounded p-0.5 text-suave/60 opacity-0 transition hover:bg-painel2 hover:text-texto group-hover:opacity-100"
              data-tip={t('tab.closeConnection')}
              aria-label={t('tab.closeConnection')}
            >
              <X size={11} />
            </button>
          </div>
        )
      })}

      <button
        onClick={aoAbrirTela}
        className="flex shrink-0 items-center gap-1 px-2.5 text-suave transition-colors hover:bg-painel2 hover:text-texto"
        data-tip={t('conn.newHint')}
        aria-label={t('conn.newHint')}
      >
        <Plus size={13} />
      </button>

      {menu && conexaoMenu && (
        <MenuContexto
          x={menu.x}
          y={menu.y}
          itens={itensDoMenu(conexaoMenu)}
          aoFechar={() => setMenu(null)}
        />
      )}
    </div>
  )
}
