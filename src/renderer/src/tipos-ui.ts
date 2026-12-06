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
  /** null quando a conexão salva não pôde ser restabelecida. */
  sessao: SessaoInfo | null
  erro?: string
  bancos: string[]
  /** Banco marcado na árvore; contexto de execução das instruções. */
  bancoSelecionado: string | null
  abas: AbaConsulta[]
  abaAtiva: string | null
}

export interface Aviso {
  tipo: 'erro' | 'info'
  texto: string
}
