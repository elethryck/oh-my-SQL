import type { JSX } from 'react'
import { Loader2, Plus, Unlink, X } from 'lucide-react'
import type { ConexaoAberta } from '../tipos-ui'
import { useI18n } from '../i18n'

interface Props {
  conexoes: ConexaoAberta[]
  ativa: string | null
  aoSelecionar: (perfilId: string) => void
  aoFechar: (perfilId: string) => void
  aoAbrirTela: () => void
}

export default function BarraConexoes({
  conexoes,
  ativa,
  aoSelecionar,
  aoFechar,
  aoAbrirTela
}: Props): JSX.Element {
  const { t } = useI18n()

  return (
    <div
      className="flex h-9 shrink-0 items-stretch gap-px overflow-x-auto border-b border-borda bg-painel"
      onDoubleClick={(evento) => {
        if (evento.target === evento.currentTarget) aoAbrirTela()
      }}
    >
      {conexoes.map((conexao) => {
        const selecionada = conexao.id === ativa
        const iguais = conexoes.filter(
          (item) => item.perfil.id === conexao.perfil.id
        )
        const indice = iguais.findIndex((item) => item.id === conexao.id) + 1
        const nome =
          iguais.length > 1
            ? `${conexao.perfil.nome} (${indice})`
            : conexao.perfil.nome

        return (
          <div
            key={conexao.id}
            className={`group flex min-w-0 shrink-0 items-center gap-2 border-r border-borda px-3 text-xs transition ${
              selecionada
                ? 'bg-fundo text-texto shadow-[inset_0_2px_0_0_var(--marca)]'
                : 'text-suave hover:bg-painel2'
            }`}
          >
            <button
              onClick={() => aoSelecionar(conexao.id)}
              className="flex min-w-0 items-center gap-2"
              title={
                conexao.estado === 'conectando'
                  ? `${conexao.perfil.host}:${conexao.perfil.porta} — ${t('conn.connecting')}`
                  : conexao.sessao
                    ? `${conexao.perfil.usuario}@${conexao.perfil.host}:${conexao.perfil.porta}`
                    : `${t('conn.closed')}: ${conexao.erro ?? ''}`
              }
            >
              {conexao.estado === 'conectando' ? (
                <Loader2 size={11} className="shrink-0 animate-spin text-suave" />
              ) : conexao.sessao ? (
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: conexao.perfil.cor }}
                />
              ) : (
                <Unlink size={12} className="shrink-0 text-erro" />
              )}
              <span
                className={`max-w-[170px] truncate ${
                  conexao.estado === 'fechada' ? 'text-erro/90' : ''
                }`}
              >
                {nome}
              </span>
            </button>

            <button
              onClick={() => aoFechar(conexao.id)}
              className="rounded p-0.5 text-suave/60 opacity-0 transition hover:bg-painel2 hover:text-texto group-hover:opacity-100"
              title={t('tab.closeConnection')}
            >
              <X size={11} />
            </button>
          </div>
        )
      })}

      <button
        onClick={aoAbrirTela}
        className="flex shrink-0 items-center gap-1 px-2.5 text-suave transition hover:bg-painel2 hover:text-texto"
        title={t('conn.newHint')}
      >
        <Plus size={13} />
      </button>
    </div>
  )
}
