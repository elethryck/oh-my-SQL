/** Tipos compartilhados entre o processo principal, o preload e a interface. */

import type { Tema, TemasDisponiveis } from './temas'

export interface Perfil {
  id: string
  nome: string
  host: string
  porta: number
  usuario: string
  base?: string
  ssl: boolean
  cor: string
  /** Só existe no processo principal. O renderer nunca recebe a senha. */
  senha?: string
}

export type PerfilPublico = Omit<Perfil, 'senha'> & { temSenha: boolean }

export interface SessaoInfo {
  perfilId: string
  versao: string
  bancoAtual: string | null
  threadId: number
  caracteres: string
}

export interface ColunaResultado {
  nome: string
  tipo: string
}

export type ValorCelula = string | number | null

export interface ResultadoConsulta {
  colunas: ColunaResultado[]
  linhas: ValorCelula[][]
  linhasAfetadas: number | null
  aviso?: string
  tempoMs: number
  comandos: number
  truncado: boolean
}

export type TipoObjeto = 'tabela' | 'view' | 'procedimento' | 'funcao' | 'trigger' | 'evento'

/** Mapa tabela → colunas, usado pelo autocomplete do editor. */
export type EsquemaCompletacao = Record<string, string[]>

export interface ObjetoBanco {
  nome: string
  tipo: TipoObjeto
  motor?: string
  linhasAproximadas?: number
  comentario?: string
}

export interface ColunaTabela {
  nome: string
  tipo: string
  nulo: boolean
  chave: string
  padrao: string | null
  extra: string
  comentario: string
}

export type Resposta<T> = { ok: true; dados: T } | { ok: false; erro: string }

export interface PedidoConsulta {
  perfilId: string
  sql: string
  limite?: number
  /** Banco em que a instrução deve rodar (vira `USE` antes da query). */
  banco?: string
}

export interface PedidoCsv {
  colunas: string[]
  linhas: ValorCelula[][]
  nomeSugerido: string
}

/** Canal exposto pelo preload em `window.ohMySql`. */
export interface ApiOhMySql {
  perfis: {
    listar: () => Promise<Resposta<PerfilPublico[]>>
    salvar: (perfil: Perfil) => Promise<Resposta<PerfilPublico>>
    remover: (id: string) => Promise<Resposta<void>>
  }
  conexoes: {
    testar: (perfil: Perfil) => Promise<Resposta<SessaoInfo>>
    abrir: (perfil: Perfil) => Promise<Resposta<SessaoInfo>>
    fechar: (perfilId: string) => Promise<Resposta<void>>
    ativas: () => Promise<Resposta<string[]>>
  }
  schema: {
    bancos: (perfilId: string) => Promise<Resposta<string[]>>
    objetos: (perfilId: string, banco: string) => Promise<Resposta<ObjetoBanco[]>>
    colunas: (perfilId: string, banco: string, tabela: string) => Promise<Resposta<ColunaTabela[]>>
    completacao: (perfilId: string, banco: string) => Promise<Resposta<EsquemaCompletacao>>
    definicao: (
      perfilId: string,
      banco: string,
      tipo: TipoObjeto,
      nome: string
    ) => Promise<Resposta<string>>
  }
  consulta: {
    executar: (pedido: PedidoConsulta) => Promise<Resposta<ResultadoConsulta>>
    cancelar: (perfilId: string) => Promise<Resposta<void>>
  }
  exportar: {
    csv: (pedido: PedidoCsv) => Promise<Resposta<string | null>>
  }
  idioma: {
    obter: () => Promise<Resposta<string>>
    definir: (idioma: string) => Promise<Resposta<void>>
  }
  temas: {
    listar: () => Promise<Resposta<TemasDisponiveis>>
    /** Importa (e persiste) o tema de um arquivo .json/.vsix ou de uma extensão instalada. */
    carregar: (caminho: string, nome?: string) => Promise<Resposta<Tema>>
    importarArquivo: () => Promise<Resposta<Tema | null>>
    remover: (id: string) => Promise<Resposta<void>>
  }
}
