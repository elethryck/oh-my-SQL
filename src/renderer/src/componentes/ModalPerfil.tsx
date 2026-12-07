import { useEffect, useState, type JSX } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import type { Perfil, PerfilPublico } from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { marca } from '../marca'
import { useI18n } from '../i18n'

interface Props {
  perfil?: PerfilPublico
  aoSalvar: (perfil: Perfil) => Promise<void>
  aoFechar: () => void
}

type EstadoTeste =
  | { tipo: 'ocioso' }
  | { tipo: 'testando' }
  | { tipo: 'ok'; texto: string }
  | { tipo: 'erro'; texto: string }

export default function ModalPerfil({ perfil, aoSalvar, aoFechar }: Props): JSX.Element {
  const { t } = useI18n()

  const [nome, setNome] = useState(perfil?.nome ?? '')
  const [host, setHost] = useState(perfil?.host ?? '127.0.0.1')
  const [porta, setPorta] = useState(String(perfil?.porta ?? 3306))
  const [usuario, setUsuario] = useState(perfil?.usuario ?? 'root')
  const [senha, setSenha] = useState('')
  const [base, setBase] = useState(perfil?.base ?? '')
  const [ssl, setSsl] = useState(perfil?.ssl ?? false)
  const [senhaAntiga, setSenhaAntiga] = useState(perfil?.senhaAntiga ?? false)
  const [salvarSenha, setSalvarSenha] = useState(perfil?.salvarSenha ?? true)
  const [cor, setCor] = useState(perfil?.cor ?? marca.cores[0])
  const [teste, setTeste] = useState<EstadoTeste>({ tipo: 'ocioso' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  function montarPerfil(): Perfil {
    return {
      id: perfil?.id ?? '',
      nome: nome.trim(),
      host: host.trim(),
      porta: Number(porta) || 3306,
      usuario: usuario.trim(),
      base: base.trim() || undefined,
      ssl,
      senhaAntiga,
      cor,
      salvarSenha,
      // senha vazia em perfil existente significa "manter a atual"
      senha: senha || (perfil?.temSenha ? undefined : '')
    }
  }

  function validar(): string | null {
    if (!nome.trim()) return t('form.errName')
    if (!host.trim()) return t('form.errHost')
    if (!usuario.trim()) return t('form.errUser')
    // Em um perfil existente a senha pode ficar em branco; ela será pedida ao
    // conectar (caso não esteja salva) ou mantida como está.
    if (!perfil && !senha) return t('form.errPassword')
    return null
  }

  async function testar(): Promise<void> {
    setErro(null)
    setTeste({ tipo: 'testando' })

    try {
      const info = await desembrulhar(window.ohMySql.conexoes.testar(montarPerfil()))
      setTeste({
        tipo: 'ok',
        texto: t('form.connected', { version: info.versao, n: info.threadId })
      })
    } catch (falha) {
      setTeste({ tipo: 'erro', texto: mensagemDe(falha) })
    }
  }

  async function salvar(): Promise<void> {
    const problema = validar()
    if (problema) {
      setErro(problema)
      return
    }

    setSalvando(true)
    setErro(null)

    try {
      await aoSalvar(montarPerfil())
    } catch (falha) {
      setErro(mensagemDe(falha))
      setSalvando(false)
    }
  }

  const campo =
    'w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca'
  const rotulo = 'mb-1 block text-[11px] font-medium uppercase tracking-wide text-suave'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center justify-between border-b border-borda px-5 py-3">
          <div>
            <h2 className="text-sm font-semibold">
              {perfil ? t('form.editTitle') : t('form.newTitle')}
            </h2>
            <p className="text-[11px] text-suave">{t('app.tagline')}</p>
          </div>
          <button
            onClick={aoFechar}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="grid grid-cols-2 gap-3 px-5 py-4">
          <div className="col-span-2">
            <label className={rotulo} htmlFor="nome">
              {t('form.name')}
            </label>
            <input
              id="nome"
              className={campo}
              value={nome}
              onChange={(evento) => setNome(evento.target.value)}
              placeholder={t('form.namePlaceholder')}
              autoFocus
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="host">
              {t('form.host')}
            </label>
            <input
              id="host"
              className={campo}
              value={host}
              onChange={(evento) => setHost(evento.target.value)}
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="porta">
              {t('form.port')}
            </label>
            <input
              id="porta"
              className={campo}
              value={porta}
              inputMode="numeric"
              onChange={(evento) => setPorta(evento.target.value.replace(/\D/g, ''))}
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="usuario">
              {t('form.user')}
            </label>
            <input
              id="usuario"
              className={campo}
              value={usuario}
              onChange={(evento) => setUsuario(evento.target.value)}
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="senha">
              {t('form.password')}
            </label>
            <input
              id="senha"
              type="password"
              className={campo}
              value={senha}
              onChange={(evento) => setSenha(evento.target.value)}
              placeholder={perfil?.temSenha ? t('form.passwordKeep') : ''}
            />
          </div>

          <div>
            <label className={rotulo} htmlFor="base">
              {t('form.database')}
            </label>
            <input
              id="base"
              className={campo}
              value={base}
              onChange={(evento) => setBase(evento.target.value)}
            />
          </div>

          <div className="col-span-2 -mt-1">
            <label
              htmlFor="salvar-senha"
              className="flex cursor-pointer items-start gap-2 text-xs text-suave"
            >
              <input
                id="salvar-senha"
                type="checkbox"
                checked={salvarSenha}
                onChange={(evento) => setSalvarSenha(evento.target.checked)}
                className="mt-0.5 size-3.5 accent-[var(--marca)]"
              />
              <span>
                <span className="block text-texto">{t('form.savePassword')}</span>
                <span className="block text-[10px] text-suave/70">
                  {t('form.savePasswordHint')}
                </span>
              </span>
            </label>
          </div>

          <div className="flex items-end pb-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-suave">
              <input
                type="checkbox"
                checked={ssl}
                onChange={(evento) => setSsl(evento.target.checked)}
                className="size-3.5 accent-[var(--marca)]"
              />
              {t('form.ssl')}
            </label>
          </div>

          <div className="flex items-end pb-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-suave">
              <input
                type="checkbox"
                checked={senhaAntiga}
                onChange={(evento) => setSenhaAntiga(evento.target.checked)}
                className="size-3.5 accent-[var(--marca)]"
              />
              {t('form.oldPassword')}
            </label>
          </div>

          <div className="col-span-2 flex items-center gap-3 border-t border-borda/60 pt-3">
            <span className="text-[11px] font-medium uppercase tracking-wide text-suave">
              {t('form.color')}
            </span>
            <div className="flex items-center gap-2">
              {marca.cores.map((opcao) => (
                <button
                  key={opcao}
                  type="button"
                  onClick={() => setCor(opcao)}
                  className="size-5 rounded-full border-2 transition hover:scale-110"
                  style={{
                    backgroundColor: opcao,
                    borderColor: cor === opcao ? 'var(--texto)' : 'transparent'
                  }}
                  aria-label={`${t('form.color')} ${opcao}`}
                />
              ))}
            </div>
          </div>

          {(erro || teste.tipo === 'erro') && (
            <p className="col-span-2 rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
              {erro ?? (teste.tipo === 'erro' ? teste.texto : '')}
            </p>
          )}

          {teste.tipo === 'ok' && (
            <p className="col-span-2 flex items-center gap-2 rounded-md border border-ok/40 bg-ok/10 px-3 py-2 text-xs text-ok">
              <Check size={14} /> {teste.texto}
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-borda bg-painel2/50 px-5 py-3">
          <button
            onClick={() => void testar()}
            disabled={teste.tipo === 'testando'}
            className="mr-auto flex items-center gap-1.5 rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-60"
          >
            {teste.tipo === 'testando' ? <Loader2 size={13} className="animate-spin" /> : null}
            {t('form.test')}
          </button>

          <button
            onClick={aoFechar}
            className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
          >
            {t('form.cancel')}
          </button>

          <button
            onClick={() => void salvar()}
            disabled={salvando}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {salvando ? t('form.saving') : t('form.save')}
          </button>
        </footer>
      </div>
    </div>
  )
}
