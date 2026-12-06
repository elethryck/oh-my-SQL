import type { JSX } from 'react'
import { List, Play, Server, Settings } from 'lucide-react'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { useI18n } from '../i18n'
import Logo from './Logo'
import SeletorTema from './SeletorTema'

interface Props {
  rotuloExecutar: string
  podeExecutar: boolean
  executando: boolean
  aoConexoes: () => void
  aoConfiguracoes: () => void
  aoExecutar: () => void
  aoExecutarScript: () => void
  tema: Tema
  temasImportados: Tema[]
  temasEncontrados: TemaEncontrado[]
  aoEscolherTema: (id: string) => void
  aoImportarTema: () => void
  aoCarregarTemaEncontrado: (encontrado: TemaEncontrado) => void
  aoRemoverTema: (id: string) => void
}

export default function BarraSuperior({
  rotuloExecutar,
  podeExecutar,
  executando,
  aoConexoes,
  aoConfiguracoes,
  aoExecutar,
  aoExecutarScript,
  tema,
  temasImportados,
  temasEncontrados,
  aoEscolherTema,
  aoImportarTema,
  aoCarregarTemaEncontrado,
  aoRemoverTema
}: Props): JSX.Element {
  const { t } = useI18n()

  const acao =
    'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition disabled:cursor-default disabled:opacity-40'

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-borda bg-painel px-3">
      <span className="text-marca">
        <Logo tamanho={20} />
      </span>
      <span className="truncate text-sm font-semibold">{t('app.name')}</span>

      <div className="mx-1.5 h-5 w-px bg-borda" />

      <button
        onClick={aoConexoes}
        className={`${acao} text-suave hover:bg-painel2 hover:text-texto`}
        title={t('app.connections')}
      >
        <Server size={13} />
        {t('app.connections')}
      </button>

      <button
        onClick={aoExecutar}
        disabled={!podeExecutar || executando}
        className={`${acao} bg-marca font-medium text-[var(--texto-marca)] hover:bg-marca-forte`}
        title={`${rotuloExecutar} (F9)`}
      >
        <Play size={12} />
        {rotuloExecutar}
      </button>

      <button
        onClick={aoExecutarScript}
        disabled={!podeExecutar || executando}
        className={`${acao} border border-borda text-suave hover:border-marca hover:text-texto`}
        title={`${t('query.runAll')} (Ctrl+Shift+F9)`}
      >
        <List size={12} />
        {t('query.runAll')}
      </button>

      <div className="ml-auto flex items-center gap-1.5">
        <SeletorTema
          tema={tema}
          importados={temasImportados}
          encontrados={temasEncontrados}
          aoEscolher={aoEscolherTema}
          aoImportarArquivo={aoImportarTema}
          aoCarregarEncontrado={aoCarregarTemaEncontrado}
          aoRemover={aoRemoverTema}
        />

        <button
          onClick={aoConfiguracoes}
          className="rounded-md border border-borda p-1.5 text-suave transition hover:border-marca hover:text-texto"
          title={t('settings.title')}
        >
          <Settings size={13} />
        </button>
      </div>
    </header>
  )
}
