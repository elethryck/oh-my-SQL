import type { JSX } from 'react'
import { ArrowRight, Database } from 'lucide-react'
import type { ObjetoBanco } from '@shared/tipos'
import type { Tema, TemaEncontrado } from '@shared/temas'
import type { ConexaoAberta } from '../tipos-ui'
import { useI18n } from '../i18n'
import ArvoreObjetos from './ArvoreObjetos'
import Logo from './Logo'
import SeletorIdioma from './SeletorIdioma'
import SeletorTema from './SeletorTema'

interface Props {
  conexao: ConexaoAberta | null
  tema: Tema
  temasImportados: Tema[]
  temasEncontrados: TemaEncontrado[]
  aoEscolherTema: (id: string) => void
  aoImportarTema: () => void
  aoCarregarTemaEncontrado: (encontrado: TemaEncontrado) => void
  aoRemoverTema: (id: string) => void
  aoAbrirTabela: (banco: string, tabela: string) => void
  aoSelecionarBanco: (banco: string) => void
  aoAbrirDefinicao: (banco: string, objeto: ObjetoBanco) => void
  aoEditarObjeto: (banco: string, objeto: ObjetoBanco) => void
  aoRecarregarBancos: () => void
  aoAbrirConexoes: () => void
  aoCriar: (banco: string, tipo: ObjetoBanco['tipo']) => void
  aoNovaConsultaEm: (banco: string) => void
}

export default function BarraLateral({
  conexao,
  tema,
  temasImportados,
  temasEncontrados,
  aoEscolherTema,
  aoImportarTema,
  aoCarregarTemaEncontrado,
  aoRemoverTema,
  aoAbrirTabela,
  aoSelecionarBanco,
  aoAbrirDefinicao,
  aoEditarObjeto,
  aoRecarregarBancos,
  aoAbrirConexoes,
  aoCriar,
  aoNovaConsultaEm
}: Props): JSX.Element {
  const { t } = useI18n()

  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-r border-borda bg-painel">
      <header className="flex items-center gap-2.5 px-3 py-3">
        <span className="text-marca">
          <Logo tamanho={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">{t('app.name')}</p>
          <p className="truncate text-[10px] text-suave">{t('app.tagline')}</p>
        </div>
      </header>

      <div className="flex items-center gap-1.5 px-3 pb-2">
        <SeletorIdioma />
        <SeletorTema
          tema={tema}
          importados={temasImportados}
          encontrados={temasEncontrados}
          aoEscolher={aoEscolherTema}
          aoImportarArquivo={aoImportarTema}
          aoCarregarEncontrado={aoCarregarTemaEncontrado}
          aoRemover={aoRemoverTema}
        />
      </div>

      <div className="flex items-center gap-1.5 border-t border-borda px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave">
          <Database size={11} /> {t('sidebar.objects')}
        </span>

        {conexao && (
          <span className="min-w-0 truncate text-[10px] text-suave/70" title={conexao.perfil.host}>
            {conexao.perfil.nome}
          </span>
        )}
      </div>

      {conexao ? (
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
