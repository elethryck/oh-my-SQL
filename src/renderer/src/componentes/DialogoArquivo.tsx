import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type PointerEvent as EventoPointer,
  type ReactNode
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  EyeOff,
  File,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Home,
  Loader2,
  Maximize2,
  Minimize2,
  Save,
  Search,
  X
} from 'lucide-react'
import { useI18n } from '../i18n'
import { desembrulhar, mensagemDe } from '../lib/api'
import { confirmar } from './ProvedorMensagem'
import SeletorPesquisavel from './SeletorPesquisavel'
import type {
  CaminhoSeletorResolvido,
  EntradaSeletorArquivo,
  ListagemSeletorArquivo,
  PedidoSeletorArquivo
} from '@shared/tipos'

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function juntar(diretorio: string, nome: string): string {
  return /[/\\]$/.test(diretorio)
    ? `${diretorio}${nome}`
    : `${diretorio}/${nome}`
}

function extensaoDe(nome: string): string {
  const achado = /\.([^./\\]+)$/.exec(nome.trim())
  return achado ? achado[1].toLowerCase() : ''
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function ConteudoSeletor({
  pedido,
  aoResponder
}: {
  pedido: PedidoSeletorArquivo
  aoResponder: (caminho: string | null) => void
}): JSX.Element {
  const { t } = useI18n()
  const salvar = pedido.modo === 'salvar'
  const escolherPasta = pedido.modo === 'pasta'
  const [listagem, setListagem] = useState<ListagemSeletorArquivo | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [erroNome, setErroNome] = useState<string | null>(null)
  const [caminhoTexto, setCaminhoTexto] = useState(pedido.diretorioInicial)
  const [busca, setBusca] = useState('')
  const [filtroIdx, setFiltroIdx] = useState(0)
  const [mostrarOcultos, setMostrarOcultos] = useState(false)
  const [selecionado, setSelecionado] = useState<string | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState(pedido.nomeSugerido ?? '')
  const [criandoPasta, setCriandoPasta] = useState(false)
  const [nomeNovaPasta, setNomeNovaPasta] = useState('')
  const [ordenacao, setOrdenacao] = useState<{
    campo: 'nome' | 'data' | 'tamanho'
    direcao: 1 | -1
  }>({ campo: 'nome', direcao: 1 })
  const [maximizado, setMaximizado] = useState(false)
  const [larguras, setLarguras] = useState<{ data: number; tamanho: number }>(
    () => {
      try {
        const salvo = JSON.parse(
          localStorage.getItem('oh-my-sql:seletor-arquivo-colunas') ?? 'null'
        ) as { data?: number; tamanho?: number } | null
        if (
          salvo &&
          Number.isFinite(salvo.data) &&
          Number.isFinite(salvo.tamanho)
        ) {
          return {
            data: Math.min(480, Math.max(100, Number(salvo.data))),
            tamanho: Math.min(200, Math.max(56, Number(salvo.tamanho)))
          }
        }
      } catch {
        // Storage indisponível/corrompido: usa os padrões.
      }
      return { data: 176, tamanho: 80 }
    }
  )
  const listaRef = useRef<HTMLDivElement>(null)
  const nomeRef = useRef<HTMLInputElement>(null)
  const novaPastaRef = useRef<HTMLInputElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)

  const diretorio = listagem?.diretorio ?? pedido.diretorioInicial

  const carregar = useCallback(
    async (destino: string): Promise<void> => {
      setCarregando(true)
      setErro(null)
      try {
        const resultado = await desembrulhar(
          window.ohMySql.seletorArquivo.listar(destino)
        )
        setListagem(resultado)
        setCaminhoTexto(resultado.diretorio)
        setSelecionado(null)
        setErroNome(null)
        if (!salvar) setNomeArquivo('')
        setBusca('')
        listaRef.current?.scrollTo({ top: 0 })
      } catch (falha) {
        setErro(`${t('filePicker.cannotRead')} ${mensagemDe(falha)}`)
        setCaminhoTexto(diretorio)
      } finally {
        setCarregando(false)
      }
    },
    // `diretorio` só entra no texto de restauração do campo de caminho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, diretorio]
  )

  useEffect(() => {
    void carregar(pedido.diretorioInicial)
    if (salvar) {
      nomeRef.current?.focus()
      nomeRef.current?.select()
    } else {
      buscaRef.current?.focus()
    }
    // Só no pedido inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (criandoPasta) novaPastaRef.current?.focus()
  }, [criandoPasta])

  useEffect(() => {
    try {
      localStorage.setItem(
        'oh-my-sql:seletor-arquivo-colunas',
        JSON.stringify(larguras)
      )
    } catch {
      // Sem localStorage: redimensionamento vale só nesta abertura.
    }
  }, [larguras])

  function iniciarRedimensionamento(
    campo: 'data' | 'tamanho',
    evento: EventoPointer<HTMLSpanElement>
  ): void {
    evento.preventDefault()
    evento.stopPropagation()
    const inicioX = evento.clientX
    const inicial = larguras[campo]
    function mover(movimento: globalThis.PointerEvent): void {
      const delta = movimento.clientX - inicioX
      setLarguras((atual) => {
        if (campo === 'data') {
          return {
            ...atual,
            data: Math.round(Math.min(480, Math.max(100, inicial + delta)))
          }
        }
        return {
          ...atual,
          tamanho: Math.round(Math.min(200, Math.max(56, inicial - delta)))
        }
      })
    }
    function soltar(): void {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
  }

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      if (criandoPasta) {
        setCriandoPasta(false)
        setNomeNovaPasta('')
        return
      }
      aoResponder(null)
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoResponder, criandoPasta])

  const filtro = pedido.filtros[filtroIdx]
  const entradasVisiveis = useMemo(() => {
    if (!listagem) return []
    const termo = normalizarBusca(busca.trim())
    const extensoes = filtro?.extensoes.map((ext) => ext.toLowerCase())
    const filtradas = listagem.entradas.filter((entrada) => {
      if (!mostrarOcultos && entrada.nome.startsWith('.')) return false
      if (termo && !normalizarBusca(entrada.nome).includes(termo)) return false
      if (entrada.tipo === 'arquivo' && extensoes) {
        if (
          !extensoes.includes('*') &&
          !extensoes.includes(extensaoDe(entrada.nome))
        ) {
          return false
        }
      }
      return true
    })
    // Pastas primeiro; dentro do grupo, o critério da coluna clicada.
    const { campo, direcao } = ordenacao
    return [...filtradas].sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo === 'pasta' ? -1 : 1
      let comparacao = 0
      if (campo === 'nome') {
        comparacao = a.nome.localeCompare(b.nome, undefined, {
          sensitivity: 'base'
        })
      } else if (campo === 'data') {
        comparacao =
          (a.modificadoEm ? Date.parse(a.modificadoEm) : 0) -
          (b.modificadoEm ? Date.parse(b.modificadoEm) : 0)
      } else {
        comparacao = (a.tamanho ?? 0) - (b.tamanho ?? 0)
      }
      if (comparacao !== 0) return comparacao * direcao
      return a.nome.localeCompare(b.nome, undefined, { sensitivity: 'base' })
    })
  }, [listagem, busca, filtro, mostrarOcultos, ordenacao])

  const entradaSelecionada = entradasVisiveis.find(
    (entrada) => entrada.nome === selecionado
  )

  function alternarOrdenacao(campo: 'nome' | 'data' | 'tamanho'): void {
    setOrdenacao((atual) =>
      atual.campo === campo
        ? { campo, direcao: atual.direcao === 1 ? -1 : 1 }
        : { campo, direcao: 1 }
    )
  }

  function indicadorOrdenacao(campo: 'nome' | 'data' | 'tamanho'): JSX.Element {
    if (ordenacao.campo !== campo) {
      return <ArrowUpDown size={10} className="shrink-0 opacity-40" />
    }
    return ordenacao.direcao === 1 ? (
      <ArrowUp size={10} className="shrink-0 text-marca" />
    ) : (
      <ArrowDown size={10} className="shrink-0 text-marca" />
    )
  }

  function navegarPara(destino: string): void {
    void carregar(destino)
  }

  async function criarPasta(): Promise<void> {
    const nome = nomeNovaPasta.trim()
    if (!nome) return
    // Ponte antiga (janela aberta antes desta versão, comum em dev com HMR):
    // o preload só carrega na abertura — avisa em vez do erro cru de tipo.
    if (typeof window.ohMySql.seletorArquivo.criarPasta !== 'function') {
      setErro(t('filePicker.restartApp'))
      return
    }
    try {
      const novoCaminho = await desembrulhar(
        window.ohMySql.seletorArquivo.criarPasta(diretorio, nome)
      )
      setCriandoPasta(false)
      setNomeNovaPasta('')
      setErro(null)
      navegarPara(novoCaminho)
    } catch (falha) {
      setErro(mensagemDe(falha))
      novaPastaRef.current?.focus()
    }
  }

  async function caminhoExiste(destino: string): Promise<boolean> {
    try {
      return await desembrulhar(window.ohMySql.seletorArquivo.existe(destino))
    } catch {
      return false
    }
  }

  async function resolverCaminho(
    entrada: string
  ): Promise<CaminhoSeletorResolvido | null> {
    try {
      return await desembrulhar(
        window.ohMySql.seletorArquivo.resolver(entrada, diretorio)
      )
    } catch {
      return null
    }
  }

  async function irParaCaminhoDigitado(): Promise<void> {
    const destino = caminhoTexto.trim()
    if (!destino) {
      setCaminhoTexto(diretorio)
      return
    }
    const resolvido = await resolverCaminho(destino)
    if (!resolvido) {
      await carregar(destino)
      return
    }
    if (resolvido.tipo === 'pasta') {
      await carregar(resolvido.caminho)
      return
    }
    if (!salvar && !escolherPasta) {
      aoResponder(resolvido.caminho)
      return
    }
    if (salvar) {
      const partes = resolvido.caminho.split(/[/\\]/)
      await carregar(resolvido.caminho)
      setNomeArquivo(partes[partes.length - 1] ?? '')
      return
    }
    await carregar(resolvido.caminho)
  }

  function nomeFinal(nome: string): string {
    if (extensaoDe(nome) || !pedido.nomeSugerido) return nome
    const extensao = extensaoDe(pedido.nomeSugerido)
    return extensao ? `${nome}.${extensao}` : nome
  }

  async function confirmarEscolha(): Promise<void> {
    if (escolherPasta) {
      aoResponder(
        entradaSelecionada?.tipo === 'pasta'
          ? juntar(diretorio, entradaSelecionada.nome)
          : diretorio
      )
      return
    }
    if (!salvar) {
      const digitado = nomeArquivo.trim()
      if (digitado) {
        const resolvido = await resolverCaminho(digitado)
        if (!resolvido) {
          setErroNome(t('filePicker.fileNotFound'))
          nomeRef.current?.focus()
          return
        }
        setErroNome(null)
        if (resolvido.tipo === 'pasta') {
          await carregar(resolvido.caminho)
          return
        }
        aoResponder(resolvido.caminho)
        return
      }
      if (!entradaSelecionada || entradaSelecionada.tipo !== 'arquivo') return
      aoResponder(juntar(diretorio, entradaSelecionada.nome))
      return
    }

    const nome = nomeArquivo.trim()
    if (
      !nome ||
      nome === '.' ||
      nome === '..' ||
      /[/\\:*?"<>|\u0000]/.test(nome)
    ) {
      setErroNome(t('filePicker.invalidName'))
      nomeRef.current?.focus()
      return
    }
    setErroNome(null)
    const final = nomeFinal(nome)
    const caminho = juntar(diretorio, final)
    const existe = await caminhoExiste(caminho)
    if (existe) {
      const substituir = await confirmar(
        t('filePicker.overwrite', { name: final }),
        {
          titulo: t('filePicker.overwriteTitle'),
          confirmar: t('filePicker.overwriteConfirm'),
          perigo: true
        }
      )
      if (!substituir) return
    }
    aoResponder(caminho)
  }

  function aoDuploClique(entrada: EntradaSeletorArquivo): void {
    setSelecionado(entrada.nome)
    if (entrada.tipo === 'pasta') {
      navegarPara(juntar(diretorio, entrada.nome))
      return
    }
    if (salvar) {
      setNomeArquivo(entrada.nome)
      nomeRef.current?.focus()
      return
    }
    aoResponder(juntar(diretorio, entrada.nome))
  }

  const locais = listagem
    ? [
        { rotulo: t('filePicker.home'), destino: listagem.inicio, icone: <Home size={13} /> },
        {
          rotulo: t('filePicker.documents'),
          destino: listagem.documentos,
          icone: <Folder size={13} />
        },
        {
          rotulo: t('filePicker.downloads'),
          destino: listagem.downloads,
          icone: <Folder size={13} />
        },
        {
          rotulo: t('filePicker.desktop'),
          destino: listagem.areaTrabalho,
          icone: <Folder size={13} />
        }
      ]
    : []
  const mostrarRaizes = (listagem?.raizes.length ?? 0) > 1 ||
    (listagem?.raizes[0] !== undefined && listagem.raizes[0] !== '/')

  const titulo =
    pedido.titulo ??
    t(
      escolherPasta
        ? 'filePicker.selectFolder'
        : salvar
          ? 'file.saveDialog'
          : 'file.openDialog'
    )
  const rotuloBotao =
    pedido.rotuloBotao ??
    t(
      escolherPasta
        ? 'filePicker.selectFolderButton'
        : salvar
          ? 'filePicker.save'
          : 'filePicker.open'
    )

  const botaoLugar =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] text-suave transition hover:bg-painel2 hover:text-texto'

  return (
    <div
      data-seletor-arquivo
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-6"
      // Modal de verdade: clique fora NÃO cancela (só Cancelar/X/Esc) — o
      // diálogo não pode ficar atrás de outra janela nem sumir por acidente,
      // o que travaria os próximos seletores.
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`flex flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl ${
          maximizado ? 'h-full w-full' : 'h-[63vh] w-[min(80vw,51.2rem)]'
        }`}
      >
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          {salvar ? (
            <Save size={16} className="text-marca" />
          ) : (
            <FolderOpen size={16} className="text-marca" />
          )}
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
            {titulo}
          </h2>
          <button
            type="button"
            data-seletor-maximizar
            onClick={() => setMaximizado((valor) => !valor)}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            title={t(maximizado ? 'filePicker.restore' : 'filePicker.maximize')}
            aria-label={t(maximizado ? 'filePicker.restore' : 'filePicker.maximize')}
            aria-pressed={maximizado}
          >
            {maximizado ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            type="button"
            onClick={() => aoResponder(null)}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('common.close')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-44 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-borda bg-painel2/40 p-2 md:flex">
            <p className="px-2 pb-1 pt-1 text-[9px] font-medium uppercase tracking-wide text-suave/70">
              {t('filePicker.places')}
            </p>
            {locais.map((local) => (
              <button
                key={local.rotulo}
                type="button"
                data-seletor-lugar={local.destino}
                onClick={() => navegarPara(local.destino)}
                className={`${botaoLugar} ${
                  diretorio === local.destino
                    ? 'bg-marca/10 font-medium text-texto'
                    : ''
                }`}
              >
                <span className="shrink-0 text-suave/70">{local.icone}</span>
                <span className="truncate">{local.rotulo}</span>
              </button>
            ))}
            {mostrarRaizes && listagem && (
              <>
                <p className="px-2 pb-1 pt-3 text-[9px] font-medium uppercase tracking-wide text-suave/70">
                  {t('filePicker.drives')}
                </p>
                {listagem.raizes.map((raiz) => (
                  <button
                    key={raiz}
                    type="button"
                    data-seletor-lugar={raiz}
                    onClick={() => navegarPara(raiz)}
                    className={`${botaoLugar} ${
                      diretorio === raiz
                        ? 'bg-marca/10 font-medium text-texto'
                        : ''
                    }`}
                  >
                    <HardDrive size={13} className="shrink-0 text-suave/70" />
                    <span className="truncate">{raiz}</span>
                  </button>
                ))}
              </>
            )}
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-borda px-3 py-2">
              <button
                type="button"
                disabled={!listagem?.pai || carregando}
                onClick={() => listagem?.pai && navegarPara(listagem.pai)}
                className="grid size-7 shrink-0 place-items-center rounded-md border border-borda text-suave transition hover:border-marca hover:text-texto disabled:opacity-35"
                title={t('filePicker.up')}
                aria-label={t('filePicker.up')}
              >
                <ArrowUp size={13} />
              </button>
              <div className="relative min-w-0 flex-1">
                <input
                  value={caminhoTexto}
                  onChange={(evento) => setCaminhoTexto(evento.target.value)}
                  onBlur={() => setCaminhoTexto(diretorio)}
                  onKeyDown={(evento) => {
                    if (evento.key === 'Enter') {
                      evento.preventDefault()
                      void irParaCaminhoDigitado()
                    }
                  }}
                  aria-label={t('filePicker.path')}
                  spellCheck={false}
                  className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-2.5 pr-2 font-mono text-[11px] text-texto outline-none focus:border-marca"
                />
              </div>
              <div className="relative w-36 shrink-0">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-suave/60"
                />
                <input
                  ref={buscaRef}
                  value={busca}
                  onChange={(evento) => setBusca(evento.target.value)}
                  placeholder={t('filePicker.search')}
                  aria-label={t('filePicker.search')}
                  className="w-full rounded-md border border-borda bg-fundo py-1.5 pl-7 pr-2 text-[11px] text-texto outline-none focus:border-marca"
                />
              </div>
              {pedido.filtros.length > 0 && (
                <SeletorPesquisavel
                  valor={String(filtroIdx)}
                  opcoes={pedido.filtros.map((filtroItem, indice) => ({
                    valor: String(indice),
                    rotulo: filtroItem.nome
                  }))}
                  aoMudar={(valor) => {
                    setFiltroIdx(Number(valor))
                    setSelecionado(null)
                  }}
                  className="h-8 w-40 rounded-md border border-borda bg-fundo px-2 text-[11px] text-texto outline-none focus:border-marca"
                />
              )}
              <button
                type="button"
                onClick={() => setMostrarOcultos((valor) => !valor)}
                aria-pressed={mostrarOcultos}
                className={`grid size-7 shrink-0 place-items-center rounded-md border transition ${
                  mostrarOcultos
                    ? 'border-marca bg-marca/15 text-marca'
                    : 'border-borda text-suave hover:border-marca hover:text-texto'
                }`}
                title={t('filePicker.hidden')}
                aria-label={t('filePicker.hidden')}
              >
                {mostrarOcultos ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              {(salvar || escolherPasta) && (
                <button
                  type="button"
                  data-seletor-nova-pasta-botao
                  disabled={carregando || criandoPasta}
                  onClick={() => {
                    setErro(null)
                    setCriandoPasta(true)
                  }}
                  className="grid size-7 shrink-0 place-items-center rounded-md border border-borda text-suave transition hover:border-marca hover:text-texto disabled:opacity-35"
                  title={t('filePicker.newFolder')}
                  aria-label={t('filePicker.newFolder')}
                >
                  <FolderPlus size={13} />
                </button>
              )}
            </div>

            {erro && (
              <p className="border-b border-erro/30 bg-erro/10 px-3 py-1.5 text-[11px] text-erro">
                {erro}
              </p>
            )}

            <div className="flex items-center gap-2 border-b border-borda px-3 py-1.5 text-[10px] font-medium uppercase tracking-wide text-suave/80">
              <span className="w-[14px] shrink-0" />
              <button
                type="button"
                data-seletor-coluna="nome"
                onClick={() => alternarOrdenacao('nome')}
                className="flex min-w-0 flex-1 items-center gap-1 text-left transition hover:text-texto"
              >
                <span className="truncate">{t('filePicker.columnName')}</span>
                {indicadorOrdenacao('nome')}
              </button>
              <div
                className="relative hidden shrink-0 md:flex"
                style={{ width: larguras.data }}
              >
                <button
                  type="button"
                  data-seletor-coluna="data"
                  onClick={() => alternarOrdenacao('data')}
                  className="flex w-full items-center justify-end gap-1 text-right transition hover:text-texto"
                >
                  <span className="truncate">{t('filePicker.columnModified')}</span>
                  {indicadorOrdenacao('data')}
                </button>
                <span
                  data-seletor-redimensionar="data"
                  role="separator"
                  aria-orientation="vertical"
                  onPointerDown={(evento) =>
                    iniciarRedimensionamento('data', evento)
                  }
                  className="absolute -left-2 top-0 h-full w-3 cursor-col-resize touch-none"
                />
              </div>
              <div
                className="relative flex shrink-0"
                style={{ width: larguras.tamanho }}
              >
                <button
                  type="button"
                  data-seletor-coluna="tamanho"
                  onClick={() => alternarOrdenacao('tamanho')}
                  className="flex w-full items-center justify-end gap-1 text-right transition hover:text-texto"
                >
                  <span className="truncate">{t('filePicker.columnSize')}</span>
                  {indicadorOrdenacao('tamanho')}
                </button>
                <span
                  data-seletor-redimensionar="tamanho"
                  role="separator"
                  aria-orientation="vertical"
                  onPointerDown={(evento) =>
                    iniciarRedimensionamento('tamanho', evento)
                  }
                  className="absolute -left-2 top-0 h-full w-3 cursor-col-resize touch-none"
                />
              </div>
            </div>
            {listagem && (
              <p className="border-b border-borda px-3 py-1 text-[10px] text-suave/70">
                {entradasVisiveis.length === 1
                  ? t('filePicker.countOne')
                  : t('filePicker.countMany', { n: entradasVisiveis.length })}
              </p>
            )}

            <div
              ref={listaRef}
              className="min-h-0 flex-1 overflow-y-auto p-1.5"
            >
              {criandoPasta && (
                <div className="mb-1 flex items-center gap-2 rounded-md border border-marca/50 bg-marca/10 px-2 py-1.5">
                  <Folder size={14} className="shrink-0 text-marca" />
                  <input
                    ref={novaPastaRef}
                    data-seletor-nova-pasta
                    value={nomeNovaPasta}
                    onChange={(evento) => setNomeNovaPasta(evento.target.value)}
                    onKeyDown={(evento) => {
                      if (evento.key === 'Enter') {
                        evento.preventDefault()
                        void criarPasta()
                      }
                    }}
                    placeholder={t('filePicker.folderName')}
                    aria-label={t('filePicker.folderName')}
                    spellCheck={false}
                    className="min-w-0 flex-1 rounded-md border border-borda bg-fundo px-2 py-1 font-mono text-[11px] text-texto outline-none focus:border-marca"
                  />
                  <button
                    type="button"
                    data-seletor-criar-pasta
                    onClick={() => void criarPasta()}
                    className="shrink-0 rounded-md bg-marca px-2.5 py-1 text-[11px] font-medium text-[var(--texto-marca)] transition hover:opacity-90"
                  >
                    {t('filePicker.createFolder')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCriandoPasta(false)
                      setNomeNovaPasta('')
                    }}
                    className="grid size-6 shrink-0 place-items-center rounded-md text-suave transition hover:bg-painel2 hover:text-texto"
                    aria-label={t('common.close')}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              {carregando && (
                <p className="flex items-center gap-2 px-2 py-3 text-[11px] text-suave">
                  <Loader2 size={13} className="animate-spin" />
                </p>
              )}
              {!carregando && entradasVisiveis.length === 0 && (
                <p className="px-2 py-6 text-center text-[11px] text-suave">
                  {listagem && listagem.entradas.length === 0
                    ? t('filePicker.emptyFolder')
                    : t('filePicker.noMatches')}
                </p>
              )}
              {entradasVisiveis.map((entrada) => (
                <button
                  key={entrada.nome}
                  type="button"
                  data-seletor-arquivo-entrada={entrada.nome}
                  data-seletor-tipo-entrada={entrada.tipo}
                  onClick={() => {
                    setSelecionado(entrada.nome)
                    setErroNome(null)
                    if (entrada.tipo === 'arquivo' && (salvar || !escolherPasta)) {
                      setNomeArquivo(entrada.nome)
                    }
                  }}
                  onDoubleClick={() => aoDuploClique(entrada)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition ${
                    selecionado === entrada.nome
                      ? 'bg-marca/15 text-texto'
                      : entrada.tipo === 'pasta'
                        ? 'text-texto hover:bg-painel2'
                        : 'text-suave hover:bg-painel2 hover:text-texto'
                  }`}
                >
                  {entrada.tipo === 'pasta' ? (
                    <Folder size={14} className="shrink-0 text-marca" />
                  ) : (
                    <File size={14} className="shrink-0 text-suave/70" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-mono">
                    {entrada.nome}
                  </span>
                  <span
                    className="hidden shrink-0 truncate text-right text-[10px] text-suave/70 md:block"
                    style={{ width: larguras.data }}
                  >
                    {entrada.modificadoEm
                      ? new Date(entrada.modificadoEm).toLocaleString(
                          undefined,
                          { dateStyle: 'short', timeStyle: 'short' }
                        )
                      : '—'}
                  </span>
                  <span
                    className="flex shrink-0 justify-end text-[10px] text-suave/70"
                    style={{ width: larguras.tamanho }}
                  >
                    {entrada.tipo === 'arquivo' &&
                    entrada.tamanho !== undefined
                      ? formatarTamanho(entrada.tamanho)
                      : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-borda px-4 py-3">
          {erroNome && (
            <p className="pb-2 text-[11px] text-erro">{erroNome}</p>
          )}
          <div className="flex items-center gap-2">
            {salvar || !escolherPasta ? (
              <input
                ref={nomeRef}
                data-seletor-nome
                value={nomeArquivo}
                onChange={(evento) => {
                  setNomeArquivo(evento.target.value)
                  setErroNome(null)
                }}
                onKeyDown={(evento) => {
                  if (evento.key === 'Enter') {
                    evento.preventDefault()
                    void confirmarEscolha()
                  }
                }}
                placeholder={t(
                  salvar ? 'filePicker.name' : 'filePicker.nameOrPath'
                )}
                aria-label={t(
                  salvar ? 'filePicker.name' : 'filePicker.nameOrPath'
                )}
                spellCheck={false}
                className="min-w-0 flex-1 rounded-md border border-borda bg-fundo px-2.5 py-1.5 font-mono text-[11px] text-texto outline-none focus:border-marca"
              />
            ) : (
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-suave">
                {`${t('filePicker.currentFolder')}: ${
                  entradaSelecionada?.tipo === 'pasta'
                    ? juntar(diretorio, entradaSelecionada.nome)
                    : diretorio
                }`}
              </span>
            )}
            <button
              type="button"
              data-seletor-cancelar
              onClick={() => aoResponder(null)}
              className="shrink-0 rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
            >
              {t('form.cancel')}
            </button>
            <button
              type="button"
              data-seletor-confirmar
              disabled={
                carregando ||
                (!salvar &&
                  !escolherPasta &&
                  entradaSelecionada?.tipo !== 'arquivo' &&
                  !nomeArquivo.trim())
              }
              onClick={() => void confirmarEscolha()}
              className="shrink-0 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition outline-none hover:opacity-90 focus-visible:ring-1 focus-visible:ring-marca disabled:opacity-40"
            >
              {rotuloBotao}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Seletor de arquivos próprio (tema do app), dirigido pelo processo
 * principal via `seletorArquivo:pedir`/`responder` — substitui o picker
 * nativo do SO nos fluxos de abrir/salvar um arquivo. Fila de um por vez.
 */
export default function ProvedorSeletorArquivo({
  children
}: {
  children: ReactNode
}): JSX.Element {
  const [atual, setAtual] = useState<PedidoSeletorArquivo | null>(null)
  const filaRef = useRef<PedidoSeletorArquivo[]>([])

  useEffect(() => {
    const aoDesmontar = window.ohMySql?.seletorArquivo?.aoPedir((pedido) => {
      filaRef.current.push(pedido)
      setAtual((corrente) => corrente ?? filaRef.current.shift() ?? null)
    })
    return () => aoDesmontar?.()
  }, [])

  const responder = useCallback((caminho: string | null): void => {
    setAtual((corrente) => {
      if (!corrente) return null
      void window.ohMySql.seletorArquivo.responder(corrente.id, caminho)
      return filaRef.current.shift() ?? null
    })
  }, [])

  return (
    <>
      {children}
      {atual && (
        <ConteudoSeletor
          key={atual.id}
          pedido={atual}
          aoResponder={responder}
        />
      )}
    </>
  )
}
