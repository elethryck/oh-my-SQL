import { useEffect, useRef, useState, type JSX } from 'react'
import { Check, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { TEMAS_NATIVOS } from '@shared/temas'
import { useI18n } from '../i18n'

interface Props {
  tema: Tema
  importados: Tema[]
  encontrados: TemaEncontrado[]
  aoEscolher: (id: string) => void
  aoImportarArquivo: () => void
  aoCarregarEncontrado: (encontrado: TemaEncontrado) => void
  aoRemover: (id: string) => void
  aoEditar: (id: string) => void
}

function Amostra({ tema }: { tema: Tema }): JSX.Element {
  return (
    <span className="flex shrink-0 items-center gap-[3px]">
      {[tema.paleta.fundo, tema.paleta.marca, tema.editor.palavraChave].map((cor, indice) => (
        <span
          key={indice}
          className="size-2 rounded-full border border-black/25"
          style={{ backgroundColor: cor }}
        />
      ))}
    </span>
  )
}

export default function SeletorTema({
  tema,
  importados,
  encontrados,
  aoEscolher,
  aoImportarArquivo,
  aoCarregarEncontrado,
  aoRemover,
  aoEditar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return

    function aoClicarFora(evento: MouseEvent): void {
      if (caixa.current && !caixa.current.contains(evento.target as Node)) setAberto(false)
    }

    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') setAberto(false)
    }

    document.addEventListener('mousedown', aoClicarFora)
    document.addEventListener('keydown', aoTeclar)
    return () => {
      document.removeEventListener('mousedown', aoClicarFora)
      document.removeEventListener('keydown', aoTeclar)
    }
  }, [aberto])

  const item =
    'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11.5px] transition hover:bg-painel2'
  const tituloSecao =
    'px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-suave/80'

  const personalizados = importados.filter((opcao) => opcao.personalizado)
  const importadosReais = importados.filter((opcao) => !opcao.personalizado)

  function linhaTema(opcao: Tema): JSX.Element {
    return (
      <div
        key={opcao.id}
        className="group flex items-center gap-2 rounded px-2 py-1.5 transition hover:bg-painel2"
      >
        <button
          onClick={() => {
            aoEscolher(opcao.id)
            setAberto(false)
          }}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[11.5px]"
        >
          <Amostra tema={opcao} />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{opcao.nome}</span>
            <span className="block truncate text-[10px] text-suave/80">{opcao.origem}</span>
          </span>
          {tema.id === opcao.id && <Check size={12} className="shrink-0 text-marca" />}
        </button>

        {opcao.personalizado && (
          <button
            onClick={() => {
              aoEditar(opcao.id)
              setAberto(false)
            }}
            className="rounded p-1 text-suave/60 opacity-0 transition hover:text-texto group-hover:opacity-100"
            data-tip={t('theme.edit')}
          aria-label={t('theme.edit')}
          >
            <Pencil size={11} />
          </button>
        )}

        <button
          onClick={() => aoRemover(opcao.id)}
          className="rounded p-1 text-suave/60 opacity-0 transition hover:text-erro group-hover:opacity-100"
          data-tip={opcao.personalizado ? t('theme.removeCustom') : t('theme.remove')}
          aria-label={opcao.personalizado ? t('theme.removeCustom') : t('theme.remove')}
        >
          <Trash2 size={11} />
        </button>
      </div>
    )
  }

  return (
    <div className="relative ml-auto" ref={caixa}>
      <button
        data-seletor-tema
        onClick={() => setAberto((valor) => !valor)}
        className="grid size-8 shrink-0 place-items-center rounded-md border border-transparent text-suave transition hover:bg-painel2 hover:text-texto"
        data-tip={t('theme.title', { name: tema.nome, origin: tema.origem })}
      >
        <Amostra tema={tema} />
      </button>

      {aberto && (
        <div className="absolute right-0 top-full z-50 mt-1 max-h-[70vh] w-[262px] overflow-y-auto rounded-lg border border-borda bg-painel py-1 shadow-2xl">
          <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-suave/80">
              {t('theme.native')}
            </span>
            {/* Acesso rápido ao editor do tema atual (nativo/importado abre
                duplicado; personalizado abre para editar direto). */}
            <button
              type="button"
              data-abrir-editor-tema
              onClick={() => {
                aoEditar(tema.id)
                setAberto(false)
              }}
              className="rounded p-1 text-suave/70 transition hover:bg-painel2 hover:text-texto"
              title={t('theme.edit')}
              aria-label={t('theme.edit')}
            >
              <Pencil size={11} />
            </button>
          </div>

          {TEMAS_NATIVOS.map((opcao) => (
            <button
              key={opcao.id}
              onClick={() => {
                aoEscolher(opcao.id)
                setAberto(false)
              }}
              className={item}
            >
              <Amostra tema={opcao} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{opcao.nome}</span>
                <span className="block truncate text-[10px] text-suave/80">{opcao.origem}</span>
              </span>
              {tema.id === opcao.id && <Check size={12} className="shrink-0 text-marca" />}
            </button>
          ))}

          {personalizados.length > 0 && (
            <>
              <p className={tituloSecao}>{t('theme.custom')}</p>
              {personalizados.map(linhaTema)}
            </>
          )}

          {importadosReais.length > 0 && (
            <>
              <p className={tituloSecao}>{t('theme.imported')}</p>
              {importadosReais.map(linhaTema)}
            </>
          )}

          {encontrados.length > 0 && (
            <>
              <p className={tituloSecao}>{t('theme.found')}</p>

              {encontrados.map((opcao) => (
                <button
                  key={opcao.id}
                  onClick={() => {
                    aoCarregarEncontrado(opcao)
                    setAberto(false)
                  }}
                  className={`${item} group`}
                  title={opcao.caminho}
                >
                  <Plus size={12} className="shrink-0 text-suave group-hover:text-marca" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{opcao.nome}</span>
                    <span className="block truncate text-[10px] text-suave/80">
                      {opcao.extensao}
                    </span>
                  </span>
                </button>
              ))}
            </>
          )}

          <div className="mt-1 border-t border-borda pt-1">
            <button onClick={aoImportarArquivo} className={item}>
              <Upload size={12} className="shrink-0 text-suave" />
              <span className="flex-1">{t('theme.importFile')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
