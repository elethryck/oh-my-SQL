import type {
  PerfilPublico,
  ProgressoLoteAba,
  ResultadoConsulta,
  SessaoInfo,
  TipoObjeto
} from '@shared/tipos'

export type { HistoricoOperacao } from '@shared/tipos'

export interface AbaConsulta {
  id: string
  tipo: 'consulta' | 'dados' | 'historico'
  titulo: string
  sql: string
  banco?: string
  /**
   * Banco preso a esta aba (edição de objeto): a seleção da árvore não
   * propaga para cá — o CREATE do script é sem qualificador e depende
   * deste banco como contexto.
   */
  bancoFixo?: boolean
  tabela?: string
  /** Arquivo .sql associado (caminho absoluto). */
  arquivo?: string
  /** Favorito de origem, para o Ctrl+S salvar de volta nele. */
  favoritoId?: string
  resultado?: ResultadoConsulta
  /** SQL que gerou o resultado exibido (pode ser só a seleção). */
  sqlResultado?: string
  /** Origem de cada result set, paralela a `resultado.resultados`. */
  resultadosOrigem?: ExecucaoResultado[]
  /** Falhas de instruções do lote executado (com a linha de cada uma). */
  errosExecucao?: Array<{ linha?: number; declaracao: string; mensagem: string }>
  /** Progresso ao vivo de um lote em execução (prévia, tempos e contagens). */
  progressoLote?: ProgressoLoteAba
  /** Texto do último save/abertura; diferente de `sql` indica alterações. */
  sqlSalvo?: string
  /** Intervalo do SQL executado no documento, para localizá-lo no editor. */
  sqlInicio?: number
  sqlFim?: number
  /** Linha (1-based) onde o SQL executado começa no editor. */
  sqlLinha?: number
  /** A execução veio de F8: entra em modo de edição mesmo em joins. */
  edicaoAutomatica?: boolean
  /** Banco em que o resultado foi executado, para resolver nomes sem schema. */
  bancoResultado?: string
  /** Exibição do resultado: grade (padrão) ou texto (definições caem aqui). */
  modoResultado?: 'grade' | 'texto'
  /** Paginação do resultado (LIMIT/OFFSET); ausente = sem paginação. */
  paginacao?: {
    /** Página atual (1-based). */
    pagina: number
    /** Linhas por página. */
    tamanho: number
    /** A última página trouxe mais uma linha (habilita "próxima"). */
    temProxima?: boolean
  }
  erro?: string
  executando: boolean
}

export type AbaDesigner = 'colunas' | 'indices' | 'chaves' | 'opcoes' | 'sql'

export interface OpcoesDesignerTabela {
  aba?: AbaDesigner
  novoIndice?: boolean
  indiceFoco?: string
}

export type EstadoConexao = 'conectando' | 'conectada' | 'fechada'

export interface ConexaoAberta {
  /** Identidade da aba/sessão; pode repetir o perfil em outra conexão. */
  id: string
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
  tipo: 'erro' | 'info' | 'alerta'
  texto: string
  detalhes?: string[]
}


/** Pedido de recarga da árvore depois de um DDL (CREATE/DROP/ALTER). */
export interface RevisaoArvore {
  perfilId: string
  banco: string
  tipo?: TipoObjeto
  versao: number
}


export interface ContextoEditor {
  selecao: string
  declaracao: string
  /** Intervalo correspondente à seleção ou à instrução do cursor. */
  inicio: number
  fim: number
}

export interface OrigemExecucao {
  inicio: number
  fim: number
}

/** Dados da execução que produziu o resultado exibido na grade. */
export interface ExecucaoResultado {
  sql: string
  linha?: number
  inicio?: number
  fim?: number
}
