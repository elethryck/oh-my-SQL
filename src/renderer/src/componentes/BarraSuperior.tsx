import type { JSX } from 'react'
import { List, Loader2, Play, Server, Settings, Square } from 'lucide-react'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { useI18n } from '../i18n'
import icone from '../assets/icone.png'
import SeletorTema from './SeletorTema'

interface Props {
  rotuloExecutar: string
  podeExecutar: boolean
  executando: boolean
  aoConexoes: () => void
  aoConfiguracoes: () => void
  aoExecutar: () => void
  aoExecutarScript: () => void
  aoCancelar: () => void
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
  aoCancelar,
  tema,
  temasImportados,
  temasEncontrados,
  aoEscolherTema,
  aoImportarTema,
  aoCarregarTemaEncontrado,
  aoRemoverTema
}: Props): JSX.Element {
  const { t } = useI18n()

  const botao =
    'grid size-8 shrink-0 place-items-center rounded-md border border-transparent text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent'

  return (
    <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-3">
      <img src={icone} alt="" className="size-6 shrink-0 rounded-[6px]" />
      <span className="truncate text-sm font-semibold">{t('app.name')}</span>

      <div className="mx-1.5 h-5 w-px bg-borda" />

      <button onClick={aoConexoes} className={botao} title={t('app.connections')}>
        <Server size={14} />
      </button>

      <button
        onClick={aoExecutar}
        disabled={!podeExecutar || executando}
        className={`${botao} bg-marca text-[var(--texto-marca)] hover:bg-marca-forte hover:text-[var(--texto-marca)] disabled:hover:bg-marca`}
        title={`${rotuloExecutar} (F9)`}
      >
        {executando ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
      </button>

      <button
        onClick={aoExecutarScript}
        disabled={!podeExecutar || executando}
        className={botao}
        title={`${t('query.runAll')} (Ctrl+Shift+F9)`}
      >
        <List size={14} />
      </button>

      {executando && (
        <button
          onClick={aoCancelar}
          className={`${botao} hover:text-erro`}
          title={t('query.cancel')}
        >
          <Square size={12} />
        </button>
      )}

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

        <button onClick={aoConfiguracoes} className={botao} title={t('settings.title')}>
          <Settings size={14} />
        </button>
      </div>
    </header>
  )
}
