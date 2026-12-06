import type { ResultadoConsulta } from '@shared/tipos'

export interface Aba {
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

export interface Aviso {
  tipo: 'erro' | 'info'
  texto: string
}
