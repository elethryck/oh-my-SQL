import { useMemo, type JSX } from 'react'
import {
  analisarNotas,
  type BlocoNotas,
  type TrechoInline
} from '@shared/notas-atualizacao'

function Trechos({
  trechos,
  aoAbrirLink
}: {
  trechos: TrechoInline[]
  aoAbrirLink: (url: string) => void
}): JSX.Element {
  return (
    <>
      {trechos.map((trecho, indice) => {
        if (trecho.href) {
          return (
            <button
              key={indice}
              type="button"
              onClick={() => aoAbrirLink(trecho.href!)}
              className="text-marca underline decoration-marca/40 underline-offset-2 transition hover:decoration-marca"
            >
              {trecho.texto}
            </button>
          )
        }
        if (trecho.codigo) {
          return (
            <code
              key={indice}
              className="rounded bg-fundo px-1 py-px font-mono text-[10.5px] text-texto ring-1 ring-borda/60"
            >
              {trecho.texto}
            </code>
          )
        }
        if (trecho.forte) {
          return (
            <span key={indice} className="font-semibold text-texto">
              {trecho.texto}
            </span>
          )
        }
        return <span key={indice}>{trecho.texto}</span>
      })}
    </>
  )
}

/**
 * Notas da release no estilo da página do GitHub: títulos destacados, itens
 * em bullets (com aninhamento), parágrafos e blocos de código.
 */
export default function NotasAtualizacao({
  texto,
  aoAbrirLink
}: {
  texto: string
  aoAbrirLink: (url: string) => void
}): JSX.Element {
  const blocos = useMemo<BlocoNotas[]>(() => analisarNotas(texto), [texto])

  return (
    <div className="space-y-1.5">
      {blocos.map((bloco, indice) => {
        if (bloco.tipo === 'titulo') {
          const grande = bloco.nivel <= 2
          return (
            <p
              key={indice}
              className={
                grande
                  ? 'mt-3 border-b border-borda pb-1 text-[13px] font-semibold text-texto first:mt-0'
                  : 'mt-2 text-[11.5px] font-semibold uppercase tracking-wide text-suave/90 first:mt-0'
              }
            >
              <Trechos trechos={bloco.trechos} aoAbrirLink={aoAbrirLink} />
            </p>
          )
        }

        if (bloco.tipo === 'item') {
          return (
            <div
              key={indice}
              className="flex gap-2 text-[11.5px] leading-relaxed text-suave"
              style={{ paddingLeft: bloco.nivel * 16 }}
            >
              <span
                aria-hidden="true"
                className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-marca/60"
              />
              <span className="min-w-0">
                <Trechos trechos={bloco.trechos} aoAbrirLink={aoAbrirLink} />
              </span>
            </div>
          )
        }

        if (bloco.tipo === 'codigo') {
          return (
            <pre
              key={indice}
              className="overflow-auto rounded-md border border-borda bg-fundo p-2 font-mono text-[10.5px] leading-relaxed text-texto"
            >
              {bloco.texto}
            </pre>
          )
        }

        return (
          <p
            key={indice}
            className="text-[11.5px] leading-relaxed text-suave"
          >
            <Trechos trechos={bloco.trechos} aoAbrirLink={aoAbrirLink} />
          </p>
        )
      })}
    </div>
  )
}
