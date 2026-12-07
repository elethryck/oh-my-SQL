import { useEffect, useState, type JSX } from 'react'
import { Database, Loader2, X } from 'lucide-react'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  perfilId: string
  nomeConexao: string
  aoCriar: (nome: string) => Promise<void>
  aoFechar: () => void
}

export default function DialogoCriarBanco({
  perfilId,
  nomeConexao,
  aoCriar,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [nome, setNome] = useState('')
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !criando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, criando])

  async function criar(): Promise<void> {
    if (criando) return

    const limpo = nome.trim()
    if (!limpo) {
      setErro(t('createDb.errName'))
      return
    }

    setCriando(true)
    setErro(null)

    try {
      await desembrulhar(window.ohMySql.schema.criarBanco(perfilId, limpo))
      await aoCriar(limpo)
    } catch (falha) {
      setErro(mensagemDe(falha))
      setCriando(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !criando) aoFechar()
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Database size={16} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('createDb.title')}</h2>
            <p className="truncate text-[11px] text-suave">{nomeConexao}</p>
          </div>
          <button
            onClick={aoFechar}
            disabled={criando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4">
          <div>
            <label
              className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-suave"
              htmlFor="novo-banco"
            >
              {t('createDb.name')}
            </label>
            <input
              id="novo-banco"
              autoFocus
              value={nome}
              onChange={(evento) => setNome(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter') {
                  evento.preventDefault()
                  void criar()
                }
              }}
              placeholder={t('createDb.placeholder')}
              className="w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca"
            />
          </div>

          {erro && (
            <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
              {erro}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          <button
            onClick={aoFechar}
            disabled={criando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={() => void criar()}
            disabled={criando}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {criando ? <Loader2 size={13} className="animate-spin" /> : <Database size={13} />}
            {t('createDb.create')}
          </button>
        </footer>
      </div>
    </div>
  )
}
