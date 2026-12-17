import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX
} from 'react'
import {
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Columns3,
  Database,
  Eye,
  Loader2,
  RefreshCw,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X
} from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'
import type {
  ColunaTabela,
  ContaUsuario,
  DadosContaUsuario,
  DetalhesUsuarioBanco,
  EscopoPrivilegio,
  ListaUsuariosBanco,
  ListasPrivilegios,
  ObjetoBanco,
  PrivilegiosUsuario,
  SalvarUsuarioBancoPedido,
  TipoEscopoPrivilegio
} from '@shared/tipos'
import {
  chaveEscopo,
  definirPrivilegiosDoEscopo,
  escopoIgual,
  listasDePrivilegios,
  listasParaEscopo,
  normalizarPrivilegio,
  normalizarPrivilegiosUsuario,
  privilegiosDoEscopo,
  privilegiosVazios
} from '@shared/usuarios'
import { desembrulhar, mensagemDe } from '../lib/api'
import { unirObjetos } from '../lib/objetos-dump'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'
import { confirmar } from './ProvedorMensagem'

interface Props {
  perfilId: string
  nomeConexao: string
  aoFechar: () => void
}

const NOVA_CONTA = '\u0000novo'
const SEP = '\u0000'

interface FormConta {
  usuario: string
  host: string
  plugin: string
  senha: string
  confirmacao: string
  maxQueries: string
  maxUpdates: string
  maxConnections: string
  maxUserConnections: string
}

const FORM_VAZIO: FormConta = {
  usuario: '',
  host: '%',
  plugin: '',
  senha: '',
  confirmacao: '',
  maxQueries: '0',
  maxUpdates: '0',
  maxConnections: '0',
  maxUserConnections: '0'
}

type Painel =
  | { tipo: 'conta' }
  | { tipo: 'globais' }
  | { tipo: 'objetos' }
  | { tipo: 'escopo'; escopo: EscopoPrivilegio; ehView?: boolean }

interface GrupoObjetos {
  chave: 'tabelas' | 'views' | 'procedures' | 'functions'
  i18n: ChaveI18n
  tipo: 'tabela' | 'view' | 'procedimento' | 'funcao'
  escopo: TipoEscopoPrivilegio
}

const GRUPOS: GrupoObjetos[] = [
  { chave: 'tabelas', i18n: 'tree.group.tables', tipo: 'tabela', escopo: 'objeto' },
  { chave: 'views', i18n: 'tree.group.views', tipo: 'view', escopo: 'objeto' },
  {
    chave: 'procedures',
    i18n: 'tree.group.procedures',
    tipo: 'procedimento',
    escopo: 'procedure'
  },
  {
    chave: 'functions',
    i18n: 'tree.group.functions',
    tipo: 'funcao',
    escopo: 'function'
  }
]

function chaveConta(conta: ContaUsuario): string {
  return `${conta.usuario}${SEP}${conta.host}`
}

function chaveTabela(banco: string, tabela: string): string {
  return `${banco}${SEP}${tabela}`
}

function formDeDados(conta: DadosContaUsuario): FormConta {
  return {
    usuario: conta.usuario,
    host: conta.host,
    plugin: conta.plugin,
    senha: '',
    confirmacao: '',
    maxQueries: String(conta.maxQueriesPorHora),
    maxUpdates: String(conta.maxUpdatesPorHora),
    maxConnections: String(conta.maxConexoesPorHora),
    maxUserConnections: String(conta.maxConexoesUsuario)
  }
}

function assinaturaEstado(
  form: FormConta,
  privilegios: PrivilegiosUsuario
): string {
  return JSON.stringify({
    usuario: form.usuario.trim(),
    host: form.host.trim(),
    plugin: form.plugin,
    senhaDefinida: form.senha.length > 0 || form.confirmacao.length > 0,
    maxQueries: form.maxQueries.trim(),
    maxUpdates: form.maxUpdates.trim(),
    maxConnections: form.maxConnections.trim(),
    maxUserConnections: form.maxUserConnections.trim(),
    privilegios: normalizarPrivilegiosUsuario(privilegios)
  })
}

function CaixaMarcarTodos({
  rotulo,
  marcado,
  parcial,
  aoMudar
}: {
  rotulo: string
  marcado: boolean
  parcial: boolean
  aoMudar: () => void
}): JSX.Element {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = parcial
  }, [parcial])
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-suave">
      <input
        ref={ref}
        type="checkbox"
        data-usuario-todos
        checked={marcado}
        onChange={aoMudar}
        className="size-3.5 accent-[var(--marca)]"
      />
      <span>{rotulo}</span>
    </label>
  )
}

export default function GerenciadorUsuarios({
  perfilId,
  nomeConexao,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const montadoRef = useRef(true)
  const tokenDetalhes = useRef(0)
  const fecharRef = useRef<() => Promise<void>>(async () => undefined)

  const [dadosLista, setDadosLista] = useState<ListaUsuariosBanco | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [carregandoDetalhes, setCarregandoDetalhes] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [erroArvore, setErroArvore] = useState<string | null>(null)

  const [contaSelecionada, setContaSelecionada] = useState<ContaUsuario | null>(null)
  const [ehNovo, setEhNovo] = useState(false)
  const [form, setForm] = useState<FormConta>(FORM_VAZIO)
  const [privilegios, setPrivilegios] = useState<PrivilegiosUsuario>(
    privilegiosVazios
  )
  const [base, setBase] = useState<{
    form: FormConta
    privilegios: PrivilegiosUsuario
  } | null>(null)
  const [painel, setPainel] = useState<Painel>({ tipo: 'conta' })
  const [mostrarApenas, setMostrarApenas] = useState(false)
  const [ajudaAberta, setAjudaAberta] = useState(false)

  const [bancos, setBancos] = useState<string[]>([])
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set())
  const [objetosPorBanco, setObjetosPorBanco] = useState<
    Record<string, ObjetoBanco[]>
  >({})
  const [carregandoBanco, setCarregandoBanco] = useState<Record<string, boolean>>({})
  const [colunasPorTabela, setColunasPorTabela] = useState<
    Record<string, ColunaTabela[]>
  >({})
  const [carregandoTabela, setCarregandoTabela] = useState<Record<string, boolean>>({})

  const listas: ListasPrivilegios | null = useMemo(
    () => (dadosLista ? listasDePrivilegios(dadosLista.privilegios) : null),
    [dadosLista]
  )

  const comentariosPorPrivilegio = useMemo(() => {
    const mapa = new Map<string, string>()
    for (const item of dadosLista?.privilegios ?? []) {
      const nome = normalizarPrivilegio(item.nome)
      if (item.comentario) mapa.set(nome, item.comentario)
    }
    return mapa
  }, [dadosLista])

  const alterado =
    ehNovo ||
    (base !== null &&
      assinaturaEstado(form, privilegios) !==
        assinaturaEstado(base.form, base.privilegios))

  const novoVazio =
    ehNovo &&
    assinaturaEstado(form, privilegios) ===
      assinaturaEstado(FORM_VAZIO, privilegiosVazios())

  const podeSalvar =
    !salvando &&
    !carregandoDetalhes &&
    !carregando &&
    (ehNovo || Boolean(contaSelecionada)) &&
    alterado

  const aplicarDetalhes = useCallback((detalhes: DetalhesUsuarioBanco): void => {
    const proximoForm = formDeDados(detalhes.conta)
    const proximosPrivilegios = normalizarPrivilegiosUsuario(detalhes.privilegios)
    const conta = { usuario: detalhes.conta.usuario, host: detalhes.conta.host }
    setContaSelecionada(conta)
    setEhNovo(false)
    setForm(proximoForm)
    setPrivilegios(proximosPrivilegios)
    setBase({
      form: { ...proximoForm, senha: '', confirmacao: '' },
      privilegios: proximosPrivilegios
    })
  }, [])

  const abrirDetalhes = useCallback(
    async (conta: ContaUsuario, opcoes?: { manterPainel?: boolean }): Promise<void> => {
      const token = ++tokenDetalhes.current
      setCarregandoDetalhes(true)
      setErro(null)
      setMensagem(null)
      try {
        const detalhes = await desembrulhar(
          window.ohMySql.usuarios.detalhes(perfilId, conta.usuario, conta.host)
        )
        if (!montadoRef.current || token !== tokenDetalhes.current) return
        aplicarDetalhes(detalhes)
        if (!opcoes?.manterPainel) setPainel({ tipo: 'conta' })
      } catch (falha) {
        if (montadoRef.current && token === tokenDetalhes.current) {
          setErro(mensagemDe(falha))
        }
      } finally {
        if (montadoRef.current && token === tokenDetalhes.current) {
          setCarregandoDetalhes(false)
        }
      }
    },
    [aplicarDetalhes, perfilId]
  )

  const carregarTudo = useCallback(async (): Promise<void> => {
    setCarregando(true)
    setErro(null)
    setMensagem(null)
    setErroArvore(null)
    const token = ++tokenDetalhes.current
    try {
      const lista = await desembrulhar(window.ohMySql.usuarios.listar(perfilId))
      if (!montadoRef.current || token !== tokenDetalhes.current) return
      setDadosLista(lista)

      const listaBancos = await desembrulhar(
        window.ohMySql.schema.bancos(perfilId)
      ).catch((falha: unknown) => {
        if (montadoRef.current) setErroArvore(mensagemDe(falha))
        return [] as string[]
      })
      if (!montadoRef.current || token !== tokenDetalhes.current) return
      setBancos([...listaBancos].sort((a, b) => a.localeCompare(b)))

      const alvo =
        (lista.usuarioAtual &&
          lista.usuarios.find(
            (item) =>
              item.usuario === lista.usuarioAtual?.usuario &&
              item.host === lista.usuarioAtual?.host
          )) ||
        lista.usuarios[0]
      if (alvo) {
        await abrirDetalhes({ usuario: alvo.usuario, host: alvo.host })
      } else {
        setContaSelecionada(null)
        setEhNovo(false)
        setForm(FORM_VAZIO)
        setPrivilegios(privilegiosVazios())
        setBase(null)
        setPainel({ tipo: 'conta' })
      }
    } catch (falha) {
      if (montadoRef.current && token === tokenDetalhes.current) {
        setErro(mensagemDe(falha))
      }
    } finally {
      if (montadoRef.current) setCarregando(false)
    }
  }, [abrirDetalhes, perfilId])

  useEffect(() => {
    montadoRef.current = true
    void carregarTudo()
    return () => {
      montadoRef.current = false
    }
    // Só na abertura do diálogo / troca de conexão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfilId])

  async function solicitarFechar(): Promise<void> {
    if (salvando) return
    if (alterado) {
      const confirmado = await confirmar(t('users.discardConfirm'), {
        titulo: t('users.title'),
        perigo: true
      })
      if (!confirmado) return
    }
    aoFechar()
  }
  fecharRef.current = solicitarFechar

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      if (ajudaAberta) {
        setAjudaAberta(false)
        return
      }
      void fecharRef.current()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [ajudaAberta])

  function limparAvisos(): void {
    setErro(null)
    setMensagem(null)
  }

  function mudarCampo(campo: keyof FormConta, valor: string): void {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    limparAvisos()
  }

  async function escolherConta(valor: string): Promise<void> {
    if (valor === NOVA_CONTA) {
      await iniciarNovoUsuario()
      return
    }
    const [usuario, host] = valor.split(SEP)
    if (!usuario || host === undefined) return
    if (
      contaSelecionada &&
      !ehNovo &&
      contaSelecionada.usuario === usuario &&
      contaSelecionada.host === host
    ) {
      return
    }
    if (alterado) {
      const confirmado = await confirmar(t('users.discardConfirm'), {
        titulo: t('users.title'),
        perigo: true
      })
      if (!confirmado) return
    }
    await abrirDetalhes({ usuario, host })
  }

  async function iniciarNovoUsuario(): Promise<void> {
    if (alterado && !novoVazio) {
      const confirmado = await confirmar(t('users.discardConfirm'), {
        titulo: t('users.title'),
        perigo: true
      })
      if (!confirmado) return
    }
    tokenDetalhes.current += 1
    setContaSelecionada(null)
    setEhNovo(true)
    setForm({ ...FORM_VAZIO })
    setPrivilegios(privilegiosVazios())
    setBase({ form: { ...FORM_VAZIO }, privilegios: privilegiosVazios() })
    setPainel({ tipo: 'conta' })
    setCarregandoDetalhes(false)
    limparAvisos()
    setAjudaAberta(false)
  }

  function cancelarAlteracoes(): void {
    if (ehNovo) {
      setForm({ ...FORM_VAZIO })
      setPrivilegios(privilegiosVazios())
      setBase({ form: { ...FORM_VAZIO }, privilegios: privilegiosVazios() })
      setPainel({ tipo: 'conta' })
      limparAvisos()
      return
    }
    if (!base) return
    setForm({ ...base.form })
    setPrivilegios(base.privilegios)
    limparAvisos()
  }

  async function salvarUsuario(): Promise<void> {
    limparAvisos()
    const usuario = form.usuario.trim()
    const host = form.host.trim()
    if (!usuario) {
      setPainel({ tipo: 'conta' })
      setErro(t('users.errUsername'))
      return
    }
    if (!host) {
      setPainel({ tipo: 'conta' })
      setErro(t('users.errHost'))
      return
    }
    if (form.senha !== form.confirmacao) {
      setPainel({ tipo: 'conta' })
      setErro(t('users.passwordMismatch'))
      return
    }
    const limitesTexto = [
      form.maxQueries,
      form.maxUpdates,
      form.maxConnections,
      form.maxUserConnections
    ]
    if (limitesTexto.some((valor) => !/^\d+$/.test(valor.trim()))) {
      setPainel({ tipo: 'conta' })
      setErro(t('users.errLimits'))
      return
    }
    if (
      !ehNovo &&
      base &&
      form.plugin !== base.form.plugin &&
      !form.senha
    ) {
      setPainel({ tipo: 'conta' })
      setErro(t('users.errPluginNeedsPassword'))
      return
    }
    const [maxQueries, maxUpdates, maxConnections, maxUserConnections] =
      limitesTexto.map((valor) => Number(valor.trim()))
    const pedido: SalvarUsuarioBancoPedido = {
      original: ehNovo ? null : contaSelecionada,
      usuario,
      host,
      plugin: form.plugin,
      ...(form.senha ? { senha: form.senha } : {}),
      maxQueriesPorHora: maxQueries,
      maxUpdatesPorHora: maxUpdates,
      maxConexoesPorHora: maxConnections,
      maxConexoesUsuario: maxUserConnections,
      privilegios: normalizarPrivilegiosUsuario(privilegios)
    }

    setSalvando(true)
    try {
      const detalhes = await desembrulhar(
        window.ohMySql.usuarios.salvar(perfilId, pedido)
      )
      if (!montadoRef.current) return
      const lista = await desembrulhar(
        window.ohMySql.usuarios.listar(perfilId)
      ).catch(() => null)
      if (!montadoRef.current) return
      if (lista) setDadosLista(lista)
      aplicarDetalhes(detalhes)
      setMensagem(
        t('users.saved', {
          conta: `${detalhes.conta.usuario}@${detalhes.conta.host}`
        })
      )
    } catch (falha) {
      if (montadoRef.current) setErro(mensagemDe(falha))
    } finally {
      if (montadoRef.current) setSalvando(false)
    }
  }

  async function excluirUsuario(): Promise<void> {
    if (ehNovo || !contaSelecionada) return
    const conta = contaSelecionada
    const rotulo = `${conta.usuario}@${conta.host}`
    const confirmado = await confirmar(t('users.deleteConfirm', { conta: rotulo }), {
      titulo: t('users.title'),
      perigo: true
    })
    if (!confirmado) return

    setSalvando(true)
    limparAvisos()
    try {
      await desembrulhar(
        window.ohMySql.usuarios.remover(perfilId, conta.usuario, conta.host)
      )
      if (!montadoRef.current) return
      const lista = await desembrulhar(window.ohMySql.usuarios.listar(perfilId))
      if (!montadoRef.current) return
      setDadosLista(lista)
      const proximo = lista.usuarios[0]
      if (proximo) {
        await abrirDetalhes({ usuario: proximo.usuario, host: proximo.host })
        if (montadoRef.current) {
          setMensagem(t('users.deleted', { conta: rotulo }))
        }
      } else {
        setContaSelecionada(null)
        setEhNovo(false)
        setForm(FORM_VAZIO)
        setPrivilegios(privilegiosVazios())
        setBase(null)
        setPainel({ tipo: 'conta' })
        setMensagem(t('users.deleted', { conta: rotulo }))
      }
    } catch (falha) {
      if (montadoRef.current) setErro(mensagemDe(falha))
    } finally {
      if (montadoRef.current) setSalvando(false)
    }
  }

  function alternarPrivilegio(escopo: EscopoPrivilegio | null, nome: string): void {
    setPrivilegios((atual) => {
      const atuais = privilegiosDoEscopo(atual, escopo)
      const proximos = atuais.includes(nome)
        ? atuais.filter((item) => item !== nome)
        : [...atuais, nome]
      return definirPrivilegiosDoEscopo(atual, escopo, proximos)
    })
    limparAvisos()
  }

  function alternarTodos(
    escopo: EscopoPrivilegio | null,
    disponiveis: string[]
  ): void {
    setPrivilegios((atual) => {
      const atuais = privilegiosDoEscopo(atual, escopo)
      const todosMarcados =
        disponiveis.length > 0 &&
        disponiveis.every((nome) => atuais.includes(nome))
      return definirPrivilegiosDoEscopo(
        atual,
        escopo,
        todosMarcados ? [] : disponiveis
      )
    })
    limparAvisos()
  }

  function alternarExpandido(chave: string, aoAbrir?: () => void): void {
    const estavaAberto = expandidos.has(chave)
    setExpandidos((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(chave)) proximo.delete(chave)
      else proximo.add(chave)
      return proximo
    })
    if (!estavaAberto) aoAbrir?.()
  }

  async function carregarObjetos(banco: string): Promise<void> {
    if (objetosPorBanco[banco] !== undefined || carregandoBanco[banco]) return
    setCarregandoBanco((atual) => ({ ...atual, [banco]: true }))
    setErroArvore(null)
    try {
      const [objetos, complementos] = await Promise.all([
        desembrulhar(window.ohMySql.schema.objetos(perfilId, banco)).catch(
          () => [] as ObjetoBanco[]
        ),
        desembrulhar(
          window.ohMySql.schema.complementos(perfilId, banco)
        ).catch(() => [] as ObjetoBanco[])
      ])
      const todos = unirObjetos(objetos, complementos).filter((objeto) =>
        ['tabela', 'view', 'procedimento', 'funcao'].includes(objeto.tipo)
      )
      if (!montadoRef.current) return
      setObjetosPorBanco((atual) => ({ ...atual, [banco]: todos }))
    } catch (falha) {
      if (montadoRef.current) setErroArvore(mensagemDe(falha))
    } finally {
      if (montadoRef.current) {
        setCarregandoBanco((atual) => ({ ...atual, [banco]: false }))
      }
    }
  }

  async function carregarColunas(banco: string, tabela: string): Promise<void> {
    const chave = chaveTabela(banco, tabela)
    if (colunasPorTabela[chave] !== undefined || carregandoTabela[chave]) return
    setCarregandoTabela((atual) => ({ ...atual, [chave]: true }))
    setErroArvore(null)
    try {
      const colunas = await desembrulhar(
        window.ohMySql.schema.colunas(perfilId, banco, tabela)
      )
      if (!montadoRef.current) return
      setColunasPorTabela((atual) => ({ ...atual, [chave]: colunas }))
    } catch (falha) {
      if (montadoRef.current) setErroArvore(mensagemDe(falha))
    } finally {
      if (montadoRef.current) {
        setCarregandoTabela((atual) => ({ ...atual, [chave]: false }))
      }
    }
  }

  function temPrivEscopo(escopo: EscopoPrivilegio): boolean {
    return privilegiosDoEscopo(privilegios, escopo).length > 0
  }

  function temAlgumPrivBanco(banco: string): boolean {
    return privilegios.escopos.some(
      (item) => item.escopo.banco === banco && item.privilegios.length > 0
    )
  }

  function temPrivObjeto(
    banco: string,
    objeto: string,
    tipos: TipoEscopoPrivilegio[]
  ): boolean {
    return privilegios.escopos.some(
      (item) =>
        item.escopo.banco === banco &&
        item.escopo.objeto === objeto &&
        tipos.includes(item.escopo.tipo) &&
        item.privilegios.length > 0
    )
  }

  function temPrivColuna(banco: string, objeto: string, coluna: string): boolean {
    return privilegios.escopos.some(
      (item) =>
        item.escopo.tipo === 'coluna' &&
        item.escopo.banco === banco &&
        item.escopo.objeto === objeto &&
        item.escopo.coluna === coluna &&
        item.privilegios.length > 0
    )
  }

  function selecionarEscopo(
    escopo: EscopoPrivilegio,
    opcoes?: { ehView?: boolean }
  ): void {
    setPainel({ tipo: 'escopo', escopo, ehView: opcoes?.ehView })
  }

  function estaNoEscopo(escopo: EscopoPrivilegio): boolean {
    return painel.tipo === 'escopo' && escopoIgual(painel.escopo, escopo)
  }

  function renderPrivilegios(
    escopo: EscopoPrivilegio | null,
    disponiveis: string[],
    titulo: string,
    subtitulo?: string
  ): JSX.Element {
    const atuais = privilegiosDoEscopo(privilegios, escopo)
    const todosMarcados =
      disponiveis.length > 0 && disponiveis.every((nome) => atuais.includes(nome))
    const parcial =
      !todosMarcados && disponiveis.some((nome) => atuais.includes(nome))
    return (
      <div className="space-y-3" data-usuario-painel={escopo ? chaveEscopo(escopo) : 'globais'}>
        <div>
          <h3 className="text-sm font-semibold">{titulo}</h3>
          {subtitulo && (
            <p className="mt-0.5 text-[11px] leading-relaxed text-suave">
              {subtitulo}
            </p>
          )}
        </div>
        <CaixaMarcarTodos
          rotulo={t('users.selectAll')}
          marcado={todosMarcados}
          parcial={parcial}
          aoMudar={() => alternarTodos(escopo, disponiveis)}
        />
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 lg:grid-cols-3">
          {disponiveis.map((nome) => {
            const comentario = comentariosPorPrivilegio.get(
              normalizarPrivilegio(nome)
            )
            return (
              <label
                key={nome}
                title={comentario || nome}
                className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[11px] text-texto transition hover:bg-painel2"
              >
                <input
                  type="checkbox"
                  data-usuario-privilegio={nome}
                  checked={atuais.includes(nome)}
                  onChange={() => alternarPrivilegio(escopo, nome)}
                  className="size-3.5 shrink-0 accent-[var(--marca)]"
                />
                <span className="truncate font-mono text-[10.5px]">{nome}</span>
              </label>
            )
          })}
        </div>
      </div>
    )
  }

  function descricaoEscopo(
    escopo: EscopoPrivilegio,
    ehView?: boolean
  ): { tipo: string; nome: string; ajuda: string } {
    switch (escopo.tipo) {
      case 'banco':
        return {
          tipo: t('users.scopeBanco'),
          nome: escopo.banco,
          ajuda: t('users.helpDatabase')
        }
      case 'objeto':
        return {
          tipo: t(ehView ? 'users.scopeView' : 'users.scopeObjeto'),
          nome: `${escopo.banco}.${escopo.objeto ?? ''}`,
          ajuda: t('users.helpObject')
        }
      case 'coluna':
        return {
          tipo: t('users.scopeColuna'),
          nome: `${escopo.banco}.${escopo.objeto ?? ''}.${escopo.coluna ?? ''}`,
          ajuda: t('users.helpColumn')
        }
      case 'procedure':
        return {
          tipo: t('users.scopeProcedure'),
          nome: `${escopo.banco}.${escopo.objeto ?? ''}`,
          ajuda: t('users.helpRoutine')
        }
      case 'function':
        return {
          tipo: t('users.scopeFunction'),
          nome: `${escopo.banco}.${escopo.objeto ?? ''}`,
          ajuda: t('users.helpRoutine')
        }
    }
  }

  const opcoesUsuario = useMemo(() => {
    const opcoes: Array<{ valor: string; rotulo: string }> = []
    if (ehNovo) {
      opcoes.push({ valor: NOVA_CONTA, rotulo: t('users.newUserDraft') })
    }
    for (const usuario of dadosLista?.usuarios ?? []) {
      opcoes.push({
        valor: chaveConta({ usuario: usuario.usuario, host: usuario.host }),
        rotulo: `${usuario.usuario}@${usuario.host}`
      })
    }
    return opcoes
  }, [dadosLista, ehNovo, t])

  const valorSeletor = ehNovo
    ? NOVA_CONTA
    : contaSelecionada
      ? chaveConta(contaSelecionada)
      : ''

  const pluginOpcoes = useMemo(() => {
    const nomes = new Set(dadosLista?.plugins ?? [])
    if (form.plugin) nomes.add(form.plugin)
    return [
      { valor: '', rotulo: t('users.pluginDefault') },
      ...[...nomes]
        .sort((a, b) => a.localeCompare(b))
        .map((nome) => ({ valor: nome, rotulo: nome }))
    ]
  }, [dadosLista, form.plugin, t])

  const campo =
    'h-8 w-full rounded-md border border-borda bg-fundo px-2.5 text-xs text-texto outline-none transition focus:border-marca disabled:opacity-50'
  const rotulo = 'mb-1 block text-[11px] font-medium text-suave'
  const dica = 'mt-1 block text-[10px] leading-relaxed text-suave/75'
  const botaoAcao =
    'flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40 disabled:hover:border-borda disabled:hover:text-suave'

  const bancosVisiveis = mostrarApenas
    ? bancos.filter((banco) => temAlgumPrivBanco(banco))
    : bancos
  const contaRotulo = ehNovo
    ? t('users.newUserDraft')
    : contaSelecionada
      ? `${contaSelecionada.usuario}@${contaSelecionada.host}`
      : '—'

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-black/60 p-4"
      data-gerenciador-usuarios
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !salvando) {
          void fecharRef.current()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('users.title')}
        className="flex h-[88vh] w-[min(96vw,80rem)] flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
        <header className="relative flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Users size={16} className="shrink-0 text-marca" />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{t('users.title')}</h2>
            <p className="truncate text-[10px] text-suave">
              {nomeConexao}
              {dadosLista?.versao ? ` · ${dadosLista.versao}` : ''}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-usuario-ajuda
              onClick={() => setAjudaAberta((valor) => !valor)}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto"
              title={t('users.helpTitle')}
              aria-label={t('users.helpTitle')}
              aria-expanded={ajudaAberta}
            >
              <CircleHelp size={15} />
            </button>
            <button
              type="button"
              data-usuario-fechar
              onClick={() => void solicitarFechar()}
              disabled={salvando}
              className="grid size-7 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
              title={t('users.close')}
              aria-label={t('users.close')}
            >
              <X size={15} />
            </button>
          </div>

          {ajudaAberta && (
            <div
              data-usuario-ajuda-painel
              className="absolute right-5 top-full z-30 mt-1 max-h-[60vh] w-[26rem] overflow-y-auto rounded-lg border border-borda bg-painel p-4 shadow-2xl"
            >
              <div className="mb-2 flex items-center gap-2">
                <CircleHelp size={14} className="text-marca" />
                <h3 className="text-xs font-semibold">{t('users.helpTitle')}</h3>
                <button
                  type="button"
                  onClick={() => setAjudaAberta(false)}
                  className="ml-auto rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                  aria-label={t('users.close')}
                >
                  <X size={13} />
                </button>
              </div>
              <ul className="space-y-1.5 text-[11px] leading-relaxed text-suave">
                <li>{t('users.helpGlobal')}</li>
                <li>{t('users.helpDatabase')}</li>
                <li>{t('users.helpObject')}</li>
                <li>{t('users.helpColumn')}</li>
                <li>{t('users.helpRoutine')}</li>
                <li>{t('users.helpGrantOption')}</li>
                <li>{t('users.helpTriggers')}</li>
              </ul>
            </div>
          )}
        </header>

        <div className="flex flex-wrap items-center gap-2 border-b border-borda px-5 py-2.5">
          <span className="text-[11px] font-medium text-suave">
            {t('users.user')}
          </span>
          <div className="w-64" data-usuarios-seletor>
            <SeletorPesquisavel
              valor={valorSeletor}
              opcoes={opcoesUsuario}
              aoMudar={(valor) => void escolherConta(valor)}
              disabled={carregando || salvando}
              placeholderBusca={t('users.searchUser')}
              menuMinWidth={260}
              containerClassName="w-full"
              className="h-8 w-full rounded-md border border-borda bg-fundo px-2 text-xs text-texto outline-none transition focus:border-marca"
            />
          </div>
          <button
            type="button"
            data-usuario-novo
            disabled={carregando || salvando}
            onClick={() => void iniciarNovoUsuario()}
            className={botaoAcao}
          >
            <UserPlus size={12} /> {t('users.newUser')}
          </button>
          <button
            type="button"
            data-usuario-excluir
            disabled={ehNovo || !contaSelecionada || carregando || salvando}
            onClick={() => void excluirUsuario()}
            className={`${botaoAcao} hover:border-erro hover:text-erro`}
          >
            <Trash2 size={12} /> {t('users.deleteUser')}
          </button>
          <button
            type="button"
            data-usuario-atualizar
            disabled={carregando || salvando}
            onClick={() => {
              if (alterado) {
                void confirmar(t('users.discardConfirm'), {
                  titulo: t('users.title'),
                  perigo: true
                }).then((confirmado) => {
                  if (confirmado) void carregarTudo()
                })
              } else {
                void carregarTudo()
              }
            }}
            className="ml-auto grid size-7 shrink-0 place-items-center rounded-md border border-borda text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
            title={t('users.refresh')}
            aria-label={t('users.refresh')}
          >
            <RefreshCw size={13} className={carregando ? 'animate-spin' : ''} />
          </button>
          {alterado && (
            <span className="rounded bg-alerta/15 px-1.5 py-0.5 text-[10px] font-medium text-alerta">
              {t('users.unsaved')}
            </span>
          )}
        </div>

        {(erro || mensagem) && (
          <div className="space-y-1 px-5 pt-3">
            {erro && (
              <p
                data-usuario-erro
                className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro"
              >
                {erro}
              </p>
            )}
            {mensagem && (
              <p
                data-usuario-ok
                className="rounded-md border border-marca/40 bg-marca/10 px-3 py-2 text-[11px] text-marca"
              >
                {mensagem}
              </p>
            )}
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-72 shrink-0 flex-col border-r border-borda bg-painel2/30">
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5 text-[11px]">
              {carregando ? (
                <p className="flex items-center gap-2 px-2 py-2 text-[11px] text-suave">
                  <Loader2 size={12} className="animate-spin" />
                  {t('users.loading')}
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    data-usuario-no="conta"
                    onClick={() => setPainel({ tipo: 'conta' })}
                    className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                      painel.tipo === 'conta'
                        ? 'bg-marca/15 font-medium text-texto'
                        : 'text-texto hover:bg-painel2'
                    }`}
                  >
                    <Users size={12} className="shrink-0 text-marca" />
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                      {contaRotulo}
                    </span>
                    {(privilegios.globais.length > 0 ||
                      privilegios.escopos.length > 0) && (
                      <Check size={11} className="shrink-0 text-marca" />
                    )}
                  </button>

                  <div className="mt-0.5 pl-3">
                    <button
                      type="button"
                      data-usuario-no="globais"
                      onClick={() => setPainel({ tipo: 'globais' })}
                      className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                        painel.tipo === 'globais'
                          ? 'bg-marca/15 font-medium text-texto'
                          : 'text-suave hover:bg-painel2 hover:text-texto'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {t('users.globalPrivileges')}
                      </span>
                      {privilegios.globais.length > 0 && (
                        <Check size={11} className="shrink-0 text-marca" />
                      )}
                    </button>

                    <button
                      type="button"
                      data-usuario-no="objetos"
                      onClick={() => setPainel({ tipo: 'objetos' })}
                      className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                        painel.tipo === 'objetos'
                          ? 'bg-marca/15 font-medium text-texto'
                          : 'text-suave hover:bg-painel2 hover:text-texto'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {t('users.objectPrivileges')}
                      </span>
                      {privilegios.escopos.length > 0 && (
                        <Check size={11} className="shrink-0 text-marca" />
                      )}
                    </button>

                    <div className="mt-0.5 space-y-0.5 border-l border-borda/70 pl-2">
                      {bancosVisiveis.length === 0 && bancos.length > 0 && mostrarApenas && (
                        <p className="px-1 py-1 text-[10px] leading-relaxed text-suave/70">
                          {t('users.noPrivilegedObjects')}
                        </p>
                      )}
                      {bancosVisiveis.map((banco) => {
                        const chaveBanco = `db:${banco}`
                        const aberto = expandidos.has(chaveBanco)
                        const escopoBanco: EscopoPrivilegio = {
                          tipo: 'banco',
                          banco
                        }
                        const objetos = objetosPorBanco[banco]
                        const carregandoObj = carregandoBanco[banco] === true

                        return (
                          <div key={banco}>
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                data-usuario-toggle={chaveBanco}
                                disabled={carregandoObj}
                                onClick={() =>
                                  alternarExpandido(chaveBanco, () => {
                                    void carregarObjetos(banco)
                                  })
                                }
                                className="grid size-4 shrink-0 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-texto"
                                aria-label={banco}
                                aria-expanded={aberto}
                              >
                                {aberto ? (
                                  <ChevronDown size={11} />
                                ) : (
                                  <ChevronRight size={11} />
                                )}
                              </button>
                              <button
                                type="button"
                                data-usuario-no="banco"
                                data-usuario-banco={banco}
                                onClick={() =>
                                  setPainel({ tipo: 'escopo', escopo: escopoBanco })
                                }
                                className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left transition ${
                                  estaNoEscopo(escopoBanco)
                                    ? 'bg-marca/15 font-medium text-texto'
                                    : 'text-suave hover:bg-painel2 hover:text-texto'
                                }`}
                              >
                                <Database size={11} className="shrink-0 text-marca/80" />
                                <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">
                                  {banco}
                                </span>
                                {temAlgumPrivBanco(banco) && (
                                  <Check size={10} className="shrink-0 text-marca" />
                                )}
                              </button>
                            </div>

                            {aberto && (
                              <div className="ml-2 border-l border-borda/70 pl-1.5">
                                {(carregandoObj || objetos === undefined) && (
                                  <p className="flex items-center gap-1.5 px-1 py-1 text-[10px] text-suave/70">
                                    <Loader2 size={10} className="animate-spin" />
                                    {t('users.loading')}
                                  </p>
                                )}
                                {objetos !== undefined &&
                                  !carregandoObj &&
                                  (() => {
                                    const grupos = GRUPOS.map((grupo) => {
                                      let itens = objetos.filter(
                                        (objeto) => objeto.tipo === grupo.tipo
                                      )
                                      if (mostrarApenas) {
                                        const tipos: TipoEscopoPrivilegio[] =
                                          grupo.escopo === 'objeto'
                                            ? ['objeto', 'coluna']
                                            : [grupo.escopo]
                                        itens = itens.filter((objeto) =>
                                          temPrivObjeto(banco, objeto.nome, tipos)
                                        )
                                      }
                                      return { grupo, itens }
                                    }).filter((item) => item.itens.length > 0)
                                    if (grupos.length === 0) {
                                      return (
                                        <p className="px-1 py-1 text-[10px] leading-relaxed text-suave/70">
                                          {mostrarApenas
                                            ? t('users.noPrivilegedObjects')
                                            : t('users.emptyDatabase')}
                                        </p>
                                      )
                                    }
                                    return grupos.map(({ grupo, itens }) => {
                                      const chaveGrupo = `g:${banco}:${grupo.chave}`
                                      const grupoAberto = expandidos.has(chaveGrupo)
                                      return (
                                        <div key={grupo.chave}>
                                          <button
                                            type="button"
                                            data-usuario-toggle={chaveGrupo}
                                            onClick={() =>
                                              alternarExpandido(chaveGrupo)
                                            }
                                            className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[10px] uppercase tracking-wide text-suave/80 transition hover:bg-painel2 hover:text-texto"
                                            aria-expanded={grupoAberto}
                                          >
                                            {grupoAberto ? (
                                              <ChevronDown size={10} />
                                            ) : (
                                              <ChevronRight size={10} />
                                            )}
                                            <span className="truncate">
                                              {t(grupo.i18n)}
                                            </span>
                                            <span className="text-suave/50">
                                              {itens.length}
                                            </span>
                                          </button>

                                          {grupoAberto && (
                                            <div className="ml-2 space-y-0.5 border-l border-borda/60 pl-1.5">
                                              {itens.map((objeto) => {
                                                if (
                                                  objeto.tipo === 'procedimento' ||
                                                  objeto.tipo === 'funcao'
                                                ) {
                                                  const tipoEscopo: TipoEscopoPrivilegio =
                                                    objeto.tipo === 'procedimento'
                                                      ? 'procedure'
                                                      : 'function'
                                                  const escopo: EscopoPrivilegio = {
                                                    tipo: tipoEscopo,
                                                    banco,
                                                    objeto: objeto.nome
                                                  }
                                                  return (
                                                    <button
                                                      key={`${objeto.tipo}:${objeto.nome}`}
                                                      type="button"
                                                      data-usuario-no={tipoEscopo}
                                                      data-usuario-banco={banco}
                                                      data-usuario-objeto={objeto.nome}
                                                      onClick={() => selecionarEscopo(escopo)}
                                                      className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left transition ${
                                                        estaNoEscopo(escopo)
                                                          ? 'bg-marca/15 font-medium text-texto'
                                                          : 'text-suave hover:bg-painel2 hover:text-texto'
                                                      }`}
                                                    >
                                                      <Braces
                                                        size={11}
                                                        className="shrink-0 text-suave/70"
                                                      />
                                                      <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">
                                                        {objeto.nome}
                                                      </span>
                                                      {temPrivEscopo(escopo) && (
                                                        <Check
                                                          size={10}
                                                          className="shrink-0 text-marca"
                                                        />
                                                      )}
                                                    </button>
                                                  )
                                                }

                                                const ehView = objeto.tipo === 'view'
                                                const escopoObjeto: EscopoPrivilegio = {
                                                  tipo: 'objeto',
                                                  banco,
                                                  objeto: objeto.nome
                                                }
                                                const chaveObj = `obj:${banco}:${objeto.nome}`
                                                const chaveCols = `cols:${banco}:${objeto.nome}`
                                                const objAberto = expandidos.has(chaveObj)
                                                const colsAberto = expandidos.has(chaveCols)
                                                const chaveCol = chaveTabela(
                                                  banco,
                                                  objeto.nome
                                                )
                                                const colunas =
                                                  colunasPorTabela[chaveCol]
                                                const colsCarregando =
                                                  carregandoTabela[chaveCol] === true
                                                const temColunasComPriv =
                                                  privilegios.escopos.some(
                                                    (item) =>
                                                      item.escopo.tipo === 'coluna' &&
                                                      item.escopo.banco === banco &&
                                                      item.escopo.objeto ===
                                                        objeto.nome &&
                                                      item.privilegios.length > 0
                                                  )
                                                const mostrarNoColunas =
                                                  !mostrarApenas || temColunasComPriv
                                                const colunasVisiveis = colunas
                                                  ? mostrarApenas
                                                    ? colunas.filter((coluna) =>
                                                        temPrivColuna(
                                                          banco,
                                                          objeto.nome,
                                                          coluna.nome
                                                        )
                                                      )
                                                    : colunas
                                                  : []
                                                return (
                                                  <div key={`${objeto.tipo}:${objeto.nome}`}>
                                                    <div className="flex items-center gap-0.5">
                                                      <button
                                                        type="button"
                                                        data-usuario-toggle={chaveObj}
                                                        onClick={() =>
                                                          alternarExpandido(chaveObj)
                                                        }
                                                        className="grid size-4 shrink-0 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-texto"
                                                        aria-label={objeto.nome}
                                                        aria-expanded={objAberto}
                                                      >
                                                        {objAberto ? (
                                                          <ChevronDown size={10} />
                                                        ) : (
                                                          <ChevronRight size={10} />
                                                        )}
                                                      </button>
                                                      <button
                                                        type="button"
                                                        data-usuario-no={
                                                          ehView ? 'view' : 'objeto'
                                                        }
                                                        data-usuario-banco={banco}
                                                        data-usuario-objeto={objeto.nome}
                                                        onClick={() =>
                                                          selecionarEscopo(escopoObjeto, {
                                                            ehView
                                                          })
                                                        }
                                                        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left transition ${
                                                          estaNoEscopo(escopoObjeto)
                                                            ? 'bg-marca/15 font-medium text-texto'
                                                            : 'text-suave hover:bg-painel2 hover:text-texto'
                                                        }`}
                                                      >
                                                        {ehView ? (
                                                          <Eye
                                                            size={11}
                                                            className="shrink-0 text-suave/70"
                                                          />
                                                        ) : (
                                                          <Table2
                                                            size={11}
                                                            className="shrink-0 text-suave/70"
                                                          />
                                                        )}
                                                        <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">
                                                          {objeto.nome}
                                                        </span>
                                                        {temPrivObjeto(
                                                          banco,
                                                          objeto.nome,
                                                          ['objeto', 'coluna']
                                                        ) && (
                                                          <Check
                                                            size={10}
                                                            className="shrink-0 text-marca"
                                                          />
                                                        )}
                                                      </button>
                                                    </div>

                                                    {objAberto && mostrarNoColunas && (
                                                      <div className="ml-2 border-l border-borda/60 pl-1.5">
                                                        <button
                                                          type="button"
                                                          data-usuario-toggle={chaveCols}
                                                          onClick={() =>
                                                            alternarExpandido(
                                                              chaveCols,
                                                              () => {
                                                                void carregarColunas(
                                                                  banco,
                                                                  objeto.nome
                                                                )
                                                              }
                                                            )
                                                          }
                                                          className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[10px] uppercase tracking-wide text-suave/80 transition hover:bg-painel2 hover:text-texto"
                                                          aria-expanded={colsAberto}
                                                        >
                                                          {colsAberto ? (
                                                            <ChevronDown size={10} />
                                                          ) : (
                                                            <ChevronRight size={10} />
                                                          )}
                                                          <Columns3 size={10} />
                                                          <span>{t('tree.columns')}</span>
                                                        </button>
                                                        {colsAberto &&
                                                          (colsCarregando ||
                                                          colunas === undefined ? (
                                                            <p className="flex items-center gap-1.5 px-1 py-1 text-[10px] text-suave/70">
                                                              <Loader2
                                                                size={10}
                                                                className="animate-spin"
                                                              />
                                                              {t('users.loading')}
                                                            </p>
                                                          ) : colunasVisiveis.length ===
                                                            0 ? (
                                                            <p className="px-1 py-1 text-[10px] text-suave/60">
                                                              —
                                                            </p>
                                                          ) : (
                                                            <div className="space-y-0.5">
                                                              {colunasVisiveis.map(
                                                                (coluna) => {
                                                                  const escopoColuna: EscopoPrivilegio =
                                                                    {
                                                                      tipo: 'coluna',
                                                                      banco,
                                                                      objeto:
                                                                        objeto.nome,
                                                                      coluna: coluna.nome
                                                                    }
                                                                  return (
                                                                    <button
                                                                      key={coluna.nome}
                                                                      type="button"
                                                                      data-usuario-no="coluna"
                                                                      data-usuario-banco={banco}
                                                                      data-usuario-objeto={
                                                                        objeto.nome
                                                                      }
                                                                      data-usuario-coluna={
                                                                        coluna.nome
                                                                      }
                                                                      onClick={() =>
                                                                        selecionarEscopo(
                                                                          escopoColuna
                                                                        )
                                                                      }
                                                                      className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left transition ${
                                                                        estaNoEscopo(
                                                                          escopoColuna
                                                                        )
                                                                          ? 'bg-marca/15 font-medium text-texto'
                                                                          : 'text-suave hover:bg-painel2 hover:text-texto'
                                                                      }`}
                                                                    >
                                                                      <Columns3
                                                                        size={10}
                                                                        className="shrink-0 text-suave/60"
                                                                      />
                                                                      <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">
                                                                        {coluna.nome}
                                                                      </span>
                                                                      {temPrivColuna(
                                                                        banco,
                                                                        objeto.nome,
                                                                        coluna.nome
                                                                      ) && (
                                                                        <Check
                                                                          size={10}
                                                                          className="shrink-0 text-marca"
                                                                        />
                                                                      )}
                                                                    </button>
                                                                  )
                                                                }
                                                              )}
                                                            </div>
                                                          ))}
                                                      </div>
                                                    )}
                                                  </div>
                                                )
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      )
                                    })
                                  })()}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
            {erroArvore && (
              <p className="border-t border-erro/30 px-3 py-1.5 text-[10px] leading-relaxed text-erro">
                {erroArvore}
              </p>
            )}
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {carregandoDetalhes ? (
                <p className="flex items-center gap-2 py-6 text-xs text-suave">
                  <Loader2 size={13} className="animate-spin" />
                  {t('users.loading')}
                </p>
              ) : !ehNovo && !contaSelecionada ? (
                <p className="py-10 text-center text-xs text-suave">
                  {t('users.noUsers')}
                </p>
              ) : painel.tipo === 'conta' ? (
                <div className="space-y-4" data-usuario-painel="conta">
                  <div>
                    <h3 className="text-sm font-semibold">{t('users.account')}</h3>
                    <p className="mt-0.5 text-[11px] text-suave">
                      {t('users.accountHint')}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className={rotulo}>{t('users.username')}</span>
                      <input
                        data-usuario-campo="usuario"
                        value={form.usuario}
                        onChange={(evento) =>
                          mudarCampo('usuario', evento.target.value)
                        }
                        spellCheck={false}
                        autoComplete="off"
                        className={`${campo} font-mono`}
                      />
                    </label>
                    <label className="block">
                      <span className={rotulo}>{t('users.host')}</span>
                      <input
                        data-usuario-campo="host"
                        value={form.host}
                        onChange={(evento) =>
                          mudarCampo('host', evento.target.value)
                        }
                        spellCheck={false}
                        autoComplete="off"
                        className={`${campo} font-mono`}
                      />
                      <span className={dica}>{t('users.hostHint')}</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className={rotulo}>{t('users.password')}</span>
                      <input
                        data-usuario-campo="senha"
                        type="password"
                        value={form.senha}
                        onChange={(evento) =>
                          mudarCampo('senha', evento.target.value)
                        }
                        autoComplete="new-password"
                        className={campo}
                      />
                    </label>
                    <label className="block">
                      <span className={rotulo}>{t('users.retypePassword')}</span>
                      <input
                        data-usuario-campo="confirmacao"
                        type="password"
                        value={form.confirmacao}
                        onChange={(evento) =>
                          mudarCampo('confirmacao', evento.target.value)
                        }
                        autoComplete="new-password"
                        className={campo}
                      />
                    </label>
                  </div>
                  <p className="-mt-2 text-[10px] leading-relaxed text-suave/75">
                    {ehNovo
                      ? t('users.passwordNewHint')
                      : t('users.passwordKeepHint')}
                  </p>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className={rotulo}>{t('users.plugin')}</span>
                      <div data-usuario-campo="plugin">
                        <SeletorPesquisavel
                          valor={form.plugin}
                          opcoes={pluginOpcoes}
                          aoMudar={(valor) => {
                            mudarCampo('plugin', valor)
                          }}
                          disabled={dadosLista?.suportaPlugin === false}
                          menuMinWidth={240}
                          containerClassName="w-full"
                          className={campo}
                        />
                      </div>
                      <span className={dica}>
                        {t(
                          dadosLista?.suportaPlugin === false
                            ? 'users.pluginLegacy'
                            : 'users.pluginHint'
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-borda p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-xs font-semibold">{t('users.limits')}</h4>
                      <span className="text-[10px] text-suave/75">
                        {t('users.limitsHint')}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-3">
                      {(
                        [
                          ['maxQueries', 'users.maxQueries'],
                          ['maxUpdates', 'users.maxUpdates'],
                          ['maxConnections', 'users.maxConnections'],
                          ['maxUserConnections', 'users.maxUserConnections']
                        ] as Array<[keyof FormConta, ChaveI18n]>
                      ).map(([chaveCampo, chaveRotulo]) => (
                        <label key={chaveCampo} className="block">
                          <span className={rotulo}>{t(chaveRotulo)}</span>
                          <input
                            data-usuario-campo={chaveCampo}
                            type="number"
                            min={0}
                            step={1}
                            value={form[chaveCampo]}
                            onChange={(evento) =>
                              mudarCampo(chaveCampo, evento.target.value)
                            }
                            className={campo}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              ) : painel.tipo === 'globais' ? (
                listas ? (
                  renderPrivilegios(
                    null,
                    listas.globais,
                    t('users.globalPrivileges'),
                    t('users.globalPrivilegesHint')
                  )
                ) : null
              ) : painel.tipo === 'objetos' ? (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold">
                      {t('users.objectPrivileges')}
                    </h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-suave">
                      {t('users.objectPrivilegesHint')}
                    </p>
                  </div>
                  <ul className="space-y-1.5 rounded-lg border border-dashed border-borda p-3 text-[11px] leading-relaxed text-suave">
                    <li>{t('users.helpDatabase')}</li>
                    <li>{t('users.helpObject')}</li>
                    <li>{t('users.helpColumn')}</li>
                    <li>{t('users.helpRoutine')}</li>
                  </ul>
                </div>
              ) : listas ? (
                (() => {
                  const escopo = painel.escopo
                  const disponiveis = listasParaEscopo(escopo, listas)
                  const descricao = descricaoEscopo(escopo, painel.ehView)
                  return renderPrivilegios(
                    escopo,
                    disponiveis,
                    t('users.privilegesOn', {
                      tipo: descricao.tipo,
                      nome: descricao.nome
                    }),
                    descricao.ajuda
                  )
                })()
              ) : null}
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-borda bg-painel2/40 px-5 py-3">
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-suave">
            <input
              type="checkbox"
              data-usuario-filtro
              checked={mostrarApenas}
              onChange={(evento) => setMostrarApenas(evento.target.checked)}
              className="size-3.5 accent-[var(--marca)]"
            />
            {t('users.showOnlyPrivileged')}
          </label>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              data-usuario-salvar
              disabled={!podeSalvar}
              onClick={() => void salvarUsuario()}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:opacity-90 disabled:opacity-40"
            >
              {salvando && <Loader2 size={12} className="animate-spin" />}
              {t('users.saveChanges')}
            </button>
            <button
              type="button"
              data-usuario-cancelar
              disabled={!alterado || salvando}
              onClick={cancelarAlteracoes}
              className="rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-40 disabled:hover:border-borda disabled:hover:text-suave"
            >
              {t('users.cancelChanges')}
            </button>
            <button
              type="button"
              data-usuario-fechar-rodape
              disabled={salvando}
              onClick={() => void solicitarFechar()}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
            >
              {t('users.close')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

