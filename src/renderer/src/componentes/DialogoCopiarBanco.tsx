import { useEffect, useMemo, useState, type JSX } from 'react'
import {
  AlertTriangle,
  Braces,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Loader2,
  Search,
  Table2,
  X,
  Zap
} from 'lucide-react'
import type {
  EstiloInsercao,
  ModoDump,
  ObjetoBanco,
  ProgressoDump,
  ResultadoCopiaBanco,
  TipoObjeto
} from '@shared/tipos'
import type { ChaveI18n } from '@shared/i18n'
import { desembrulhar, mensagemDe } from '../lib/api'
import { tempoRestante, textoLinhas } from '../lib/estimativa-progresso'
import { useI18n } from '../i18n'

interface ConexaoUI {
  perfilId: string
  nome: string
}

interface Props {
  perfilOrigem: string
  nomeOrigem: string
  bancoOrigem: string
  conexoes: ConexaoUI[]
  aoFechar: () => void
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

const SEPARADOR = '\u0001'
const chaveDe = (objeto: ObjetoBanco): string => `${objeto.tipo}${SEPARADOR}${objeto.nome}`

function separarChave(chave: string): { tipo: TipoObjeto; nome: string } {
  const indice = chave.indexOf(SEPARADOR)
  return { tipo: chave.slice(0, indice) as TipoObjeto, nome: chave.slice(indice + 1) }
}

export default function DialogoCopiarBanco({
  perfilOrigem,
  nomeOrigem,
  bancoOrigem,
  conexoes,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()

  const [objetos, setObjetos] = useState<ObjetoBanco[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState('')
  const [abertos, setAbertos] = useState<Set<TipoObjeto>>(
    new Set(GRUPOS.map((grupo) => grupo.tipo))
  )

  const [perfilDestino, setPerfilDestino] = useState(
    conexoes.find((conexao) => conexao.perfilId !== perfilOrigem)?.perfilId ??
      conexoes[0]?.perfilId ??
      perfilOrigem
  )
  const [bancoDestino, setBancoDestino] = useState('')
  const [bancosDestino, setBancosDestino] = useState<string[]>([])
  const [novoBanco, setNovoBanco] = useState(false)

  const [modo, setModo] = useState<ModoDump>('ambos')
  const [incluirDrop, setIncluirDrop] = useState(true)
  const [insercoes, setInsercoes] = useState<EstiloInsercao>('bulk')
  const [ignorarDefiner, setIgnorarDefiner] = useState(false)
  const [copiarTriggers, setCopiarTriggers] = useState(false)

  const [copiando, setCopiando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [progresso, setProgresso] = useState<ProgressoDump | null>(null)
  const [iniciadoEm, setIniciadoEm] = useState<number | null>(null)
  const [resultado, setResultado] = useState<ResultadoCopiaBanco | null>(null)

  useEffect(() => {
    let ativo = true
    setCarregando(true)
    setErro(null)

    desembrulhar(window.ohMySql.schema.objetos(perfilOrigem, bancoOrigem))
      .then((lista) => {
        if (!ativo) return
        setObjetos(lista)
        setSelecionados(new Set(lista.map(chaveDe)))
      })
      .catch((falha) => {
        if (ativo) setErro(mensagemDe(falha))
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })

    return () => {
      ativo = false
    }
  }, [perfilOrigem, bancoOrigem])

  useEffect(() => {
    let ativo = true

    desembrulhar(window.ohMySql.schema.bancos(perfilDestino))
      .then((lista) => {
        if (!ativo) return
        setBancosDestino(lista)

        setBancoDestino((atual) => {
          if (atual.trim()) return atual
          return perfilDestino === perfilOrigem ? `${bancoOrigem}_copia` : bancoOrigem
        })

        setNovoBanco(
          perfilDestino === perfilOrigem ||
            !lista.includes(bancoOrigem)
        )
      })
      .catch((falha) => {
        if (ativo) setErro(mensagemDe(falha))
      })

    return () => {
      ativo = false
    }
  }, [perfilDestino, perfilOrigem, bancoOrigem])

  useEffect(() => window.ohMySql.copiar.aoProgresso(setProgresso), [])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !copiando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, copiando])

  const termo = filtro.trim().toLowerCase()

  const visiveis = useMemo(
    () => objetos.filter((objeto) => !termo || objeto.nome.toLowerCase().includes(termo)),
    [objetos, termo]
  )

  function alternarObjeto(objeto: ObjetoBanco): void {
    const chave = chaveDe(objeto)
    setSelecionados((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(chave)) proximo.delete(chave)
      else proximo.add(chave)
      return proximo
    })
  }

  function alternarGrupo(tipo: TipoObjeto): void {
    const itens = objetos.filter((objeto) => objeto.tipo === tipo)
    if (itens.length === 0) return

    const todos = itens.every((objeto) => selecionados.has(chaveDe(objeto)))
    setSelecionados((atual) => {
      const proximo = new Set(atual)
      for (const objeto of itens) {
        const chave = chaveDe(objeto)
        if (todos) proximo.delete(chave)
        else proximo.add(chave)
      }
      return proximo
    })
  }

  function marcarVisiveis(marcar: boolean): void {
    setSelecionados((atual) => {
      const proximo = new Set(atual)
      for (const objeto of visiveis) {
        const chave = chaveDe(objeto)
        if (marcar) proximo.add(chave)
        else proximo.delete(chave)
      }
      return proximo
    })
  }

  function alternarAberto(tipo: TipoObjeto): void {
    setAbertos((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(tipo)) proximo.delete(tipo)
      else proximo.add(tipo)
      return proximo
    })
  }

  async function copiar(): Promise<void> {
    if (copiando) return

    setErro(null)
    setResultado(null)

    if (selecionados.size === 0) {
      setErro(t('copy.noObjects'))
      return
    }

    const database = bancoDestino.trim()
    if (!database) {
      setErro(t('copy.noDatabase'))
      return
    }

    if (
      perfilDestino === perfilOrigem &&
      database.toLowerCase() === bancoOrigem.toLowerCase()
    ) {
      setErro(t('copy.sameDatabase'))
      return
    }

    const selecionadosLista = [...selecionados].map(separarChave)

    if (modo === 'dados' && !selecionadosLista.some((item) => item.tipo === 'tabela')) {
      setErro(t('copy.dataNeedsTable'))
      return
    }

    setCopiando(true)
    setProgresso({ etapa: 'preparando' })
    setIniciadoEm(Date.now())

    try {
      const resposta = await desembrulhar(
        window.ohMySql.copiar.banco({
          perfilOrigem,
          bancoOrigem,
          perfilDestino,
          bancoDestino: database,
          selecionados: selecionadosLista,
          modo,
          incluirDrop: modo !== 'dados' && incluirDrop,
          insercoes,
          ignorarDefiner,
          copiarTriggers
        })
      )

      setResultado(resposta)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setCopiando(false)
      setCancelando(false)
      setProgresso(null)
      setIniciadoEm(null)
    }
  }

  async function cancelar(): Promise<void> {
    setCancelando(true)
    await window.ohMySql.copiar.cancelar()
  }

  const totalMarcados = selecionados.size
  const mesmoBanco =
    perfilDestino === perfilOrigem &&
    bancoDestino.trim().toLowerCase() === bancoOrigem.toLowerCase()
  const bancosDisponiveis =
    perfilDestino === perfilOrigem
      ? bancosDestino.filter((banco) => banco !== bancoOrigem)
      : bancosDestino

  const progressoTexto = (): string => {
    if (!progresso) return ''
    if (progresso.etapa === 'preparando') return t('dump.preparing')
    if (progresso.etapa === 'finalizando') return t('dump.finishing')
    if (progresso.etapa === 'cancelado') return t('dump.canceled')

    const base = t('dump.objectProgress', {
      name: progresso.objeto ?? '',
      n: progresso.indice ?? 0,
      total: progresso.total ?? 0
    })
    const partes = [base]
    const linhas = textoLinhas(
      progresso.linhas ?? 0,
      progresso.linhasTotal ?? 0,
      t
    )
    if (linhas) partes.push(linhas)
    const restante = tempoRestante(iniciadoEm, progresso, t)
    if (restante) partes.push(restante)
    return partes.join(' · ')
  }

  const caixa =
    'flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-suave'
  const alvo = conexoes.find((conexao) => conexao.perfilId === perfilDestino)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !copiando) aoFechar()
      }}
    >
      <div className="flex h-[min(92vh,760px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Copy size={17} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('copy.title')}</h2>
            <p className="truncate text-[11px] text-suave">{t('copy.subtitle')}</p>
          </div>
          <button
            onClick={aoFechar}
            disabled={copiando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto px-5 py-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:overflow-hidden">
          <section className="flex min-h-0 flex-col rounded-lg border border-borda bg-fundo/40">
            <div className="border-b border-borda px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-suave/70">
                {t('copy.source')}
              </p>
              <p className="truncate text-xs">
                <span className="text-suave">{nomeOrigem}</span>
                <span className="mx-1 text-suave/40">·</span>
                <span className="font-medium">{bancoOrigem}</span>
              </p>

              <div className="mt-2 flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <Search
                    size={12}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-suave/70"
                  />
                  <input
                    value={filtro}
                    onChange={(evento) => setFiltro(evento.target.value)}
                    placeholder={t('dump.filter')}
                    className="w-full rounded-md border border-borda bg-fundo py-1 pl-7 pr-7 text-[11px] outline-none transition focus:border-marca"
                  />
                  {filtro && (
                    <button
                      type="button"
                      onClick={() => setFiltro('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                      title={t('dump.clearFilter')}
                      aria-label={t('dump.clearFilter')}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
                <button
                  onClick={() => marcarVisiveis(true)}
                  disabled={visiveis.length === 0 || visiveis.every((o) => selecionados.has(chaveDe(o)))}
                  className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-30"
                  title={t('dump.checkAllHint')}
                >
                  {t('dump.checkAll')}
                </button>
                <button
                  onClick={() => marcarVisiveis(false)}
                  disabled={totalMarcados === 0}
                  className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-30"
                  title={t('dump.uncheckAllHint')}
                >
                  {t('dump.uncheckAll')}
                </button>
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px] text-suave/70">
                <span>{t('dump.objects')}</span>
                <span>
                  {totalMarcados}/{objetos.length}
                </span>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
              {carregando && (
                <div className="flex items-center gap-2 px-2 py-4 text-[11px] text-suave">
                  <Loader2 size={12} className="animate-spin" />
                  {t('dump.loadingObjects')}
                </div>
              )}

              {!carregando && objetos.length === 0 && (
                <p className="px-2 py-4 text-[11px] text-suave">{t('dump.noObjectsFound')}</p>
              )}

              {!carregando &&
                GRUPOS.map((grupo) => {
                  const itens = visiveis.filter((objeto) => objeto.tipo === grupo.tipo)
                  if (termo && itens.length === 0) return null

                  const marcados = itens.filter((objeto) =>
                    selecionados.has(chaveDe(objeto))
                  ).length
                  const todos = itens.length > 0 && marcados === itens.length
                  const alguns = marcados > 0 && !todos
                  const aberto = abertos.has(grupo.tipo)
                  const Icone = grupo.icone

                  return (
                    <div key={grupo.tipo} className="mb-0.5">
                      <div className="flex items-center gap-1 rounded px-1 py-0.5 hover:bg-painel2">
                        <button
                          onClick={() => alternarAberto(grupo.tipo)}
                          className="text-suave transition hover:text-texto"
                          aria-expanded={aberto}
                        >
                          {aberto ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                        </button>
                        <input
                          type="checkbox"
                          checked={todos}
                          disabled={itens.length === 0}
                          ref={(elemento) => {
                            if (elemento) elemento.indeterminate = alguns
                          }}
                          onChange={() => alternarGrupo(grupo.tipo)}
                          className="size-3 accent-[var(--marca)]"
                          aria-label={t(grupo.chave)}
                        />
                        <Icone size={12} className="shrink-0 text-marca/80" />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                          {t(grupo.chave)}
                        </span>
                        <span className="text-[10px] text-suave/60">{itens.length}</span>
                      </div>

                      {aberto && (
                        <div className="ml-6 border-l border-borda/60 pl-1">
                          {itens.map((objeto) => (
                            <label
                              key={chaveDe(objeto)}
                              className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 text-[11px] text-suave transition hover:bg-painel2 hover:text-texto"
                            >
                              <input
                                type="checkbox"
                                checked={selecionados.has(chaveDe(objeto))}
                                onChange={() => alternarObjeto(objeto)}
                                className="size-3 accent-[var(--marca)]"
                              />
                              <span className="truncate">{objeto.nome}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          </section>

          <section className="flex min-h-0 flex-col gap-3 overflow-y-auto">
            <div className="rounded-lg border border-borda p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('copy.target')}
              </p>
              <p className="mb-2 text-[10px] leading-snug text-suave/70">{t('copy.targetHint')}</p>

              <label className="mb-1 block text-[10px] uppercase tracking-wide text-suave/70">
                {t('copy.connection')}
              </label>
              <select
                value={perfilDestino}
                onChange={(evento) => {
                  setPerfilDestino(evento.target.value)
                  setBancoDestino('')
                  setBancosDestino([])
                  setNovoBanco(false)
                }}
                className="mb-3 w-full rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] text-texto outline-none transition focus:border-marca"
              >
                {conexoes.map((conexao) => (
                  <option key={conexao.perfilId} value={conexao.perfilId}>
                    {conexao.nome}
                    {conexao.perfilId === perfilOrigem ? ` (${t('copy.sameServer')})` : ''}
                  </option>
                ))}
              </select>

              <label className="mb-1 block text-[10px] uppercase tracking-wide text-suave/70">
                {t('copy.database')}
              </label>
              <select
                value={novoBanco ? '__novo__' : bancoDestino}
                onChange={(evento) => {
                  if (evento.target.value === '__novo__') {
                    setNovoBanco(true)
                    setBancoDestino((atual) =>
                      !atual.trim() || bancosDestino.includes(atual)
                        ? `${bancoOrigem}_copia`
                        : atual
                    )
                  } else {
                    setNovoBanco(false)
                    setBancoDestino(evento.target.value)
                  }
                }}
                className="w-full rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] text-texto outline-none transition focus:border-marca"
              >
                {bancosDisponiveis.map((banco) => (
                  <option key={banco} value={banco}>
                    {banco}
                  </option>
                ))}
                <option value="__novo__">{t('copy.newDatabase')}</option>
              </select>

              {novoBanco && (
                <input
                  autoFocus
                  value={bancoDestino}
                  onChange={(evento) => setBancoDestino(evento.target.value)}
                  placeholder={t('copy.databasePlaceholder')}
                  className="mt-2 w-full rounded-md border border-borda bg-fundo px-2 py-1.5 text-[11px] text-texto outline-none transition focus:border-marca"
                />
              )}

              {mesmoBanco ? (
                <p className="mt-1 text-[10px] text-erro">{t('copy.sameDatabase')}</p>
              ) : (
                <p className="mt-1 text-[10px] text-suave/60">{t('copy.databaseHint')}</p>
              )}
              {alvo && <p className="mt-1 truncate text-[10px] text-suave/70">{alvo.nome}</p>}
            </div>

            <div className="rounded-lg border border-borda p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('dump.mode')}
              </p>
              <div className="space-y-1.5">
                {(
                  [
                    ['ambos', 'dump.structureAndData'],
                    ['estrutura', 'dump.structureOnly'],
                    ['dados', 'dump.dataOnly']
                  ] as const
                ).map(([valor, chave]) => (
                  <label key={valor} className={caixa}>
                    <input
                      type="radio"
                      name="modo-copia"
                      checked={modo === valor}
                      onChange={() => setModo(valor)}
                      className="mt-0.5 accent-[var(--marca)]"
                    />
                    {t(chave)}
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-borda p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('dump.options')}
              </p>
              <div className="space-y-1.5">
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={incluirDrop}
                    disabled={modo === 'dados'}
                    onChange={(evento) => setIncluirDrop(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('copy.drop')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={insercoes === 'bulk'}
                    onChange={(evento) =>
                      setInsercoes(evento.target.checked ? 'bulk' : 'linha')
                    }
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('copy.bulk')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={ignorarDefiner}
                    onChange={(evento) => setIgnorarDefiner(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('copy.definer')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={copiarTriggers}
                    onChange={(evento) => setCopiarTriggers(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-texto">{t('copy.triggers')}</span>
                    <span className="block text-[10px] text-suave/70">
                      {t('copy.triggersHint')}
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </section>
        </div>

        {(erro || copiando || resultado) && (
          <div className="border-t border-borda px-5 py-2">
            {erro && (
              <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                {erro}
              </p>
            )}

            {copiando && (
              <div className="flex items-center gap-2 text-[11px] text-suave">
                <Loader2 size={13} className="animate-spin text-marca" />
                <span className="min-w-0 flex-1 truncate">
                  {progressoTexto() || t('copy.preparing')}
                </span>
                <button
                  onClick={() => void cancelar()}
                  disabled={cancelando}
                  className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-erro hover:text-erro disabled:opacity-50"
                >
                  {cancelando ? t('dump.canceling') : t('copy.cancelCopy')}
                </button>
              </div>
            )}

            {resultado && !resultado.cancelado && (
              <div className="rounded-md border border-ok/40 bg-ok/10 px-3 py-2 text-[11px] text-ok">
                <p className="flex items-center gap-1.5">
                  <Check size={12} />
                  {t('copy.completed', {
                    objetos: resultado.objetos,
                    linhas: resultado.linhas.toLocaleString()
                  })}
                </p>
                {resultado.avisos.length > 0 && (
                  <div className="mt-1 text-alerta">
                    <p className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle size={11} /> {t('copy.warnings')}
                    </p>
                    <ul className="ml-4 list-disc">
                      {resultado.avisos.map((aviso, indice) => (
                        <li key={indice}>{aviso}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {resultado?.cancelado && !erro && (
              <p className="text-[11px] text-suave">{t('copy.canceled')}</p>
            )}
          </div>
        )}

        <footer className="flex items-center justify-between border-t border-borda bg-painel2/40 px-5 py-3">
          <p className="max-w-[55%] text-[10px] text-suave/70">{t('copy.destinationHint')}</p>
          <div className="flex items-center gap-2">
            <button
              onClick={aoFechar}
              disabled={copiando}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
            >
              {t('form.cancel')}
            </button>
            <button
              onClick={() => void copiar()}
              disabled={copiando || carregando || totalMarcados === 0 || mesmoBanco}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
            >
              {copiando ? <Loader2 size={13} className="animate-spin" /> : <Copy size={13} />}
              {copiando ? t('copy.copying') : t('copy.copy')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
