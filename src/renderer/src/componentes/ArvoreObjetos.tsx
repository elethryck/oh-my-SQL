import { useCallback, useMemo, useState, type JSX } from 'react'
import {
  Braces,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Database,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Table2,
  Zap
} from 'lucide-react'
import type { ObjetoBanco, TipoObjeto } from '@shared/tipos'
import { desembrulhar, mensagemDe } from '../lib/api'

interface Props {
  perfilId: string
  bancos: string[]
  bancoSelecionado: string | null
  aoSelecionarBanco: (banco: string) => void
  aoAbrirTabela: (banco: string, tabela: string) => void
  aoAbrirDefinicao: (banco: string, objeto: ObjetoBanco) => void
  aoRecarregarBancos: () => void
}

interface Grupo {
  tipo: TipoObjeto
  titulo: string
  icone: typeof Table2
}

const GRUPOS: Grupo[] = [
  { tipo: 'tabela', titulo: 'Tabelas', icone: Table2 },
  { tipo: 'view', titulo: 'Views', icone: Eye },
  { tipo: 'procedimento', titulo: 'Procedimentos', icone: Braces },
  { tipo: 'funcao', titulo: 'Funções', icone: Braces },
  { tipo: 'trigger', titulo: 'Triggers', icone: Zap },
  { tipo: 'evento', titulo: 'Eventos', icone: CalendarClock }
]

const ESQUEMAS_SISTEMA = new Set(['information_schema', 'performance_schema', 'mysql', 'sys'])

export default function ArvoreObjetos({
  perfilId,
  bancos,
  bancoSelecionado,
  aoSelecionarBanco,
  aoAbrirTabela,
  aoAbrirDefinicao,
  aoRecarregarBancos
}: Props): JSX.Element {
  const [bancosAbertos, setBancosAbertos] = useState<Set<string>>(new Set())
  const [gruposAbertos, setGruposAbertos] = useState<Set<string>>(new Set())
  const [objetos, setObjetos] = useState<Record<string, ObjetoBanco[]>>({})
  const [carregando, setCarregando] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(
    async (banco: string): Promise<ObjetoBanco[]> => {
      setCarregando((atual) => new Set(atual).add(banco))
      setErro(null)

      try {
        const lista = await desembrulhar(window.ohMySql.schema.objetos(perfilId, banco))
        setObjetos((atual) => ({ ...atual, [banco]: lista }))
        return lista
      } catch (falha) {
        setErro(mensagemDe(falha))
        return []
      } finally {
        setCarregando((atual) => {
          const proximo = new Set(atual)
          proximo.delete(banco)
          return proximo
        })
      }
    },
    [perfilId]
  )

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

  function selecionarBanco(banco: string): void {
    aoSelecionarBanco(banco)

    // Selecionar também abre a base, se estiver recolhida.
    if (!bancosAbertos.has(banco)) void alternarBanco(banco)
  }

  function alternarGrupo(banco: string, tipo: TipoObjeto): void {
    const chave = `${banco}:${tipo}`
    setGruposAbertos((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(chave)) proximo.delete(chave)
      else proximo.add(chave)
      return proximo
    })
  }

  const termo = filtro.trim().toLowerCase()

  const visiveis = useMemo(() => {
    return bancos.filter((banco) => {
      if (!termo) return true
      if (banco.toLowerCase().includes(termo)) return true
      return (objetos[banco] ?? []).some((objeto) => objeto.nome.toLowerCase().includes(termo))
    })
  }, [bancos, objetos, termo])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <div className="relative flex-1">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-suave/70" />
          <input
            value={filtro}
            onChange={(evento) => setFiltro(evento.target.value)}
            placeholder="Filtrar objetos"
            className="w-full rounded-md border border-borda bg-fundo py-1 pl-7 pr-2 text-[11px] outline-none transition focus:border-marca"
          />
        </div>
        <button
          onClick={aoRecarregarBancos}
          className="rounded-md border border-borda p-1.5 text-suave transition hover:border-marca hover:text-texto"
          title="Recarregar bancos"
        >
          <RefreshCw size={12} />
        </button>
      </div>

      {erro && (
        <p className="mx-2 mb-1 rounded border border-erro/40 bg-erro/10 px-2 py-1 text-[11px] text-erro">
          {erro}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {visiveis.length === 0 && (
          <p className="px-3 py-4 text-[11px] text-suave">Nenhum banco encontrado.</p>
        )}

        {visiveis.map((banco) => {
          const aberto = bancosAbertos.has(banco)
          const lista = objetos[banco] ?? []
          const sistema = ESQUEMAS_SISTEMA.has(banco.toLowerCase())

          return (
            <div key={banco}>
              <div
                className={`group flex items-center border-l-2 transition ${
                  bancoSelecionado === banco
                    ? 'border-l-marca bg-selecao'
                    : 'border-l-transparent hover:bg-painel2'
                }`}
              >
                <button
                  onClick={() => void alternarBanco(banco)}
                  className="shrink-0 py-1 pl-1.5 pr-0.5 text-suave transition hover:text-texto"
                  title={aberto ? 'Recolher base' : 'Expandir base'}
                  aria-expanded={aberto}
                >
                  {aberto ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>

                <button
                  onClick={() => selecionarBanco(banco)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 py-1 pr-2 text-left text-xs"
                  title={`Usar ${banco} nas instruções`}
                >
                  <Database
                    size={13}
                    className={sistema ? 'shrink-0 text-suave/60' : 'shrink-0 text-marca'}
                  />
                  <span
                    className={`truncate ${sistema ? 'text-suave/80' : ''} ${
                      bancoSelecionado === banco ? 'font-medium' : ''
                    }`}
                  >
                    {banco}
                  </span>
                  {carregando.has(banco) && (
                    <Loader2 size={11} className="ml-auto animate-spin text-suave" />
                  )}
                  {!carregando.has(banco) && lista.length > 0 && (
                    <span className="ml-auto text-[10px] text-suave/60">{lista.length}</span>
                  )}
                </button>
              </div>

              {aberto && (
                <div className="mb-1 ml-[15px] border-l border-borda pl-1">
                  {carregando.has(banco) && lista.length === 0 && (
                    <p className="px-2 py-1 text-[11px] text-suave">Carregando…</p>
                  )}

                  {GRUPOS.map(({ tipo, titulo, icone: Icone }) => {
                    const doTipo = lista.filter((objeto) => objeto.tipo === tipo)
                    const itens = termo
                      ? doTipo.filter((objeto) => objeto.nome.toLowerCase().includes(termo))
                      : doTipo

                    // Ao filtrar, esconde grupos sem correspondência e abre os demais.
                    if (termo && itens.length === 0) return null

                    const chave = `${banco}:${tipo}`
                    const grupoAberto = termo ? itens.length > 0 : gruposAbertos.has(chave)
                    const vazio = doTipo.length === 0

                    return (
                      <div key={tipo}>
                        <button
                          onClick={() => alternarGrupo(banco, tipo)}
                          className={`flex w-full items-center gap-1.5 px-2 py-[3px] text-left text-[11px] transition hover:bg-painel2 ${
                            vazio ? 'text-suave/50' : 'text-suave'
                          }`}
                          aria-expanded={grupoAberto}
                          disabled={vazio}
                        >
                          {grupoAberto ? (
                            <ChevronDown size={11} className="shrink-0" />
                          ) : (
                            <ChevronRight size={11} className="shrink-0" />
                          )}
                          <Icone size={12} className="shrink-0" />
                          <span className="truncate font-medium">{titulo}</span>
                          <span className="ml-auto text-[10px] text-suave/60">{doTipo.length}</span>
                        </button>

                        {grupoAberto && (
                          <div className="ml-[18px] border-l border-borda/70 pl-1">
                            {itens.map((objeto) => {
                              const abreDados = objeto.tipo === 'tabela' || objeto.tipo === 'view'

                              return (
                                <button
                                  key={`${tipo}:${objeto.nome}`}
                                  onDoubleClick={() =>
                                    abreDados
                                      ? aoAbrirTabela(banco, objeto.nome)
                                      : aoAbrirDefinicao(banco, objeto)
                                  }
                                  className="flex w-full items-center gap-1.5 rounded px-2 py-[3px] text-left text-[11.5px] transition hover:bg-painel2"
                                  title={
                                    abreDados
                                      ? `${banco}.${objeto.nome} — duplo clique para ver os dados`
                                      : `${banco}.${objeto.nome} — duplo clique para ver a definição`
                                  }
                                >
                                  <Icone size={11} className="shrink-0 text-suave/70" />
                                  <span className="truncate">{objeto.nome}</span>
                                  {objeto.linhasAproximadas !== undefined && (
                                    <span className="ml-auto shrink-0 text-[10px] text-suave/50">
                                      {objeto.linhasAproximadas.toLocaleString('pt-BR')}
                                    </span>
                                  )}
                                </button>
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
    </div>
  )
}
