import { useEffect, useState, type JSX } from 'react'
import { Check, Database, Folder, Loader2, Palette, Plug, Plus, Search, ShieldCheck, Terminal, X } from 'lucide-react'
import type {
  PastaConexao,
  Perfil,
  PerfilPublico,
  SshConfig,
  SshConfigPublico,
  TlsConfig
} from '@shared/tipos'
import { basesDoPerfil, normalizarBases } from '@shared/bancos'
import { resolverEncaminhamentos } from '@shared/tunel'
import { desembrulhar, mensagemDe } from '../lib/api'
import { marca } from '../marca'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'
import CamposSsh, { hopVazio, type SshHopForm } from './CamposSsh'
import CamposTls from './CamposTls'
import SeletorEscuta, { hostDeEscuta, modoDeEscuta, type ModoEscuta } from './SeletorEscuta'
import SeletorCor from './SeletorCor'
import { corDeContraste } from '@shared/cores'

interface Props {
  perfil?: PerfilPublico
  pastas: PastaConexao[]
  /** Pasta pré-selecionada ao criar uma conexão a partir da tela de conexões. */
  pastaInicial?: string
  aoSalvarPasta: (nome: string, id?: string, cor?: string) => Promise<PastaConexao>
  coresPersonalizadas: string[]
  aoMudarCoresPersonalizadas: (cores: string[]) => void
  aoSalvar: (perfil: Perfil, conectar: boolean) => Promise<void>
  aoConectar: (perfil: Perfil) => Promise<void>
  aoFechar: () => void
}

type SecaoPerfil = 'conexao' | 'ssh' | 'aparencia' | 'tls'

type EstadoTeste =
  | { tipo: 'ocioso' }
  | { tipo: 'testando' }
  | { tipo: 'ok'; texto: string }
  | { tipo: 'erro'; texto: string }

export default function ModalPerfil({
  perfil,
  pastas,
  pastaInicial,
  aoSalvarPasta,
  coresPersonalizadas,
  aoMudarCoresPersonalizadas,
  aoSalvar,
  aoConectar,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [secao, setSecao] = useState<SecaoPerfil>('conexao')
  const [pastaId, setPastaId] = useState(
    perfil?.pastaId ?? pastaInicial ?? ''
  )
  const [criandoPasta, setCriandoPasta] = useState(false)
  const [nomePasta, setNomePasta] = useState('')
  const [corPasta, setCorPasta] = useState<string>(marca.cores[0])
  const [erroPasta, setErroPasta] = useState<string | null>(null)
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
  const [tls, setTls] = useState<TlsConfig>(() => ({
    modo: perfil?.tls?.modo ?? (perfil?.ssl ? 'exigir' : 'desligado'),
    nomeServidor: perfil?.tls?.nomeServidor,
    caNome: perfil?.tls?.caNome,
    certificadoNome: perfil?.tls?.certificadoNome,
    chaveNome: perfil?.tls?.chaveNome
  }))
  const [senhaAntiga, setSenhaAntiga] = useState(perfil?.senhaAntiga ?? false)
  const [salvarSenha, setSalvarSenha] = useState(perfil?.salvarSenha ?? true)
  const [producao, setProducao] = useState(perfil?.producao ?? false)
  const [cor, setCor] = useState(perfil?.cor ?? marca.cores[0])
  const [arvoreFundoAtivo, setArvoreFundoAtivo] = useState(Boolean(perfil?.arvoreFundo))
  const [arvoreFundo, setArvoreFundo] = useState(perfil?.arvoreFundo ?? '#20242e')
  const [arvoreCorAtiva, setArvoreCorAtiva] = useState(Boolean(perfil?.arvoreCor))
  const [arvoreCor, setArvoreCor] = useState(perfil?.arvoreCor ?? '#e06c75')
  /** Cor da fonte escolhida à mão; sem ela, acompanha o contrasto do fundo. */
  const [arvoreCorManual, setArvoreCorManual] = useState(Boolean(perfil?.arvoreCor))

  function fundoDoTema(): string {
    const valor = getComputedStyle(document.documentElement)
      .getPropertyValue('--fundo')
      .trim()
    return valor.startsWith('#') ? valor : '#f6f7f9'
  }

  function mudarFundoArvore(cor: string): void {
    setArvoreFundo(cor)
    if (!arvoreCorManual) setArvoreCor(corDeContraste(cor))
  }

  function alternarCorFonte(ativar: boolean): void {
    setArvoreCorAtiva(ativar)
    if (ativar && !arvoreCorManual) {
      setArvoreCor(corDeContraste(arvoreFundoAtivo ? arvoreFundo : fundoDoTema()))
    }
  }
  const sshInicial = perfil?.ssh
  const [sshAtivo, setSshAtivo] = useState(Boolean(sshInicial))
  const [ssh, setSsh] = useState<SshHopForm>(() => hopDe(sshInicial))
  const [jumpAtivo, setJumpAtivo] = useState(Boolean(sshInicial?.jump))
  const [jump, setJump] = useState<SshHopForm>(() => hopDe(sshInicial?.jump))
  // Encaminhamentos pré-cadastrados (múltiplos -L/-R); o legado de porta
  // única aparece aqui como um -L sintetizado pelo resolver.
  interface EncForm {
    id: string
    tipo: 'L' | 'R'
    modoEscuta: ModoEscuta
    /** IP digitado quando o modo é específico; vazio nos demais modos. */
    escutaHost: string
    escutaPorta: string
    destinoHost: string
    destinoPorta: string
  }
  const [encaminhamentos, setEncaminhamentos] = useState<EncForm[]>(() =>
    resolverEncaminhamentos(sshInicial, {
      host: perfil?.host ?? '',
      porta: perfil?.porta ?? 3306
    }).map((item) => ({
      ...item,
      modoEscuta: modoDeEscuta(item.escutaHost),
      escutaHost: modoDeEscuta(item.escutaHost) === 'ip' ? item.escutaHost : '',
      escutaPorta: String(item.escutaPorta),
      destinoPorta: String(item.destinoPorta)
    }))
  )

  function encaminhamentosConfig(): import('@shared/tipos').EncaminhamentoSsh[] {
    return encaminhamentos.map((item) => ({
      id: item.id,
      tipo: item.tipo,
      escutaHost: hostDeEscuta(item.modoEscuta, item.escutaHost),
      escutaPorta: Number(item.escutaPorta),
      destinoHost: item.destinoHost.trim(),
      destinoPorta: Number(item.destinoPorta)
    }))
  }

  function adicionarEncaminhamento(): void {
    setEncaminhamentos((atual) => [
      ...atual,
      {
        id: `enc-${Date.now()}`,
        tipo: 'L',
        modoEscuta: 'local',
        escutaHost: '',
        escutaPorta: '13306',
        destinoHost: host.trim(),
        destinoPorta: String(Number(porta) || 3306)
      }
    ])
  }

  function atualizarEncaminhamento(
    id: string,
    campo: keyof Omit<EncForm, 'id'>,
    valor: string
  ): void {
    setEncaminhamentos((atual) =>
      atual.map((item) =>
        item.id === id
          ? { ...item, [campo]: campo === 'tipo' ? (valor === 'R' ? 'R' : 'L') : valor }
          : item
      )
    )
  }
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

  function hopDe(origem?: SshConfigPublico): SshHopForm {
    return {
      ...hopVazio(),
      host: origem?.host ?? '',
      porta: String(origem?.porta ?? 22),
      usuario: origem?.usuario ?? '',
      autenticacao: origem?.autenticacao ?? 'chave',
      chaveNome: origem?.chaveNome ?? '',
      temSenha: Boolean(origem?.temSenha),
      temChave: Boolean(origem?.temChave),
      temPassphrase: Boolean(origem?.temPassphrase)
    }
  }

  function hopParaConfig(hop: SshHopForm): SshConfig {
    return {
      host: hop.host.trim(),
      porta: Number(hop.porta) || 22,
      usuario: hop.usuario.trim(),
      autenticacao: hop.autenticacao,
      senha: hop.senha || undefined,
      passphrase: hop.passphrase || undefined,
      chaveCaminho: hop.chaveCaminho || undefined,
      chaveNome: hop.chaveNome || undefined
    }
  }

  function montarSsh(): SshConfig | undefined {
    if (!sshAtivo) return undefined

    const lista = encaminhamentosConfig()
    const primeiroL = lista.find((item) => item.tipo === 'L')
    return {
      ...hopParaConfig(ssh),
      exporAoConectar: lista.length > 0,
      exposicaoHost: primeiroL?.escutaHost || undefined,
      exposicaoPorta: primeiroL?.escutaPorta || undefined,
      encaminhamentos: lista,
      jumpAtivo,
      jump: jumpAtivo ? hopParaConfig(jump) : undefined
    }
  }

  function montarPerfil(): Perfil {
    return {
      id: perfil?.id ?? '',
      nome: nome.trim(),
      host: host.trim(),
      porta: Number(porta) || 3306,
      usuario: usuario.trim(),
      base: normalizarBases(base),
      ssl: tls.modo !== 'desligado',
      tls: tls.modo === 'desligado' ? undefined : tls,
      senhaAntiga,
      cor,
      arvoreFundo: arvoreFundoAtivo ? arvoreFundo : undefined,
      arvoreCor: arvoreCorAtiva ? arvoreCor : undefined,
      pastaId: pastaId || undefined,
      salvarSenha,
      producao,
      // senha vazia em perfil existente significa "manter a atual"
      senha: senha || (perfil?.temSenha ? undefined : ''),
      ssh: montarSsh(),
      sshAtivo
    }
  }

  function hopMudou(hop: SshHopForm, original?: SshConfigPublico): boolean {
    if (!original) return true

    return (
      hop.host.trim() !== original.host ||
      Number(hop.porta) !== original.porta ||
      hop.usuario.trim() !== original.usuario ||
      hop.autenticacao !== original.autenticacao ||
      Boolean(hop.senha) ||
      Boolean(hop.passphrase) ||
      Boolean(hop.chaveCaminho)
    )
  }

  async function escolherChave(qual: 'ssh' | 'jump'): Promise<void> {
    try {
      const escolhida = await desembrulhar(window.ohMySql.ssh.escolherChave())
      if (!escolhida) return

      const alterar = qual === 'ssh' ? setSsh : setJump
      alterar((atual) => ({
        ...atual,
        chaveCaminho: escolhida.caminho,
        chaveNome: escolhida.nome,
        temChave: true
      }))
    } catch (falha) {
      setErro(mensagemDe(falha))
    }
  }

  function validarHop(hop: SshHopForm): string | null {
    if (!hop.host.trim()) return t('form.err.sshHost')
    if (!hop.usuario.trim()) return t('form.err.sshUser')
    if (hop.autenticacao === 'chave' && !hop.chaveCaminho && !hop.temChave) {
      return t('form.err.sshKey')
    }
    if (hop.autenticacao === 'senha' && !hop.senha && !hop.temSenha) {
      return t('form.err.sshPassword')
    }
    return null
  }

  function validar(): { erro: string; secao: SecaoPerfil } | null {
    if (!nome.trim()) return { erro: t('form.errName'), secao: 'conexao' }
    if (!host.trim()) return { erro: t('form.errHost'), secao: 'conexao' }
    if (!usuario.trim()) return { erro: t('form.errUser'), secao: 'conexao' }
    // Senha vazia é válida nos dois casos (servidor local sem senha é
    // comum em dev/teste): em perfil novo grava sem senha; em existente,
    // mantém a atual (ver montarPerfil).

    if (sshAtivo) {
      const problema = validarHop(ssh)
      if (problema) return { erro: problema, secao: 'ssh' }

      for (const item of encaminhamentos) {
        if (item.modoEscuta === 'ip' && !item.escutaHost.trim()) {
          return { erro: t('form.err.exposeHost'), secao: 'ssh' }
        }
        const escuta = Number(item.escutaPorta)
        const minima = item.tipo === 'R' ? 0 : 1
        if (!Number.isInteger(escuta) || escuta < minima || escuta > 65535) {
          return { erro: t('form.err.exposePort'), secao: 'ssh' }
        }
        if (!item.destinoHost.trim()) {
          return { erro: t('form.errForwardDest'), secao: 'ssh' }
        }
        const destino = Number(item.destinoPorta)
        if (!Number.isInteger(destino) || destino < 1 || destino > 65535) {
          return { erro: t('form.err.exposePort'), secao: 'ssh' }
        }
      }

      if (jumpAtivo) {
        const problemaJump = validarHop(jump)
        if (problemaJump) return { erro: problemaJump, secao: 'ssh' }
      }
    }

    if (tls.modo === 'verificar_identidade' && !(tls.nomeServidor ?? '').trim()) {
      const alvo = host.trim()
      const pareceIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(alvo) || alvo.includes(':')
      if (pareceIp) {
        return { erro: t('form.err.tlsServerName'), secao: 'tls' }
      }
    }

    return null
  }

  function iniciarCriacaoPasta(): void {
    setCriandoPasta(true)
    setNomePasta('')
    setCorPasta(marca.cores[pastas.length % marca.cores.length])
    setErroPasta(null)
  }

  async function criarPastaInline(): Promise<void> {
    const nome = nomePasta.trim()
    if (!nome) {
      setErroPasta(t('conn.folderNamePlaceholder'))
      return
    }
    if (
      pastas.some(
        (pasta) => pasta.nome.trim().toLowerCase() === nome.toLowerCase()
      )
    ) {
      setErroPasta(t('conn.folderDuplicate'))
      return
    }

    try {
      const pasta = await aoSalvarPasta(nome, undefined, corPasta)
      setPastaId(pasta.id)
      setCriandoPasta(false)
      setNomePasta('')
      setErroPasta(null)
    } catch (falha) {
      setErroPasta(mensagemDe(falha))
    }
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

  /** O formulário só conhece nomes/flags; comparar pelo estado visível. */
  function tlsMudou(original: PerfilPublico): boolean {
    const modoOriginal =
      original.tls?.modo ?? (original.ssl ? 'exigir' : 'desligado')
    if (modoOriginal !== tls.modo) return true
    if ((original.tls?.nomeServidor ?? '') !== (tls.nomeServidor ?? '')) return true
    if (tls.caCaminho || tls.certificadoCaminho || tls.chaveCaminho) return true
    // Remover arquivo salvo: o formulário zera o nome.
    if (original.tls?.caNome && !tls.caNome) return true
    if (original.tls?.certificadoNome && !tls.certificadoNome) return true
    if (original.tls?.chaveNome && !tls.chaveNome) return true
    return Boolean(tls.senhaChave)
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
      tlsMudou(perfil) ||
      atual.senhaAntiga !== perfil.senhaAntiga ||
      atual.salvarSenha !== perfil.salvarSenha ||
      Boolean(atual.producao) !== Boolean(perfil.producao) ||
      atual.cor !== perfil.cor ||
      atual.arvoreFundo !== perfil.arvoreFundo ||
      atual.arvoreCor !== perfil.arvoreCor ||
      atual.pastaId !== perfil.pastaId ||
      Boolean(atual.senha) ||
      sshAtivo !== Boolean(perfil.ssh) ||
      (sshAtivo && hopMudou(ssh, perfil.ssh)) ||
      (sshAtivo &&
        JSON.stringify(encaminhamentosConfig()) !==
          JSON.stringify(
            resolverEncaminhamentos(perfil.ssh, {
              host: perfil.host,
              porta: perfil.porta
            })
          )) ||
      (sshAtivo && jumpAtivo !== Boolean(perfil.ssh?.jump)) ||
      (sshAtivo && jumpAtivo && hopMudou(jump, perfil.ssh?.jump))
    )
  }

  async function executarConexao(salvarAntes: boolean): Promise<void> {
    setSalvando(true)
    setErro(null)

    try {
      if (salvarAntes) await aoSalvar(montarPerfil(), true)
      else await aoConectar(montarPerfil())
    } catch (falha) {
      setErro(mensagemDe(falha))
      setConfirmarSalvar(false)
      setSalvando(false)
    }
  }

  /** Salva sem conectar: editar cor/pasta/marca de produção de quem já está aberto. */
  async function salvarSemConectar(): Promise<void> {
    const problema = validar()
    if (problema) {
      setErro(problema.erro)
      setSecao(problema.secao)
      return
    }

    setSalvando(true)
    setErro(null)
    try {
      await aoSalvar(montarPerfil(), false)
    } catch (falha) {
      setErro(mensagemDe(falha))
      setSalvando(false)
    }
  }

  async function conectar(): Promise<void> {
    const problema = validar()
    if (problema) {
      setErro(problema.erro)
      setSecao(problema.secao)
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
      data-modal-perfil
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={perfil ? t('form.editTitle') : t('form.newTitle')}
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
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

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-44 shrink-0 flex-col gap-1 border-r border-borda bg-painel2/30 p-2">
            <button
              onClick={() => setSecao('conexao')}
              className={`flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                secao === 'conexao'
                  ? 'bg-marca/10 font-medium text-texto'
                  : 'text-suave hover:bg-painel2 hover:text-texto'
              }`}
            >
              <Plug size={14} className={secao === 'conexao' ? 'mt-0.5 text-marca' : 'mt-0.5 text-suave/70'} />
              <span className="min-w-0">
                <span className="block">{t('form.section.connection')}</span>
                <span className="mt-0.5 block text-[9px] font-normal leading-snug text-suave/70">
                  {t('form.section.connectionHint')}
                </span>
              </span>
            </button>

            <button
              onClick={() => setSecao('ssh')}
              className={`flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                secao === 'ssh'
                  ? 'bg-marca/10 font-medium text-texto'
                  : 'text-suave hover:bg-painel2 hover:text-texto'
              }`}
            >
              <Terminal size={14} className={secao === 'ssh' ? 'mt-0.5 text-marca' : 'mt-0.5 text-suave/70'} />
              <span className="min-w-0 flex-1">
                <span className="block">{t('form.section.ssh')}</span>
                <span className="mt-0.5 block text-[9px] font-normal leading-snug text-suave/70">
                  {t('form.section.sshHint')}
                </span>
              </span>
              {sshAtivo && <span className="mt-1 size-1.5 shrink-0 rounded-full bg-ok" />}
            </button>

            <button
              onClick={() => setSecao('tls')}
              className={`flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                secao === 'tls'
                  ? 'bg-marca/10 font-medium text-texto'
                  : 'text-suave hover:bg-painel2 hover:text-texto'
              }`}
            >
              <ShieldCheck
                size={14}
                className={secao === 'tls' ? 'mt-0.5 text-marca' : 'mt-0.5 text-suave/70'}
              />
              <span className="min-w-0 flex-1">
                <span className="block">{t('form.section.tls')}</span>
                <span className="mt-0.5 block text-[9px] font-normal leading-snug text-suave/70">
                  {t(`tls.mode.${tls.modo}` as Parameters<typeof t>[0])}
                </span>
              </span>
              {tls.modo !== 'desligado' && (
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-ok" />
              )}
            </button>
            <button
              onClick={() => setSecao('aparencia')}
              className={`flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs transition ${
                secao === 'aparencia'
                  ? 'bg-marca/10 font-medium text-texto'
                  : 'text-suave hover:bg-painel2 hover:text-texto'
              }`}
            >
              <Palette
                size={14}
                className={secao === 'aparencia' ? 'mt-0.5 text-marca' : 'mt-0.5 text-suave/70'}
              />
              <span className="min-w-0 flex-1">
                <span className="block">{t('form.section.appearance')}</span>
                <span className="mt-0.5 block text-[9px] font-normal leading-snug text-suave/70">
                  {t('form.section.appearanceHint')}
                </span>
              </span>
              {(arvoreFundoAtivo || arvoreCorAtiva) && (
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-ok" />
              )}
            </button>

          </aside>

          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-4">
            {secao === 'conexao' ? (
              <div className="grid grid-cols-2 gap-3">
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

                <div className="col-span-2">
                  <div className="mb-1 flex items-center gap-2">
                    <label
                      className="text-[10px] uppercase tracking-wide text-suave/70"
                      htmlFor="base"
                    >
                      {t('form.database')}
                    </label>
                    <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[10px] text-suave">
                      <input
                        type="checkbox"
                        checked={senhaAntiga}
                        onChange={(evento) => setSenhaAntiga(evento.target.checked)}
                        className="size-3 accent-[var(--marca)]"
                      />
                      {t('form.oldPassword')}
                    </label>
                  </div>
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

                <div className="col-span-2">
                  <label className={rotulo} htmlFor="pasta">
                    {t('conn.folder')}
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                      <Folder
                        size={13}
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-suave/70"
                      />
                      <SeletorPesquisavel
                        key={pastas.map((pasta) => pasta.id).join('|')}
                        id="pasta"
                        dataPastaId={pastaId}
                        valor={pastaId}
                        opcoes={[
                          { valor: '', rotulo: t('conn.noFolder') },
                          ...pastas.map((pasta) => ({
                            valor: pasta.id,
                            rotulo: pasta.nome
                          }))
                        ]}
                        aoMudar={setPastaId}
                        className={`${campo} pl-8`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={iniciarCriacaoPasta}
                      className="grid size-8 shrink-0 place-items-center rounded-md border border-borda text-suave transition hover:border-marca hover:text-texto"
                      title={t('conn.newFolder')}
                      aria-label={t('conn.newFolder')}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] text-suave/70">{t('form.folderHint')}</p>

                  {criandoPasta && (
                    <div className="mt-2 rounded-md border border-borda bg-fundo/40 p-2">
                      <input
                        autoFocus
                        value={nomePasta}
                        onChange={(evento) => setNomePasta(evento.target.value)}
                        onKeyDown={(evento) => {
                          if (evento.key === 'Enter') {
                            evento.preventDefault()
                            void criarPastaInline()
                          }
                          if (evento.key === 'Escape') {
                            evento.preventDefault()
                            evento.stopPropagation()
                            setCriandoPasta(false)
                            setErroPasta(null)
                          }
                        }}
                        placeholder={t('conn.folderNamePlaceholder')}
                        className="h-7 w-full rounded border border-marca bg-fundo px-2 text-[11px] outline-none"
                      />
                      <div className="mt-1.5 flex items-center gap-1">
                        <span className="text-[9px] uppercase tracking-wide text-suave/70">
                          {t('conn.folderColor')}
                        </span>
                        <SeletorCor
                          valor={corPasta}
                          aoMudar={setCorPasta}
                          coresPersonalizadas={coresPersonalizadas}
                          aoMudarCoresPersonalizadas={
                            aoMudarCoresPersonalizadas
                          }
                          rotulo={t('conn.folderColor')}
                          tamanho="sm"
                        />
                      </div>
                      <div className="mt-1.5 flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setCriandoPasta(false)
                            setErroPasta(null)
                          }}
                          className="rounded px-1.5 py-0.5 text-[10px] text-suave transition hover:text-texto"
                        >
                          {t('form.cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void criarPastaInline()}
                          className="rounded bg-marca px-2 py-0.5 text-[10px] font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
                        >
                          {t('form.save')}
                        </button>
                      </div>
                      {erroPasta && (
                        <p className="mt-1 text-[10px] text-erro">{erroPasta}</p>
                      )}
                    </div>
                  )}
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

                <div className="col-span-2 -mt-1">
                  <label
                    htmlFor="producao"
                    className="flex cursor-pointer items-start gap-2 text-xs text-suave"
                  >
                    <input
                      id="producao"
                      type="checkbox"
                      checked={producao}
                      onChange={(evento) => setProducao(evento.target.checked)}
                      className="mt-0.5 size-3.5 accent-[var(--erro)]"
                    />
                    <span>
                      <span className="block text-texto">{t('form.production')}</span>
                      <span className="block text-[10px] text-suave/70">
                        {t('form.productionHint')}
                      </span>
                    </span>
                  </label>
                </div>

                <div className="col-span-2 flex items-center gap-3 border-t border-borda/60 pt-3">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-suave">
                    {t('form.color')}
                  </span>
                  <SeletorCor
                    valor={cor}
                    aoMudar={setCor}
                    coresPersonalizadas={coresPersonalizadas}
                    aoMudarCoresPersonalizadas={aoMudarCoresPersonalizadas}
                  />
                </div>

                <div className="col-span-2 flex items-center gap-2 border-t border-borda/60 pt-3 text-[11px] text-suave">
                  <ShieldCheck size={12} className="text-suave/70" />
                  <span>
                    {t('form.section.tls')}: {t(`tls.mode.${tls.modo}` as Parameters<typeof t>[0])}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSecao('tls')}
                    className="ml-auto rounded-md border border-borda px-2 py-0.5 text-[10px] text-suave transition hover:border-marca hover:text-texto"
                  >
                    {t('form.tlsConfigure')}
                  </button>
                </div>
              </div>
            ) : secao === 'ssh' ? (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-texto">
                  <input
                    type="checkbox"
                    checked={sshAtivo}
                    onChange={(evento) => setSshAtivo(evento.target.checked)}
                    className="size-3.5 accent-[var(--marca)]"
                  />
                  {t('form.useSsh')}
                </label>

                {sshAtivo ? (
                  <>
                    <p className="text-[10px] leading-relaxed text-suave/80">
                      {t('form.sshHint')}
                    </p>

                    <CamposSsh
                      id="ssh"
                      titulo={t('form.sshServer')}
                      valor={ssh}
                      aoMudar={setSsh}
                      aoEscolherChave={() => void escolherChave('ssh')}
                    />

                    <div className="space-y-2 rounded-md border border-borda/60 bg-fundo/40 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-texto">
                          {t('form.forwards')}
                        </span>
                        <button
                          type="button"
                          onClick={adicionarEncaminhamento}
                          className="flex items-center gap-1 rounded-md border border-borda px-2 py-1 text-[11px] text-suave transition hover:border-marca hover:text-texto"
                        >
                          <Plus size={11} /> {t('form.forwardAdd')}
                        </button>
                      </div>

                      {encaminhamentos.length === 0 ? (
                        <p className="text-[10px] leading-relaxed text-suave/80">
                          {t('form.forwardsHint')}
                        </p>
                      ) : (
                        <>
                          {encaminhamentos.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-end gap-1.5"
                            >
                              <div className="w-28 shrink-0">
                                <label className="mb-1 block text-[9px] text-suave">
                                  −L/−R
                                </label>
                                <SeletorPesquisavel
                                  className={campo}
                                  valor={item.tipo}
                                  ariaLabel={t('form.forwards')}
                                  opcoes={[
                                    { valor: 'L', rotulo: t('form.forwardLocal') },
                                    { valor: 'R', rotulo: t('form.forwardRemote') }
                                  ]}
                                  aoMudar={(valor) =>
                                    atualizarEncaminhamento(item.id, 'tipo', valor)
                                  }
                                />
                              </div>
                              <div className="shrink-0">
                                <label className="mb-1 block text-[9px] text-suave">
                                  {t('form.listenMode')}
                                </label>
                                <SeletorEscuta
                                  modo={item.modoEscuta}
                                  aoMudar={(modo) =>
                                    atualizarEncaminhamento(item.id, 'modoEscuta', modo)
                                  }
                                />
                              </div>
                              <div className="w-20 shrink-0">
                                <label className="mb-1 block text-[9px] text-suave">
                                  {t('form.forwardListenPort')}
                                </label>
                                <input
                                  className={campo}
                                  value={item.escutaPorta}
                                  inputMode="numeric"
                                  onChange={(evento) =>
                                    atualizarEncaminhamento(item.id, 'escutaPorta', evento.target.value)
                                  }
                                />
                              </div>
                              {item.modoEscuta === 'ip' && (
                                <div className="w-36 shrink-0">
                                  <label className="mb-1 block text-[9px] text-suave">
                                    {t('form.forwardListenHost')}
                                  </label>
                                  <input
                                    className={campo}
                                    value={item.escutaHost}
                                    placeholder="192.168.0.10"
                                    onChange={(evento) =>
                                      atualizarEncaminhamento(item.id, 'escutaHost', evento.target.value)
                                    }
                                  />
                                </div>
                              )}
                              <div className="min-w-[120px] flex-1">
                                <label className="mb-1 block text-[9px] text-suave">
                                  {t('form.forwardDestHost')}
                                </label>
                                <input
                                  className={campo}
                                  value={item.destinoHost}
                                  onChange={(evento) =>
                                    atualizarEncaminhamento(item.id, 'destinoHost', evento.target.value)
                                  }
                                />
                              </div>
                              <div className="w-20 shrink-0">
                                <label className="mb-1 block text-[9px] text-suave">
                                  {t('form.forwardDestPort')}
                                </label>
                                <input
                                  className={campo}
                                  value={item.destinoPorta}
                                  inputMode="numeric"
                                  onChange={(evento) =>
                                    atualizarEncaminhamento(item.id, 'destinoPorta', evento.target.value)
                                  }
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setEncaminhamentos((atual) =>
                                    atual.filter((outro) => outro.id !== item.id)
                                  )
                                }
                                aria-label={t('form.forwardRemove')}
                                title={t('form.forwardRemove')}
                                className="mb-1.5 shrink-0 rounded p-1 text-suave transition hover:bg-painel2 hover:text-erro"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                          <p className="text-[10px] leading-relaxed text-suave/80">
                            {t('form.forwardsHint')}
                          </p>
                        </>
                      )}
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-suave">
                      <input
                        type="checkbox"
                        checked={jumpAtivo}
                        onChange={(evento) => setJumpAtivo(evento.target.checked)}
                        className="size-3.5 accent-[var(--marca)]"
                      />
                      {t('form.useJump')}
                    </label>

                    {jumpAtivo && (
                      <CamposSsh
                        id="jump"
                        titulo={t('form.sshJump')}
                        valor={jump}
                        aoMudar={setJump}
                        aoEscolherChave={() => void escolherChave('jump')}
                      />
                    )}
                  </>
                ) : (
                  <p className="rounded-md border border-borda bg-fundo/40 px-3 py-2 text-[11px] leading-relaxed text-suave">
                    {t('form.sshDisabledHint')}
                  </p>
                )}
              </div>
            ) : secao === 'aparencia' ? (
              <div className="space-y-3">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wide text-suave">
                    {t('form.treeAppearance')}
                  </span>
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-suave">
                        <input
                          type="checkbox"
                          checked={arvoreFundoAtivo}
                          onChange={(evento) => setArvoreFundoAtivo(evento.target.checked)}
                          className="size-3.5 accent-[var(--marca)]"
                        />
                        {t('form.treeBackground')}
                      </label>
                      <div className={arvoreFundoAtivo ? '' : 'pointer-events-none opacity-40'}>
                        <SeletorCor
                          valor={arvoreFundo}
                          aoMudar={mudarFundoArvore}
                          coresPersonalizadas={coresPersonalizadas}
                          aoMudarCoresPersonalizadas={aoMudarCoresPersonalizadas}
                          rotulo={t('form.treeBackground')}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-suave">
                        <input
                          type="checkbox"
                          checked={arvoreCorAtiva}
                          onChange={(evento) => alternarCorFonte(evento.target.checked)}
                          className="size-3.5 accent-[var(--marca)]"
                        />
                        {t('form.treeFontColor')}
                      </label>
                      <div className={arvoreCorAtiva ? '' : 'pointer-events-none opacity-40'}>
                        <SeletorCor
                          valor={arvoreCor}
                          aoMudar={(cor) => {
                            setArvoreCor(cor)
                            setArvoreCorManual(true)
                          }}
                          coresPersonalizadas={coresPersonalizadas}
                          aoMudarCoresPersonalizadas={aoMudarCoresPersonalizadas}
                          rotulo={t('form.treeFontColor')}
                        />
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[10px] leading-relaxed text-suave/80">
                  {t('form.tlsHint')}
                </p>
                <CamposTls
                  tls={tls}
                  aoMudar={(mudanca) =>
                    setTls((atual) => ({ ...atual, ...mudanca }))
                  }
                  aoTestar={() =>
                    desembrulhar(
                      window.ohMySql.conexoes.diagnosticoTls(montarPerfil())
                    )
                  }
                />
              </div>
            )}
          </div>
        </div>

        {(erro || teste.tipo === 'erro' || teste.tipo === 'ok') && (
          <div className="border-t border-borda px-5 py-2">
            {erro && (
              <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
                {erro}
              </p>
            )}
            {!erro && teste.tipo === 'erro' && (
              <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
                {teste.texto}
              </p>
            )}
            {!erro && teste.tipo === 'ok' && (
              <p className="flex items-center gap-2 rounded-md border border-ok/40 bg-ok/10 px-3 py-2 text-xs text-ok">
                <Check size={14} /> {teste.texto}
              </p>
            )}
          </div>
        )}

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
            onClick={() => void salvarSemConectar()}
            disabled={salvando}
            className="rounded-md border border-borda px-3.5 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-60"
          >
            {t('form.save')}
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
