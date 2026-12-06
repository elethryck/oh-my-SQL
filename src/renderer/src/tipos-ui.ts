import type { PerfilPublico, ResultadoConsulta, SessaoInfo, TipoObjeto } from '@shared/tipos'

export interface AbaConsulta {
  id: string
  tipo: 'consulta' | 'dados'
  titulo: string
  sql: string
  banco?: string
  tabela?: string
  resultado?: ResultadoConsulta
  /** SQL que gerou o resultado exibido (pode ser só a seleção). */
  sqlResultado?: string
  /** Banco em que o resultado foi executado, para resolver nomes sem schema. */
  bancoResultado?: string
  erro?: string
  executando: boolean
}

export type EstadoConexao = 'conectando' | 'conectada' | 'fechada'

export interface ConexaoAberta {
  perfil: PerfilPublico
  /** null enquanto conecta e quando a conexão salva não pôde ser restabelecida. */
  sessao: SessaoInfo | null
  estado: EstadoConexao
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


/** Pedido de recarga da árvore depois de um DDL (CREATE/DROP/ALTER). */
export interface RevisaoArvore {
  perfilId: string
  banco: string
  tipo?: TipoObjeto
  versao: number
}
