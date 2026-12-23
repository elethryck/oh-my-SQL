import { useState, type JSX } from 'react'
import {
  BookMarked,
  BookmarkCheck,
  Bug,
  Cable,
  Copy,
  Loader2,
  Plus,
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
  debugTravado
}: Props): JSX.Element {
  const { t } = useI18n()
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ conexaoId: string; x: number; y: number } | null>(null)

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

  return (
    <div
      className="flex h-9 shrink-0 items-stretch gap-px overflow-x-auto border-b border-borda bg-painel"
      onDoubleClick={(evento) => {
        if (evento.target === evento.currentTarget) aoAbrirTela()
      }}
    >
      {conexoes.map((conexao) => {
        const selecionada = conexao.id === ativa
        const iguais = conexoes.filter(
          (item) => item.perfil.id === conexao.perfil.id
        )
        const indice = iguais.findIndex((item) => item.id === conexao.id) + 1
        const nome =
          iguais.length > 1
            ? `${conexao.perfil.nome} (${indice})`
            : conexao.perfil.nome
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
              {conexao.estado === 'conectando' ? (
                <Loader2 size={11} className="shrink-0 animate-spin text-suave" />
              ) : conexao.sessao ? (
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: conexao.perfil.cor }}
                />
              ) : (
                <Unlink size={12} className="shrink-0 text-erro" />
              )}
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
                data-tip={
                  tuneis[conexao.id]
                    ? t('ssh.activeAt', {
                        host: tuneis[conexao.id].host,
                        porta: tuneis[conexao.id].porta
                      })
                    : tuneisErros[conexao.id]
                      ? t('ssh.tunnelInactiveHint', {
                          motivo: tuneisErros[conexao.id]
                        })
                      : t('ssh.openTunnel')
                }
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
