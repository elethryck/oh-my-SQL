import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode
} from 'react'
import { AlertTriangle, CircleHelp, Info, X } from 'lucide-react'
import { useI18n } from '../i18n'
import type {
  BotaoMensagemApp,
  PedidoMensagemApp,
  TipoMensagemApp
} from '@shared/tipos'

export interface OpcoesConfirmacao {
  titulo?: string
  detalhe?: string
  /** Rótulo do botão de confirmar (padrão: `common.confirm`). */
  confirmar?: string
  /** Rótulo do botão de cancelar (padrão: `form.cancel`). */
  cancelar?: string
  /** Botão de confirmar em estilo de perigo; Enter cancela em vez de confirmar. */
  perigo?: boolean
  tipo?: TipoMensagemApp
}

interface ItemMensagem {
  id: string
  tipo: TipoMensagemApp
  titulo?: string
  mensagem: string
  detalhe?: string
  botoes: Array<BotaoMensagemApp & { indice: number }>
  padrao: number
  cancelar: number
  /** Id do pedido do processo principal (resposta volta por IPC). */
  remoto?: string
  resolverLocal?: (valor: boolean) => void
}

// O `confirmar()` de módulo fala com o provedor montado (App e janela de
// debug montam um). Sem provedor, resolve `false` — seguro por padrão.
let enfileirarAtual: ((item: ItemMensagem) => void) | null = null
let proximoId = 0

/** Confirmação no tema do app (substitui o `window.confirm` nativo). */
export function confirmar(
  mensagem: string,
  opcoes: OpcoesConfirmacao = {}
): Promise<boolean> {
  if (!enfileirarAtual) return Promise.resolve(false)
  proximoId += 1
  return new Promise<boolean>((resolver) => {
    enfileirarAtual?.({
      id: `local-${proximoId}`,
      tipo: opcoes.tipo ?? (opcoes.perigo ? 'warning' : 'question'),
      titulo: opcoes.titulo,
      mensagem,
      detalhe: opcoes.detalhe,
      botoes: [
        { rotulo: opcoes.cancelar ?? '', indice: 0 },
        {
          rotulo: opcoes.confirmar ?? '',
          perigo: opcoes.perigo,
          indice: 1
        }
      ],
      // Em ação destrutiva, Enter fica no cancelar (o foco também).
      padrao: opcoes.perigo ? 0 : 1,
      cancelar: 0,
      resolverLocal: resolver
    })
  })
}

function icone(tipo: TipoMensagemApp): JSX.Element {
  if (tipo === 'warning' || tipo === 'error') {
    return (
      <AlertTriangle
        size={16}
        className={tipo === 'error' ? 'text-erro' : 'text-alerta'}
      />
    )
  }
  if (tipo === 'info') return <Info size={16} className="text-suave" />
  return <CircleHelp size={16} className="text-marca" />
}

/**
 * Fila de diálogos no tema do app: confirmações locais (`confirmar()`) e
 * pedidos do processo principal (sair, chave SSH, dump parcial, fechar o
 * debug), que antes disparavam o diálogo nativo do sistema.
 */
export default function ProvedorMensagem({
  children
}: {
  children: ReactNode
}): JSX.Element {
  const { t } = useI18n()
  const [atual, setAtual] = useState<ItemMensagem | null>(null)
  const filaRef = useRef<ItemMensagem[]>([])
  const padraoRef = useRef<HTMLButtonElement>(null)

  const mostrarProximo = useCallback((): void => {
    setAtual((corrente) => {
      if (corrente) return corrente
      return filaRef.current.shift() ?? null
    })
  }, [])

  const enfileirar = useCallback(
    (item: ItemMensagem): void => {
      filaRef.current.push(item)
      mostrarProximo()
    },
    [mostrarProximo]
  )

  useEffect(() => {
    enfileirarAtual = enfileirar
    const aoPedir = (pedido: PedidoMensagemApp): void => {
      enfileirar({
        id: pedido.id,
        tipo: pedido.tipo ?? 'question',
        titulo: pedido.titulo,
        mensagem: pedido.mensagem,
        detalhe: pedido.detalhe,
        botoes: pedido.botoes.map((botao, indice) => ({ ...botao, indice })),
        padrao: pedido.padrao ?? pedido.cancelar ?? 0,
        cancelar: pedido.cancelar ?? 0,
        remoto: pedido.id
      })
    }
    const aoDesmontar = window.ohMySql?.mensagem?.aoPedir(aoPedir)
    return () => {
      if (enfileirarAtual === enfileirar) enfileirarAtual = null
      aoDesmontar?.()
    }
  }, [enfileirar])

  const responder = useCallback(
    (indice: number): void => {
      setAtual((corrente) => {
        if (!corrente) return null
        if (corrente.remoto) {
          void window.ohMySql.mensagem.responder(corrente.remoto, indice)
        }
        corrente.resolverLocal?.(indice === 1)
        return filaRef.current.shift() ?? null
      })
    },
    []
  )

  useEffect(() => {
    if (!atual) return
    padraoRef.current?.focus()
  }, [atual])

  useEffect(() => {
    if (!atual) return
    const item = atual
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') {
        evento.preventDefault()
        evento.stopPropagation()
        responder(item.cancelar)
      } else if (evento.key === 'Enter') {
        // Enter confirma o botão padrão somente quando o foco está no
        // diálogo (sem isso, Enter num campo atrás confirmaria junto).
        const alvo = evento.target as HTMLElement | null
        if (alvo?.closest('[data-mensagem-app]')) {
          evento.preventDefault()
          responder(item.padrao)
        }
      }
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [atual, responder])

  const botoes = atual?.botoes ?? []
  const indicePrincipal =
    botoes.find((botao) => botao.indice !== atual?.cancelar)?.indice ??
    botoes[0]?.indice

  return (
    <>
      {children}
      {atual && (
        <div
          data-mensagem-app
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/60 p-6"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) {
              responder(atual.cancelar)
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={atual.titulo ?? t('app.name')}
            className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
          >
            <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
              {icone(atual.tipo)}
              <h2 className="text-sm font-semibold">
                {atual.titulo ?? t('app.name')}
              </h2>
              <button
                type="button"
                onClick={() => responder(atual.cancelar)}
                className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
                aria-label={t('common.close')}
              >
                <X size={15} />
              </button>
            </header>

            <div className="space-y-3 px-5 py-4 text-[12px] leading-relaxed text-suave">
              <p className="whitespace-pre-wrap">{atual.mensagem}</p>
              {atual.detalhe && (
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-borda bg-fundo px-2.5 py-2 font-mono text-[11px] leading-snug text-texto">
                  {atual.detalhe}
                </pre>
              )}
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-borda px-5 py-3">
              {atual.botoes.map((botao) => {
                const ehCancelar = botao.indice === atual.cancelar
                const ehPrincipal =
                  botao.indice === indicePrincipal && !ehCancelar
                const rotulo =
                  botao.rotulo ||
                  (ehCancelar ? t('form.cancel') : t('common.confirm'))
                return (
                  <button
                    key={botao.indice}
                    type="button"
                    data-mensagem-botao={botao.indice}
                    data-mensagem-padrao={
                      botao.indice === atual.padrao ? true : undefined
                    }
                    ref={
                      botao.indice === atual.padrao ? padraoRef : undefined
                    }
                    onClick={() => responder(botao.indice)}
                    className={
                      botao.perigo
                        ? 'rounded-md border border-erro/60 bg-erro/15 px-3.5 py-1.5 text-xs font-medium text-erro transition outline-none hover:bg-erro/25 focus-visible:ring-1 focus-visible:ring-erro'
                        : ehPrincipal
                          ? 'rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition outline-none hover:opacity-90 focus-visible:ring-1 focus-visible:ring-marca'
                          : ehCancelar && atual.botoes.length === 1
                            ? 'rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition outline-none hover:opacity-90 focus-visible:ring-1 focus-visible:ring-marca'
                            : 'rounded-md px-3 py-1.5 text-xs text-suave transition outline-none hover:text-texto focus-visible:ring-1 focus-visible:ring-marca'
                    }
                  >
                    {rotulo}
                  </button>
                )
              })}
            </footer>
          </div>
        </div>
      )}
    </>
  )
}
