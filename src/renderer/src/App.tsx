import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import type { EsquemaCompletacao, Perfil, PerfilPublico, SessaoInfo } from '@shared/tipos'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { desembrulhar, mensagemDe } from './lib/api'
import type { Aba, Aviso } from './tipos-ui'
import { aplicarTema, normalizarIdTema, TEMA_PADRAO, temaPorId } from './temas'
import BarraLateral from './componentes/BarraLateral'
import AreaTrabalho from './componentes/AreaTrabalho'
import StatusBar from './componentes/StatusBar'
import ModalPerfil from './componentes/ModalPerfil'

let sequencia = 0
const novoId = (): string => `aba-${Date.now()}-${sequencia++}`

const ESQUEMAS_SISTEMA = new Set(['information_schema', 'performance_schema', 'mysql', 'sys'])

export default function App(): JSX.Element {
  const [idTema, setIdTema] = useState<string>(() =>
    normalizarIdTema(localStorage.getItem('oh-my-sql:tema') ?? localStorage.getItem('quadro:tema'))
  )
  const [temasImportados, setTemasImportados] = useState<Tema[]>([])
  const [temasEncontrados, setTemasEncontrados] = useState<TemaEncontrado[]>([])
  const [perfis, setPerfis] = useState<PerfilPublico[]>([])
  const [perfilAtivo, setPerfilAtivo] = useState<PerfilPublico | null>(null)
  const [sessao, setSessao] = useState<SessaoInfo | null>(null)
  const [bancos, setBancos] = useState<string[]>([])
  const [esquemas, setEsquemas] = useState<Record<string, EsquemaCompletacao>>({})
  const [abas, setAbas] = useState<Aba[]>([])
  const [abaAtiva, setAbaAtiva] = useState<string | null>(null)
  const [modal, setModal] = useState<{ aberto: boolean; perfil?: PerfilPublico }>({ aberto: false })
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [conectando, setConectando] = useState(false)
  const [contadorConsultas, setContadorConsultas] = useState(1)

  const sessaoRef = useRef<SessaoInfo | null>(null)
  const abasRef = useRef<Aba[]>([])
  const abaAtivaRef = useRef<string | null>(null)
  const avisoTimer = useRef<number | null>(null)

  sessaoRef.current = sessao
  abasRef.current = abas
  abaAtivaRef.current = abaAtiva

  const avisar = useCallback((tipo: Aviso['tipo'], texto: string) => {
    setAviso({ tipo, texto })
    if (avisoTimer.current) window.clearTimeout(avisoTimer.current)
    avisoTimer.current = window.setTimeout(() => setAviso(null), 7000)
  }, [])

  const tema = temaPorId(idTema, temasImportados)

  useEffect(() => {
    aplicarTema(tema)
    localStorage.setItem('oh-my-sql:tema', tema.id)
  }, [tema])

  const recarregarTemas = useCallback(async () => {
    try {
      const disponiveis = await desembrulhar(window.ohMySql.temas.listar())
      setTemasImportados(disponiveis.importados)
      setTemasEncontrados(disponiveis.encontrados)
    } catch (falha) {
      console.error('Falha ao listar temas:', falha)
    }
  }, [])

  useEffect(() => {
    void recarregarTemas()
  }, [recarregarTemas])

  const recarregarPerfis = useCallback(async () => {
    try {
      setPerfis(await desembrulhar(window.ohMySql.perfis.listar()))
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [avisar])

  useEffect(() => {
    void recarregarPerfis()
  }, [recarregarPerfis])

  const carregarBancos = useCallback(
    async (perfilId: string) => {
      try {
        setBancos(await desembrulhar(window.ohMySql.schema.bancos(perfilId)))
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar]
  )

  const conectar = useCallback(
    async (perfil: PerfilPublico) => {
      setConectando(true)
      setPerfilAtivo(perfil)
      setEsquemas({})

      try {
        const info = await desembrulhar(window.ohMySql.conexoes.abrir(perfil))
        setSessao(info)
        await carregarBancos(perfil.id)
      } catch (falha) {
        setSessao(null)
        setBancos([])
        avisar('erro', mensagemDe(falha))
      } finally {
        setConectando(false)
      }
    },
    [avisar, carregarBancos]
  )

  const desconectar = useCallback(async () => {
    if (perfilAtivo) {
      await desembrulhar(window.ohMySql.conexoes.fechar(perfilAtivo.id)).catch(() => undefined)
    }
    setSessao(null)
    setBancos([])
    setPerfilAtivo(null)
  }, [perfilAtivo])

  const executarTexto = useCallback(
    async (abaId: string, texto: string) => {
      const atual = sessaoRef.current
      const sql = texto.trim()
      if (!atual || !sql) return

      setAbas((lista) =>
        lista.map((aba) => (aba.id === abaId ? { ...aba, executando: true, erro: undefined } : aba))
      )

      try {
        const resultado = await desembrulhar(
          window.ohMySql.consulta.executar({ perfilId: atual.perfilId, sql, limite: 5000 })
        )
        setAbas((lista) =>
          lista.map((aba) => (aba.id === abaId ? { ...aba, executando: false, resultado } : aba))
        )
      } catch (falha) {
        setAbas((lista) =>
          lista.map((aba) =>
            aba.id === abaId ? { ...aba, executando: false, erro: mensagemDe(falha) } : aba
          )
        )
      }
    },
    []
  )

  const novaConsulta = useCallback((): void => {
    const id = novoId()
    setContadorConsultas((valor) => valor + 1)
    setAbas((lista) => [
      ...lista,
      {
        id,
        tipo: 'consulta',
        titulo: `Consulta ${contadorConsultas}`,
        sql: '',
        executando: false
      }
    ])
    setAbaAtiva(id)
  }, [contadorConsultas])

  const abrirTabela = useCallback(
    (banco: string, tabela: string) => {
      const id = novoId()
      const sql = `SELECT *\n  FROM \`${banco}\`.\`${tabela}\`\n LIMIT 500;`

      setAbas((lista) => [
        ...lista,
        {
          id,
          tipo: 'dados',
          titulo: `${banco}.${tabela}`,
          sql,
          banco,
          tabela,
          executando: false
        }
      ])
      setAbaAtiva(id)
      void executarTexto(id, sql)
    },
    [executarTexto]
  )

  const fecharAba = useCallback((id: string) => {
    setAbas((lista) => {
      const indice = lista.findIndex((aba) => aba.id === id)
      const restante = lista.filter((aba) => aba.id !== id)

      if (abaAtivaRef.current === id) {
        const vizinha = restante[Math.min(indice, restante.length - 1)]
        setAbaAtiva(vizinha?.id ?? null)
      }

      return restante
    })
  }, [])

  const executarAba = useCallback(
    (id: string, sql?: string) => {
      const aba = abasRef.current.find((item) => item.id === id)
      if (!aba) return
      void executarTexto(id, sql ?? aba.sql)
    },
    [executarTexto]
  )

  const cancelarAba = useCallback(
    async (id: string) => {
      const atual = sessaoRef.current
      if (!atual) return

      try {
        await desembrulhar(window.ohMySql.consulta.cancelar(atual.perfilId))
      } catch {
        avisar('info', 'Nada para cancelar.')
      }
      setAbas((lista) => lista.map((aba) => (aba.id === id ? { ...aba, executando: false } : aba)))
    },
    [avisar]
  )

  const exportarAba = useCallback(
    async (id: string) => {
      const aba = abasRef.current.find((item) => item.id === id)
      if (!aba?.resultado || aba.resultado.linhas.length === 0) return

      try {
        const caminho = await desembrulhar(
          window.ohMySql.exportar.csv({
            colunas: aba.resultado.colunas.map((coluna) => coluna.nome),
            linhas: aba.resultado.linhas,
            nomeSugerido: aba.titulo
          })
        )
        if (caminho) avisar('info', `CSV salvo em ${caminho}`)
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar]
  )

  const salvarPerfil = useCallback(
    async (perfil: Perfil) => {
      const salvo = await desembrulhar(window.ohMySql.perfis.salvar(perfil))
      await recarregarPerfis()
      setModal({ aberto: false })

      // Se o perfil editado é o que está aberto, reconecta com os novos dados.
      if (perfilAtivo?.id === salvo.id) {
        setPerfilAtivo(salvo)
        if (sessaoRef.current) void conectar(salvo)
      }
    },
    [conectar, perfilAtivo, recarregarPerfis]
  )

  const removerPerfil = useCallback(
    async (perfil: PerfilPublico) => {
      const confirmado = window.confirm(`Remover a conexão "${perfil.nome}"?`)
      if (!confirmado) return

      try {
        await desembrulhar(window.ohMySql.perfis.remover(perfil.id))
        if (perfilAtivo?.id === perfil.id) {
          setSessao(null)
          setBancos([])
          setPerfilAtivo(null)
        }
        await recarregarPerfis()
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, perfilAtivo, recarregarPerfis]
  )

  const abaSelecionada = abas.find((aba) => aba.id === abaAtiva) ?? null
  const bancoPadrao =
    sessao?.bancoAtual ??
    bancos.find((banco) => !ESQUEMAS_SISTEMA.has(banco.toLowerCase())) ??
    bancos[0]
  const bancoAtivo = abaSelecionada?.banco ?? bancoPadrao
  const chaveEsquema = sessao && bancoAtivo ? `${sessao.perfilId}:${bancoAtivo}` : null
  const esquema = chaveEsquema ? (esquemas[chaveEsquema] ?? null) : null

  // Carrega tabelas e colunas da base em uso para o autocomplete do editor.
  useEffect(() => {
    if (!sessao || !bancoAtivo || !chaveEsquema || esquemas[chaveEsquema]) return

    let cancelado = false

    void window.ohMySql.schema.completacao(sessao.perfilId, bancoAtivo).then((resposta) => {
      if (cancelado || !resposta.ok) return
      setEsquemas((atual) => ({ ...atual, [chaveEsquema]: resposta.dados }))
    })

    return () => {
      cancelado = true
    }
  }, [sessao, bancoAtivo, chaveEsquema, esquemas])

  const importarTemaDeArquivo = useCallback(async () => {
    try {
      const tema = await desembrulhar(window.ohMySql.temas.importarArquivo())
      if (!tema) return

      await recarregarTemas()
      setIdTema(tema.id)
      avisar('info', `Tema "${tema.nome}" importado.`)
    } catch (falha) {
      avisar('erro', mensagemDe(falha))
    }
  }, [avisar, recarregarTemas])

  const carregarTemaEncontrado = useCallback(
    async (encontrado: TemaEncontrado) => {
      try {
        const tema = await desembrulhar(window.ohMySql.temas.carregar(encontrado.caminho, encontrado.nome))
        await recarregarTemas()
        setIdTema(tema.id)
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, recarregarTemas]
  )

  const removerTema = useCallback(
    async (id: string) => {
      try {
        await desembrulhar(window.ohMySql.temas.remover(id))
        if (id === idTema) setIdTema(TEMA_PADRAO)
        await recarregarTemas()
      } catch (falha) {
        avisar('erro', mensagemDe(falha))
      }
    },
    [avisar, idTema, recarregarTemas]
  )

  const mudarBancoAba = useCallback((id: string, banco: string) => {
    setAbas((lista) => lista.map((aba) => (aba.id === id ? { ...aba, banco } : aba)))
  }, [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      const modificador = evento.ctrlKey || evento.metaKey
      if (!modificador) return

      const tecla = evento.key.toLowerCase()

      if (tecla === 't' && !evento.shiftKey) {
        evento.preventDefault()
        novaConsulta()
      }

      if (tecla === 'w') {
        evento.preventDefault()
        if (abaAtivaRef.current) fecharAba(abaAtivaRef.current)
      }
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [fecharAba, novaConsulta])

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <BarraLateral
          perfis={perfis}
          perfilAtivo={perfilAtivo}
          sessao={sessao}
          bancos={bancos}
          tema={tema}
          temasImportados={temasImportados}
          temasEncontrados={temasEncontrados}
          conectando={conectando}
          aoEscolherTema={setIdTema}
          aoImportarTema={() => void importarTemaDeArquivo()}
          aoCarregarTemaEncontrado={(encontrado) => void carregarTemaEncontrado(encontrado)}
          aoRemoverTema={(id) => void removerTema(id)}
          aoConectar={(perfil) => void conectar(perfil)}
          aoDesconectar={() => void desconectar()}
          aoNovoPerfil={() => setModal({ aberto: true })}
          aoEditarPerfil={(perfil) => setModal({ aberto: true, perfil })}
          aoRemoverPerfil={(perfil) => void removerPerfil(perfil)}
          aoAbrirTabela={abrirTabela}
          aoRecarregarBancos={() => sessao && void carregarBancos(sessao.perfilId)}
        />

        <AreaTrabalho
          abas={abas}
          abaAtiva={abaAtiva}
          tema={tema}
          sessao={sessao}
          bancos={bancos}
          esquema={esquema}
          bancoPadrao={bancoPadrao}
          aoSelecionar={setAbaAtiva}
          aoFechar={fecharAba}
          aoNovaConsulta={novaConsulta}
          aoMudarSql={(id, texto) =>
            setAbas((lista) => lista.map((aba) => (aba.id === id ? { ...aba, sql: texto } : aba)))
          }
          aoMudarBanco={mudarBancoAba}
          aoExecutar={executarAba}
          aoCancelar={(id) => void cancelarAba(id)}
          aoExportar={(id) => void exportarAba(id)}
        />
      </div>

      <StatusBar perfil={perfilAtivo} sessao={sessao} totalAbas={abas.length} />

      {modal.aberto && (
        <ModalPerfil
          perfil={modal.perfil}
          aoSalvar={salvarPerfil}
          aoFechar={() => setModal({ aberto: false })}
        />
      )}

      {aviso && (
        <div
          className={`fixed bottom-9 right-4 z-50 max-w-md rounded-lg border px-3.5 py-2.5 text-xs shadow-xl ${
            aviso.tipo === 'erro'
              ? 'border-erro/40 bg-painel text-erro'
              : 'border-ok/40 bg-painel text-texto'
          }`}
        >
          {aviso.texto}
        </div>
      )}
    </div>
  )
}
