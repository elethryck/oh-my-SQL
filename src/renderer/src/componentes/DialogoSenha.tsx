import { useEffect, useRef, useState, type JSX } from 'react'
import { KeyRound, Loader2, X } from 'lucide-react'
import type { PerfilPublico } from '@shared/tipos'
import { mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  perfil: PerfilPublico
  aoConectar: (senha: string, salvar: boolean) => Promise<void>
  aoFechar: () => void
}

export default function DialogoSenha({ perfil, aoConectar, aoFechar }: Props): JSX.Element {
  const { t } = useI18n()
  const [senha, setSenha] = useState('')
  const [salvar, setSalvar] = useState(false)
  const [conectando, setConectando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campo.current?.focus()

    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !conectando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, conectando])

  async function conectar(): Promise<void> {
    if (conectando) return

    setConectando(true)
    setErro(null)

    try {
      await aoConectar(senha, salvar)
    } catch (falha) {
      setErro(mensagemDe(falha))
      setConectando(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !conectando) aoFechar()
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <KeyRound size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('form.passwordTitle')}</h2>
          <button
            onClick={aoFechar}
            disabled={conectando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-50"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="space-y-3 px-5 py-4">
          <p className="text-xs text-suave">{t('form.passwordText', { name: perfil.nome })}</p>

          <div>
            <label
              className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-suave"
              htmlFor="senha-conexao"
            >
              {t('form.password')}
            </label>
            <input
              ref={campo}
              id="senha-conexao"
              type="password"
              value={senha}
              onChange={(evento) => setSenha(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter') {
                  evento.preventDefault()
                  void conectar()
                }
              }}
              className="w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-xs text-suave">
            <input
              type="checkbox"
              checked={salvar}
              onChange={(evento) => setSalvar(evento.target.checked)}
              className="mt-0.5 size-3.5 accent-[var(--marca)]"
            />
            <span>
              <span className="block text-texto">{t('form.savePassword')}</span>
              <span className="block text-[10px] text-suave/70">{t('form.savePasswordHint')}</span>
            </span>
          </label>

          {erro && (
            <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
              {erro}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          <button
            onClick={aoFechar}
            disabled={conectando}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-50"
          >
            {t('form.cancel')}
          </button>
          <button
            onClick={() => void conectar()}
            disabled={conectando}
            className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {conectando ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
            {conectando ? t('conn.connecting') : t('form.passwordConnect')}
          </button>
        </footer>
      </div>
    </div>
  )
}
