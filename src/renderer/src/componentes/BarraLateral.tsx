import type { JSX } from 'react'
import { ArrowRight, Database, Loader2, Unlink } from 'lucide-react'
import type { ObjetoBanco } from '@shared/tipos'
import type { ConexaoAberta, OpcoesDesignerTabela, RevisaoArvore } from '../tipos-ui'
import { useI18n } from '../i18n'
import ArvoreObjetos from './ArvoreObjetos'

interface Props {
  conexao: ConexaoAberta | null
  aoAbrirTabela: (banco: string, tabela: string) => void
  aoSelecionarBanco: (banco: string) => void
  aoAbrirDefinicao: (banco: string, objeto: ObjetoBanco) => void
  aoEditarObjeto: (banco: string, objeto: ObjetoBanco) => void
  aoRecarregarBancos: () => void
  aoAbrirConexoes: () => void
  aoCriar: (banco: string, tipo: ObjetoBanco['tipo'], tabela?: string) => void
  aoNovaConsultaEm: (banco: string) => void
  aoDumpBanco: (banco: string) => void
  aoCopiarBanco: (banco: string) => void
  aoCriarTabela: (banco: string) => void
  aoEditarTabela: (
    banco: string,
    tabela: string,
    opcoes?: OpcoesDesignerTabela
  ) => void
  aoDroparIndice: (
    banco: string,
    tabela: string,
    indice: string,
    primario: boolean
  ) => void
  aoReconectar: () => void
  revisaoArvore: RevisaoArvore | null
}

export default function BarraLateral({
  conexao,
  aoAbrirTabela,
  aoSelecionarBanco,
  aoAbrirDefinicao,
  aoEditarObjeto,
  aoRecarregarBancos,
  aoAbrirConexoes,
  aoCriar,
  aoNovaConsultaEm,
  aoDumpBanco,
  aoCopiarBanco,
  aoCriarTabela,
  aoEditarTabela,
  aoDroparIndice,
  aoReconectar,
  revisaoArvore
}: Props): JSX.Element {
  const { t } = useI18n()

  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-r border-borda bg-painel">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-borda px-3">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave">
          <Database size={11} /> {t('sidebar.objects')}
        </span>

        {conexao && (
          <span className="min-w-0 truncate text-[10px] text-suave/70" title={conexao.perfil.host}>
            {conexao.perfil.nome}
          </span>
        )}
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
          key={conexao.perfil.id}
          perfilId={conexao.perfil.id}
          bancos={conexao.bancos}
          bancoSelecionado={conexao.bancoSelecionado}
          aoSelecionarBanco={aoSelecionarBanco}
          aoAbrirTabela={aoAbrirTabela}
          aoAbrirDefinicao={aoAbrirDefinicao}
          aoEditarObjeto={aoEditarObjeto}
          aoRecarregarBancos={aoRecarregarBancos}
          aoCriar={aoCriar}
          aoNovaConsultaEm={aoNovaConsultaEm}
          aoDumpBanco={aoDumpBanco}
          aoCopiarBanco={aoCopiarBanco}
          aoCriarTabela={aoCriarTabela}
          aoEditarTabela={aoEditarTabela}
          aoDroparIndice={aoDroparIndice}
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
