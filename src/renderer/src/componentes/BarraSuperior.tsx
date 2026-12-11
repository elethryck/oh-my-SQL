import type { JSX } from 'react'
import {
  Bug,
  CircleHelp,
  Copy,
  Database,
  Download,
  History,
  List,
  Loader2,
  Play,
  Server,
  Settings,
  Square,
  Star,
  Upload
} from 'lucide-react'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { useI18n } from '../i18n'
import SeletorTema from './SeletorTema'

interface Props {
  rotuloExecutar: string
  podeExecutar: boolean
  executando: boolean
  aoConexoes: () => void
  aoFavoritos: () => void
  aoHistorico?: () => void
  aoConfiguracoes: () => void
  aoAjuda: () => void
  aoExecutar: () => void
  aoExecutarScript: () => void
  aoDepurar: () => void
  podeDepurar: boolean
  abrindoDebug?: boolean
  debugAtivo?: boolean
  aoCancelar: () => void
  tema: Tema
  temasImportados: Tema[]
  temasEncontrados: TemaEncontrado[]
  aoEscolherTema: (id: string) => void
  aoImportarTema: () => void
  aoCarregarTemaEncontrado: (encontrado: TemaEncontrado) => void
  aoRemoverTema: (id: string) => void
  aoEditarTema: (id: string) => void
  podeGerenciar: boolean
  temBanco: boolean
  aoCriarBanco: () => void
  aoBackup: () => void
  aoImportar: () => void
  aoCopiarBanco: () => void
}

export default function BarraSuperior({
  rotuloExecutar,
  podeExecutar,
  executando,
  aoConexoes,
  aoFavoritos,
  aoHistorico,
  aoConfiguracoes,
  aoAjuda,
  aoExecutar,
  aoExecutarScript,
  aoDepurar,
  podeDepurar,
  abrindoDebug,
  debugAtivo,
  aoCancelar,
  tema,
  temasImportados,
  temasEncontrados,
  aoEscolherTema,
  aoImportarTema,
  aoCarregarTemaEncontrado,
  aoRemoverTema,
  aoEditarTema,
  podeGerenciar,
  temBanco,
  aoCriarBanco,
  aoBackup,
  aoImportar,
  aoCopiarBanco
}: Props): JSX.Element {
  const { t } = useI18n()

  const base =
    'grid size-8 shrink-0 place-items-center rounded-md border border-transparent text-suave transition disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent'

  const botao = `${base} hover:bg-painel2 hover:text-texto`

  return (
    <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-3">
      <button onClick={aoConexoes} className={botao} title={t('app.connections')}>
        <Server size={14} />
      </button>

      <button onClick={aoFavoritos} className={botao} title={t('favorites.title')}>
        <Star size={14} />
      </button>

      <button
        onClick={aoHistorico}
        disabled={!aoHistorico}
        className={botao}
        title={t('history.title')}
      >
        <History size={14} />
      </button>

      <button
        onClick={aoExecutar}
        disabled={!podeExecutar || executando}
        className={`${base} hover:bg-marca hover:text-[var(--texto-marca)]`}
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

      <button
        onClick={aoDepurar}
        disabled={!podeDepurar || executando || abrindoDebug}
        className={botao}
        title={
          abrindoDebug
            ? t('debug.preparing')
            : debugAtivo
              ? t('debug.sessionActive')
              : t('debug.debugSql')
        }
      >
        {abrindoDebug ? (
          <Loader2 size={14} className="animate-spin text-marca" />
        ) : (
          <Bug size={14} />
        )}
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

      <span className="mx-1 h-5 w-px shrink-0 bg-borda" />

      <button
        onClick={aoCriarBanco}
        disabled={!podeGerenciar}
        className={botao}
        title={t('app.createDatabase')}
      >
        <Database size={14} />
      </button>

      <button
        onClick={aoBackup}
        disabled={!podeGerenciar || !temBanco}
        className={botao}
        title={t('app.backupDatabase')}
      >
        <Download size={14} />
      </button>

      <button
        onClick={aoImportar}
        disabled={!podeGerenciar}
        className={botao}
        title={t('app.importSql')}
      >
        <Upload size={14} />
      </button>

      <button
        onClick={aoCopiarBanco}
        disabled={!podeGerenciar || !temBanco}
        className={botao}
        title={t('app.copyDatabase')}
      >
        <Copy size={14} />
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
          aoEditar={aoEditarTema}
        />

        <button onClick={aoAjuda} className={botao} title={t('help.title')}>
          <CircleHelp size={14} />
        </button>

        <button onClick={aoConfiguracoes} className={botao} title={t('settings.title')}>
          <Settings size={14} />
        </button>
      </div>
    </header>
  )
}
