import type { JSX } from 'react'
import type { ConexaoAberta } from '../tipos-ui'
import { marca } from '../marca'

interface Props {
  conexao: ConexaoAberta | null
  totalConexoes: number
}

function plural(quantidade: number, singular: string, plural: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : plural}`
}

export default function StatusBar({ conexao, totalConexoes }: Props): JSX.Element {
  return (
    <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-borda bg-painel px-3 text-[10.5px] text-suave">
      {conexao ? (
        <>
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: 'var(--ok)' }} />
            {conexao.perfil.nome}
          </span>
          <span>·</span>
          <span>{conexao.perfil.host}:{conexao.perfil.porta}</span>
          <span>·</span>
          <span>{conexao.sessao.versao}</span>
          <span>·</span>
          <span className="text-marca">{conexao.bancoSelecionado ?? 'sem banco'}</span>
          <span>·</span>
          <span>thread {conexao.sessao.threadId}</span>
          <span>·</span>
          <span>{plural(conexao.abas.length, 'aba', 'abas')}</span>
        </>
      ) : (
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-suave/50" />
          Desconectado
        </span>
      )}

      <span className="ml-auto">
        {plural(totalConexoes, 'conexão', 'conexões')} · {marca.nome} {marca.versao}
      </span>
    </footer>
  )
}
