import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as EventoTeclado,
  type MouseEvent as EventoMouse,
  type ReactNode
} from 'react'
import {
  Braces,
  Bug,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  Database,
  Download,
  Eraser,
  Eye,
  FileCode,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCcw,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  X,
  Zap,
  Lock
} from 'lucide-react'
import type {
  ContagemTabela,
  DetalhesTabela,
  IndiceArvore,
  ObjetoBanco,
  TipoObjeto
} from '@shared/tipos'
import type { OpcoesDesignerTabela, RevisaoArvore } from '../tipos-ui'
import type { ChaveI18n } from '@shared/i18n'
import { schemaDoSistema, type AlvoExclusao } from '@shared/exclusao-arvore'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import MenuContexto, { type ItemMenu } from './MenuContexto'
import { Stethoscope } from 'lucide-react'

/** Intervalo mínimo entre leituras do event_scheduler ao voltar o foco. */
const INTERVALO_SCHEDULER_MS = 5000

interface Props {
  perfilId: string
  /** Cor de fundo da árvore desta conexão (estilo inline sobre o tema). */
  arvoreFundo?: string
  /** Cor do texto da árvore desta conexão (variante --texto escopada). */
  arvoreCor?: string
  bancos: string[]
  bancoSelecionado: string | null
  aoSelecionarBanco: (banco: string) => void
  aoAbrirTabela: (banco: string, tabela: string) => void
  aoAbrirDefinicao: (banco: string, objeto: ObjetoBanco) => void
  aoEditarObjeto: (banco: string, objeto: ObjetoBanco) => void
  aoDepurarObjeto: (banco: string, objeto: ObjetoBanco) => void
  aoRecarregarBancos: () => void
  /** Versão da recarga de metadados por conexão. */
  revisaoMetadados: Record<string, number>
  revisaoEventScheduler: Record<string, number>
  aoLimparEsquema: (perfilId: string) => void
  /** Debug ativo nesta conexão: o banco selecionado fica travado. */
  bloqueioBanco?: boolean
  /** Já existe uma sessão/window de debug; desabilita Trace routine. */
  debugAtivo?: boolean
  aoCriar: (banco: string, tipo: TipoObjeto, tabela?: string) => void
  aoNovaConsultaEm: (banco: string) => void
  aoDumpBanco: (banco: string) => void
  aoCopiarBanco: (banco: string) => void
  aoDiagnosticarBanco: (banco: string, tabela?: string) => void
  aoFlushServidor: (banco: string) => void
  /** Duplo clique num nó: copia o nome e insere no editor ativo. */
  aoInserirNoEditor?: (texto: string) => void
  aoCriarTabela: (banco: string) => void
  aoEditarTabela: (
    banco: string,
    tabela: string,
    opcoes?: OpcoesDesignerTabela
  ) => void
  /** Abre o diálogo destrutivo para excluir um nó da árvore. */
  aoSolicitarExclusao: (alvo: AlvoExclusao) => void
  /** Ctrl/Cmd + roda: +1 aumenta, -1 diminui a fonte da interface. */
  aoAjustarZoom: (delta: number) => void
  revisaoArvore: RevisaoArvore | null
}

interface Grupo {
  tipo: TipoObjeto
  chave: ChaveI18n
  icone: typeof Table2
}

const GRUPOS: Grupo[] = [
  { tipo: 'tabela', chave: 'tree.group.tables', icone: Table2 },
  { tipo: 'view', chave: 'tree.group.views', icone: Eye },
  { tipo: 'procedimento', chave: 'tree.group.procedures', icone: Braces },
  { tipo: 'funcao', chave: 'tree.group.functions', icone: Braces },
  { tipo: 'trigger', chave: 'tree.group.triggers', icone: Zap },
  { tipo: 'evento', chave: 'tree.group.events', icone: CalendarClock }
]

// Rótulos da seção "Create" do menu da árvore: o cabeçalho já diz o verbo e o
// item tem o ícone "+", então fica só o objeto (Table, View, Function…).
const CHAVE_CRIACAO: Record<TipoObjeto, ChaveI18n> = {
  tabela: 'ctx.newTable',
  view: 'ctx.newView',
  procedimento: 'ctx.newProcedure',
  funcao: 'ctx.newFunction',
  trigger: 'ctx.newTrigger',
  evento: 'ctx.newEvent'
}

type SecaoTabela = 'colunas' | 'indices' | 'triggers'

type DetalheSelecionado = {
  tipo: 'coluna' | 'indice' | 'trigger'
  banco: string
  tabela: string
  nome: string
}

interface SecaoArvoreProps {
  idArvore: string
  idPai: string
  titulo: string
  icone: typeof Columns3
  contagem: number
  aberta: boolean
  aoAlternar: () => void
  aoFocar?: () => void
  aoMenu?: (evento: EventoMouse) => void
  extra?: ReactNode
  children: ReactNode
}

function SecaoArvore({
  idArvore,
  idPai,
  titulo,
  icone: Icone,
  contagem,
  aberta,
  aoAlternar,
  aoFocar,
  aoMenu,
  extra,
  children
}: SecaoArvoreProps): JSX.Element {
  return (
    <div onContextMenu={aoMenu}>
      <div className="flex items-center gap-0.5">
        <button
          onClick={aoAlternar}
          onFocus={aoFocar}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left text-[9px] font-semibold uppercase tracking-wide text-suave/70 transition-colors hover:bg-painel2 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-marca/70"
          aria-expanded={aberta}
          data-arvore={idArvore}
          data-arvore-pai={idPai}
          data-arvore-expansivel="true"
          data-arvore-aberto={aberta ? 'true' : 'false'}
          data-arvore-toggle="true"
        >
          {aberta ? <ChevronDown size={9} /> : <ChevronRight size={9} />}
          <Icone size={10} />
          <span className="truncate">{titulo}</span>
          <span className="ml-auto text-suave/50">{contagem}</span>
        </button>
        {extra}
      </div>
      {aberta && <div data-arvore-conteudo="true">{children}</div>}
    </div>
  )
}

type Alvo =
  | { tipo: 'banco'; banco: string }
  | { tipo: 'grupo'; banco: string; grupo: TipoObjeto }
  | { tipo: 'triggerTabela'; banco: string; tabela: string }
  | { tipo: 'indice'; banco: string; tabela: string; indice: IndiceArvore }
  | { tipo: 'objeto'; banco: string; objeto: ObjetoBanco }

export default function ArvoreObjetos({
  perfilId,
  arvoreFundo,
  arvoreCor,
  bancos,
  bancoSelecionado,
  aoSelecionarBanco,
  aoAbrirTabela,
  aoAbrirDefinicao,
  aoEditarObjeto,
  aoDepurarObjeto,
  aoRecarregarBancos,
  revisaoMetadados,
  revisaoEventScheduler,
  aoLimparEsquema,
  bloqueioBanco,
  debugAtivo,
  aoCriar,
  aoNovaConsultaEm,
  aoDumpBanco,
  aoCopiarBanco,
  aoDiagnosticarBanco,
  aoFlushServidor,
  aoInserirNoEditor,
  aoCriarTabela,
  aoEditarTabela,
  aoSolicitarExclusao,
  aoAjustarZoom,
  revisaoArvore
}: Props): JSX.Element {
  const { t } = useI18n()

  useEffect(() => {
    const elemento = raizRef.current
    if (!elemento) return

    function aoRolar(evento: WheelEvent): void {
      if (!evento.ctrlKey && !evento.metaKey) return
      evento.preventDefault()
      aoAjustarZoom(evento.deltaY < 0 ? 1 : -1)
    }

    elemento.addEventListener('wheel', aoRolar, { passive: false })
    return () => elemento.removeEventListener('wheel', aoRolar)
  }, [aoAjustarZoom])

  const [bancosAbertos, setBancosAbertos] = useState<Set<string>>(new Set())
  const [gruposAbertos, setGruposAbertos] = useState<Set<string>>(new Set())
  const gruposAbertosRef = useRef(gruposAbertos)
  gruposAbertosRef.current = gruposAbertos
  const [objetos, setObjetos] = useState<Record<string, ObjetoBanco[]>>({})
  const objetosRef = useRef<Record<string, ObjetoBanco[]>>({})
  const [carregando, setCarregando] = useState<Set<string>>(new Set())
  const [carregandoComplementos, setCarregandoComplementos] = useState<Set<string>>(
    new Set()
  )
  const [carregandoContagens, setCarregandoContagens] = useState<Set<string>>(new Set())
  /** Tabelas com COUNT(*) exato em andamento (clique no contador estimado). */
  const [contandoExato, setContandoExato] = useState<Set<string>>(new Set())
  const [recarregandoMetadados, setRecarregandoMetadados] = useState(false)
  const [filtro, setFiltro] = useState('')
  const filtroRef = useRef<HTMLInputElement>(null)
  const raizRef = useRef<HTMLDivElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; alvo: Alvo } | null>(null)
  const [objetoSelecionado, setObjetoSelecionado] = useState<{
    banco: string
    tipo: TipoObjeto
    nome: string
  } | null>(null)
  const [grupoSelecionado, setGrupoSelecionado] = useState<{
    banco: string
    tipo: TipoObjeto
  } | null>(null)
  const [tabelasAbertas, setTabelasAbertas] = useState<Set<string>>(new Set())
  const [detalhes, setDetalhes] = useState<Record<string, DetalhesTabela>>({})
  const [carregandoDetalhes, setCarregandoDetalhes] = useState<Set<string>>(new Set())
  const [secoesAbertas, setSecoesAbertas] = useState<Set<string>>(new Set())
  const [detalheSelecionado, setDetalheSelecionado] = useState<DetalheSelecionado | null>(null)
  const [filtrosColunas, setFiltrosColunas] = useState<Record<string, string>>({})
  const [filtrosGrupos, setFiltrosGrupos] = useState<Record<string, string>>({})
  const [filtrosObjetosBanco, setFiltrosObjetosBanco] = useState<Record<string, string>>({})
  const [eventScheduler, setEventScheduler] = useState<string | null>(null)

  const carregarEventScheduler = useCallback(async (): Promise<void> => {
    try {
      const estado = await desembrulhar(
        window.ohMySql.schema.eventScheduler(perfilId)
      )
      setEventScheduler(estado)
    } catch {
      // O estado global é um complemento; a árvore continua funcionando.
      setEventScheduler(null)
    }
  }, [perfilId])

  const carregarComplementos = useCallback(
    async (banco: string, forcar = false): Promise<void> => {
      setCarregandoComplementos((atual) => new Set(atual).add(banco))

      try {
        const extras = await desembrulhar(
          window.ohMySql.schema.complementos(perfilId, banco, forcar)
        )

        const complementares = new Set<TipoObjeto>([
          'procedimento',
          'funcao',
          'trigger',
          'evento'
        ])
        const base = (objetosRef.current[banco] ?? []).filter(
          (objeto) => !complementares.has(objeto.tipo)
        )
        const proxima = [...base, ...extras].sort((a, b) =>
          a.nome.localeCompare(b.nome)
        )
        objetosRef.current = { ...objetosRef.current, [banco]: proxima }
        setObjetos(objetosRef.current)
      } catch {
        // Rotinas/triggers são complementares; a lista de tabelas já está visível.
      } finally {
        setCarregandoComplementos((atual) => {
          const proximo = new Set(atual)
          proximo.delete(banco)
          return proximo
        })
      }
    },
    [perfilId]
  )

  const carregarContagens = useCallback(
    async (banco: string, forcar = false): Promise<void> => {
      setCarregandoContagens((atual) => new Set(atual).add(banco))

      try {
        const contagens = await desembrulhar(
          window.ohMySql.schema.contagens(perfilId, banco, forcar)
        )

        const lista = objetosRef.current[banco]
        if (lista) {
          objetosRef.current = {
            ...objetosRef.current,
            [banco]: lista.map((objeto) => {
              // Tolerante ao formato antigo (número puro, estimativa) caso o
              // processo principal esteja atrás do renderer numa sessão dev.
              const bruta = contagens[objeto.nome] as unknown as
                | number
                | ContagemTabela
                | undefined
              const contagem =
                objeto.tipo !== 'tabela' || bruta === undefined
                  ? undefined
                  : typeof bruta === 'number'
                    ? { linhas: bruta, exata: false }
                    : bruta
              return contagem
                ? {
                    ...objeto,
                    linhasAproximadas: contagem.linhas,
                    linhasExatas: contagem.exata
                  }
                : objeto
            })
          }
          setObjetos(objetosRef.current)
        }
      } catch {
        // Contadores são opcionais; a lista de objetos já está visível.
      } finally {
        setCarregandoContagens((atual) => {
          const proximo = new Set(atual)
          proximo.delete(banco)
          return proximo
        })
      }
    },
    [perfilId]
  )

  /** COUNT(*) exato sob demanda, ao clicar no contador estimado (InnoDB). */
  const contarLinhasExatas = useCallback(
    async (banco: string, objeto: ObjetoBanco): Promise<void> => {
      const chave = `${banco}:${objeto.nome}`
      if (contandoExato.has(chave)) return
      setContandoExato((atual) => new Set(atual).add(chave))

      try {
        const alvo = `\`${banco.replace(/`/g, '``')}\`.\`${objeto.nome.replace(/`/g, '``')}\``
        const resultado = await desembrulhar(
          window.ohMySql.consulta.executar({
            perfilId,
            sql: `SELECT COUNT(*) AS total FROM ${alvo}`,
            banco
          })
        )
        const total = Number(resultado.linhas[0]?.[0] ?? NaN)
        if (!Number.isFinite(total)) return

        const lista = objetosRef.current[banco]
        if (lista) {
          objetosRef.current = {
            ...objetosRef.current,
            [banco]: lista.map((item) =>
              item.nome === objeto.nome && item.tipo === 'tabela'
                ? { ...item, linhasAproximadas: total, linhasExatas: true }
                : item
            )
          }
          setObjetos(objetosRef.current)
        }
      } catch (falha) {
        setErro(mensagemDe(falha))
      } finally {
        setContandoExato((atual) => {
          const proximo = new Set(atual)
          proximo.delete(chave)
          return proximo
        })
      }
    },
    [contandoExato, perfilId]
  )

  const carregar = useCallback(
    async (banco: string, forcar = false): Promise<ObjetoBanco[]> => {
      setCarregando((atual) => new Set(atual).add(banco))
      setErro(null)

      try {
        const lista = await desembrulhar(
          window.ohMySql.schema.objetos(perfilId, banco, forcar)
        )
        objetosRef.current = { ...objetosRef.current, [banco]: lista }
        setObjetos(objetosRef.current)
        // Rotinas/triggers em segundo plano. Os contadores de linhas só são
        // consultados quando a seção Tables está aberta: antes disso ninguém
        // vê o número e a consulta pode ser pesada em servidores grandes.
        void carregarComplementos(banco, forcar)
        if (gruposAbertosRef.current.has(`${banco}:tabela`)) {
          void carregarContagens(banco, forcar)
        }
        return lista
      } catch (falha) {
        const mensagem = mensagemDe(falha)
        if (/Unknown database/i.test(mensagem)) {
          // Banco sumiu por baixo (DROP DATABASE sem a lista atualizar a
          // tempo): poda o estado dele em silêncio — erro aqui virava
          // banner permanente a cada recarregar.
          delete objetosRef.current[banco]
          setObjetos({ ...objetosRef.current })
          setBancosAbertos((atual) => {
            if (!atual.has(banco)) return atual
            const proximo = new Set(atual)
            proximo.delete(banco)
            return proximo
          })
          return []
        }
        setErro(mensagem)
        return []
      } finally {
        setCarregando((atual) => {
          const proximo = new Set(atual)
          proximo.delete(banco)
          return proximo
        })
      }
    },
    [carregarComplementos, carregarContagens, perfilId]
  )

  const carregarDetalhes = useCallback(
    async (banco: string, tabela: string): Promise<void> => {
      const chave = `${banco}:${tabela}`
      setCarregandoDetalhes((atual) => new Set(atual).add(chave))

      try {
        const dados = await desembrulhar(
          window.ohMySql.schema.detalhes(perfilId, banco, tabela)
        )
        setDetalhes((atual) => ({ ...atual, [chave]: dados }))
      } catch (falha) {
        setErro(mensagemDe(falha))
      } finally {
        setCarregandoDetalhes((atual) => {
          const proximo = new Set(atual)
          proximo.delete(chave)
          return proximo
        })
      }
    },
    [perfilId]
  )

  useEffect(() => {
    if (!revisaoArvore || revisaoArvore.perfilId !== perfilId) return

    const { banco, tipo } = revisaoArvore

    setTabelasAbertas(new Set())
    setDetalheSelecionado(null)
    setSecoesAbertas(
      (atual) => new Set([...atual].filter((chave) => !chave.startsWith(`${banco}:`)))
    )
    setDetalhes((atual) =>
      Object.fromEntries(
        Object.entries(atual).filter(([chave]) => !chave.startsWith(`${banco}:`))
      )
    )

    setBancosAbertos((atual) => {
      if (atual.has(banco)) return atual
      const proximo = new Set(atual)
      proximo.add(banco)
      return proximo
    })

    if (tipo) {
      setGruposAbertos((atual) => {
        const chave = `${banco}:${tipo}`
        if (atual.has(chave)) return atual
        const proximo = new Set(atual)
        proximo.add(chave)
        return proximo
      })
    }

    void carregar(banco, true).then(() => {
      if (tipo === 'tabela') void carregarContagens(banco, true)
    })
  }, [revisaoArvore, perfilId, carregar, carregarContagens])

  // Com um filtro de objetos ativo no banco, abre automaticamente os grupos
  // que têm correspondências (inclusive quando os complementos chegam depois).
  useEffect(() => {
    const abrir: string[] = []
    for (const [banco, filtro] of Object.entries(filtrosObjetosBanco)) {
      const termo = filtro.trim().toLowerCase()
      if (!termo) continue
      const lista = objetos[banco] ?? []
      for (const { tipo } of GRUPOS) {
        if (
          lista.some(
            (objeto) =>
              objeto.tipo === tipo &&
              objeto.nome.toLowerCase().includes(termo)
          )
        ) {
          abrir.push(`${banco}:${tipo}`)
        }
      }
    }
    if (abrir.length === 0) return
    setGruposAbertos((atual) => {
      if (abrir.every((chave) => atual.has(chave))) return atual
      return new Set([...atual, ...abrir])
    })
  }, [filtrosObjetosBanco, objetos])

  /**
   * Descarta o cache de metadados da conexão e recarrega as bases já abertas.
   * Usado no botão manual e ao reconectar (outro usuário pode enxergar mais
   * objetos, como rotinas e triggers).
   */
  const recarregarMetadados = useCallback(async (): Promise<void> => {
    setRecarregandoMetadados(true)
    setErro(null)

    try {
      await desembrulhar(window.ohMySql.schema.invalidar(perfilId))
    } catch (falha) {
      setErro(mensagemDe(falha))
    }

    // Só relê bancos que ainda estão na lista da conexão: um DROP por fora
    // (outro cliente/editor) não pode virar erro permanente a cada reload.
    const bases = new Set(
      [
        ...Object.keys(objetos),
        ...bancosAbertos,
        ...(bancoSelecionado ? [bancoSelecionado] : [])
      ].filter((nomeBanco) => bancos.includes(nomeBanco))
    )

    setTabelasAbertas(new Set())
    setDetalhes({})
    setCarregandoDetalhes(new Set())
    setSecoesAbertas(new Set())
    setDetalheSelecionado(null)
    objetosRef.current = {}
    setObjetos({})
    aoLimparEsquema(perfilId)
    aoRecarregarBancos()

    try {
      await Promise.all([...bases].map((banco) => carregar(banco, true)))
    } finally {
      setRecarregandoMetadados(false)
    }
  }, [
    aoLimparEsquema,
    aoRecarregarBancos,
    bancoSelecionado,
    bancos,
    bancosAbertos,
    carregar,
    objetos,
    perfilId
  ])

  // Nasce com a revisão vigente no mount: remontar ao voltar para a conexão
  // não pode parecer uma revisão nova — senão cada retorno de aba disparava
  // recarregarMetadados (invalidar + reler bancos) à toa.
  const ultimaRevisaoMetadados = useRef(revisaoMetadados[perfilId] ?? 0)
  const recarregarMetadadosRef = useRef(recarregarMetadados)
  recarregarMetadadosRef.current = recarregarMetadados

  useEffect(() => {
    const versao = revisaoMetadados[perfilId] ?? 0
    if (versao <= ultimaRevisaoMetadados.current) return

    ultimaRevisaoMetadados.current = versao
    void recarregarMetadadosRef.current()
  }, [revisaoMetadados, perfilId])

  // A lista de bancos da conexão mudou (CREATE/DROP DATABASE): poda o
  // estado local do que sumiu, senão o nó fantasma continua pedindo
  // leitura e o erro não sai da tela.
  useEffect(() => {
    if (bancos.length === 0) return
    const validos = new Set(bancos)
    let podou = false

    const podarConjunto = (atual: Set<string>): Set<string> => {
      const proximo = new Set(
        [...atual].filter((chave) => validos.has(chave.split(':')[0]))
      )
      if (proximo.size !== atual.size) podou = true
      return proximo.size === atual.size ? atual : proximo
    }
    setBancosAbertos(podarConjunto)
    setSecoesAbertas(podarConjunto)
    setTabelasAbertas(podarConjunto)

    const podarMapa = <T,>(atual: Record<string, T>): Record<string, T> => {
      const entradas = Object.entries(atual).filter(([chave]) =>
        validos.has(chave.split(':')[0])
      )
      if (entradas.length !== Object.keys(atual).length) podou = true
      return entradas.length === Object.keys(atual).length
        ? atual
        : Object.fromEntries(entradas)
    }
    objetosRef.current = podarMapa(objetosRef.current)
    setObjetos((atual) => podarMapa(atual))
    setDetalhes(podarMapa)

    setObjetoSelecionado((atual) => {
      if (atual && !validos.has(atual.banco)) {
        podou = true
        return null
      }
      return atual
    })
    setDetalheSelecionado((atual) => {
      if (atual && !validos.has(atual.banco)) {
        podou = true
        return null
      }
      return atual
    })

    if (podou) setErro(null)
  }, [bancos])

  const revisaoDoScheduler = `${revisaoMetadados[perfilId] ?? 0}:${
    revisaoEventScheduler[perfilId] ?? 0
  }`

  useEffect(() => {
    void carregarEventScheduler()
  }, [carregarEventScheduler, revisaoDoScheduler])

  // Mudanças feitas por outro cliente não passam pelo App. Ao voltar o foco,
  // relê a variável global (uma linha, sem varrer tabelas) com um intervalo
  // mínimo para não repetir a consulta a cada alternância de janela.
  useEffect(() => {
    let ultimaLeitura = 0

    const atualizar = (): void => {
      if (document.visibilityState === 'hidden') return

      const agora = Date.now()
      if (agora - ultimaLeitura < INTERVALO_SCHEDULER_MS) return

      ultimaLeitura = agora
      void carregarEventScheduler()
    }

    window.addEventListener('focus', atualizar)
    document.addEventListener('visibilitychange', atualizar)

    return () => {
      window.removeEventListener('focus', atualizar)
      document.removeEventListener('visibilitychange', atualizar)
    }
  }, [carregarEventScheduler])

  async function alternarBanco(banco: string): Promise<void> {
    const proximo = new Set(bancosAbertos)

    if (proximo.has(banco)) {
      proximo.delete(banco)
      setBancosAbertos(proximo)
      return
    }

    proximo.add(banco)
    setBancosAbertos(proximo)

    if (!objetos[banco]) {
      await carregar(banco)
    }
  }

  function focarBanco(banco: string): void {
    setObjetoSelecionado(null)
    setGrupoSelecionado(null)
    setDetalheSelecionado(null)
    setFiltro('')
    aoSelecionarBanco(banco)
  }

  function selecionarBanco(banco: string): void {
    focarBanco(banco)

    // Selecionar também abre a base, se estiver recolhida.
    if (!bancosAbertos.has(banco)) void alternarBanco(banco)
  }

  function selecionarGrupo(banco: string, tipo: TipoObjeto): void {
    setObjetoSelecionado(null)
    setDetalheSelecionado(null)
    setGrupoSelecionado({ banco, tipo })
    aoSelecionarBanco(banco)
  }

  /** Duplo clique: copia o nome (clipboard do processo principal) e insere no editor. */
  function copiarEInserirNome(nome: string): void {
    void window.ohMySql.areaTransferencia
      .escreverTexto(nome)
      .catch(() => navigator.clipboard.writeText(nome).catch(() => undefined))
    aoInserirNoEditor?.(nome)
  }

  function selecionarObjeto(banco: string, objeto: ObjetoBanco): void {
    setGrupoSelecionado(null)
    setDetalheSelecionado(null)
    setObjetoSelecionado({ banco, tipo: objeto.tipo, nome: objeto.nome })
    aoSelecionarBanco(banco)
  }

  function selecionarDetalhe(
    tipo: DetalheSelecionado['tipo'],
    banco: string,
    tabela: string,
    nome: string
  ): void {
    setDetalheSelecionado({ tipo, banco, tabela, nome })
  }

  function detalheAtivo(
    tipo: DetalheSelecionado['tipo'],
    banco: string,
    tabela: string,
    nome: string
  ): boolean {
    return (
      detalheSelecionado?.tipo === tipo &&
      detalheSelecionado.banco === banco &&
      detalheSelecionado.tabela === tabela &&
      detalheSelecionado.nome === nome
    )
  }

  function alternarTabela(banco: string, tabela: string): void {
    const chave = `${banco}:${tabela}`
    const aberta = tabelasAbertas.has(chave)

    setTabelasAbertas((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(chave)) proximo.delete(chave)
      else proximo.add(chave)
      return proximo
    })

    if (aberta) {
      setSecoesAbertas(
        (atual) => new Set([...atual].filter((item) => !item.startsWith(`${chave}:`)))
      )
      setDetalheSelecionado((atual) =>
        atual?.banco === banco && atual.tabela === tabela ? null : atual
      )
    } else if (!detalhes[chave]) {
      void carregarDetalhes(banco, tabela)
    }
  }

  function chaveSecao(
    banco: string,
    tabela: string,
    secao: SecaoTabela
  ): string {
    return `${banco}:${tabela}:${secao}`
  }

  function alternarSecao(
    banco: string,
    tabela: string,
    secao: SecaoTabela
  ): void {
    const chave = chaveSecao(banco, tabela, secao)
    setSecoesAbertas((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(chave)) proximo.delete(chave)
      else proximo.add(chave)
      return proximo
    })
  }

  function secaoAberta(
    banco: string,
    tabela: string,
    secao: SecaoTabela
  ): boolean {
    return secoesAbertas.has(chaveSecao(banco, tabela, secao))
  }

  function alternarGrupo(banco: string, tipo: TipoObjeto): void {
    // O clique também seleciona o grupo (o foco sozinho não cobre clique
    // programático nem todos os navegadores).
    selecionarGrupo(banco, tipo)

    // A variável global pode ter mudado desde a abertura da conexão.
    if (tipo === 'evento') void carregarEventScheduler()

    const chave = `${banco}:${tipo}`
    const estavaAberto = gruposAbertos.has(chave)
    setGruposAbertos((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(chave)) proximo.delete(chave)
      else proximo.add(chave)
      return proximo
    })

    // Carrega os contadores na primeira vez que Tables é aberto; o cache
    // responde nas próximas aberturas.
    if (!estavaAberto && tipo === 'tabela') void carregarContagens(banco)
  }

  function mudarFiltroGrupo(chave: string, valor: string): void {
    setFiltrosGrupos((atual) => ({ ...atual, [chave]: valor }))
  }

  function mudarFiltroObjetosBanco(banco: string, valor: string): void {
    setFiltrosObjetosBanco((atual) => ({ ...atual, [banco]: valor }))
  }

  function focarFiltroPrincipal(): void {
    filtroRef.current?.focus()
    filtroRef.current?.select()
  }

  function selecionarCampoBusca(campo: HTMLInputElement): void {
    campo.focus()
    campo.select()
  }

  /** Abre o grupo (se preciso) e foca o filtro por nome daquele grupo. */
  function focarFiltroGrupo(banco: string, tipo: TipoObjeto): void {
    const chave = `${banco}:${tipo}`

    const tentar = (): boolean => {
      const input = raizRef.current?.querySelector<HTMLInputElement>(
        `[data-filtro-grupo="${chave}"]`
      )
      if (!input) return false

      selecionarCampoBusca(input)
      return true
    }

    if (tentar()) return

    if (!gruposAbertos.has(chave)) {
      setGruposAbertos((atual) => {
        if (atual.has(chave)) return atual
        const proximo = new Set(atual)
        proximo.add(chave)
        return proximo
      })
      window.setTimeout(tentar, 30)
      return
    }

    // Grupo aberto mas sem objetos (não tem input): usa o filtro principal.
    focarFiltroPrincipal()
  }

  /** Foca a busca de Columns da tabela/view, abrindo a seção se necessário. */
  function focarFiltroColunasDe(banco: string, tabela: string): void {
    const tentar = (): boolean => {
      const input = raizRef.current?.querySelector<HTMLInputElement>(
        `[data-filtro-colunas="${banco}:${tabela}"]`
      )
      if (!input) return false

      selecionarCampoBusca(input)
      return true
    }

    if (tentar()) return

    if (!secaoAberta(banco, tabela, 'colunas')) {
      alternarSecao(banco, tabela, 'colunas')
      window.setTimeout(tentar, 30)
      return
    }

    // Detalhes ainda não chegaram; fica no filtro do grupo do objeto.
    const tipo = objetos[banco]?.find((objeto) => objeto.nome === tabela)?.tipo
    if (tipo) focarFiltroGrupo(banco, tipo)
    else focarFiltroPrincipal()
  }

  /**
   * Ctrl+F: foca a busca mais específica do nó focado — Columns para
   * tabela/view aberta (ou uma coluna), o filtro do grupo para os demais
   * objetos e o filtro de bancos no nó do banco/fora da árvore.
   */
  function focarBuscaDoNo(alvo: HTMLElement): void {
    const no = alvo.closest<HTMLElement>('[data-arvore]')
    const id = no?.dataset.arvore
    if (!id) {
      focarFiltroPrincipal()
      return
    }

    const partes = id.split(':')
    const tipo = partes[0]
    const banco = partes[1]

    if (!banco || tipo === 'banco') {
      focarFiltroPrincipal()
      return
    }

    if (tipo === 'grupo' && partes[2]) {
      focarFiltroGrupo(banco, partes[2] as TipoObjeto)
      return
    }

    if (tipo === 'coluna' && partes[2]) {
      focarFiltroColunasDe(banco, partes[2])
      return
    }

    // Índices e triggers de tabela não têm busca própria; usa a do grupo.
    if ((tipo === 'indice' || tipo === 'trigger') && partes[2]) {
      focarFiltroGrupo(banco, 'tabela')
      return
    }

    if (tipo === 'objeto' && partes[2]) {
      const tipoObjeto = partes[2] as TipoObjeto
      const nome = partes.slice(3).join(':')

      if (tipoObjeto === 'tabela' || tipoObjeto === 'view') {
        if (tabelasAbertas.has(`${banco}:${nome}`)) {
          focarFiltroColunasDe(banco, nome)
          return
        }
        focarFiltroGrupo(banco, tipoObjeto)
        return
      }

      focarFiltroGrupo(banco, tipoObjeto)
      return
    }

    focarFiltroPrincipal()
  }

  function abrirDesignerIndice(banco: string, tabela: string, nome: string): void {
    const lista = detalhes[`${banco}:${tabela}`]?.indices ?? []
    const primario =
      lista.find((indice) => indice.nome === nome)?.primario ??
      nome.toUpperCase() === 'PRIMARY'

    aoEditarTabela(banco, tabela, {
      aba: primario ? 'colunas' : 'indices',
      indiceFoco: primario ? undefined : nome
    })
  }

  /** F6: edita o objeto/índice/trigger sob o foco da árvore. */
  function editarSelecionado(alvo?: HTMLElement | null): void {
    // O nó focado é a fonte mais confiável (não depende do estado do React já
    // ter sido atualizado pelo onFocus).
    const no = alvo?.closest<HTMLElement>('[data-arvore]')
    const id = no?.dataset.arvore

    if (id) {
      const partes = id.split(':')
      const banco = partes[1]
      const nome = partes.slice(3).join(':')

      if (partes[0] === 'objeto' && partes.length >= 4 && banco) {
        const tipo = partes[2] as TipoObjeto
        if (tipo === 'tabela') aoEditarTabela(banco, nome)
        else aoEditarObjeto(banco, { nome, tipo })
        return
      }

      if (partes[0] === 'indice' && partes.length >= 4 && banco && partes[2]) {
        abrirDesignerIndice(banco, partes[2], nome)
        return
      }

      if (partes[0] === 'trigger' && partes.length >= 4 && banco) {
        aoEditarObjeto(banco, { nome, tipo: 'trigger' })
        return
      }
    }

    if (!objetoSelecionado) return
    const { banco, tipo, nome } = objetoSelecionado

    if (tipo === 'tabela') {
      aoEditarTabela(banco, nome)
      return
    }

    aoEditarObjeto(banco, { nome, tipo })
  }

  /** Nome exibido pelo nó, para o Ctrl+C copiar o identificador. */
  function nomeDoNo(id: string): string | null {
    const partes = id.split(':')
    const prefixo = partes[0]
    if (prefixo === 'banco') return partes[1] || null
    if (
      prefixo === 'objeto' ||
      prefixo === 'indice' ||
      prefixo === 'coluna' ||
      prefixo === 'trigger'
    ) {
      return partes.slice(3).join(':') || null
    }
    return null
  }

  function aoTeclarArvore(evento: EventoTeclado<HTMLDivElement>): void {
    // Com qualquer modal aberto, o foco pode continuar na árvore; não deixa
    // teclas (Esc, filtro, setas) vazarem para trás do diálogo.
    if (document.querySelector('.fixed.inset-0')) return

    if (evento.key === 'F6') {
      evento.preventDefault()
      evento.stopPropagation()
      editarSelecionado(evento.target as HTMLElement)
      return
    }

    if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'f') {
      evento.preventDefault()
      evento.stopPropagation()

      const alvo = evento.target as HTMLElement
      const campo =
        alvo instanceof HTMLInputElement &&
        (alvo.dataset.filtroGrupo !== undefined ||
          alvo.dataset.filtroColunas !== undefined)
          ? alvo
          : alvo === filtroRef.current
            ? filtroRef.current
            : null

      // Já está num campo de busca: só seleciona o texto.
      if (campo) {
        campo.select()
        return
      }

      focarBuscaDoNo(alvo)
      return
    }

    if (evento.key === 'Escape' && filtro) {
      evento.preventDefault()
      evento.stopPropagation()
      setFiltro('')
      return
    }

    const alvoOriginal = evento.target as HTMLElement
    const editavel =
      alvoOriginal instanceof HTMLInputElement ||
      alvoOriginal instanceof HTMLTextAreaElement ||
      alvoOriginal instanceof HTMLSelectElement ||
      alvoOriginal.isContentEditable

    const noFocado = alvoOriginal.closest<HTMLElement>('[data-arvore]')
    const idFocado = noFocado?.dataset.arvore

    // Ctrl/Cmd+C sobre o nó copia o nome do objeto, como no menu.
    if (
      !editavel &&
      idFocado &&
      (evento.ctrlKey || evento.metaKey) &&
      evento.key.toLowerCase() === 'c'
    ) {
      const nome = nomeDoNo(idFocado)
      if (nome) {
        evento.preventDefault()
        evento.stopPropagation()
        void navigator.clipboard.writeText(nome)
        return
      }
    }

    const alvo = evento.target as HTMLElement
    const atual = alvo.closest<HTMLElement>('[data-arvore]')
    if (!atual) return

    const id = atual.dataset.arvore
    if (!id) return

    const elemento = atual

    if (
      (evento.key === 'Delete' || evento.key === 'Backspace') &&
      !editavel &&
      !bloqueioBanco
    ) {
      const partes = id.split(':')
      const prefixo = partes[0]
      const banco = partes[1]

      if (banco && schemaDoSistema(banco)) {
        evento.preventDefault()
        return
      }

      if (prefixo === 'banco' && banco) {
        evento.preventDefault()
        evento.stopPropagation()
        const nomeBanco = partes.slice(1).join(':')
        aoSolicitarExclusao({ tipo: 'banco', banco: nomeBanco, nome: nomeBanco })
        return
      }

      if (prefixo === 'objeto' && banco) {
        evento.preventDefault()
        evento.stopPropagation()
        const tipo = partes[2] as TipoObjeto
        const nome = partes.slice(3).join(':')
        if (tipo && nome) aoSolicitarExclusao({ tipo, banco, nome })
        return
      }

      if (prefixo === 'indice' && banco) {
        evento.preventDefault()
        evento.stopPropagation()
        const tabela = partes[2]
        const nome = partes.slice(3).join(':')
        if (tabela && nome) {
          aoSolicitarExclusao({
            tipo: 'indice',
            banco,
            tabela,
            nome,
            primario: elemento.dataset.arvorePrimario === 'true'
          })
        }
        return
      }

      if (prefixo === 'trigger' && banco) {
        evento.preventDefault()
        evento.stopPropagation()
        const nome = partes.slice(3).join(':')
        if (nome) aoSolicitarExclusao({ tipo: 'trigger', banco, nome })
        return
      }
    }

    if (evento.key === 'Enter' && id.startsWith('objeto:')) {
      const partes = id.split(':')
      const banco = partes[1]
      const tipo = partes[2] as TipoObjeto
      const nome = partes.slice(3).join(':')
      if (!banco || !tipo || !nome) return

      evento.preventDefault()
      evento.stopPropagation()

      if (tipo === 'tabela' || tipo === 'view') {
        aoAbrirTabela(banco, nome)
      } else {
        aoAbrirDefinicao(banco, { nome, tipo })
      }
      return
    }

    const nos = Array.from(
      evento.currentTarget.querySelectorAll<HTMLElement>('[data-arvore]')
    )
    const posicao = nos.indexOf(atual)

    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      const proximo = nos[posicao + (evento.key === 'ArrowDown' ? 1 : -1)]
      if (!proximo) return
      evento.preventDefault()
      proximo.focus()
      return
    }

    const expansivel = elemento.dataset.arvoreExpansivel === 'true'
    const aberto = elemento.dataset.arvoreAberto === 'true'

    function alternar(): void {
      const toggle =
        elemento.dataset.arvoreToggle === 'true'
          ? elemento
          : elemento
              .closest<HTMLElement>('[data-arvore-linha]')
              ?.querySelector<HTMLElement>('[data-arvore-toggle]')
      toggle?.click()
    }

    if (evento.key === 'ArrowRight') {
      evento.preventDefault()
      if (expansivel && !aberto) {
        alternar()
        return
      }
      if (expansivel && aberto) {
        nos.find((no) => no.dataset.arvorePai === id)?.focus()
      }
      return
    }

    if (evento.key === 'ArrowLeft') {
      evento.preventDefault()
      if (expansivel && aberto) {
        alternar()
        return
      }

      const pai = elemento.dataset.arvorePai
      if (pai) {
        nos.find((no) => no.dataset.arvore === pai)?.focus()
      }
    }
  }

  function abrirMenu(evento: EventoMouse, alvo: Alvo): void {
    evento.preventDefault()
    evento.stopPropagation()
    setMenu({ x: evento.clientX, y: evento.clientY, alvo })
  }

  function itensDoMenu(alvo: Alvo): ItemMenu[] {
    if (alvo.tipo === 'indice') {
      return [
        {
          rotulo: t('ctx.createIndex'),
          icone: Plus,
          aoClicar: () =>
            aoEditarTabela(alvo.banco, alvo.tabela, {
              aba: 'indices',
              novoIndice: true
            })
        },
        {
          rotulo: t('ctx.editIndex'),
          icone: Pencil,
          atalho: 'F6',
          aoClicar: () =>
            aoEditarTabela(alvo.banco, alvo.tabela, {
              aba: alvo.indice.primario ? 'colunas' : 'indices',
              indiceFoco: alvo.indice.primario ? undefined : alvo.indice.nome
            })
        },
        {
          rotulo: t('ctx.manageIndexes'),
          icone: KeyRound,
          aoClicar: () =>
            aoEditarTabela(alvo.banco, alvo.tabela, { aba: 'indices' })
        },
        {
          rotulo: t('ctx.copyName'),
          icone: Copy,
          separadorAntes: true,
          atalho: 'Ctrl+C',
          aoClicar: () => void navigator.clipboard.writeText(alvo.indice.nome)
        },
        {
          rotulo: t('ctx.dropIndex'),
          icone: Trash2,
          separadorAntes: true,
          destrutivo: true,
          atalho: 'Del',
          desabilitado: bloqueioBanco || schemaDoSistema(alvo.banco),
          dica: schemaDoSistema(alvo.banco)
            ? t('ctx.systemProtected')
            : undefined,
          aoClicar: () =>
            aoSolicitarExclusao({
              tipo: 'indice',
              banco: alvo.banco,
              tabela: alvo.tabela,
              nome: alvo.indice.nome,
              primario: alvo.indice.primario
            })
        }
      ]
    }

    if (alvo.tipo === 'triggerTabela') {
      return [
        {
          rotulo: t('ctx.createTrigger'),
          icone: Plus,
          aoClicar: () => aoCriar(alvo.banco, 'trigger', alvo.tabela)
        }
      ]
    }

    if (alvo.tipo === 'banco') {
      return [
        {
          rotulo: t('ctx.selectDatabase'),
          icone: Check,
          desabilitado: bancoSelecionado === alvo.banco,
          aoClicar: () => selecionarBanco(alvo.banco)
        },
        {
          rotulo: t('ctx.newQuery'),
          icone: Plus,
          aoClicar: () => aoNovaConsultaEm(alvo.banco)
        },
        {
          rotulo: t('ctx.refresh'),
          icone: RefreshCw,
          aoClicar: () => void carregar(alvo.banco, true)
        },
        {
          rotulo: t('ctx.diagnoseDatabase'),
          icone: Stethoscope,
          separadorAntes: true,
          desabilitado: bloqueioBanco,
          dica: bloqueioBanco ? t('debug.lockDatabase') : undefined,
          aoClicar: () => aoDiagnosticarBanco(alvo.banco)
        },
        {
          rotulo: t('ctx.flushServer'),
          icone: Eraser,
          aoClicar: () => aoFlushServidor(alvo.banco)
        },
        { rotulo: t('ctx.backupExport'), cabecalho: true, separadorAntes: true },
        {
          rotulo: t('ctx.dumpBanco'),
          icone: Download,
          aoClicar: () => aoDumpBanco(alvo.banco)
        },
        {
          rotulo: t('ctx.copyDatabase'),
          icone: Copy,
          aoClicar: () => aoCopiarBanco(alvo.banco)
        },
        { rotulo: t('ctx.create'), cabecalho: true, separadorAntes: true },
        ...GRUPOS.map(({ tipo }) => ({
          rotulo: t(CHAVE_CRIACAO[tipo]),
          icone: Plus,
          aoClicar: () => aoCriar(alvo.banco, tipo)
        })),
        {
          rotulo: t('ctx.createTableDesigner'),
          icone: Table2,
          separadorAntes: true,
          aoClicar: () => aoCriarTabela(alvo.banco)
        },
        {
          rotulo: t('ctx.dropDatabase'),
          icone: Trash2,
          separadorAntes: true,
          destrutivo: true,
          atalho: 'Del',
          desabilitado: bloqueioBanco || schemaDoSistema(alvo.banco),
          dica: schemaDoSistema(alvo.banco)
            ? t('ctx.systemProtected')
            : bloqueioBanco
              ? t('debug.lockDatabase')
              : undefined,
          aoClicar: () =>
            aoSolicitarExclusao({
              tipo: 'banco',
              banco: alvo.banco,
              nome: alvo.banco
            })
        }
      ]
    }

    if (alvo.tipo === 'grupo') {
      return [
        {
          rotulo: t(CHAVE_CRIACAO[alvo.grupo]),
          icone: Plus,
          aoClicar: () => aoCriar(alvo.banco, alvo.grupo)
        },
        {
          rotulo: t('ctx.refresh'),
          icone: RefreshCw,
          separadorAntes: true,
          aoClicar: () => void carregar(alvo.banco, true)
        }
      ]
    }

    const abreDados = alvo.objeto.tipo === 'tabela' || alvo.objeto.tipo === 'view'
    const editavel = alvo.objeto.tipo !== 'tabela'

    return [
      ...(abreDados
        ? [
            {
              rotulo: t('ctx.viewData'),
              icone: Eye,
              atalho: 'Enter',
              aoClicar: () => aoAbrirTabela(alvo.banco, alvo.objeto.nome)
            }
          ]
        : []),
      ...(alvo.objeto.tipo === 'tabela'
        ? [
            {
              rotulo: t('ctx.designTable'),
              icone: Table2,
              atalho: 'F6',
              aoClicar: () => aoEditarTabela(alvo.banco, alvo.objeto.nome)
            },
            {
              rotulo: t('ctx.diagnoseTable'),
              icone: Stethoscope,
              desabilitado: bloqueioBanco,
              dica: bloqueioBanco ? t('debug.lockDatabase') : undefined,
              aoClicar: () => aoDiagnosticarBanco(alvo.banco, alvo.objeto.nome)
            }
          ]
        : []),
      {
        rotulo: t('ctx.viewDefinition'),
        icone: FileCode,
        atalho: abreDados ? undefined : 'Enter',
        aoClicar: () => aoAbrirDefinicao(alvo.banco, alvo.objeto)
      },
      ...(editavel
        ? [
            {
              rotulo: t('ctx.edit'),
              icone: Pencil,
              atalho: 'F6',
              aoClicar: () => aoEditarObjeto(alvo.banco, alvo.objeto)
            }
          ]
        : []),
      ...(['procedimento', 'funcao', 'trigger', 'evento'].includes(alvo.objeto.tipo)
        ? [
            {
              rotulo: t('ctx.traceRoutine'),
              icone: Bug,
              separadorAntes: true,
              desabilitado: debugAtivo,
              aoClicar: () => aoDepurarObjeto(alvo.banco, alvo.objeto)
            }
          ]
        : []),
      {
        rotulo: t('ctx.copyName'),
        icone: Copy,
        separadorAntes: true,
        atalho: 'Ctrl+C',
        aoClicar: () => void navigator.clipboard.writeText(alvo.objeto.nome)
      },
      {
        rotulo: t('ctx.deleteObject'),
        icone: Trash2,
        separadorAntes: true,
        destrutivo: true,
        atalho: 'Del',
        desabilitado: bloqueioBanco || schemaDoSistema(alvo.banco),
        dica: schemaDoSistema(alvo.banco)
          ? t('ctx.systemProtected')
          : undefined,
        aoClicar: () =>
          aoSolicitarExclusao({
            tipo: alvo.objeto.tipo,
            banco: alvo.banco,
            nome: alvo.objeto.nome
          })
      }
    ]
  }

  const termo = filtro.trim().toLowerCase()

  // O filtro do topo é só de bancos; cada grupo tem o seu próprio filtro.
  const bancosVisiveis = useMemo(
    () => (termo ? bancos.filter((banco) => banco.toLowerCase().includes(termo)) : bancos),
    [bancos, termo]
  )

  // Listas por grupo memoizadas: antes, os 6 `filter` por banco + o filtro
  // por nome rodavam dentro do render a cada tecla de filtro/confirmação de
  // foco — e a cada render vindo do App.
  const gruposPorBanco = useMemo(() => {
    const mapa = new Map<
      string,
      { doTipo: ObjetoBanco[]; itensVisiveis: ObjetoBanco[] }
    >()
    for (const banco of bancosVisiveis) {
      if (!bancosAbertos.has(banco)) continue
      const lista = objetos[banco] ?? []
      const termoBanco = (filtrosObjetosBanco[banco] ?? '').trim().toLowerCase()
      for (const { tipo } of GRUPOS) {
        const doTipo = lista.filter((objeto) => objeto.tipo === tipo)
        const doBanco = !termoBanco
          ? doTipo
          : doTipo.filter((objeto) => objeto.nome.toLowerCase().includes(termoBanco))
        const termoGrupo = (filtrosGrupos[`${banco}:${tipo}`] ?? '').trim().toLowerCase()
        const itensVisiveis = !termoGrupo
          ? doBanco
          : doBanco.filter((objeto) => objeto.nome.toLowerCase().includes(termoGrupo))
        mapa.set(`${banco}:${tipo}`, { doTipo, itensVisiveis })
      }
    }
    return mapa
  }, [bancosVisiveis, bancosAbertos, objetos, filtrosGrupos, filtrosObjetosBanco])

  const placeholderFiltro = t('tree.filterDatabases')

  return (
    <div
      ref={raizRef}
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={aoTeclarArvore}
      style={
        {
          backgroundColor: arvoreFundo || undefined,
          // Rótulos sem classe de cor herdam esta; os com `text-texto` pegam
          // a variável --texto abaixo. Classes semânticas (marca/suave) ficam.
          color: arvoreCor || undefined,
          // Os rótulos da árvore usam `text-texto` (var(--texto)): escopar a
          // variável aqui recolore o texto sem tocar no tema global.
          ...(arvoreCor ? { '--texto': arvoreCor } : {})
        } as React.CSSProperties
      }
    >
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <div className="relative flex-1">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-suave/70" />
          <input
            ref={filtroRef}
            value={filtro}
            onChange={(evento) => setFiltro(evento.target.value)}
            onKeyDown={(evento) => {
              if (evento.key !== 'ArrowDown') return
              const campo = evento.currentTarget
              if (
                campo.selectionStart !== campo.selectionEnd ||
                campo.selectionStart !== campo.value.length
              ) {
                return
              }

              const primeiro = raizRef.current?.querySelector<HTMLElement>(
                '[data-arvore^="banco:"]'
              )
              if (!primeiro) return

              evento.preventDefault()
              evento.stopPropagation()
              primeiro.focus()
            }}
            placeholder={placeholderFiltro}
            className="w-full rounded-md border border-borda bg-fundo py-1 pl-7 pr-7 text-[11px] outline-none transition focus:border-marca"
          />
          {filtro && (
            <button
              onClick={(evento) => {
                setFiltro('')
                evento.currentTarget.parentElement
                  ?.querySelector('input')
                  ?.focus()
              }}
              className="absolute right-1.5 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition-colors hover:bg-painel2 hover:text-texto"
              data-tip={t('tree.clearFilter')}
              aria-label={t('tree.clearFilter')}
            >
              <X size={11} />
            </button>
          )}
        </div>
        <button
          onClick={() => void recarregarMetadados()}
          disabled={recarregandoMetadados}
          className="rounded-md border border-borda p-1.5 text-suave transition-colors hover:border-marca hover:text-texto disabled:opacity-50"
          data-tip={t('tree.reloadMetadata')}
        >
          {recarregandoMetadados ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <RefreshCcw size={12} />
          )}
        </button>
      </div>

      {bloqueioBanco && (
        <div className="mx-2 mb-1 flex items-center gap-1.5 rounded border border-alerta/40 bg-alerta/10 px-2 py-1 text-[10px] text-alerta">
          <Lock size={10} className="shrink-0" />
          <span>{t('debug.lockActive')}</span>
        </div>
      )}

      {erro && (
        <p className="mx-2 mb-1 rounded border border-erro/40 bg-erro/10 px-2 py-1 text-[11px] text-erro">
          {erro}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {bancosVisiveis.length === 0 && (
          <p className="px-3 py-4 text-[11px] text-suave">{t('tree.none')}</p>
        )}

        {bancosVisiveis.map((banco) => {
          const aberto = bancosAbertos.has(banco)
          const lista = objetos[banco] ?? []
          const filtroObjetos = filtrosObjetosBanco[banco] ?? ''
          const termoObjetos = filtroObjetos.trim().toLowerCase()
          const totalVisivelBanco = GRUPOS.reduce(
            (soma, { tipo }) =>
              soma + (gruposPorBanco.get(`${banco}:${tipo}`)?.itensVisiveis.length ?? 0),
            0
          )
          const sistema = schemaDoSistema(banco)
          const bancoTravado = Boolean(
            bloqueioBanco && bancoSelecionado && banco !== bancoSelecionado
          )

          return (
            <div key={banco} data-banco={banco}>
              <div
                className="group flex items-center transition-colors hover:bg-painel2"
                data-arvore-linha
                onContextMenu={(evento) => abrirMenu(evento, { tipo: 'banco', banco })}
              >
                <button
                  onClick={() => void alternarBanco(banco)}
                  className="shrink-0 py-1 pl-1.5 pr-0.5 text-suave transition-colors hover:text-texto"
                  data-tip={aberto ? t('tree.collapse') : t('tree.expand')}
                  aria-expanded={aberto}
                  data-arvore-toggle="true"
                >
                  {aberto ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>

                <button
                  onClick={() => selecionarBanco(banco)}
                  onFocus={() => focarBanco(banco)}
                  onDoubleClick={() => copiarEInserirNome(banco)}
                  disabled={bancoTravado}
                  className={`flex min-w-0 flex-1 items-center gap-1.5 py-1 pr-2 text-left text-xs ${
                    bancoTravado ? 'cursor-not-allowed opacity-50' : ''
                  }`}
                  title={
                    bancoTravado
                      ? t('debug.lockDatabase')
                      : t('tree.use', { database: banco })
                  }
                  data-arvore={`banco:${banco}`}
                  data-arvore-expansivel="true"
                  data-arvore-aberto={aberto ? 'true' : 'false'}
                >
                  <Database
                    size={13}
                    className={sistema ? 'shrink-0 text-suave/60' : 'shrink-0 text-marca'}
                  />
                  <span
                    className={`truncate ${
                      bancoSelecionado === banco
                        ? 'font-semibold text-marca'
                        : sistema
                          ? 'text-suave/80'
                          : ''
                    }`}
                  >
                    {banco}
                  </span>
                  {carregando.has(banco) && (
                    <Loader2 size={11} className="ml-auto animate-spin text-suave" />
                  )}
                  {!carregando.has(banco) && lista.length > 0 && (
                    <span className="ml-auto text-[10px] text-suave/60">
                      {termoObjetos
                        ? `${totalVisivelBanco}/${lista.length}`
                        : lista.length}
                    </span>
                  )}
                </button>
              </div>

              {aberto && (
                <div className="mb-1 ml-[15px] border-l border-borda pl-1">
                  {lista.length > 0 && (
                    <div className="flex items-center gap-1 px-1 pb-1 pt-0.5">
                      <div className="relative min-w-0 flex-1">
                        <Search
                          size={10}
                          className="absolute left-1.5 top-1/2 -translate-y-1/2 text-suave/60"
                        />
                        <input
                          value={filtroObjetos}
                          onChange={(evento) =>
                            mudarFiltroObjetosBanco(banco, evento.target.value)
                          }
                          onKeyDown={(evento) => {
                            if (evento.key === 'Escape') {
                              evento.preventDefault()
                              evento.stopPropagation()
                              mudarFiltroObjetosBanco(banco, '')
                              return
                            }

                            if (
                              evento.key !== 'ArrowDown' &&
                              evento.key !== 'ArrowUp'
                            ) {
                              return
                            }

                            const campo = evento.currentTarget
                            const semSelecao =
                              campo.selectionStart === campo.selectionEnd
                            const noInicio =
                              semSelecao && campo.selectionStart === 0
                            const noFim =
                              semSelecao &&
                              campo.selectionStart === campo.value.length

                            if (
                              (evento.key === 'ArrowUp' && !noInicio) ||
                              (evento.key === 'ArrowDown' && !noFim)
                            ) {
                              return
                            }

                            const bloco = campo.closest<HTMLElement>('[data-banco]')
                            const alvo =
                              evento.key === 'ArrowUp'
                                ? bloco?.querySelector<HTMLElement>(
                                    '[data-arvore^="banco:"]'
                                  )
                                : bloco?.querySelector<HTMLElement>(
                                    '[data-arvore^="grupo:"]'
                                  )
                            if (!alvo) return

                            evento.preventDefault()
                            evento.stopPropagation()
                            alvo.focus()
                          }}
                          placeholder={`${t('tree.filter')}…`}
                          aria-label={t('tree.filter')}
                          data-filtro-objetos-banco={banco}
                          className="w-full rounded border border-borda bg-fundo py-0.5 pl-6 pr-6 text-[10.5px] outline-none transition focus:border-marca"
                        />
                        {filtroObjetos && (
                          <button
                            onClick={(evento) => {
                              mudarFiltroObjetosBanco(banco, '')
                              evento.currentTarget.parentElement
                                ?.querySelector('input')
                                ?.focus()
                            }}
                            className="absolute right-1 top-1/2 grid size-3.5 -translate-y-1/2 place-items-center rounded text-suave/70 transition-colors hover:bg-painel2 hover:text-texto"
                            data-tip={t('tree.clearFilter')}
                            aria-label={t('tree.clearFilter')}
                          >
                            <X size={9} />
                          </button>
                        )}
                      </div>
                      {termoObjetos && (
                        <span className="shrink-0 text-[9px] text-suave/60">
                          {totalVisivelBanco}/{lista.length}
                        </span>
                      )}
                    </div>
                  )}

                  {carregando.has(banco) && lista.length === 0 && (
                    <p className="px-2 py-1 text-[11px] text-suave">{t('tree.loading')}</p>
                  )}

                  {GRUPOS.map(({ tipo, chave, icone: Icone }) => {
                    const chaveGrupo = `${banco}:${tipo}`
                    const grupoMemo = gruposPorBanco.get(chaveGrupo)
                    const doTipo = grupoMemo?.doTipo ?? lista.filter((objeto) => objeto.tipo === tipo)
                    const itens = doTipo
                    const grupoAberto = gruposAbertos.has(chaveGrupo)
                    const filtroGrupo = filtrosGrupos[chaveGrupo] ?? ''
                    const termoGrupo = filtroGrupo.trim().toLowerCase()
                    const itensVisiveis =
                      grupoMemo?.itensVisiveis ??
                      doTipo.filter(
                        (objeto) =>
                          (!termoObjetos ||
                            objeto.nome.toLowerCase().includes(termoObjetos)) &&
                          (!termoGrupo ||
                            objeto.nome.toLowerCase().includes(termoGrupo))
                      )
                    const filtrado = Boolean(termoObjetos || termoGrupo)
                    const vazio = doTipo.length === 0
                    const selecionadoGrupo =
                      grupoSelecionado?.banco === banco &&
                      grupoSelecionado.tipo === tipo
                    const schedulerEstado = tipo === 'evento' ? eventScheduler : null
                    const schedulerTooltip =
                      schedulerEstado === 'ON'
                        ? t('tree.eventSchedulerOn')
                        : schedulerEstado === 'OFF'
                          ? t('tree.eventSchedulerOff')
                          : schedulerEstado === 'DISABLED'
                            ? t('tree.eventSchedulerDisabled')
                            : undefined
                    const schedulerClasse =
                      schedulerEstado === 'ON'
                        ? 'bg-ok/15 text-ok'
                        : schedulerEstado === 'DISABLED'
                          ? 'bg-erro/15 text-erro'
                          : 'bg-alerta/15 text-alerta'
                    const schedulerPonto =
                      schedulerEstado === 'ON'
                        ? 'bg-ok'
                        : schedulerEstado === 'DISABLED'
                          ? 'bg-erro'
                          : 'bg-alerta'
                    const grupoCarregando =
                      tipo === 'tabela'
                        ? carregando.has(banco) || carregandoContagens.has(banco)
                        : tipo === 'view'
                          ? carregando.has(banco)
                          : carregandoComplementos.has(banco)

                    return (
                      <div key={tipo} data-grupo={chaveGrupo}>
                        <button
                          onClick={() => alternarGrupo(banco, tipo)}
                          onFocus={() => selecionarGrupo(banco, tipo)}
                          onContextMenu={(evento) =>
                            abrirMenu(evento, { tipo: 'grupo', banco, grupo: tipo })
                          }
                          className={`flex w-full items-center gap-1.5 px-2 py-[3px] text-left text-[11px] transition-colors hover:bg-painel2 ${
                            selecionadoGrupo
                              ? 'bg-selecao text-texto'
                              : vazio
                                ? 'text-suave/50'
                                : 'text-suave'
                          }`}
                          aria-expanded={grupoAberto}
                          data-arvore={`grupo:${banco}:${tipo}`}
                          data-arvore-pai={`banco:${banco}`}
                          data-arvore-expansivel={itens.length > 0 ? 'true' : 'false'}
                          data-arvore-aberto={grupoAberto ? 'true' : 'false'}
                          data-arvore-toggle="true"
                        >
                          {grupoAberto ? (
                            <ChevronDown size={11} className="shrink-0" />
                          ) : (
                            <ChevronRight size={11} className="shrink-0" />
                          )}
                          <Icone size={12} className="shrink-0" />
                          <span className="truncate font-medium">{t(chave)}</span>
                          {schedulerEstado && (
                            <span
                              data-evento-scheduler={schedulerEstado}
                              title={schedulerTooltip}
                              className={`flex shrink-0 items-center gap-1 rounded px-1 py-px text-[8px] font-semibold uppercase tracking-wide ${schedulerClasse}`}
                            >
                              <span className={`size-1.5 rounded-full ${schedulerPonto}`} />
                              {schedulerEstado}
                            </span>
                          )}
                          <span className="ml-auto flex shrink-0 items-center gap-1 text-[10px] text-suave/60">
                            {grupoCarregando && (
                              <Loader2 size={9} className="animate-spin" />
                            )}
                            {filtrado && itensVisiveis.length !== doTipo.length
                              ? `${itensVisiveis.length}/${doTipo.length}`
                              : doTipo.length}
                          </span>
                        </button>

                        {grupoAberto && (
                          <div className="ml-[18px] border-l border-borda/70 pl-1">
                            {tipo === 'evento' && schedulerEstado && (
                              <p
                                className="px-2 pb-1 pt-0.5 text-[9px] leading-relaxed text-suave/70"
                                title={schedulerTooltip}
                              >
                                {t('tree.eventScheduler', { estado: schedulerEstado })}
                              </p>
                            )}

                            {doTipo.length > 0 && (
                              <div className="flex items-center gap-1 px-1 pb-1 pt-0.5">
                                <div className="relative min-w-0 flex-1">
                                  <Search
                                    size={10}
                                    className="absolute left-1.5 top-1/2 -translate-y-1/2 text-suave/60"
                                  />
                                  <input
                                    value={filtroGrupo}
                                    onChange={(evento) =>
                                      mudarFiltroGrupo(chaveGrupo, evento.target.value)
                                    }
                                    onKeyDown={(evento) => {
                                      if (evento.key === 'Escape') {
                                        evento.preventDefault()
                                        evento.stopPropagation()
                                        mudarFiltroGrupo(chaveGrupo, '')
                                        return
                                      }

                                      if (
                                        evento.key !== 'ArrowDown' &&
                                        evento.key !== 'ArrowUp'
                                      ) {
                                        return
                                      }

                                      const campo = evento.currentTarget
                                      const semSelecao =
                                        campo.selectionStart === campo.selectionEnd
                                      const noInicio =
                                        semSelecao && campo.selectionStart === 0
                                      const noFim =
                                        semSelecao &&
                                        campo.selectionStart === campo.value.length

                                      if (
                                        (evento.key === 'ArrowUp' && !noInicio) ||
                                        (evento.key === 'ArrowDown' && !noFim)
                                      ) {
                                        return
                                      }

                                      const grupo =
                                        campo.closest<HTMLElement>('[data-grupo]')
                                      if (!grupo) return

                                      const alvo =
                                        evento.key === 'ArrowUp'
                                          ? grupo.querySelector<HTMLElement>(
                                              `[data-arvore="grupo:${chaveGrupo}"]`
                                            )
                                          : grupo.querySelector<HTMLElement>(
                                              '[data-arvore^="objeto:"]'
                                            )

                                      if (!alvo) return

                                      evento.preventDefault()
                                      evento.stopPropagation()
                                      alvo.focus()
                                    }}
                                    placeholder={t('tree.filterGroup', { group: t(chave) })}
                                    data-filtro-grupo={chaveGrupo}
                                    className="w-full rounded border border-borda bg-fundo py-0.5 pl-6 pr-6 text-[10.5px] outline-none transition focus:border-marca"
                                  />
                                  {filtroGrupo && (
                                    <button
                                      onClick={(evento) => {
                                        mudarFiltroGrupo(chaveGrupo, '')
                                        evento.currentTarget.parentElement
                                          ?.querySelector('input')
                                          ?.focus()
                                      }}
                                      className="absolute right-1 top-1/2 grid size-3.5 -translate-y-1/2 place-items-center rounded text-suave/70 transition-colors hover:bg-painel2 hover:text-texto"
                                      data-tip={t('tree.clearFilter')}
                                      aria-label={t('tree.clearFilter')}
                                    >
                                      <X size={9} />
                                    </button>
                                  )}
                                </div>
                                {termoGrupo && (
                                  <span className="shrink-0 text-[9px] text-suave/60">
                                    {itensVisiveis.length}/{itens.length}
                                  </span>
                                )}
                              </div>
                            )}

                            {filtrado && itensVisiveis.length === 0 && (
                              <p className="px-2 py-1 text-[10px] text-suave/60">
                                {t('tree.noObjects')}
                              </p>
                            )}

                            {itensVisiveis.map((objeto) => {
                              const chaveTabela = `${banco}:${objeto.nome}`
                              const tabelaAberta = tabelasAbertas.has(chaveTabela)
                              const detalhe = detalhes[chaveTabela]
                              const selecionado =
                                objetoSelecionado?.banco === banco &&
                                objetoSelecionado.tipo === objeto.tipo &&
                                objetoSelecionado.nome === objeto.nome
                              const statusEvento =
                                objeto.tipo === 'evento'
                                  ? (objeto.status ?? '').toUpperCase()
                                  : ''
                              const eventoParado =
                                statusEvento !== '' && !statusEvento.startsWith('ENABLED')
                              const corStatus = eventoParado
                                ? 'text-erro'
                                : statusEvento.startsWith('ENABLED')
                                  ? 'text-ok'
                                  : ''
                              const filtroColuna = filtrosColunas[chaveTabela] ?? ''
                              const termoColuna = filtroColuna.trim().toLowerCase()
                              // Só filtra para tabela aberta: o resultado só é
                              // exibido (e a seção, montada) nesse estado.
                              const colunasVisiveis =
                                detalhe && tabelaAberta
                                  ? detalhe.colunas.filter(
                                      (coluna) =>
                                        !termoColuna ||
                                        coluna.nome.toLowerCase().includes(termoColuna) ||
                                        coluna.tipo.toLowerCase().includes(termoColuna)
                                    )
                                  : []

                              return (
                                <div key={`${tipo}:${objeto.nome}`}>
                                  <div
                                    className={`flex items-center rounded transition-colors ${
                                      selecionado ? 'bg-selecao' : ''
                                    }`}
                                    data-arvore-linha
                                  >
                                    {objeto.tipo === 'tabela' ? (
                                      <button
                                        onClick={() => alternarTabela(banco, objeto.nome)}
                                        className="shrink-0 rounded p-0.5 text-suave/70 transition-colors hover:bg-painel2 hover:text-texto"
                                        title={
                                          tabelaAberta ? t('tree.collapse') : t('tree.expand')
                                        }
                                        aria-expanded={tabelaAberta}
                                        data-arvore-toggle="true"
                                      >
                                        {tabelaAberta ? (
                                          <ChevronDown size={10} />
                                        ) : (
                                          <ChevronRight size={10} />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="w-[16px] shrink-0" />
                                    )}

                                    <button
                                      onClick={() => selecionarObjeto(banco, objeto)}
                                      onFocus={() => selecionarObjeto(banco, objeto)}
                                      onDoubleClick={() => copiarEInserirNome(objeto.nome)}
                                      onContextMenu={(evento) =>
                                        abrirMenu(evento, { tipo: 'objeto', banco, objeto })
                                      }
                                      className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[11.5px] transition-colors hover:bg-painel2 ${
                                        corStatus ||
                                        (selecionado
                                          ? 'text-texto'
                                          : 'text-suave hover:text-texto')
                                      }`}
                                      title={`${banco}.${objeto.nome} — ${t(
                                        'tree.copyInsertHint'
                                      )}${statusEvento ? ` · ${statusEvento}` : ''}`}
                                      data-arvore={`objeto:${banco}:${objeto.tipo}:${objeto.nome}`}
                                      data-arvore-pai={`grupo:${banco}:${tipo}`}
                                      data-arvore-expansivel={
                                        objeto.tipo === 'tabela' ? 'true' : 'false'
                                      }
                                      data-arvore-aberto={
                                        objeto.tipo === 'tabela' && tabelaAberta
                                          ? 'true'
                                          : 'false'
                                      }
                                    >
                                      <Icone
                                        size={11}
                                        className={`shrink-0 ${
                                          corStatus ||
                                          (selecionado ? 'text-marca' : 'text-suave/70')
                                        }`}
                                      />
                                      <span className="truncate">{objeto.nome}</span>
                                      {statusEvento && (
                                        <span
                                          className={`size-1.5 shrink-0 rounded-full ${
                                            eventoParado ? 'bg-erro' : 'bg-ok'
                                          }`}
                                          title={statusEvento}
                                        />
                                      )}
                                      {objeto.linhasAproximadas !== undefined && (
                                        <span
                                          className={`ml-auto shrink-0 text-[10px] tabular-nums ${
                                            objeto.linhasExatas === false
                                              ? 'cursor-pointer text-suave/70 hover:text-texto'
                                              : 'text-suave/50'
                                          }`}
                                          data-tip={
                                            objeto.linhasExatas === false
                                              ? t('tree.rowsEstimateClick')
                                              : undefined
                                          }
                                          onClick={(evento) => {
                                            evento.stopPropagation()
                                            if (objeto.linhasExatas === false) {
                                              void contarLinhasExatas(banco, objeto)
                                            }
                                          }}
                                          onDoubleClick={(evento) =>
                                            evento.stopPropagation()
                                          }
                                        >
                                          {contandoExato.has(`${banco}:${objeto.nome}`) ? (
                                            <Loader2 size={10} className="animate-spin" />
                                          ) : (
                                            `${objeto.linhasExatas === false ? '≈ ' : ''}${objeto.linhasAproximadas.toLocaleString()}`
                                          )}
                                        </span>
                                      )}
                                    </button>
                                  </div>

                                  {tabelaAberta && (
                                    <div className="ml-7 border-l border-borda/60 pl-2 pb-1">
                                      {carregandoDetalhes.has(chaveTabela) && !detalhe && (
                                        <p className="px-1 py-1 text-[10px] text-suave">
                                          {t('tree.loadingDetails')}
                                        </p>
                                      )}

                                      {detalhe && (
                                        <>
                                          <SecaoArvore
                                            idArvore={`secao:${banco}:${objeto.nome}:colunas`}
                                            idPai={`objeto:${banco}:tabela:${objeto.nome}`}
                                            titulo={t('tree.columns')}
                                            icone={Columns3}
                                            contagem={detalhe.colunas.length}
                                            aberta={secaoAberta(banco, objeto.nome, 'colunas')}
                                            aoAlternar={() =>
                                              alternarSecao(banco, objeto.nome, 'colunas')
                                            }
                                            aoFocar={() => setDetalheSelecionado(null)}
                                          >
                                            <div className="relative py-1 pl-4 pr-1">
                                              <Search
                                                size={10}
                                                className="absolute left-5 top-1/2 -translate-y-1/2 text-suave/60"
                                              />
                                              <input
                                                data-filtro-colunas={chaveTabela}
                                                value={filtroColuna}
                                                onChange={(evento) =>
                                                  setFiltrosColunas((atual) => ({
                                                    ...atual,
                                                    [chaveTabela]: evento.target.value
                                                  }))
                                                }
                                                onKeyDown={(evento) => {
                                                  if (evento.key === 'Escape' && filtroColuna) {
                                                    evento.preventDefault()
                                                    evento.stopPropagation()
                                                    setFiltrosColunas((atual) => ({
                                                      ...atual,
                                                      [chaveTabela]: ''
                                                    }))
                                                    return
                                                  }

                                                  if (
                                                    evento.key !== 'ArrowDown' &&
                                                    evento.key !== 'ArrowUp'
                                                  ) {
                                                    return
                                                  }

                                                  const campo = evento.currentTarget
                                                  const semSelecao =
                                                    campo.selectionStart ===
                                                    campo.selectionEnd
                                                  const noInicio =
                                                    semSelecao &&
                                                    campo.selectionStart === 0
                                                  const noFim =
                                                    semSelecao &&
                                                    campo.selectionStart ===
                                                      campo.value.length

                                                  if (
                                                    (evento.key === 'ArrowUp' &&
                                                      !noInicio) ||
                                                    (evento.key === 'ArrowDown' &&
                                                      !noFim)
                                                  ) {
                                                    return
                                                  }

                                                  evento.preventDefault()
                                                  const caixa =
                                                    evento.currentTarget.closest<HTMLElement>(
                                                      '[data-arvore-conteudo]'
                                                    )
                                                  if (!caixa) return

                                                  if (evento.key === 'ArrowUp') {
                                                    caixa.parentElement
                                                      ?.querySelector<HTMLElement>(
                                                        '[data-arvore-toggle]'
                                                      )
                                                      ?.focus()
                                                    return
                                                  }

                                                  caixa
                                                    .querySelector<HTMLElement>(
                                                      `[data-arvore^="coluna:${banco}:${objeto.nome}:"]`
                                                    )
                                                    ?.focus()
                                                }}
                                                placeholder={t('tree.filterColumns')}
                                                className="h-6 w-full rounded border border-borda bg-fundo pl-6 pr-6 text-[10px] text-texto outline-none transition focus:border-marca"
                                              />
                                              {filtroColuna && (
                                                <button
                                                  onClick={(evento) => {
                                                    setFiltrosColunas((atual) => ({
                                                      ...atual,
                                                      [chaveTabela]: ''
                                                    }))
                                                    evento.currentTarget.parentElement
                                                      ?.querySelector('input')
                                                      ?.focus()
                                                  }}
                                                  className="absolute right-2.5 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition-colors hover:bg-painel2 hover:text-texto"
                                                  data-tip={t('tree.clearFilter')}
                                                  aria-label={t('tree.clearFilter')}
                                                >
                                                  <X size={10} />
                                                </button>
                                              )}
                                            </div>

                                            {colunasVisiveis.map((coluna) => {
                                              const ativa = detalheAtivo(
                                                'coluna',
                                                banco,
                                                objeto.nome,
                                                coluna.nome
                                              )

                                              return (
                                                <button
                                                  key={coluna.nome}
                                                  type="button"
                                                  onClick={() =>
                                                    selecionarDetalhe(
                                                      'coluna',
                                                      banco,
                                                      objeto.nome,
                                                      coluna.nome
                                                    )
                                                  }
                                                  onFocus={() =>
                                                    selecionarDetalhe(
                                                      'coluna',
                                                      banco,
                                                      objeto.nome,
                                                      coluna.nome
                                                    )
                                                  }
                                                  onDoubleClick={() => copiarEInserirNome(coluna.nome)}
                                                  data-arvore={`coluna:${banco}:${objeto.nome}:${coluna.nome}`}
                                                  data-arvore-pai={`secao:${banco}:${objeto.nome}:colunas`}
                                                  className={`flex w-full items-center gap-1.5 py-[1px] pl-5 pr-1 text-left text-[10.5px] transition-colors ${
                                                    ativa
                                                      ? 'bg-selecao text-texto'
                                                      : 'text-suave hover:bg-painel2 hover:text-texto'
                                                  }`}
                                                >
                                                  {coluna.chave ? (
                                                    <KeyRound
                                                      size={9}
                                                      className={`shrink-0 ${
                                                        coluna.chave === 'PRI'
                                                          ? 'text-alerta'
                                                          : coluna.chave === 'UNI'
                                                            ? 'text-marca/70'
                                                            : 'text-suave/40'
                                                      }`}
                                                    />
                                                  ) : (
                                                    <span className="w-[9px] shrink-0" />
                                                  )}
                                                  <span className="min-w-0 truncate">
                                                    {coluna.nome}
                                                    <span className="text-suave/60">
                                                      , {coluna.tipo}
                                                    </span>
                                                  </span>
                                                  {coluna.nulo && (
                                                    <span className="ml-auto shrink-0 text-[9px] text-suave/50">
                                                      {t('tree.nullable')}
                                                    </span>
                                                  )}
                                                </button>
                                              )
                                            })}

                                            {colunasVisiveis.length === 0 && (
                                              <p className="px-1 py-1 text-[10px] text-suave">
                                                {t('tree.noColumns')}
                                              </p>
                                            )}
                                          </SecaoArvore>

                                          <SecaoArvore
                                            idArvore={`secao:${banco}:${objeto.nome}:indices`}
                                            idPai={`objeto:${banco}:tabela:${objeto.nome}`}
                                            titulo={t('tree.indexes')}
                                            icone={KeyRound}
                                            contagem={detalhe.indices.length}
                                            aberta={secaoAberta(banco, objeto.nome, 'indices')}
                                            aoAlternar={() =>
                                              alternarSecao(banco, objeto.nome, 'indices')
                                            }
                                            aoFocar={() => setDetalheSelecionado(null)}
                                          >
                                            {detalhe.indices.map((indice) => {
                                              const ativa = detalheAtivo(
                                                'indice',
                                                banco,
                                                objeto.nome,
                                                indice.nome
                                              )

                                              return (
                                                <button
                                                  key={indice.nome}
                                                  type="button"
                                                  onClick={() =>
                                                    selecionarDetalhe(
                                                      'indice',
                                                      banco,
                                                      objeto.nome,
                                                      indice.nome
                                                    )
                                                  }
                                                  onFocus={() =>
                                                    selecionarDetalhe(
                                                      'indice',
                                                      banco,
                                                      objeto.nome,
                                                      indice.nome
                                                    )
                                                  }
                                                  data-arvore={`indice:${banco}:${objeto.nome}:${indice.nome}`}
                                                  data-arvore-primario={
                                                    indice.primario ? 'true' : undefined
                                                  }
                                                  data-arvore-pai={`secao:${banco}:${objeto.nome}:indices`}
                                                  className={`flex w-full cursor-context-menu items-center gap-1.5 py-[1px] pl-5 pr-1 text-left text-[10.5px] transition-colors ${
                                                    ativa
                                                      ? 'bg-selecao text-texto'
                                                      : 'text-suave hover:bg-painel2 hover:text-texto'
                                                  }`}
                                                  onContextMenu={(evento) =>
                                                    abrirMenu(evento, {
                                                      tipo: 'indice',
                                                      banco,
                                                      tabela: objeto.nome,
                                                      indice
                                                    })
                                                  }
                                                  onDoubleClick={() => copiarEInserirNome(indice.nome)}
                                                  title={t('tree.indexActions')}
                                                >
                                                  <KeyRound
                                                    size={9}
                                                    className={
                                                      indice.primario || indice.unico
                                                        ? 'shrink-0 text-alerta'
                                                        : 'shrink-0 text-suave/40'
                                                    }
                                                  />
                                                  <span className="truncate">
                                                    {indice.nome} ({indice.colunas.join(', ')})
                                                  </span>
                                                </button>
                                              )
                                            })}
                                          </SecaoArvore>

                                          <SecaoArvore
                                            idArvore={`secao:${banco}:${objeto.nome}:triggers`}
                                            idPai={`objeto:${banco}:tabela:${objeto.nome}`}
                                            titulo={t('tree.triggers')}
                                            icone={Zap}
                                            contagem={detalhe.triggers.length}
                                            aberta={secaoAberta(banco, objeto.nome, 'triggers')}
                                            aoAlternar={() =>
                                              alternarSecao(banco, objeto.nome, 'triggers')
                                            }
                                            aoFocar={() => setDetalheSelecionado(null)}
                                            aoMenu={(evento) =>
                                              abrirMenu(evento, {
                                                tipo: 'triggerTabela',
                                                banco,
                                                tabela: objeto.nome
                                              })
                                            }
                                            extra={
                                              <button
                                                onClick={(evento) => {
                                                  evento.stopPropagation()
                                                  aoCriar(banco, 'trigger', objeto.nome)
                                                }}
                                                className="rounded p-0.5 text-suave/60 transition-colors hover:bg-painel2 hover:text-texto"
                                                title={t('ctx.createTrigger')}
                                                aria-label={t('ctx.createTrigger')}
                                              >
                                                <Plus size={10} />
                                              </button>
                                            }
                                          >
                                            {detalhe.triggers.map((trigger) => {
                                              const objetoTrigger: ObjetoBanco = {
                                                tipo: 'trigger',
                                                nome: trigger
                                              }
                                              const selecionadoTrigger = detalheAtivo(
                                                'trigger',
                                                banco,
                                                objeto.nome,
                                                trigger
                                              )

                                              return (
                                                <button
                                                  key={trigger}
                                                  onClick={() =>
                                                    selecionarDetalhe(
                                                      'trigger',
                                                      banco,
                                                      objeto.nome,
                                                      trigger
                                                    )
                                                  }
                                                  onFocus={() =>
                                                    selecionarDetalhe(
                                                      'trigger',
                                                      banco,
                                                      objeto.nome,
                                                      trigger
                                                    )
                                                  }
                                                  onDoubleClick={() => copiarEInserirNome(trigger)}
                                                  onContextMenu={(evento) =>
                                                    abrirMenu(evento, {
                                                      tipo: 'objeto',
                                                      banco,
                                                      objeto: objetoTrigger
                                                    })
                                                  }
                                                  data-arvore={`trigger:${banco}:${objeto.nome}:${trigger}`}
                                                  data-arvore-pai={`secao:${banco}:${objeto.nome}:triggers`}
                                                  className={`flex w-full items-center gap-1.5 py-[1px] pl-5 pr-1 text-left text-[10.5px] transition-colors ${
                                                    selecionadoTrigger
                                                      ? 'bg-selecao text-texto'
                                                      : 'text-suave hover:bg-painel2 hover:text-texto'
                                                  }`}
                                                  title={`${banco}.${trigger} — ${t(
                                                    'tree.copyInsertHint'
                                                  )}`}
                                                >
                                                  <Zap
                                                    size={9}
                                                    className={`shrink-0 ${
                                                      selecionadoTrigger
                                                        ? 'text-marca'
                                                        : 'text-suave/40'
                                                    }`}
                                                  />
                                                  <span className="truncate">{trigger}</span>
                                                </button>
                                              )
                                            })}
                                          </SecaoArvore>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {menu && (
        <MenuContexto
          x={menu.x}
          y={menu.y}
          itens={itensDoMenu(menu.alvo)}
          aoFechar={() => setMenu(null)}
        />
      )}
    </div>
  )
}
