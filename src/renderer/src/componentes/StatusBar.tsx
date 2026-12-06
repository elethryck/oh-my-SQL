import type { JSX } from 'react'
import type { PerfilPublico, SessaoInfo } from '@shared/tipos'
import { marca } from '../marca'

interface Props {
  perfil: PerfilPublico | null
  sessao: SessaoInfo | null
  totalAbas: number
}

export default function StatusBar({ perfil, sessao, totalAbas }: Props): JSX.Element {
  return (
    <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-borda bg-painel px-3 text-[10.5px] text-suave">
      {sessao && perfil ? (
        <>
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: 'var(--ok)' }} />
            {perfil.nome}
          </span>
          <span>·</span>
          <span>{perfil.host}:{perfil.porta}</span>
          <span>·</span>
          <span>{sessao.versao}</span>
          <span>·</span>
          <span>thread {sessao.threadId}</span>
        </>
      ) : (
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-suave/50" />
          Desconectado
        </span>
      )}

      <span className="ml-auto">
        {totalAbas} aba(s) · {marca.nome} {marca.versao}
      </span>
    </footer>
  )
}
