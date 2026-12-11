import { useEffect, useState, type JSX } from 'react'
import { Bug, Loader2 } from 'lucide-react'
import type { BreakpointDebug, PedidoJanelaDebug } from '@shared/tipos'
import { useI18n } from './i18n'
import { aplicarTema, normalizarIdTema, temaPorId } from './temas'
import DialogoDebug from './componentes/DialogoDebug'

const CHAVE_BREAKPOINTS = 'oh-my-sql:debug-breakpoints'

function salvarBreakpoints(
  chave: string,
  breakpoints: BreakpointDebug[]
): void {
  try {
    const bruto = localStorage.getItem(CHAVE_BREAKPOINTS)
    const mapa =
      bruto && bruto.trim().startsWith('{')
        ? (JSON.parse(bruto) as Record<string, unknown>)
        : {}
    mapa[chave] = breakpoints
    localStorage.setItem(CHAVE_BREAKPOINTS, JSON.stringify(mapa))
  } catch {
    // Sem localStorage a alteração vale só para esta sessão.
  }
}

export default function JanelaDebug(): JSX.Element {
  const { t } = useI18n()
  const [pedido, setPedido] = useState<PedidoJanelaDebug | null>(null)

  useEffect(() => {
    let ativo = true
    const cancelar = window.ohMySql.debug.aoPedidoJanela((novo) => {
      if (ativo) setPedido(novo)
    })

    void (async () => {
      try {
        const resposta = await window.ohMySql.debug.pedidoJanela()
        if (ativo && resposta.ok && resposta.dados) setPedido(resposta.dados)
      } catch {
        // O main reenvia o pedido quando a janela terminar de carregar.
      }
    })()

    return () => {
      ativo = false
      cancelar()
    }
  }, [])

  useEffect(() => {
    if (!pedido) return
    aplicarTema(pedido.tema)

    const rotulo = pedido.rotuloOriginal ?? pedido.rotina
    document.title = `Debug · ${pedido.banco}.${rotulo}`

    void (async () => {
      try {
        const resposta = await window.ohMySql.config.obter()
        if (!resposta.ok) return
        const preferencias = resposta.dados
        const fator = Math.min(
          1.8,
          Math.max(0.7, preferencias.tamanhoInterface / 13)
        )
        const raiz = document.documentElement
        raiz.style.setProperty('--fonte-ui', preferencias.fonteInterface)
        raiz.style.setProperty('--fonte-editor', preferencias.fonteEditor)
        raiz.style.setProperty(
          '--tamanho-editor',
          `${preferencias.tamanhoEditor / fator}px`
        )
      } catch {
        // Configuração indisponível: usa os valores padrão do CSS.
      }
    })()
  }, [pedido])

  // A janela principal grava o tema em localStorage; acompanha ao vivo.
  useEffect(() => {
    async function atualizarTema(): Promise<void> {
      const id = normalizarIdTema(localStorage.getItem('oh-my-sql:tema'))
      try {
        const resposta = await window.ohMySql.temas.listar()
        if (!resposta.ok) return
        const tema = temaPorId(id, resposta.dados.importados)
        aplicarTema(tema)
        setPedido((atual) => (atual ? { ...atual, tema } : atual))
      } catch {
        // Mantém o tema atual se a lista não estiver disponível.
      }
    }

    function aoMudar(evento: StorageEvent): void {
      if (evento.key === 'oh-my-sql:tema') void atualizarTema()
    }

    window.addEventListener('storage', aoMudar)
    return () => window.removeEventListener('storage', aoMudar)
  }, [])

  if (!pedido) {
    return (
      <div className="grid h-screen place-items-center bg-fundo text-sm text-suave">
        <div className="flex flex-col items-center gap-3">
          <div className="grid size-14 place-items-center rounded-full bg-marca/10">
            <Bug size={24} className="animate-pulse text-marca" />
          </div>
          <span className="flex items-center gap-2">
            <Loader2 size={14} className="animate-spin text-marca" />
            {t('debug.openingWindow')}
          </span>
        </div>
      </div>
    )
  }

  return (
    <DialogoDebug
      key={`${pedido.perfilId}:${pedido.banco}:${pedido.rotina}`}
      perfilId={pedido.perfilId}
      banco={pedido.banco}
      rotina={pedido.rotina}
      tipo={pedido.tipo}
      tema={pedido.tema}
      ddlOriginal={pedido.ddlOriginal}
      fonteExibicao={pedido.fonteExibicao}
      temporaria={pedido.temporaria}
      rotuloOriginal={pedido.rotuloOriginal}
      capturarExcecoes={pedido.capturarExcecoes}
      breakpointsIniciais={pedido.breakpoints}
      aoMudarBreakpoints={(breakpoints) => {
        salvarBreakpoints(pedido.chaveBreakpoints, breakpoints)
        window.ohMySql.debug.salvarBreakpointsJanela(
          pedido.chaveBreakpoints,
          breakpoints
        )
      }}
      aoFechar={() => window.ohMySql.debug.fecharJanela()}
    />
  )
}
