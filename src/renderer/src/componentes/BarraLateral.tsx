import { memo, useEffect, useRef, useState, type JSX } from 'react'
import { ArrowRight, Database, Loader2, RefreshCw, Unlink } from 'lucide-react'
import type { ObjetoBanco } from '@shared/tipos'
import type { ConexaoAberta, OpcoesDesignerTabela, RevisaoArvore } from '../tipos-ui'
import type { AlvoExclusao } from '@shared/exclusao-arvore'
import { useI18n } from '../i18n'
import ArvoreObjetos from './ArvoreObjetos'

const LARGURA_MINIMA = 200
const LARGURA_PADRAO = 290
const LARGURA_MAXIMA = 560
const CHAVE_LARGURA = 'oh-my-sql:largura-sidebar'

function larguraMaxima(): number {
  return Math.min(LARGURA_MAXIMA, Math.max(240, window.innerWidth - 360))
}

interface Props {
  conexao: ConexaoAberta | null
  aoAbrirTabela: (banco: string, tabela: string) => void
  aoSelecionarBanco: (banco: string) => void
  aoAbrirDefinicao: (banco: string, objeto: ObjetoBanco) => void
  aoEditarObjeto: (banco: string, objeto: ObjetoBanco) => void
  aoDepurarObjeto: (banco: string, objeto: ObjetoBanco) => void
  aoRecarregarBancos: () => void
  aoAbrirConexoes: () => void
  aoCriar: (banco: string, tipo: ObjetoBanco['tipo'], tabela?: string) => void
  aoNovaConsultaEm: (banco: string) => void
  aoDumpBanco: (banco: string) => void
  aoCopiarBanco: (banco: string) => void
  aoDiagnosticarBanco: (banco: string, tabela?: string) => void
  aoFlushServidor: (banco: string) => void
  aoInserirNoEditor?: (texto: string) => void
  aoCriarTabela: (banco: string) => void
  aoEditarTabela: (
    banco: string,
    tabela: string,
    opcoes?: OpcoesDesignerTabela
  ) => void
  aoSolicitarExclusao: (alvo: AlvoExclusao) => void
  aoReconectar: () => void
  revisaoMetadados: Record<string, number>
  revisaoEventScheduler: Record<string, number>
  aoLimparEsquema: (perfilId: string) => void
  aoAjustarZoom: (delta: number) => void
  revisaoArvore: RevisaoArvore | null
  /** Debug ativo nesta conexão: trava a troca de banco. */
  bloqueioBanco?: boolean
  /** Já existe uma sessão/window de debug. */
  debugAtivo?: boolean
}

function BarraLateral({
  conexao,
  aoAbrirTabela,
  aoSelecionarBanco,
  aoAbrirDefinicao,
  aoEditarObjeto,
  aoDepurarObjeto,
  aoRecarregarBancos,
  aoAbrirConexoes,
  aoCriar,
  aoNovaConsultaEm,
  aoDumpBanco,
  aoCopiarBanco,
  aoDiagnosticarBanco,
  aoFlushServidor,
  aoInserirNoEditor,
  aoCriarTabela,
  aoEditarTabela,
  aoSolicitarExclusao,
  aoReconectar,
  revisaoMetadados,
  revisaoEventScheduler,
  aoLimparEsquema,
  aoAjustarZoom,
  revisaoArvore,
  bloqueioBanco,
  debugAtivo
}: Props): JSX.Element {
  const { t } = useI18n()
  const [largura, setLargura] = useState(() => {
    const salva = Number(localStorage.getItem(CHAVE_LARGURA))
    const inicial = Number.isFinite(salva) && salva > 0 ? salva : LARGURA_PADRAO
    return Math.max(LARGURA_MINIMA, Math.min(larguraMaxima(), inicial))
  })
  const larguraRef = useRef(largura)
  const redimensionando = useRef<{ x: number; largura: number } | null>(null)

  larguraRef.current = largura

  useEffect(() => {
    // No máximo um setState por frame: `mousemove` dispara muito mais que o
    // refresh, e cada setState re-renderiza a árvore inteira.
    let quadro = 0
    let pendente: number | null = null

    function aplicarPendente(): void {
      quadro = 0
      if (pendente === null) return
      setLargura(pendente)
      pendente = null
    }

    function mover(evento: MouseEvent): void {
      if (!redimensionando.current) return

      const nova = Math.max(
        LARGURA_MINIMA,
        Math.min(
          larguraMaxima(),
          redimensionando.current.largura + evento.clientX - redimensionando.current.x
        )
      )
      larguraRef.current = nova
      pendente = nova
      if (!quadro) quadro = window.requestAnimationFrame(aplicarPendente)
    }

    function soltar(): void {
      if (!redimensionando.current) return
      redimensionando.current = null
      if (quadro) window.cancelAnimationFrame(quadro)
      aplicarPendente()
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      localStorage.setItem(CHAVE_LARGURA, String(larguraRef.current))
    }

    window.addEventListener('mousemove', mover)
    window.addEventListener('mouseup', soltar)
    return () => {
      window.removeEventListener('mousemove', mover)
      window.removeEventListener('mouseup', soltar)
      if (quadro) window.cancelAnimationFrame(quadro)
    }
  }, [])

  return (
    <aside
      style={{ width: largura }}
      className="relative flex shrink-0 flex-col border-r border-borda bg-painel"
    >
      <div
        onMouseDown={(evento) => {
          evento.preventDefault()
          redimensionando.current = { x: evento.clientX, largura }
          document.body.style.cursor = 'col-resize'
          document.body.style.userSelect = 'none'
        }}
        className="absolute right-0 top-0 z-20 h-full w-1.5 cursor-col-resize bg-transparent transition hover:bg-marca/60"
        data-tip={t('sidebar.resize')}
        aria-label={t('sidebar.resize')}
        role="separator"
        aria-orientation="vertical"
        aria-valuemin={LARGURA_MINIMA}
        aria-valuemax={larguraMaxima()}
        aria-valuenow={largura}
      />
      <div
        className="flex h-9 shrink-0 items-center gap-1.5 border-b border-borda pl-3 pr-2"
        style={
          {
            backgroundColor: conexao?.perfil.arvoreFundo || undefined,
            ...(conexao?.perfil.arvoreCor
              ? {
                  '--texto': conexao.perfil.arvoreCor,
                  '--suave': conexao.perfil.arvoreCor,
                  color: conexao.perfil.arvoreCor
                }
              : {})
          } as React.CSSProperties
        }
      >
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave">
          <Database size={11} /> {t('sidebar.objects')}
        </span>

        {conexao && (
          <span className="min-w-0 truncate text-[10px] text-suave/70" data-tip={conexao.perfil.host}>
            {conexao.perfil.nome}
          </span>
        )}

        <button
          onClick={aoRecarregarBancos}
          className="ml-auto shrink-0 rounded-md border border-borda p-1.5 text-suave transition hover:border-marca hover:text-texto"
          data-tip={t('tree.refresh')}
          aria-label={t('tree.refresh')}
        >
          <RefreshCw size={12} />
        </button>
      </div>

      {conexao?.estado === 'conectando' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 pb-10 text-center">
          <Loader2 size={22} className="animate-spin text-suave/70" />
          <p className="text-[11px] text-suave">{t('conn.connecting')}</p>
        </div>
      ) : conexao && !conexao.sessao ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 pb-10 text-center">
          <Unlink size={24} className="text-erro/70" />
          <p className="text-xs font-medium text-erro">{t('conn.closed')}</p>
          {conexao.erro && (
            <p className="text-[10px] leading-relaxed text-suave/80">{conexao.erro}</p>
          )}
          <button
            onClick={aoReconectar}
            className="rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
          >
            {t('conn.reconnect')}
          </button>
        </div>
      ) : conexao ? (
        <ArvoreObjetos
          key={conexao.id}
          perfilId={conexao.id}
          arvoreFundo={conexao.perfil.arvoreFundo}
          arvoreCor={conexao.perfil.arvoreCor}
          bancos={conexao.bancos}
          bancoSelecionado={conexao.bancoSelecionado}
          aoSelecionarBanco={aoSelecionarBanco}
          aoAbrirTabela={aoAbrirTabela}
          aoAbrirDefinicao={aoAbrirDefinicao}
          aoEditarObjeto={aoEditarObjeto}
          aoDepurarObjeto={aoDepurarObjeto}
          aoRecarregarBancos={aoRecarregarBancos}
          aoCriar={aoCriar}
          aoNovaConsultaEm={aoNovaConsultaEm}
          aoDumpBanco={aoDumpBanco}
          aoCopiarBanco={aoCopiarBanco}
          aoDiagnosticarBanco={aoDiagnosticarBanco}
          aoFlushServidor={aoFlushServidor}
          aoInserirNoEditor={aoInserirNoEditor}
          aoCriarTabela={aoCriarTabela}
          aoEditarTabela={aoEditarTabela}
          aoSolicitarExclusao={aoSolicitarExclusao}
          revisaoMetadados={revisaoMetadados}
          revisaoEventScheduler={revisaoEventScheduler}
          aoLimparEsquema={aoLimparEsquema}
          bloqueioBanco={bloqueioBanco}
          debugAtivo={debugAtivo}
          aoAjustarZoom={aoAjustarZoom}
          revisaoArvore={revisaoArvore}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 pb-10 text-center">
          <Database size={24} className="text-suave/40" />
          <p className="text-[11px] leading-relaxed text-suave/70">{t('sidebar.empty')}</p>
          <button
            onClick={aoAbrirConexoes}
            className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
          >
            {t('app.openConnection')} <ArrowRight size={11} />
          </button>
        </div>
      )}
    </aside>
  )
}

/**
 * O objeto `conexao` é novo a cada tecla digitada no editor (o SQL mora nas
 * abas dela), mas a lateral só usa id/perfil/estado/sessão/bancos/banco
 * selecionado. Comparar só essas fatias faz a árvore inteira ser ignorada
 * na digitação; qualquer mudança real nelas (ou nos callbacks estáveis)
 * re-renderiza normalmente.
 */
function mesmaConexao(
  anterior: ConexaoAberta | null,
  proxima: ConexaoAberta | null
): boolean {
  if (anterior === proxima) return true
  if (!anterior || !proxima) return false
  return (
    anterior.id === proxima.id &&
    anterior.estado === proxima.estado &&
    anterior.erro === proxima.erro &&
    anterior.bancoSelecionado === proxima.bancoSelecionado &&
    anterior.sessao === proxima.sessao &&
    anterior.bancos === proxima.bancos &&
    anterior.perfil.nome === proxima.perfil.nome &&
    anterior.perfil.host === proxima.perfil.host &&
    anterior.perfil.arvoreFundo === proxima.perfil.arvoreFundo &&
    anterior.perfil.arvoreCor === proxima.perfil.arvoreCor
  )
}

function compararPropsBarraLateral(anterior: Props, proxima: Props): boolean {
  const id = proxima.conexao?.id
  return (
    mesmaConexao(anterior.conexao, proxima.conexao) &&
    anterior.bloqueioBanco === proxima.bloqueioBanco &&
    anterior.debugAtivo === proxima.debugAtivo &&
    anterior.revisaoArvore === proxima.revisaoArvore &&
    (id
      ? anterior.revisaoMetadados[id] === proxima.revisaoMetadados[id]
      : anterior.revisaoMetadados === proxima.revisaoMetadados) &&
    (id
      ? anterior.revisaoEventScheduler[id] === proxima.revisaoEventScheduler[id]
      : anterior.revisaoEventScheduler === proxima.revisaoEventScheduler) &&
    anterior.aoAbrirTabela === proxima.aoAbrirTabela &&
    anterior.aoSelecionarBanco === proxima.aoSelecionarBanco &&
    anterior.aoAbrirDefinicao === proxima.aoAbrirDefinicao &&
    anterior.aoEditarObjeto === proxima.aoEditarObjeto &&
    anterior.aoDepurarObjeto === proxima.aoDepurarObjeto &&
    anterior.aoRecarregarBancos === proxima.aoRecarregarBancos &&
    anterior.aoAbrirConexoes === proxima.aoAbrirConexoes &&
    anterior.aoCriar === proxima.aoCriar &&
    anterior.aoNovaConsultaEm === proxima.aoNovaConsultaEm &&
    anterior.aoDumpBanco === proxima.aoDumpBanco &&
    anterior.aoCopiarBanco === proxima.aoCopiarBanco &&
    anterior.aoDiagnosticarBanco === proxima.aoDiagnosticarBanco &&
    anterior.aoFlushServidor === proxima.aoFlushServidor &&
    anterior.aoInserirNoEditor === proxima.aoInserirNoEditor &&
    anterior.aoCriarTabela === proxima.aoCriarTabela &&
    anterior.aoEditarTabela === proxima.aoEditarTabela &&
    anterior.aoSolicitarExclusao === proxima.aoSolicitarExclusao &&
    anterior.aoReconectar === proxima.aoReconectar &&
    anterior.aoLimparEsquema === proxima.aoLimparEsquema &&
    anterior.aoAjustarZoom === proxima.aoAjustarZoom
  )
}

export default memo(BarraLateral, compararPropsBarraLateral)
