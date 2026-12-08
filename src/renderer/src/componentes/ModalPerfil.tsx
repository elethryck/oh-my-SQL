import { useEffect, useState, type JSX } from 'react'
import { Check, Database, Loader2, Search, X } from 'lucide-react'
import type { Perfil, PerfilPublico } from '@shared/tipos'
import { basesDoPerfil, normalizarBases } from '@shared/bancos'
import { desembrulhar, mensagemDe } from '../lib/api'
import { marca } from '../marca'
import { useI18n } from '../i18n'

interface Props {
  perfil?: PerfilPublico
  aoSalvar: (perfil: Perfil) => Promise<void>
  aoConectar: (perfil: Perfil) => Promise<void>
  aoFechar: () => void
}

type EstadoTeste =
  | { tipo: 'ocioso' }
  | { tipo: 'testando' }
  | { tipo: 'ok'; texto: string }
  | { tipo: 'erro'; texto: string }

export default function ModalPerfil({
  perfil,
  aoSalvar,
  aoConectar,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [nome, setNome] = useState(perfil?.nome ?? '')
  const [host, setHost] = useState(perfil?.host ?? '127.0.0.1')
  const [porta, setPorta] = useState(String(perfil?.porta ?? 3306))
  const [usuario, setUsuario] = useState(perfil?.usuario ?? 'root')
  const [senha, setSenha] = useState('')
  const [base, setBase] = useState(perfil?.base ?? '')
  const [mostrarBancos, setMostrarBancos] = useState(false)
  const [bancos, setBancos] = useState<string[] | null>(null)
  const [carregandoBancos, setCarregandoBancos] = useState(false)
  const [erroBancos, setErroBancos] = useState<string | null>(null)
  const [filtroBancos, setFiltroBancos] = useState('')
  const [ssl, setSsl] = useState(perfil?.ssl ?? false)
  const [senhaAntiga, setSenhaAntiga] = useState(perfil?.senhaAntiga ?? false)
  const [salvarSenha, setSalvarSenha] = useState(perfil?.salvarSenha ?? true)
  const [cor, setCor] = useState(perfil?.cor ?? marca.cores[0])
  const [teste, setTeste] = useState<EstadoTeste>({ tipo: 'ocioso' })
  const [salvando, setSalvando] = useState(false)
  const [confirmarSalvar, setConfirmarSalvar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key !== 'Escape') return
      if (confirmarSalvar) {
        setConfirmarSalvar(false)
        return
      }
      if (mostrarBancos) {
        setMostrarBancos(false)
        return
      }
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, confirmarSalvar, mostrarBancos])

  function montarPerfil(): Perfil {
    return {
      id: perfil?.id ?? '',
      nome: nome.trim(),
      host: host.trim(),
      porta: Number(porta) || 3306,
      usuario: usuario.trim(),
      base: normalizarBases(base),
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

  async function abrirListaBancos(): Promise<void> {
    setMostrarBancos(true)
    setCarregandoBancos(true)
    setErroBancos(null)

    try {
      const lista = await desembrulhar(
        window.ohMySql.conexoes.bancos(montarPerfil())
      )
      setBancos(lista)
    } catch (falha) {
      setBancos(null)
      setErroBancos(mensagemDe(falha))
    } finally {
      setCarregandoBancos(false)
    }
  }

  function adicionarBanco(nome: string): void {
    const atuais = basesDoPerfil(base)
    if (!atuais.includes(nome)) setBase([...atuais, nome].join(';'))
  }

  function perfilMudou(): boolean {
    if (!perfil) return true

    const atual = montarPerfil()
    return (
      atual.nome !== perfil.nome ||
      atual.host !== perfil.host ||
      atual.porta !== perfil.porta ||
      atual.usuario !== perfil.usuario ||
      atual.base !== perfil.base ||
      atual.ssl !== perfil.ssl ||
      atual.senhaAntiga !== perfil.senhaAntiga ||
      atual.salvarSenha !== perfil.salvarSenha ||
      atual.cor !== perfil.cor ||
      Boolean(atual.senha)
    )
  }

  async function executarConexao(salvarAntes: boolean): Promise<void> {
    setSalvando(true)
    setErro(null)

    try {
      if (salvarAntes) await aoSalvar(montarPerfil())
      else await aoConectar(montarPerfil())
    } catch (falha) {
      setErro(mensagemDe(falha))
      setConfirmarSalvar(false)
      setSalvando(false)
    }
  }

  async function conectar(): Promise<void> {
    const problema = validar()
    if (problema) {
      setErro(problema)
      return
    }

    if (!perfil || perfilMudou()) {
      setConfirmarSalvar(true)
      return
    }

    await executarConexao(false)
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
            <div className="relative">
              <input
                id="base"
                className={`${campo} pr-9`}
                value={base}
                onChange={(evento) => setBase(evento.target.value)}
                onBlur={() => setBase(normalizarBases(base) ?? '')}
              />
              <button
                type="button"
                onClick={() => void abrirListaBancos()}
                className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-texto"
                title={t('form.findDatabases')}
                aria-label={t('form.findDatabases')}
              >
                <Search size={13} />
              </button>
            </div>
            <p className="mt-1 text-[10px] text-suave/70">{t('form.databaseHint')}</p>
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
            onClick={() => void conectar()}
            disabled={salvando}
            className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
          >
            {salvando ? t('form.connecting') : t('form.connect')}
          </button>
        </footer>
      </div>

      {mostrarBancos && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-6"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) setMostrarBancos(false)
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
            <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
              <Database size={16} className="text-marca" />
              <h3 className="text-sm font-semibold">{t('form.serverDatabases')}</h3>
              <button
                onClick={() => setMostrarBancos(false)}
                className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
                aria-label={t('form.close')}
              >
                <X size={16} />
              </button>
            </header>

            <div className="p-4">
              <input
                autoFocus
                value={filtroBancos}
                onChange={(evento) => setFiltroBancos(evento.target.value)}
                placeholder={t('form.filterDatabases')}
                className={campo}
              />

              {carregandoBancos ? (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-suave">
                  <Loader2 size={14} className="animate-spin text-marca" />
                  {t('form.loadingDatabases')}
                </div>
              ) : erroBancos ? (
                <p className="mt-3 rounded border border-erro/40 bg-erro/10 px-2.5 py-2 text-[11px] text-erro">
                  {erroBancos}
                </p>
              ) : (
                <div className="mt-2 max-h-64 overflow-y-auto rounded-md border border-borda">
                  {(bancos ?? [])
                    .filter((banco) =>
                      banco.toLowerCase().includes(filtroBancos.trim().toLowerCase())
                    )
                    .map((banco) => {
                      const selecionado = basesDoPerfil(base).includes(banco)

                      return (
                        <button
                          key={banco}
                          type="button"
                          onDoubleClick={() => adicionarBanco(banco)}
                          onKeyDown={(evento) => {
                            if (evento.key === 'Enter') adicionarBanco(banco)
                          }}
                          className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs text-suave transition hover:bg-painel2 hover:text-texto"
                          title={t('form.addDatabaseHint')}
                        >
                          <Database size={12} className="shrink-0 text-suave/60" />
                          <span className="truncate">{banco}</span>
                          {selecionado && (
                            <Check size={12} className="ml-auto shrink-0 text-marca" />
                          )}
                        </button>
                      )
                    })}

                  {!bancos?.length && (
                    <p className="px-2.5 py-3 text-[11px] text-suave">
                      {t('form.noDatabases')}
                    </p>
                  )}
                </div>
              )}

              <p className="mt-2 text-[10px] text-suave/70">{t('form.addDatabaseHint')}</p>
            </div>

            <footer className="flex justify-end border-t border-borda px-4 py-2.5">
              <button
                onClick={() => setMostrarBancos(false)}
                className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:bg-painel2 hover:text-texto"
              >
                {t('form.close')}
              </button>
            </footer>
          </div>
        </div>
      )}

      {confirmarSalvar && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-6">
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
            <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
              <Database size={16} className="text-marca" />
              <h3 className="text-sm font-semibold">{t('form.saveBeforeConnect')}</h3>
            </header>
            <p className="px-4 py-3 text-[11px] leading-relaxed text-suave">
              {t('form.saveBeforeConnectHint')}
            </p>
            <footer className="grid grid-cols-3 gap-2 border-t border-borda px-4 py-2.5">
              <button
                onClick={() => setConfirmarSalvar(false)}
                disabled={salvando}
                className="flex h-8 items-center justify-center whitespace-nowrap rounded-md px-2 text-xs text-suave transition hover:text-texto disabled:opacity-50"
              >
                {t('form.cancel')}
              </button>
              <button
                onClick={() => void executarConexao(false)}
                disabled={salvando}
                className="flex h-8 items-center justify-center whitespace-nowrap rounded-md border border-borda px-2 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-50"
              >
                {t('form.connectWithoutSave')}
              </button>
              <button
                onClick={() => void executarConexao(true)}
                disabled={salvando}
                className="flex h-8 items-center justify-center whitespace-nowrap rounded-md bg-marca px-2 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
              >
                {salvando ? t('form.connecting') : t('form.saveAndConnect')}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
