/**
 * Temas de interface e de sintaxe, inspirados em paletas tradicionais de
 * editores open source. Os valores vivem em TypeScript e são aplicados como
 * variáveis CSS, para que interface e editor usem a mesma fonte de verdade.
 */

export interface Paleta {
  fundo: string
  painel: string
  painel2: string
  borda: string
  texto: string
  suave: string
  marca: string
  marcaForte: string
  /** Cor do texto sobre a cor da marca (botões preenchidos). */
  textoMarca: string
  ok: string
  alerta: string
  erro: string
  selecao: string
}

export interface PaletaEditor {
  fundo: string
  texto: string
  selecao: string
  linhaAtiva: string
  comentario: string
  palavraChave: string
  textoString: string
  numero: string
  funcao: string
  operador: string
  variavel: string
  tipo: string
  gutter: string
}

export interface Tema {
  /** `builtin:` para os nativos, `importado:<slug>` para os adicionados. */
  id: string
  nome: string
  origem: string
  /** Arquivo de origem, quando o tema veio do VSCodium ou de um arquivo. */
  origemArquivo?: string
  tipo: 'escuro' | 'claro'
  paleta: Paleta
  editor: PaletaEditor
  importado?: boolean
  /** Tema criado pelo editor interno (não veio de uma extensão). */
  personalizado?: boolean
  /** Id do tema usado como base no editor interno. */
  base?: string
}

/** Tema encontrado numa instalação do VSCodium/VS Code, ainda não importado. */
export interface TemaEncontrado {
  id: string
  nome: string
  extensao: string
  caminho: string
  tipo?: 'escuro' | 'claro'
}

export interface TemasDisponiveis {
  importados: Tema[]
  encontrados: TemaEncontrado[]
  pastas: string[]
}

export const TEMAS_NATIVOS: Tema[] = [
  {
    id: 'builtin:oh-my-sql',
    nome: 'oh-my-SQL (Dark)',
    origem: 'Paleta oh-my-SQL',
    tipo: 'escuro',
    paleta: {
      fundo: '#282a3a',
      painel: '#1e1f2b',
      painel2: '#3a3d4b',
      borda: '#3a3d4b',
      texto: '#eaf2f1',
      suave: '#888d94',
      marca: '#ffd76d',
      marcaForte: '#ffe08a',
      textoMarca: '#282a3a',
      ok: '#bad761',
      alerta: '#ff9b5e',
      erro: '#ff657a',
      selecao: '#535763'
    },
    editor: {
      fundo: '#282a3a',
      texto: '#eaf2f1',
      selecao: '#535763',
      linhaAtiva: '#323443',
      comentario: '#696d77',
      palavraChave: '#ff657a',
      textoString: '#ffd76d',
      numero: '#c39ac9',
      funcao: '#bad761',
      operador: '#ff657a',
      variavel: '#eaf2f1',
      tipo: '#9cd1bb',
      gutter: '#696d77'
    }
  },
  {
    id: 'builtin:oh-my-sql-light',
    nome: 'oh-my-SQL (Light)',
    origem: 'Paleta oh-my-SQL',
    tipo: 'claro',
    paleta: {
      fundo: '#ffffff',
      painel: '#fffcff',
      painel2: '#dcdce1',
      borda: '#e0e0e2',
      texto: '#383a42',
      suave: '#696c77',
      marca: '#4078f2',
      marcaForte: '#50a14f',
      textoMarca: '#ffffff',
      ok: '#50a14f',
      alerta: '#c18401',
      erro: '#e45649',
      selecao: '#dadee7'
    },
    editor: {
      fundo: '#fffeff',
      texto: '#383a42',
      selecao: '#cfe3ff',
      linhaAtiva: '#dadee7',
      comentario: '#a0a1a7',
      palavraChave: '#a626a4',
      textoString: '#50a14f',
      numero: '#986801',
      funcao: '#4078f2',
      operador: '#0184bc',
      variavel: '#e45649',
      tipo: '#c18401',
      gutter: '#9d9d9f'
    }
  },
  {
    id: 'builtin:one-monokai',
    nome: 'One Monokai',
    origem: 'One Dark + cores do Monokai',
    tipo: 'escuro',
    paleta: {
      fundo: '#282c34',
      painel: '#21252b',
      painel2: '#2f343d',
      borda: '#3b4048',
      texto: '#abb2bf',
      suave: '#828b99',
      marca: '#61afef',
      marcaForte: '#7cc0f5',
      textoMarca: '#1b1e24',
      ok: '#98c379',
      alerta: '#e5c07b',
      erro: '#e06c75',
      selecao: '#3e4451'
    },
    editor: {
      fundo: '#282c34',
      texto: '#abb2bf',
      selecao: '#264f78',
      linhaAtiva: '#2c313a',
      comentario: '#676f7d',
      palavraChave: '#c678dd',
      textoString: '#98c379',
      numero: '#d19a66',
      funcao: '#61afef',
      operador: '#56b6c2',
      variavel: '#e06c75',
      tipo: '#e5c07b',
      gutter: '#5c6370'
    }
  },
  {
    id: 'builtin:dracula',
    nome: 'Dracula',
    origem: 'Zeno Rocha',
    tipo: 'escuro',
    paleta: {
      fundo: '#282a36',
      painel: '#21222c',
      painel2: '#343746',
      borda: '#44475a',
      texto: '#f8f8f2',
      suave: '#8b9bd8',
      marca: '#bd93f9',
      marcaForte: '#d0b2fb',
      textoMarca: '#21222c',
      ok: '#50fa7b',
      alerta: '#f1fa8c',
      erro: '#ff5555',
      selecao: '#44475a'
    },
    editor: {
      fundo: '#282a36',
      texto: '#f8f8f2',
      selecao: '#44475a',
      linhaAtiva: '#343746',
      comentario: '#6272a4',
      palavraChave: '#ff79c6',
      textoString: '#f1fa8c',
      numero: '#bd93f9',
      funcao: '#50fa7b',
      operador: '#ff79c6',
      variavel: '#f8f8f2',
      tipo: '#8be9fd',
      gutter: '#6272a4'
    }
  },
  {
    id: 'builtin:monokai',
    nome: 'Monokai',
    origem: 'Wimer Hazenberg',
    tipo: 'escuro',
    paleta: {
      fundo: '#272822',
      painel: '#1e1f1a',
      painel2: '#2f3129',
      borda: '#49483e',
      texto: '#f8f8f2',
      suave: '#a8a493',
      marca: '#66d9ef',
      marcaForte: '#8ae4f5',
      textoMarca: '#1d1e19',
      ok: '#a6e22e',
      alerta: '#e6db74',
      erro: '#f92672',
      selecao: '#49483e'
    },
    editor: {
      fundo: '#272822',
      texto: '#f8f8f2',
      selecao: '#49483e',
      linhaAtiva: '#3e3d32',
      comentario: '#75715e',
      palavraChave: '#f92672',
      textoString: '#e6db74',
      numero: '#ae81ff',
      funcao: '#a6e22e',
      operador: '#f92672',
      variavel: '#f8f8f2',
      tipo: '#66d9ef',
      gutter: '#90908a'
    }
  },
  {
    id: 'builtin:darcula',
    nome: 'Darcula',
    origem: 'JetBrains',
    tipo: 'escuro',
    paleta: {
      fundo: '#2b2b2b',
      painel: '#313335',
      painel2: '#3c3f41',
      borda: '#4b4f52',
      texto: '#a9b7c6',
      suave: '#8c9aa8',
      marca: '#4a88c7',
      marcaForte: '#5f9dda',
      textoMarca: '#ffffff',
      ok: '#7fb171',
      alerta: '#cc7832',
      erro: '#ff6b68',
      selecao: '#214283'
    },
    editor: {
      fundo: '#2b2b2b',
      texto: '#a9b7c6',
      selecao: '#214283',
      linhaAtiva: '#323232',
      comentario: '#808080',
      palavraChave: '#cc7832',
      textoString: '#6a8759',
      numero: '#6897bb',
      funcao: '#ffc66d',
      operador: '#a9b7c6',
      variavel: '#a9b7c6',
      tipo: '#a9b7c6',
      gutter: '#606366'
    }
  },
  {
    id: 'builtin:one-light',
    nome: 'One Light',
    origem: 'Atom One Light',
    tipo: 'claro',
    paleta: {
      fundo: '#fafafa',
      painel: '#ffffff',
      painel2: '#f0f0f1',
      borda: '#e0e0e2',
      texto: '#383a42',
      suave: '#696c77',
      marca: '#4078f2',
      marcaForte: '#5489f5',
      textoMarca: '#ffffff',
      ok: '#50a14f',
      alerta: '#c18401',
      erro: '#e45649',
      selecao: '#e5e5eb'
    },
    editor: {
      fundo: '#fafafa',
      texto: '#383a42',
      selecao: '#cfe3ff',
      linhaAtiva: '#f0f0f1',
      comentario: '#a0a1a7',
      palavraChave: '#a626a4',
      textoString: '#50a14f',
      numero: '#986801',
      funcao: '#4078f2',
      operador: '#0184bc',
      variavel: '#e45649',
      tipo: '#c18401',
      gutter: '#9d9d9f'
    }
  }
]

export const TEMA_PADRAO = 'builtin:oh-my-sql'

export function temaPorId(id: string | null | undefined, extras: Tema[] = []): Tema {
  const todos = [...TEMAS_NATIVOS, ...extras]
  return (
    todos.find((tema) => tema.id === id) ??
    todos.find((tema) => tema.id === TEMA_PADRAO) ??
    todos[0] ??
    TEMAS_NATIVOS[0]
  )
}

/**
 * Converte valores gravados por versões anteriores ('escuro' / 'claro') para
 * os identificadores atuais.
 */
export function normalizarIdTema(valor: string | null): string {
  if (valor === 'escuro') return TEMA_PADRAO
  if (valor === 'claro') return 'builtin:one-light'
  // O tema claro foi promovido de personalizado para nativo.
  if (valor === 'personalizado:oh-my-sql-light') return 'builtin:oh-my-sql-light'
  if (
    valor &&
    (valor.startsWith('builtin:') ||
      valor.startsWith('importado:') ||
      valor.startsWith('personalizado:'))
  ) {
    return valor
  }
  return TEMA_PADRAO
}
