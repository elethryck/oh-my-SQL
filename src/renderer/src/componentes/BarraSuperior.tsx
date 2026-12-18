import { useEffect, useRef, useState, type JSX } from 'react'
import {
  Activity,
  Bug,
  CircleHelp,
  Copy,
  Database,
  Download,
  Eraser,
  FileCode,
  FileSpreadsheet,
  History,
  List,
  Loader2,
  Play,
  Server,
  Settings,
  Square,
  Star,
  Upload,
  Users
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
  aoImportarCsv: () => void
  aoCopiarBanco: () => void
  aoUsuarios: () => void
  aoFlush: () => void
  aoProcessos: () => void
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
  aoImportarCsv,
  aoCopiarBanco,
  aoUsuarios,
  aoFlush,
  aoProcessos
}: Props): JSX.Element {
  const { t } = useI18n()
  const [menuImportar, setMenuImportar] = useState(false)
  const menuImportarRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuImportar) return
    function fora(evento: MouseEvent): void {
      const alvo = evento.target as Node
      if (menuImportarRef.current?.contains(alvo)) return
      setMenuImportar(false)
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [menuImportar])

  const base =
    'grid size-8 shrink-0 place-items-center rounded-md border border-transparent text-suave transition disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent'

  const botao = `${base} hover:bg-painel2 hover:text-texto`

  return (
    <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-borda bg-painel px-3">
      <button
        onClick={aoConexoes}
        className={botao}
        data-tip={t('app.connections')}
        aria-label={t('app.connections')}
      >
        <Server size={14} />
      </button>

      <button
        onClick={aoFavoritos}
        className={botao}
        data-tip={t('favorites.title')}
        aria-label={t('favorites.title')}
      >
        <Star size={14} />
      </button>

      <button
        onClick={aoHistorico}
        disabled={!aoHistorico}
        className={botao}
        data-tip={t('history.title')}
        aria-label={t('history.title')}
      >
        <History size={14} />
      </button>

      <button
        onClick={aoExecutar}
        disabled={!podeExecutar || executando}
        className={`${base} hover:bg-marca hover:text-[var(--texto-marca)]`}
        data-tip={`${rotuloExecutar} (F9)`}
        aria-label={`${rotuloExecutar} (F9)`}
      >
        {executando ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
      </button>

      <button
        onClick={aoExecutarScript}
        disabled={!podeExecutar || executando}
        className={botao}
        data-tip={`${t('query.runAll')} (Shift+F9)`}
        aria-label={`${t('query.runAll')} (Shift+F9)`}
      >
        <List size={14} />
      </button>

      <button
        onClick={aoDepurar}
        disabled={!podeDepurar || executando || abrindoDebug}
        className={botao}
        data-tip={
          abrindoDebug
            ? t('debug.preparing')
            : debugAtivo
              ? t('debug.sessionActive')
              : t('debug.debugSql')
        }
        aria-label={t('debug.debugSql')}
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
          data-tip={t('query.cancel')}
          aria-label={t('query.cancel')}
        >
          <Square size={12} />
        </button>
      )}

      <span className="mx-1 h-5 w-px shrink-0 bg-borda" />

      <button
        onClick={aoCriarBanco}
        disabled={!podeGerenciar}
        className={botao}
        data-tip={t('app.createDatabase')}
        aria-label={t('app.createDatabase')}
      >
        <Database size={14} />
      </button>

      <button
        onClick={aoBackup}
        disabled={!podeGerenciar || !temBanco}
        className={botao}
        data-tip={t('app.backupDatabase')}
        aria-label={t('app.backupDatabase')}
      >
        <Download size={14} />
      </button>

      <div ref={menuImportarRef} className="relative">
        <button
          onClick={() => setMenuImportar((valor) => !valor)}
          disabled={!podeGerenciar}
          className={botao}
          data-tip={t('app.import')}
          aria-label={t('app.import')}
          aria-expanded={menuImportar}
        >
          <Upload size={14} />
        </button>

        {menuImportar && (
          <div className="absolute left-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-md border border-borda bg-painel py-1 shadow-xl">
            <button
              onClick={() => {
                setMenuImportar(false)
                aoImportar()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-suave transition hover:bg-painel2 hover:text-texto"
              data-tip={t('app.importSql')}
            >
              <FileCode size={12} />
              {t('app.importSql')}
            </button>
            <button
              onClick={() => {
                setMenuImportar(false)
                aoImportarCsv()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-suave transition hover:bg-painel2 hover:text-texto"
              data-tip={t('app.importCsv')}
            >
              <FileSpreadsheet size={12} />
              {t('app.importCsv')}
            </button>
          </div>
        )}
      </div>

      <button
        onClick={aoCopiarBanco}
        disabled={!podeGerenciar || !temBanco}
        className={botao}
        data-tip={t('app.copyDatabase')}
        aria-label={t('app.copyDatabase')}
      >
        <Copy size={14} />
      </button>

      <button
        onClick={aoUsuarios}
        disabled={!podeGerenciar}
        className={botao}
        data-tip={t('users.title')}
        aria-label={t('users.title')}
      >
        <Users size={14} />
      </button>

      <button
        onClick={aoFlush}
        disabled={!podeGerenciar}
        className={botao}
        data-tip={t('app.flushServer')}
        aria-label={t('app.flushServer')}
        data-flush-botao
      >
        <Eraser size={14} />
      </button>

      <button
        onClick={aoProcessos}
        disabled={!podeGerenciar}
        className={botao}
        data-tip={t('app.processList')}
        aria-label={t('app.processList')}
        data-processos-botao
      >
        <Activity size={14} />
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

        <button
          onClick={aoAjuda}
          className={botao}
          data-tip={t('help.title')}
          aria-label={t('help.title')}
        >
          <CircleHelp size={14} />
        </button>

        <button
          onClick={aoConfiguracoes}
          className={botao}
          data-tip={t('settings.title')}
          aria-label={t('settings.title')}
        >
          <Settings size={14} />
        </button>
      </div>
    </header>
  )
}
