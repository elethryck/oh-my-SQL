import type { PerfilPublico, ResultadoConsulta, SessaoInfo } from '@shared/tipos'

export interface AbaConsulta {
  id: string
  tipo: 'consulta' | 'dados'
  titulo: string
  sql: string
  banco?: string
  tabela?: string
  resultado?: ResultadoConsulta
  erro?: string
  executando: boolean
}

export interface ConexaoAberta {
  perfil: PerfilPublico
  sessao: SessaoInfo
  bancos: string[]
  /** Banco marcado na árvore; contexto de execução das instruções. */
  bancoSelecionado: string | null
  abas: AbaConsulta[]
  abaAtiva: string | null
}

export interface Preferencias {
  salvarWorkspace: boolean
  restaurarWorkspace: boolean
}

export interface Aviso {
  tipo: 'erro' | 'info'
  texto: string
}
