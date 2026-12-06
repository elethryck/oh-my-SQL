/** Opções de fonte e tamanho oferecidas nas configurações. */

export interface OpcaoFonte {
  nome: string
  valor: string
}

export const FONTES_INTERFACE: OpcaoFonte[] = [
  {
    nome: 'Sistema',
    valor:
      '"Inter", "Geist", system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif'
  },
  { nome: 'Inter', valor: 'Inter, system-ui, sans-serif' },
  { nome: 'Cantarell', valor: 'Cantarell, system-ui, sans-serif' },
  { nome: 'Noto Sans', valor: '"Noto Sans", system-ui, sans-serif' },
  { nome: 'Liberation Sans', valor: '"Liberation Sans", Arial, sans-serif' },
  { nome: 'DejaVu Sans', valor: '"DejaVu Sans", Verdana, sans-serif' }
]

export const FONTES_EDITOR: OpcaoFonte[] = [
  {
    nome: 'Mono do sistema',
    valor:
      'ui-monospace, "SFMono-Regular", "Cascadia Code", "JetBrains Mono", "Noto Sans Mono", "DejaVu Sans Mono", monospace'
  },
  { nome: 'JetBrains Mono', valor: '"JetBrains Mono", ui-monospace, monospace' },
  { nome: 'Fira Code', valor: '"Fira Code", ui-monospace, monospace' },
  { nome: 'Cascadia Code', valor: '"Cascadia Code", Consolas, ui-monospace, monospace' },
  { nome: 'Consolas', valor: 'Consolas, "Courier New", monospace' },
  { nome: 'Noto Sans Mono', valor: '"Noto Sans Mono", ui-monospace, monospace' },
  { nome: 'Liberation Mono', valor: '"Liberation Mono", "Courier New", monospace' },
  { nome: 'DejaVu Sans Mono', valor: '"DejaVu Sans Mono", monospace' }
]

export const TAMANHO_INTERFACE = { minimo: 11, maximo: 18, padrao: 13 }
export const TAMANHO_EDITOR = { minimo: 10, maximo: 24, padrao: 13 }
