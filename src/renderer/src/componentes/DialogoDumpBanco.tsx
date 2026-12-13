import { useEffect, useMemo, useState, type JSX } from 'react'
import {
  AlertTriangle,
  Braces,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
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
  ResultadoDump,
  TipoObjeto
} from '@shared/tipos'
import type { ChaveI18n } from '@shared/i18n'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  perfilId: string
  banco: string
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
  return {
    tipo: chave.slice(0, indice) as TipoObjeto,
    nome: chave.slice(indice + 1)
  }
}

export default function DialogoDumpBanco({ perfilId, banco, aoFechar }: Props): JSX.Element {
  const { t } = useI18n()

  const [objetos, setObjetos] = useState<ObjetoBanco[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState('')
  const [abertos, setAbertos] = useState<Set<TipoObjeto>>(
    new Set(GRUPOS.map((grupo) => grupo.tipo))
  )

  const [modo, setModo] = useState<ModoDump>('ambos')
  const [incluirCreateDatabase, setIncluirCreateDatabase] = useState(true)
  const [incluirUse, setIncluirUse] = useState(true)
  const [incluirDrop, setIncluirDrop] = useState(true)
  const [fkChecks, setFkChecks] = useState(true)
  const [insercoes, setInsercoes] = useState<EstiloInsercao>('bulk')
  const [ignorarDefiner, setIgnorarDefiner] = useState(false)
  const [converterBlobHex, setConverterBlobHex] = useState(false)
  const [incluirVersao, setIncluirVersao] = useState(true)

  const [usarMaxPacket, setUsarMaxPacket] = useState(true)
  const [maxPacketMb, setMaxPacketMb] = useState('64')

  const [exportando, setExportando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  /** Início da exportação, para calcular a taxa e o tempo restante. */
  const [iniciadoEm, setIniciadoEm] = useState<number | null>(null)
  const [progresso, setProgresso] = useState<ProgressoDump | null>(null)
  const [resultado, setResultado] = useState<ResultadoDump | null>(null)

  useEffect(() => {
    let ativo = true
    setCarregando(true)
    setErro(null)

    // Rotinas, triggers e eventos não vêm de schema.objetos (SHOW FULL
    // TABLES): sem o union com complementos, o dump só listava tabelas/views.
    Promise.all([
      desembrulhar(window.ohMySql.schema.objetos(perfilId, banco)),
      desembrulhar(window.ohMySql.schema.complementos(perfilId, banco)).catch(
        () => [] as ObjetoBanco[]
      )
    ])
      .then(([tabelasViews, complementos]) => {
        if (!ativo) return
        const vistos = new Set<string>()
        const lista = [...tabelasViews, ...complementos].filter((objeto) => {
          const chave = chaveDe(objeto)
          if (vistos.has(chave)) return false
          vistos.add(chave)
          return true
        })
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
  }, [perfilId, banco])

  useEffect(() => window.ohMySql.dump.aoProgresso(setProgresso), [])

  // Opções lembradas da última execução (config.json).
  useEffect(() => {
    let ativo = true
    desembrulhar(window.ohMySql.config.obter())
      .then((config) => {
        if (!ativo) return
        const salvas = config?.dumpOpcoes
        if (!salvas) return
        setModo(salvas.modo)
        setInsercoes(salvas.insercoes)
        setIncluirCreateDatabase(salvas.incluirCreateDatabase)
        setIncluirUse(salvas.incluirUse)
        setIncluirDrop(salvas.incluirDrop)
        setFkChecks(salvas.fkChecks)
        setIgnorarDefiner(salvas.ignorarDefiner)
        setConverterBlobHex(salvas.converterBlobHex)
        setIncluirVersao(salvas.incluirVersao)
        setUsarMaxPacket(salvas.usarMaxPacket)
        setMaxPacketMb(salvas.maxPacketMb)
      })
      .catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [])

  // Persiste as opções atuais (chamado ao iniciar uma exportação).
  function lembrarOpcoes(): void {
    void window.ohMySql.config
      .definir({
        dumpOpcoes: {
          modo,
          insercoes,
          incluirCreateDatabase,
          incluirUse,
          incluirDrop,
          fkChecks,
          ignorarDefiner,
          converterBlobHex,
          incluirVersao,
          usarMaxPacket,
          maxPacketMb
        }
      })
      .catch(() => undefined)
  }

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !exportando) aoFechar()
    }

    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar, exportando])

  const termo = filtro.trim().toLowerCase()

  const visiveis = useMemo(
    () =>
      objetos.filter(
        (objeto) => !termo || objeto.nome.toLowerCase().includes(termo)
      ),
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
    const itens = visiveis.filter((objeto) => objeto.tipo === tipo)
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

  async function exportar(): Promise<void> {
    if (exportando) return
    setErro(null)
    setResultado(null)

    if (selecionados.size === 0) {
      setErro(t('dump.noObjects'))
      return
    }

    const selecionadosLista = [...selecionados].map(separarChave)

    if (modo === 'dados' && !selecionadosLista.some((item) => item.tipo === 'tabela')) {
      setErro(t('dump.dataNeedsTable'))
      return
    }

    const mb = Number(maxPacketMb)
    if (usarMaxPacket && (!Number.isFinite(mb) || mb <= 0)) {
      setErro(t('dump.invalidPacket'))
      return
    }

    lembrarOpcoes()
    setExportando(true)
    setIniciadoEm(Date.now())
    setProgresso({ etapa: 'preparando' })

    try {
      const resposta = await desembrulhar(
        window.ohMySql.dump.banco({
          perfilId,
          banco,
          opcoes: {
            modo,
            selecionados: selecionadosLista,
            incluirCreateDatabase,
            incluirUse,
            incluirDrop,
            insercoes,
            fkChecks,
            ignorarDefiner,
            converterBlobHex,
            incluirVersao,
            maxAllowedPacketMb: usarMaxPacket ? mb : null
          }
        })
      )

      setResultado(resposta)
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      setExportando(false)
      setCancelando(false)
      setIniciadoEm(null)
      setProgresso(null)
    }
  }

  async function cancelar(): Promise<void> {
    setCancelando(true)
    await window.ohMySql.dump.cancelar()
  }

  const totalVisiveis = visiveis.length
  const totalMarcados = visiveis.filter((objeto) => selecionados.has(chaveDe(objeto))).length

  function formatarDuracao(segundos: number): string {
    const total = Math.max(0, Math.round(segundos))
    if (total < 60) return `${total}s`
    const minutos = Math.floor(total / 60)
    if (minutos < 60) return `${minutos} min`
    const horas = Math.floor(minutos / 60)
    const resto = minutos % 60
    return resto > 0 ? `${horas} h ${resto} min` : `${horas} h`
  }

  /**
   * Tempo restante: por linhas quando há estimativa (modo com dados) e por
   * objetos no modo só estrutura. A taxa vem do tempo decorrido real.
   */
  const tempoRestante = (): string | null => {
    if (!iniciadoEm || !progresso) return null
    const decorrido = (Date.now() - iniciadoEm) / 1000
    if (decorrido < 3) return null

    const totalLinhas = progresso.linhasTotal ?? 0
    const feitas = progresso.linhas ?? 0
    if (totalLinhas > 0 && feitas > 0) {
      if (feitas >= totalLinhas) return null
      const restante = ((totalLinhas - feitas) / feitas) * decorrido
      return restante < 60
        ? t('dump.etaLessThanMinute')
        : t('dump.eta', { tempo: formatarDuracao(restante) })
    }

    const totalObjetos = progresso.total ?? 0
    const indice = progresso.indice ?? 0
    if (totalObjetos > 0 && indice > 0 && indice < totalObjetos) {
      const restante = ((totalObjetos - indice) / indice) * decorrido
      return t('dump.eta', { tempo: formatarDuracao(restante) })
    }
    return null
  }

  const progressoTexto = (): string => {
    if (!progresso) return ''
    if (progresso.etapa === 'preparando') return t('dump.preparing')
    if (progresso.etapa === 'consultando') {
      return t('dump.readingTable', { name: progresso.objeto ?? '' })
    }
    if (progresso.etapa === 'finalizando') return t('dump.finishing')
    if (progresso.etapa === 'cancelado') return t('dump.canceled')

    const nome = progresso.objeto ?? ''
    const base = t('dump.objectProgress', {
      name: nome,
      n: progresso.indice ?? 0,
      total: progresso.total ?? 0
    })
    const partes = [base]
    if (progresso.linhas) {
      const totalLinhas = progresso.linhasTotal ?? 0
      // InnoDB pode subestimar TABLE_ROWS; se a contagem real passar da
      // estimativa, mostra só o número de linhas (sem "de ~total").
      partes.push(
        totalLinhas > (progresso.linhas ?? 0)
          ? t('dump.rowsOf', {
              n: progresso.linhas.toLocaleString(),
              total: totalLinhas.toLocaleString()
            })
          : t('dump.rowsProgress', { n: progresso.linhas.toLocaleString() })
      )
    }
    const restante = tempoRestante()
    if (restante) partes.push(restante)
    if (progresso.bytes) {
      partes.push(`${(progresso.bytes / (1024 * 1024)).toFixed(1)} MB`)
    }
    return partes.join(' · ')
  }

  const caixa =
    'flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-suave'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !exportando) aoFechar()
      }}
    >
      <div className="flex h-[min(92vh,760px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center gap-2.5 border-b border-borda px-5 py-3">
          <Download size={17} className="text-marca" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t('dump.title')}</h2>
            <p className="truncate text-[11px] text-suave">
              {banco} · {t('dump.exportAs')}
            </p>
          </div>
          <button
            onClick={aoFechar}
            disabled={exportando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto px-5 py-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:overflow-hidden">
          <section className="flex min-h-0 flex-col rounded-lg border border-borda bg-fundo/40">
            <div className="border-b border-borda px-3 py-2">
              <div className="mb-2 flex items-center gap-1.5">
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
                  disabled={totalVisiveis === 0 || totalMarcados === totalVisiveis}
                  className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-30"
                  title={t('dump.checkAllHint')}
                >
                  {t('dump.checkAll')}
                </button>
                <button
                  onClick={() => setSelecionados(new Set())}
                  disabled={selecionados.size === 0}
                  className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-30"
                  title={t('dump.clearAllHint')}
                >
                  {t('dump.uncheckAll')}
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px] text-suave/70">
                <span>{t('dump.objects')}</span>
                <span>
                  {t('dump.selectedOf', {
                    n: selecionados.size,
                    total: objetos.length
                  })}
                  {termo ? ` · ${totalMarcados}/${totalVisiveis}` : ''}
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
                          disabled={exportando || itens.length === 0}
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
                                  disabled={exportando}
                                onChange={() => alternarObjeto(objeto)}
                                className="size-3 accent-[var(--marca)]"
                              />
                              <span className="truncate">{objeto.nome}</span>
                            </label>
                          ))}
                          {itens.length === 0 && (
                            <p className="px-1 py-0.5 text-[10px] text-suave/50">
                              {t('dump.groupEmpty')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          </section>

          <section className="flex min-h-0 flex-col gap-3 overflow-y-auto">
            <div className="rounded-lg border border-borda p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('dump.mode')}
              </p>
              <div className="space-y-1.5">
                {(
                  [
                    ['estrutura', 'dump.structureOnly'],
                    ['dados', 'dump.dataOnly'],
                    ['ambos', 'dump.structureAndData']
                  ] as const
                ).map(([valor, chave]) => (
                  <label key={valor} className={caixa}>
                    <input
                      type="radio"
                      name="modo-dump"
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
                    checked={incluirCreateDatabase}
                    onChange={(evento) => setIncluirCreateDatabase(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.createDatabase')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={incluirUse}
                    onChange={(evento) => setIncluirUse(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.use')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={incluirDrop}
                    onChange={(evento) => setIncluirDrop(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.drop')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={fkChecks}
                    onChange={(evento) => setFkChecks(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.fk')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={ignorarDefiner}
                    onChange={(evento) => setIgnorarDefiner(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.definer')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={converterBlobHex}
                    onChange={(evento) => setConverterBlobHex(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.blobHex')}
                </label>
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={incluirVersao}
                    onChange={(evento) => setIncluirVersao(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.version')}
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-borda p-3">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-suave">
                {t('dump.inserts')}
              </p>
              <div className="space-y-1.5">
                <label className={caixa}>
                  <input
                    type="radio"
                    name="insercoes-dump"
                    checked={insercoes === 'linha'}
                    onChange={() => setInsercoes('linha')}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.rowByRow')}
                </label>
                <label className={caixa}>
                  <input
                    type="radio"
                    name="insercoes-dump"
                    checked={insercoes === 'bulk'}
                    onChange={() => setInsercoes('bulk')}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  {t('dump.bulk')}
                </label>
              </div>

              <div className="mt-3 border-t border-borda/60 pt-2">
                <label className={caixa}>
                  <input
                    type="checkbox"
                    checked={usarMaxPacket}
                    onChange={(evento) => setUsarMaxPacket(evento.target.checked)}
                    className="mt-0.5 accent-[var(--marca)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-texto">{t('dump.maxPacket')}</span>
                    <span className="block text-[10px] text-suave/70">
                      {t('dump.maxPacketHint')}
                    </span>
                  </span>
                </label>
                <div className="mt-2 flex items-center gap-2 pl-5">
                  <input
                    value={maxPacketMb}
                    onChange={(evento) =>
                      setMaxPacketMb(evento.target.value.replace(/[^0-9]/g, ''))
                    }
                    disabled={!usarMaxPacket}
                    inputMode="numeric"
                    className="w-20 rounded-md border border-borda bg-fundo px-2 py-1 text-right text-[11px] outline-none transition focus:border-marca disabled:opacity-40"
                  />
                  <span className="text-[10px] text-suave">{t('dump.maxPacketUnit')}</span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {(erro || exportando || resultado) && (
          <div className="border-t border-borda px-5 py-2">
            {erro && (
              <p className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                {erro}
              </p>
            )}

            {exportando && (
              <div className="flex items-center gap-2 text-[11px] text-suave">
                <Loader2 size={13} className="animate-spin text-marca" />
                <span className="min-w-0 flex-1 truncate">
                  {progressoTexto() || t('dump.preparing')}
                </span>
                <button
                  onClick={() => void cancelar()}
                  disabled={cancelando}
                  className="rounded border border-borda px-2 py-1 text-[10px] text-suave transition hover:border-erro hover:text-erro disabled:opacity-50"
                >
                  {cancelando ? t('dump.canceling') : t('dump.cancelDump')}
                </button>
              </div>
            )}

            {resultado?.caminho && (
              <div className="rounded-md border border-ok/40 bg-ok/10 px-3 py-2 text-[11px] text-ok">
                <p className="flex items-center gap-1.5">
                  <Check size={12} />
                  {t('dump.saved', { path: resultado.caminho })}
                </p>
                {resultado.avisos.length > 0 && (
                  <div className="mt-1 text-alerta">
                    <p className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle size={11} /> {t('dump.warnings')}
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
              <p className="text-[11px] text-suave">
                {resultado.parcial && resultado.caminho
                  ? t('dump.canceledKept', { path: resultado.caminho })
                  : t('dump.canceled')}
              </p>
            )}
          </div>
        )}

        <footer className="flex items-center justify-between border-t border-borda bg-painel2/40 px-5 py-3">
          <p className="max-w-[50%] text-[10px] text-suave/70">{t('dump.destinationHint')}</p>
          <div className="flex items-center gap-2">
            <button
              onClick={aoFechar}
              disabled={exportando}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
            >
              {t('form.cancel')}
            </button>
            <button
              onClick={() => void exportar()}
              disabled={exportando || carregando || totalMarcados === 0}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
            >
              {exportando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {exportando ? t('dump.exporting') : t('dump.export')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
