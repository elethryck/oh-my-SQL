import { useEffect, useRef, useState, type JSX } from 'react'
import { AlertTriangle, Loader2, PackageX, Trash2, X } from 'lucide-react'
import { useI18n } from '../i18n'
import type { ChaveI18n } from '@shared/i18n'
import type { AlvoExclusao } from '@shared/exclusao-arvore'

interface Props {
  alvo: AlvoExclusao
  comando: string
  executando: boolean
  aoFechar: () => void
  aoConfirmar: () => void
}

const TITULO: Record<AlvoExclusao['tipo'], ChaveI18n> = {
  banco: 'delete.kind.database',
  tabela: 'delete.kind.table',
  view: 'delete.kind.view',
  procedimento: 'delete.kind.procedure',
  funcao: 'delete.kind.function',
  trigger: 'delete.kind.trigger',
  evento: 'delete.kind.event',
  indice: 'delete.kind.index'
}

export default function DialogoExcluirObjeto({
  alvo,
  comando,
  executando,
  aoFechar,
  aoConfirmar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [texto, setTexto] = useState('')
  const campo = useRef<HTMLInputElement>(null)
  const confere = texto === alvo.nome

  useEffect(() => {
    campo.current?.focus()
  }, [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !executando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, executando])

  const aviso =
    alvo.tipo === 'banco'
      ? t('delete.warningDatabase', { name: alvo.nome })
      : alvo.tipo === 'tabela'
      ? t('delete.warningTable', { name: alvo.nome, database: alvo.banco })
      : alvo.tipo === 'view'
        ? t('delete.warningView', { name: alvo.nome, database: alvo.banco })
        : alvo.tipo === 'indice'
          ? t('delete.warningIndex', { name: alvo.nome, table: alvo.tabela })
          : alvo.tipo === 'trigger'
            ? t('delete.warningTrigger', { name: alvo.nome, database: alvo.banco })
            : alvo.tipo === 'evento'
              ? t('delete.warningEvent', { name: alvo.nome, database: alvo.banco })
              : t('delete.warningRoutine', {
                  kind: t(TITULO[alvo.tipo]).toLowerCase(),
                  name: alvo.nome
                })

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !executando) aoFechar()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-erro/50 bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-erro/40 bg-erro/10 px-5 py-3">
          <AlertTriangle size={17} className="shrink-0 text-erro" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-texto">
              {t('delete.title')}
            </h2>
            <p className="truncate text-[10.5px] text-erro">
              {t(TITULO[alvo.tipo])} ·{' '}
              {alvo.tipo === 'indice'
                ? `${alvo.banco}.${alvo.tabela}`
                : alvo.banco}
            </p>
          </div>
          <button
            onClick={aoFechar}
            disabled={executando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-50"
            aria-label={t('settings.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4 text-[12px] leading-relaxed text-suave">
          <div className="flex items-start gap-2.5 rounded-lg border border-erro/40 bg-erro/10 px-3 py-2.5">
            <PackageX size={16} className="mt-0.5 shrink-0 text-erro" />
            <div>
              <p className="font-mono text-[12px] font-semibold text-texto">
                {alvo.nome}
              </p>
              <p className="mt-0.5 text-erro">{aviso}</p>
              <p className="mt-1 text-[11px] font-medium text-erro/90">
                {t('delete.irreversible')}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-suave/70">
              {t('delete.command')}
            </p>
            <pre className="select-all overflow-x-auto rounded-md border border-borda bg-fundo px-3 py-2 font-mono text-[11px] text-texto">
              {comando}
            </pre>
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px]">
              {t('delete.typeToConfirm', { name: alvo.nome })}
            </span>
            <input
              ref={campo}
              value={texto}
              onChange={(evento) => setTexto(evento.target.value)}
              disabled={executando}
              spellCheck={false}
              autoComplete="off"
              placeholder={alvo.nome}
              className="h-8 w-full rounded-md border border-borda bg-fundo px-2.5 font-mono text-[12px] text-texto outline-none transition focus:border-erro disabled:opacity-60"
              onKeyDown={(evento) => {
                if (evento.key === 'Enter' && confere && !executando) {
                  evento.preventDefault()
                  aoConfirmar()
                }
              }}
            />
          </label>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda px-5 py-3">
          <button
            onClick={aoFechar}
            disabled={executando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-50"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={aoConfirmar}
            disabled={!confere || executando}
            className="flex items-center gap-1.5 rounded-md border border-erro/60 bg-erro/15 px-3.5 py-1.5 text-xs font-medium text-erro transition hover:bg-erro/25 disabled:cursor-default disabled:border-borda disabled:bg-transparent disabled:text-suave/40"
          >
            {executando ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Trash2 size={12} />
            )}
            {executando ? t('delete.deleting') : t('delete.action')}
          </button>
        </footer>
      </div>
    </div>
  )
}
