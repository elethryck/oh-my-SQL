import { useEffect, useMemo, useState, type JSX } from 'react'
import { Braces, Check, Copy, Hash, ScanText, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  /** Nome da variável ou coluna inspecionada. */
  titulo: string
  /** Contexto opcional (rotina, result set, linha…). */
  contexto?: string
  /** Valor completo, sem o truncamento da lista. */
  valor: string
  aoFechar: () => void
}

type AbaValor = 'texto' | 'json' | 'hex'

/** Limite do hex dump para não travar a janela com valores gigantes. */
const LIMITE_HEX = 32 * 1024

function tentarJson(valor: string): string | null {
  const limpo = valor.trim()
  if (!limpo || (limpo[0] !== '{' && limpo[0] !== '[')) return null
  try {
    return JSON.stringify(JSON.parse(limpo), null, 2)
  } catch {
    return null
  }
}

function pareceBinario(valor: string): boolean {
  // Bytes de controle (exceto tab/CR/LF) ou o caractere de substituição que
  // aparece quando o HEX do engine não é UTF-8 válido.
  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/.test(valor)
}

function hexdump(valor: string): string {
  const bytes = new TextEncoder().encode(
    valor.length > LIMITE_HEX ? valor.slice(0, LIMITE_HEX) : valor
  )
  const linhas: string[] = []
  for (let inicio = 0; inicio < bytes.length; inicio += 16) {
    const bloco = bytes.slice(inicio, inicio + 16)
    const hex = [...bloco]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ')
    const ascii = [...bloco]
      .map((byte) => (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '.'))
      .join('')
    linhas.push(
      `${inicio.toString(16).padStart(8, '0')}  ${hex}  ${ascii}`
    )
  }
  return linhas.join('\n')
}

export default function DialogoInspecionarValor({
  titulo,
  contexto,
  valor,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const json = useMemo(() => tentarJson(valor), [valor])
  const binario = useMemo(() => pareceBinario(valor), [valor])
  const hex = useMemo(() => hexdump(valor), [valor])
  const [aba, setAba] = useState<AbaValor>(() =>
    binario ? 'hex' : json ? 'json' : 'texto'
  )
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar])

  const textoAtivo = aba === 'json' ? (json ?? valor) : aba === 'hex' ? hex : valor

  async function copiar(): Promise<void> {
    await navigator.clipboard.writeText(textoAtivo).catch(() => undefined)
    setCopiado(true)
    window.setTimeout(() => setCopiado(false), 1500)
  }

  const abas: Array<{
    id: AbaValor
    rotulo: string
    icone: JSX.Element
    visivel: boolean
  }> = [
    {
      id: 'texto',
      rotulo: t('inspect.tab.text'),
      icone: <ScanText size={11} />,
      visivel: true
    },
    {
      id: 'json',
      rotulo: t('inspect.tab.json'),
      icone: <Braces size={11} />,
      visivel: json !== null
    },
    {
      id: 'hex',
      rotulo: t('inspect.tab.hex'),
      icone: <Hash size={11} />,
      visivel: true
    }
  ]

  const tipo = binario ? t('inspect.type.binary') : json ? t('inspect.type.json') : t('inspect.type.text')

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/60 p-4 lg:p-8"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      data-inspecionar-valor="true"
    >
      <div className="flex h-[min(80vh,620px)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-start gap-2.5 border-b border-borda px-4 py-3">
          <Braces size={16} className="mt-0.5 shrink-0 text-marca" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-2">
              <h2 className="min-w-0 truncate text-sm font-semibold">{titulo}</h2>
              <span className="rounded bg-marca/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-marca">
                {tipo}
              </span>
              <span className="font-mono text-[9px] text-suave/60">
                {t('inspect.length', { n: valor.length })}
              </span>
            </div>
            {contexto && (
              <p className="mt-0.5 truncate font-mono text-[10px] text-suave/60">
                {contexto}
              </p>
            )}
          </div>
          <button
            onClick={aoFechar}
            className="shrink-0 rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            title={t('form.close')}
            aria-label={t('form.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex items-center gap-0.5 border-b border-borda px-3 py-1.5">
          {abas
            .filter((item) => item.visivel)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAba(item.id)}
                data-inspect-tab={item.id}
                aria-pressed={aba === item.id}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold uppercase tracking-wide transition ${
                  aba === item.id
                    ? 'bg-marca/15 text-marca'
                    : 'text-suave hover:bg-painel2 hover:text-texto'
                }`}
              >
                {item.icone}
                {item.rotulo}
              </button>
            ))}
          <span className="ml-auto text-[9px] text-suave/60">
            {aba === 'json' && t('inspect.jsonHint')}
            {aba === 'hex' && t('inspect.hexHint')}
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-fundo/40 p-3">
          {valor.length === 0 ? (
            <p className="text-xs italic text-suave/60">{t('inspect.empty')}</p>
          ) : (
            <pre
              data-inspect-conteudo={aba}
              className="whitespace-pre font-mono text-[11px] leading-relaxed text-texto"
            >
              {textoAtivo}
            </pre>
          )}
          {aba === 'hex' && valor.length > LIMITE_HEX && (
            <p className="mt-2 text-[10px] text-alerta">
              {t('inspect.hexTruncated', { n: LIMITE_HEX })}
            </p>
          )}
        </div>

        <footer className="flex items-center gap-2 border-t border-borda px-4 py-2.5">
          <span className="text-[10px] text-suave/60">
            {aba === 'texto'
              ? t('inspect.textHint')
              : aba === 'json'
                ? t('inspect.jsonHint')
                : t('inspect.hexHint')}
          </span>
          <button
            type="button"
            onClick={() => void copiar()}
            className="ml-auto flex items-center gap-1 rounded border border-borda px-2.5 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto"
          >
            {copiado ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
            {copiado ? t('inspect.copied') : t('inspect.copy')}
          </button>
          <button
            type="button"
            onClick={aoFechar}
            className="rounded bg-marca px-3 py-1 text-[11px] font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
          >
            {t('form.close')}
          </button>
        </footer>
      </div>
    </div>
  )
}
