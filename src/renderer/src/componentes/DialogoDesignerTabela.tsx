import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowDownAZ,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Code2,
  Columns3,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Settings2,
  Trash2,
  X
} from 'lucide-react'
import type {
  AcaoReferencial,
  ColunaDesign,
  EstruturaDesign,
  IndiceDesign,
  ParteIndice,
  ChaveEstrangeiraDesign
} from '@shared/tipos'
import type { ChaveI18n } from '@shared/i18n'
import { gerarAlter, gerarCreate, validarDesign } from '@shared/designer-sql'
import type { AbaDesigner, OpcoesDesignerTabela } from '../tipos-ui'
import { desembrulhar, mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'

interface Props {
  perfilId: string
  banco: string
  tabela?: string
  opcoes?: OpcoesDesignerTabela
  charsetPadrao?: string
  /** Versão do servidor, para filtrar tipos (json em 5.5/MariaDB antigo). */
  versaoServidor?: string
  aoConcluir: (tabela: string) => void
  aoFechar: () => void
}

type Aba = AbaDesigner

function criarIndicePadrao(
  indices: IndiceDesign[],
  colunas: ColunaDesign[]
): IndiceDesign {
  let numero = indices.length + 1
  while (indices.some((indice) => indice.nome === `idx_${numero}`)) numero += 1

  return {
    nome: `idx_${numero}`,
    partes: colunas[0] ? [{ coluna: colunas[0].nome }] : [],
    unico: false
  }
}

const ERROS: Record<string, ChaveI18n> = {
  tableName: 'designer.err.tableName',
  noColumns: 'designer.err.noColumns',
  columnName: 'designer.err.columnName',
  duplicateColumn: 'designer.err.duplicateColumn',
  columnType: 'designer.err.columnType',
  multipleAutoIncrement: 'designer.err.multipleAutoIncrement',
  autoIncrementNeedsKey: 'designer.err.autoIncrementNeedsKey',
  primaryKeyMissing: 'designer.err.primaryKeyMissing',
  indexName: 'designer.err.indexName',
  duplicateIndex: 'designer.err.duplicateIndex',
  indexNoColumns: 'designer.err.indexNoColumns',
  indexColumnMissing: 'designer.err.indexColumnMissing',
  indexExpression: 'designer.err.indexExpression',
  indexPrefix: 'designer.err.indexPrefix',
  indexPrefixType: 'designer.err.indexPrefixType',
  indexPrefixExpression: 'designer.err.indexPrefixExpression',
  indexExpressionVersion: 'designer.err.indexExpressionVersion',
  indexExpressionMariaDb: 'designer.err.indexExpressionMariaDb',
  foreignKeyName: 'designer.err.foreignKeyName',
  duplicateForeignKey: 'designer.err.duplicateForeignKey',
  foreignKeyNoColumns: 'designer.err.foreignKeyNoColumns',
  foreignKeyColumnMissing: 'designer.err.foreignKeyColumnMissing',
  foreignKeyTable: 'designer.err.foreignKeyTable',
  foreignKeyRefColumns: 'designer.err.foreignKeyRefColumns',
  charset: 'designer.err.charset',
  collation: 'designer.err.collation',
  engine: 'designer.err.engine',
  noChanges: 'designer.err.noChanges'
}

function clonar(estrutura: EstruturaDesign): EstruturaDesign {
  return JSON.parse(JSON.stringify(estrutura)) as EstruturaDesign
}

function novaEstrutura(
  banco: string,
  charset = 'utf8mb4'
): EstruturaDesign {
  return {
    banco,
    tabela: '',
    colunas: [
      {
        nome: 'id',
        tipo: 'int',
        nulo: false,
        padrao: '',
        autoIncremento: true,
        comentario: '',
        chavePrimaria: true
      }
    ],
    indices: [],
    chaves: [],
    opcoes: {
      motor: 'InnoDB',
      charset,
      collation: `${charset}_general_ci`,
      comentario: ''
    }
  }
}

import {
  aceitaParametro,
  montarParametroEnum,
  montarTipo,
  separarTipo,
  separarValoresEnum,
  tiposDisponiveis,
  validarTipo
} from '@shared/designer-tipo'

const INTEIROS = new Set([
  'tinyint',
  'smallint',
  'mediumint',
  'int',
  'bigint',
  'decimal',
  'float',
  'double'
])

const entrada =
  'h-7 w-full min-w-0 rounded border border-borda bg-fundo px-1.5 text-[11px] text-texto outline-none transition focus:border-marca'

/** Editor de valores de ENUM/SET (lista, ordem e inclusão/substituição). */
function EditorValoresEnum({
  tipo,
  valoresIniciais,
  aoConfirmar,
  aoFechar
}: {
  tipo: 'enum' | 'set'
  valoresIniciais: string[]
  aoConfirmar: (valores: string[]) => void
  aoFechar: () => void
}): JSX.Element {
  const { t } = useI18n()
  const [valores, setValores] = useState<string[]>(valoresIniciais)
  const [selecionado, setSelecionado] = useState<number | null>(
    valoresIniciais.length > 0 ? 0 : null
  )
  const [entrada, setEntrada] = useState('')
  const entradaRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    entradaRef.current?.focus()
  }, [])

  function adicionar(): void {
    if (entrada.length === 0) return
    const proximo = [...valores, entrada]
    setValores(proximo)
    setSelecionado(proximo.length - 1)
    setEntrada('')
    entradaRef.current?.focus()
  }

  function substituir(): void {
    if (selecionado === null || entrada.length === 0) return
    setValores(valores.map((valor, indice) => (indice === selecionado ? entrada : valor)))
    setEntrada('')
    entradaRef.current?.focus()
  }

  function remover(): void {
    if (selecionado === null) return
    const proximo = valores.filter((_, indice) => indice !== selecionado)
    setValores(proximo)
    setSelecionado(proximo.length === 0 ? null : Math.min(selecionado, proximo.length - 1))
  }

  function mover(direcao: -1 | 1): void {
    if (selecionado === null) return
    const destino = selecionado + direcao
    if (destino < 0 || destino >= valores.length) return
    const proximo = [...valores]
    ;[proximo[selecionado], proximo[destino]] = [proximo[destino], proximo[selecionado]]
    setValores(proximo)
    setSelecionado(destino)
  }

  const conteudo = (
    <div
      data-editor-valores={tipo}
      role="dialog"
      aria-modal="true"
      aria-label={t('designer.enumTitle', { tipo: tipo.toUpperCase() })}
      className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) {
          evento.stopPropagation()
          aoFechar()
        }
      }}
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault()
          evento.stopPropagation()
          aoFechar()
        }
      }}
    >
      <div className="flex w-full max-w-md flex-col rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex items-center justify-between border-b border-borda px-4 py-2.5">
          <h3 className="text-xs font-semibold">
            {t('designer.enumTitle', { tipo: tipo.toUpperCase() })}
          </h3>
          <button
            type="button"
            onClick={aoFechar}
            className="rounded p-1 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.cancel')}
          >
            <X size={14} />
          </button>
        </header>

        <div className="p-4">
          <p className="mb-2 text-[10px] text-suave/80">{t('designer.enumHint')}</p>
          <div className="flex gap-1.5">
            <div className="h-44 min-w-0 flex-1 overflow-auto rounded-md border border-borda bg-fundo p-1">
              {valores.length === 0 ? (
                <p className="px-1 py-2 text-[11px] text-suave/70">
                  {t('designer.enumEmpty')}
                </p>
              ) : (
                <ul role="listbox" aria-label={t('designer.enumTitle', { tipo: tipo.toUpperCase() })}>
                  {valores.map((valor, indice) => (
                    <li key={indice}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selecionado === indice}
                        data-enum-item={indice}
                        onClick={() => setSelecionado(indice)}
                        onDoubleClick={() => {
                          setSelecionado(indice)
                          setEntrada(valor)
                          entradaRef.current?.focus()
                        }}
                        title={valor}
                        className={`flex h-6 w-full items-center rounded px-1.5 text-left font-mono text-[11px] transition ${
                          selecionado === indice
                            ? 'bg-marca/20 text-texto ring-1 ring-inset ring-marca/60'
                            : 'text-suave hover:bg-painel2 hover:text-texto'
                        }`}
                      >
                        <span className="truncate">{valor}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex shrink-0 flex-col gap-1">
              <button
                type="button"
                data-enum-up
                onClick={() => mover(-1)}
                disabled={selecionado === null || selecionado === 0}
                className="grid size-7 place-items-center rounded border border-borda text-suave transition hover:border-marca hover:text-texto disabled:opacity-30 disabled:hover:border-borda disabled:hover:text-suave"
                title={t('designer.moveUp')}
                aria-label={t('designer.moveUp')}
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                data-enum-down
                onClick={() => mover(1)}
                disabled={selecionado === null || selecionado === valores.length - 1}
                className="grid size-7 place-items-center rounded border border-borda text-suave transition hover:border-marca hover:text-texto disabled:opacity-30 disabled:hover:border-borda disabled:hover:text-suave"
                title={t('designer.moveDown')}
                aria-label={t('designer.moveDown')}
              >
                <ChevronDown size={13} />
              </button>
            </div>
          </div>

          <div className="mt-2 flex items-center gap-1.5">
            <input
              ref={entradaRef}
              data-enum-input
              value={entrada}
              onChange={(evento) => setEntrada(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter') {
                  evento.preventDefault()
                  evento.stopPropagation()
                  adicionar()
                }
              }}
              placeholder={t('designer.enumValuePlaceholder')}
              className={`${entrada} font-mono`}
            />
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-enum-add
              onClick={adicionar}
              disabled={entrada.length === 0}
              className="flex h-7 items-center justify-center gap-1 rounded border border-borda text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-35 disabled:hover:border-borda disabled:hover:text-suave"
            >
              <Plus size={11} /> {t('designer.enumAdd')}
            </button>
            <button
              type="button"
              data-enum-replace
              onClick={substituir}
              disabled={selecionado === null || entrada.length === 0}
              className="flex h-7 items-center justify-center gap-1 rounded border border-borda text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-35 disabled:hover:border-borda disabled:hover:text-suave"
            >
              {t('designer.enumReplace')}
            </button>
            <button
              type="button"
              data-enum-remove
              onClick={remover}
              disabled={selecionado === null}
              className="flex h-7 items-center justify-center gap-1 rounded border border-borda text-[11px] text-suave transition hover:border-erro hover:text-erro disabled:opacity-35 disabled:hover:border-borda disabled:hover:text-suave"
            >
              <Trash2 size={11} /> {t('designer.enumRemove')}
            </button>
          </div>
        </div>

        <footer className="flex justify-end gap-1.5 border-t border-borda px-4 py-2.5">
          <button
            type="button"
            data-enum-cancel
            onClick={aoFechar}
            className="rounded-md border border-borda px-3 py-1.5 text-[11px] text-suave transition hover:text-texto"
          >
            {t('form.cancel')}
          </button>
          <button
            type="button"
            data-enum-ok
            disabled={valores.length === 0}
            onClick={() => aoConfirmar(valores)}
            className="flex items-center gap-1 rounded-md bg-marca px-3 py-1.5 text-[11px] font-medium text-[var(--texto-marca)] transition disabled:opacity-40"
          >
            <Check size={12} /> {t('form.ok')}
          </button>
        </footer>
      </div>
    </div>
  )

  return createPortal(conteudo, document.body)
}

const TIPOS_COM_TAMANHO = new Set(['char', 'varchar', 'binary', 'varbinary'])
const TIPOS_COM_FRACAO = new Set(['time', 'datetime', 'timestamp'])
const TIPOS_COM_LARGURA = new Set(['tinyint', 'smallint', 'mediumint', 'int', 'bigint'])

function apenasDigitos(valor: string): string {
  return valor.replace(/[^0-9]/g, '')
}

/** Dropdown próprio do tipo: abre por clique em qualquer ponto, com busca. */
function SeletorTipo({
  valor,
  opcoes,
  aoEscolher
}: {
  valor: string
  opcoes: string[]
  aoEscolher: (tipo: string) => void
}): JSX.Element {
  const { t } = useI18n()
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [destaque, setDestaque] = useState(0)
  const [posicao, setPosicao] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)
  const botaoRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const listaRef = useRef<HTMLDivElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)

  const termo = busca.trim().toLowerCase()
  const visiveis = termo
    ? opcoes.filter((opcao) => opcao.toLowerCase().includes(termo))
    : opcoes
  const destaqueAtual = Math.min(destaque, Math.max(0, visiveis.length - 1))

  useEffect(() => {
    if (!aberto) return

    function posicionar(): void {
      const botao = botaoRef.current
      if (!botao) return
      const retangulo = botao.getBoundingClientRect()
      const largura = Math.max(retangulo.width, 160)
      const espacoAbaixo = window.innerHeight - retangulo.bottom - 8
      const espacoAcima = retangulo.top - 8
      const abrirAcima = espacoAbaixo < 190 && espacoAcima > espacoAbaixo
      const disponivel = Math.max(110, abrirAcima ? espacoAcima : espacoAbaixo)
      const altura = Math.min(300, disponivel)
      setPosicao({
        left: Math.min(
          Math.max(4, retangulo.left),
          Math.max(4, window.innerWidth - largura - 4)
        ),
        top: abrirAcima
          ? Math.max(4, retangulo.top - altura - 2)
          : retangulo.bottom + 2,
        width: largura,
        height: altura
      })
    }

    function clicarFora(evento: MouseEvent): void {
      const alvo = evento.target as Node | null
      if (!alvo) return
      if (botaoRef.current?.contains(alvo) || menuRef.current?.contains(alvo)) return
      setAberto(false)
    }

    function teclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      setAberto(false)
      botaoRef.current?.focus()
    }

    posicionar()
    document.addEventListener('mousedown', clicarFora, true)
    window.addEventListener('keydown', teclar, true)
    window.addEventListener('resize', posicionar)
    window.addEventListener('scroll', posicionar, true)
    return () => {
      document.removeEventListener('mousedown', clicarFora, true)
      window.removeEventListener('keydown', teclar, true)
      window.removeEventListener('resize', posicionar)
      window.removeEventListener('scroll', posicionar, true)
    }
    // `opcoes`/`valor` são estáveis enquanto o menu está aberto (a escolha fecha).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  function rolarPara(indice: number): void {
    const item = menuRef.current?.querySelector<HTMLElement>(
      `[data-indice-opcao="${indice}"]`
    )
    item?.scrollIntoView({ block: 'nearest' })
  }

  // Ao abrir, foca a busca e rola só uma vez até o tipo atual (mudar o
  // destaque pelo mouse não pode mexer a rolagem debaixo do cursor).
  useEffect(() => {
    if (!aberto || !posicao) return
    buscaRef.current?.focus({ preventScroll: true })
    rolarPara(destaqueAtual)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, posicao])

  function abrirMenu(): void {
    const atual = opcoes.indexOf(valor)
    setBusca('')
    setDestaque(atual >= 0 ? atual : 0)
    setPosicao(null)
    setAberto(true)
  }

  function escolher(tipo: string | undefined): void {
    setAberto(false)
    if (tipo !== undefined) aoEscolher(tipo)
    botaoRef.current?.focus()
  }

  function mudarBusca(texto: string): void {
    setBusca(texto)
    const filtro = texto.trim().toLowerCase()
    const filtradas = filtro
      ? opcoes.filter((opcao) => opcao.toLowerCase().includes(filtro))
      : opcoes
    const atual = filtradas.indexOf(valor)
    setDestaque(atual >= 0 ? atual : 0)
    if (listaRef.current) listaRef.current.scrollTop = 0
  }

  function moverDestaque(passo: 1 | -1): void {
    if (visiveis.length === 0) return
    const proximo = Math.min(
      visiveis.length - 1,
      Math.max(0, destaqueAtual + passo)
    )
    setDestaque(proximo)
    rolarPara(proximo)
  }

  function aoTeclarNoBotao(evento: React.KeyboardEvent<HTMLButtonElement>): void {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      if (!aberto) abrirMenu()
      return
    }
    if (evento.key === 'Tab' && aberto) setAberto(false)
  }

  function aoTeclarNaBusca(evento: React.KeyboardEvent<HTMLInputElement>): void {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault()
      moverDestaque(1)
      return
    }
    if (evento.key === 'ArrowUp') {
      evento.preventDefault()
      moverDestaque(-1)
      return
    }
    if (evento.key === 'Enter') {
      evento.preventDefault()
      escolher(visiveis[destaqueAtual])
      return
    }
    if (evento.key === 'Tab') {
      evento.preventDefault()
      setAberto(false)
      botaoRef.current?.focus()
    }
  }

  const menu = posicao ? (
    <div
      ref={menuRef}
      data-seletor-tipo-menu
      className="fixed z-[55] flex flex-col overflow-hidden rounded-md border border-borda bg-painel text-[11px] shadow-xl"
      style={{
        left: posicao.left,
        top: posicao.top,
        width: posicao.width,
        maxHeight: posicao.height
      }}
    >
      <div className="relative shrink-0 border-b border-borda p-1.5">
        <Search
          size={11}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave/70"
        />
        <input
          ref={buscaRef}
          data-seletor-tipo-busca
          value={busca}
          onChange={(evento) => mudarBusca(evento.target.value)}
          onKeyDown={aoTeclarNaBusca}
          placeholder={t('designer.typeSearch')}
          aria-label={t('designer.typeSearch')}
          autoComplete="off"
          spellCheck={false}
          className="h-7 w-full rounded border border-borda bg-fundo pl-6 pr-6 font-sans text-[11px] text-texto outline-none transition focus:border-marca"
        />
        {busca && (
          <button
            type="button"
            onMouseDown={(evento) => evento.preventDefault()}
            onClick={() => {
              mudarBusca('')
              buscaRef.current?.focus()
            }}
            title={t('tree.clearFilter')}
            aria-label={t('tree.clearFilter')}
            className="absolute right-3 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition hover:bg-painel2 hover:text-texto"
          >
            <X size={10} />
          </button>
        )}
      </div>

      <div
        ref={listaRef}
        role="listbox"
        aria-label={valor}
        className="min-h-0 flex-1 overflow-auto py-1 font-mono"
      >
        {visiveis.length === 0 ? (
          <p className="px-2 py-2 text-center font-sans text-[10px] text-suave/70">
            {t('designer.typeNotFound')}
          </p>
        ) : (
          visiveis.map((tipo, indice) => (
            <button
              key={tipo}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={tipo === valor}
              data-seletor-tipo-opcao={tipo}
              data-indice-opcao={indice}
              onMouseDown={(evento) => evento.preventDefault()}
              onMouseEnter={() => setDestaque(indice)}
              onClick={() => escolher(tipo)}
              className={`flex h-6 w-full items-center justify-between gap-1.5 px-2 text-left transition ${
                indice === destaqueAtual
                  ? 'bg-marca/15 text-texto'
                  : tipo === valor
                    ? 'text-marca'
                    : 'text-suave hover:bg-painel2 hover:text-texto'
              }`}
            >
              <span className="truncate">{tipo}</span>
              {tipo === valor && <Check size={11} className="shrink-0" />}
            </button>
          ))
        )}
      </div>
    </div>
  ) : null

  return (
    <div data-seletor-tipo className="relative min-w-0 flex-1">
      <button
        ref={botaoRef}
        type="button"
        data-seletor-tipo-botao
        aria-haspopup="listbox"
        aria-expanded={aberto}
        onClick={() => (aberto ? setAberto(false) : abrirMenu())}
        onKeyDown={aoTeclarNoBotao}
        className="flex h-7 w-full min-w-0 items-center justify-between gap-1 rounded border border-borda bg-fundo px-1 font-mono text-[11px] text-texto outline-none transition hover:border-marca focus:border-marca"
      >
        <span className="truncate">{valor}</span>
        <ChevronDown
          size={11}
          className={`shrink-0 text-suave transition ${aberto ? 'rotate-180' : ''}`}
        />
      </button>
      {aberto && menu && createPortal(menu, document.body)}
    </div>
  )
}

/** Tipo da coluna: seletor do tipo base + editor específico do parâmetro. */
function CampoTipo({
  valor,
  base,
  parametro,
  modificador,
  versao,
  aoMudar
}: {
  valor: string
  base?: string
  parametro?: string
  modificador?: string
  versao?: string
  aoMudar: (tipo: string) => void
}): JSX.Element {
  const { t } = useI18n()
  const [editandoEnum, setEditandoEnum] = useState(false)
  // O designer carrega o tipo estruturado do information_schema; o parse de
  // `valor` é apenas fallback (coluna nova digitada à mão).
  const separado = base
    ? { base, parametro: parametro ?? '', modificador: modificador ?? '' }
    : separarTipo(valor)
  const tipos = tiposDisponiveis(versao)
  const baseComModificador = separado.modificador
    ? `${separado.base} ${separado.modificador}`
    : separado.base

  const opcoes: string[] = []
  for (const tipo of tipos) {
    opcoes.push(tipo)
    if (INTEIROS.has(tipo)) opcoes.push(`${tipo} unsigned`)
  }
  // Tipo fora da lista (ex.: legado `double precision`) continua editável.
  if (baseComModificador && !opcoes.includes(baseComModificador)) {
    opcoes.unshift(baseComModificador)
  }

  const ehEnum = separado.base === 'enum' || separado.base === 'set'
  const ehDecimal = separado.base === 'decimal'
  const ehPrecisao = separado.base === 'float' || separado.base === 'double'
  const ehTamanho = TIPOS_COM_TAMANHO.has(separado.base)
  const ehFracao = TIPOS_COM_FRACAO.has(separado.base)
  const ehBit = separado.base === 'bit'
  const ehLargura = TIPOS_COM_LARGURA.has(separado.base)
  const [precisao, escala = ''] = separado.parametro.split(',')
  const valoresEnum = ehEnum ? separarValoresEnum(separado.parametro) : []

  function trocarTipo(escolhido: string): void {
    const [novaBase, ...resto] = escolhido.split(' ')
    const manterParametro =
      aceitaParametro(novaBase) && validarTipo(novaBase, separado.parametro) === null
    setEditandoEnum(false)
    aoMudar(
      montarTipo(
        novaBase,
        manterParametro ? separado.parametro : '',
        resto.join(' ')
      )
    )
  }

  return (
    <div className="flex min-w-[190px] gap-1">
      <SeletorTipo
        valor={baseComModificador}
        opcoes={opcoes}
        aoEscolher={trocarTipo}
      />

      {ehEnum && (
        <button
          type="button"
          data-tipo-enum={separado.base}
          onClick={() => setEditandoEnum(true)}
          title={
            valoresEnum.length > 0
              ? valoresEnum.join(', ')
              : t('designer.enumEdit')
          }
          className={`flex h-7 min-w-0 flex-1 items-center justify-between gap-1 rounded border border-borda bg-fundo px-1.5 text-left text-[11px] outline-none transition hover:border-marca focus:border-marca ${
            valoresEnum.length > 0 ? 'text-texto' : 'text-suave'
          }`}
        >
          <span className={`truncate ${valoresEnum.length > 0 ? 'font-mono' : ''}`}>
            {valoresEnum.length > 0
              ? valoresEnum.join(', ')
              : t('designer.enumEdit')}
          </span>
          <ChevronDown size={11} className="shrink-0 text-suave" />
        </button>
      )}

      {ehDecimal && (
        <>
          <input
            value={precisao ?? ''}
            onChange={(evento) => {
              const proxima = apenasDigitos(evento.target.value).slice(0, 4)
              const escalaAtual = escala
              aoMudar(
                montarTipo(
                  separado.base,
                  proxima
                    ? escalaAtual
                      ? `${proxima},${escalaAtual}`
                      : proxima
                    : '',
                  separado.modificador
                )
              )
            }}
            placeholder="10"
            maxLength={4}
            title={t('designer.paramPrecision')}
            aria-label={t('designer.paramPrecision')}
            className="h-7 w-9 shrink-0 rounded border border-borda bg-fundo px-1 text-center font-mono text-[11px] text-texto outline-none transition focus:border-marca"
          />
          <span className="self-center font-mono text-[11px] text-suave">,</span>
          <input
            value={precisao ? escala : ''}
            disabled={!precisao}
            onChange={(evento) => {
              const proxima = apenasDigitos(evento.target.value).slice(0, 4)
              aoMudar(
                montarTipo(
                  separado.base,
                  proxima ? `${precisao},${proxima}` : precisao ?? '',
                  separado.modificador
                )
              )
            }}
            placeholder="2"
            maxLength={4}
            title={t('designer.paramScale')}
            aria-label={t('designer.paramScale')}
            className="h-7 w-9 shrink-0 rounded border border-borda bg-fundo px-1 text-center font-mono text-[11px] text-texto outline-none transition focus:border-marca disabled:opacity-40"
          />
        </>
      )}

      {ehPrecisao && (
        <input
          value={separado.parametro}
          onChange={(evento) =>
            aoMudar(
              montarTipo(
                separado.base,
                evento.target.value.replace(/[^0-9,]/g, ''),
                separado.modificador
              )
            )
          }
          placeholder="10"
          title={t('designer.paramPrecision')}
          aria-label={t('designer.paramPrecision')}
          className="h-7 w-14 shrink-0 rounded border border-borda bg-fundo px-1 font-mono text-[11px] text-texto outline-none transition focus:border-marca"
        />
      )}

      {ehTamanho && (
        <input
          value={separado.parametro}
          onChange={(evento) =>
            aoMudar(
              montarTipo(
                separado.base,
                apenasDigitos(evento.target.value),
                separado.modificador
              )
            )
          }
          placeholder={separado.base === 'bit' ? '1–64' : '120'}
          title={t('designer.paramLength')}
          aria-label={t('designer.paramLength')}
          className="h-7 w-14 shrink-0 rounded border border-borda bg-fundo px-1 font-mono text-[11px] text-texto outline-none transition focus:border-marca"
        />
      )}

      {ehBit && (
        <input
          value={separado.parametro}
          onChange={(evento) =>
            aoMudar(
              montarTipo(
                separado.base,
                apenasDigitos(evento.target.value).slice(0, 2),
                separado.modificador
              )
            )
          }
          placeholder="1–64"
          title={t('designer.paramBits')}
          aria-label={t('designer.paramBits')}
          className="h-7 w-14 shrink-0 rounded border border-borda bg-fundo px-1 font-mono text-[11px] text-texto outline-none transition focus:border-marca"
        />
      )}

      {ehFracao && (
        <input
          value={separado.parametro}
          onChange={(evento) =>
            aoMudar(
              montarTipo(
                separado.base,
                apenasDigitos(evento.target.value).slice(0, 1),
                separado.modificador
              )
            )
          }
          placeholder="0–6"
          maxLength={1}
          title={t('designer.paramFraction')}
          aria-label={t('designer.paramFraction')}
          className="h-7 w-12 shrink-0 rounded border border-borda bg-fundo px-1 text-center font-mono text-[11px] text-texto outline-none transition focus:border-marca"
        />
      )}

      {ehLargura && (
        <input
          value={separado.parametro}
          disabled
          placeholder="—"
          title={t('designer.paramDisplayWidth')}
          aria-label={t('designer.paramDisplayWidth')}
          className="h-7 w-12 shrink-0 rounded border border-borda bg-fundo px-1 text-center font-mono text-[11px] text-texto outline-none transition focus:border-marca disabled:opacity-40"
        />
      )}

      {editandoEnum &&
        (separado.base === 'enum' || separado.base === 'set') &&
        createPortal(
          <EditorValoresEnum
            tipo={separado.base}
            valoresIniciais={valoresEnum}
            aoFechar={() => setEditandoEnum(false)}
            aoConfirmar={(valores) => {
              setEditandoEnum(false)
              aoMudar(
                montarTipo(
                  separado.base,
                  montarParametroEnum(valores),
                  separado.modificador
                )
              )
            }}
          />,
          document.body
        )}
    </div>
  )
}

export default function DialogoDesignerTabela({
  perfilId,
  banco,
  tabela,
  opcoes,
  charsetPadrao,
  versaoServidor,
  aoConcluir,
  aoFechar
}: Props): JSX.Element {
  const { t } = useI18n()
  const [estrutura, setEstrutura] = useState<EstruturaDesign>(() =>
    novaEstrutura(banco, charsetPadrao)
  )
  const [original, setOriginal] = useState<EstruturaDesign | null>(null)
  const [esquema, setEsquema] = useState<Record<string, string[]>>({})
  const [esquemaCarregado, setEsquemaCarregado] = useState(false)
  const [aba, setAba] = useState<Aba>(opcoes?.aba ?? 'colunas')
  const [carregando, setCarregando] = useState(Boolean(tabela))
  const [erro, setErro] = useState<string | null>(null)
  const [aplicando, setAplicando] = useState(false)
  const [filtroColunas, setFiltroColunas] = useState('')
  const [indiceFocado, setIndiceFocado] = useState<number | null>(null)
  const [arrastandoColuna, setArrastandoColuna] = useState<number | null>(null)
  const arrastandoColunaRef = useRef<number | null>(null)
  const [colunaSobre, setColunaSobre] = useState<number | null>(null)
  const filtroColunasRef = useRef<HTMLInputElement>(null)

  // O esquema completo (todas as colunas da base) só é necessário para as
  // sugestões de chave estrangeira; carregá-lo na abertura atrasava o designer
  // em bases grandes.
  useEffect(() => {
    if (aba !== 'chaves' || esquemaCarregado) return

    let ativo = true
    desembrulhar(window.ohMySql.schema.completacao(perfilId, banco))
      .then((mapa) => {
        if (ativo) setEsquema(mapa)
      })
      .catch(() => undefined)
      .finally(() => {
        if (ativo) setEsquemaCarregado(true)
      })

    return () => {
      ativo = false
    }
  }, [aba, banco, esquemaCarregado, perfilId])

  useEffect(() => {
    let ativo = true

    if (!tabela) {
      setCarregando(false)
      return
    }

    setCarregando(true)
    setErro(null)

    desembrulhar(window.ohMySql.designer.estrutura(perfilId, banco, tabela))
      .then((definicao) => {
        if (!ativo) return
        setOriginal(clonar(definicao))

        if (opcoes?.novoIndice) {
          const proximo = clonar(definicao)
          proximo.indices.push(criarIndicePadrao(proximo.indices, proximo.colunas))
          setEstrutura(proximo)
        } else {
          setEstrutura(clonar(definicao))
        }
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
  }, [perfilId, banco, tabela, opcoes?.novoIndice])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape' && !aplicando) {
        // O editor de ENUM/SET e o dropdown de tipo tratam o próprio Esc
        // (fecham só eles, sem fechar o designer).
        const alvo = evento.target instanceof Element ? evento.target : null
        if (
          alvo?.closest(
            '[data-editor-valores], [data-seletor-tipo], [data-seletor-tipo-menu]'
          )
        ) {
          return
        }
        // Captura porque o foco pode continuar na árvore atrás do diálogo;
        // sem isso o Esc também limparia o filtro de lá.
        evento.preventDefault()
        evento.stopPropagation()
        aoFechar()
        return
      }

      if (
        aba === 'colunas' &&
        (evento.ctrlKey || evento.metaKey) &&
        evento.key.toLowerCase() === 'f'
      ) {
        evento.preventDefault()
        evento.stopPropagation()
        filtroColunasRef.current?.focus()
        filtroColunasRef.current?.select()
      }
    }

    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar, aplicando, aba])

  const problemas = useMemo(
    () =>
      validarDesign(original, estrutura, versaoServidor).map((codigo) =>
        t(ERROS[codigo] ?? 'designer.err.noColumns')
      ),
    [estrutura, original, t, versaoServidor]
  )

  const sql = useMemo(() => {
    try {
      return original ? gerarAlter(original, estrutura) : gerarCreate(estrutura)
    } catch {
      return ''
    }
  }, [estrutura, original])

  const nomesColunas = estrutura.colunas.map((coluna) => coluna.nome).filter(Boolean)

  const termoColunas = filtroColunas.trim().toLowerCase()
  const colunasVisiveis = estrutura.colunas
    .map((coluna, indice) => ({ coluna, indice }))
    .filter(
      ({ coluna, indice }) =>
        indice === indiceFocado ||
        !termoColunas ||
        coluna.nome.toLowerCase().includes(termoColunas) ||
        coluna.tipo.toLowerCase().includes(termoColunas) ||
        coluna.comentario.toLowerCase().includes(termoColunas)
    )

  function mudarColuna(indice: number, mudanca: Partial<ColunaDesign>): void {
    setEstrutura((atual) => {
      const anterior = atual.colunas[indice]
      const proxima = { ...anterior, ...mudanca }
      if (proxima.chavePrimaria) proxima.nulo = false

      const colunas = atual.colunas.map((coluna, posicao) =>
        posicao === indice ? proxima : coluna
      )

      const renomeou = mudanca.nome !== undefined && mudanca.nome !== anterior.nome
      const nomeAntigo = anterior.nome
      const nomeNovo = proxima.nome

      const indices = renomeou
        ? atual.indices.map((item) => ({
            ...item,
            partes: item.partes.map((parte) =>
              parte.coluna === nomeAntigo ? { ...parte, coluna: nomeNovo } : parte
            )
          }))
        : atual.indices

      const chaves = renomeou
        ? atual.chaves.map((item) => ({
            ...item,
            colunas: item.colunas.map((coluna) =>
              coluna === nomeAntigo ? nomeNovo : coluna
            ),
            colunasRef:
              item.tabelaRef === atual.tabela
                ? item.colunasRef.map((coluna) =>
                    coluna === nomeAntigo ? nomeNovo : coluna
                  )
                : item.colunasRef
          }))
        : atual.chaves

      return { ...atual, colunas, indices, chaves }
    })
  }

  function adicionarColuna(): void {
    setFiltroColunas('')
    setEstrutura((atual) => {
      let numero = atual.colunas.length + 1
      while (atual.colunas.some((coluna) => coluna.nome === `coluna_${numero}`)) numero += 1

      return {
        ...atual,
        colunas: [
          ...atual.colunas,
          {
            nome: `coluna_${numero}`,
            tipo: 'varchar(120)',
            nulo: true,
            padrao: '',
            autoIncremento: false,
            comentario: '',
            chavePrimaria: false
          }
        ]
      }
    })
  }

  function moverColunaPara(origem: number, destino: number): void {
    if (origem === destino) return
    setEstrutura((atual) => {
      if (
        origem < 0 ||
        destino < 0 ||
        origem >= atual.colunas.length ||
        destino >= atual.colunas.length
      ) {
        return atual
      }
      const colunas = [...atual.colunas]
      const [coluna] = colunas.splice(origem, 1)
      colunas.splice(destino, 0, coluna)
      return { ...atual, colunas }
    })
    setIndiceFocado(destino)
  }

  function moverColuna(indice: number, direcao: -1 | 1): void {
    moverColunaPara(indice, indice + direcao)
  }

  function ordenarColunas(): void {
    setEstrutura((atual) => ({
      ...atual,
      colunas: [...atual.colunas].sort((a, b) =>
        a.nome.toLowerCase().localeCompare(b.nome.toLowerCase())
      )
    }))
  }

  function removerColuna(indice: number): void {
    setEstrutura((atual) => {
      const coluna = atual.colunas[indice]
      const colunas = atual.colunas.filter((_, posicao) => posicao !== indice)

      const indices = atual.indices
        .map((item) => ({
          ...item,
          partes: item.partes.filter((parte) => parte.coluna !== coluna.nome)
        }))
        .filter((item) => item.partes.length > 0)

      const chaves = atual.chaves
        .map((item) => ({
          ...item,
          colunas: item.colunas.filter((nome) => nome !== coluna.nome),
          colunasRef:
            item.tabelaRef === atual.tabela
              ? item.colunasRef.filter((nome) => nome !== coluna.nome)
              : item.colunasRef
        }))
        .filter((item) => item.colunas.length > 0 && item.colunasRef.length > 0)

      return { ...atual, colunas, indices, chaves }
    })
  }

  function mudarIndice(indice: number, mudanca: Partial<IndiceDesign>): void {
    setEstrutura((atual) => ({
      ...atual,
      indices: atual.indices.map((item, posicao) =>
        posicao === indice ? { ...item, ...mudanca } : item
      )
    }))
  }

  function mudarParteIndice(
    indice: number,
    parte: number,
    mudanca: Partial<ParteIndice>
  ): void {
    setEstrutura((atual) => ({
      ...atual,
      indices: atual.indices.map((item, posicao) =>
        posicao === indice
          ? {
              ...item,
              partes: item.partes.map((antiga, posicaoParte) =>
                posicaoParte === parte ? { ...antiga, ...mudanca } : antiga
              )
            }
          : item
      )
    }))
  }

  function adicionarParteIndice(indice: number, expressao: boolean): void {
    setEstrutura((atual) => ({
      ...atual,
      indices: atual.indices.map((item, posicao) =>
        posicao === indice
          ? {
              ...item,
              partes: [
                ...item.partes,
                expressao
                  ? { expressao: '' }
                  : { coluna: nomesColunas[0] ?? '' }
              ]
            }
          : item
      )
    }))
  }

  function removerParteIndice(indice: number, parte: number): void {
    setEstrutura((atual) => ({
      ...atual,
      indices: atual.indices.map((item, posicao) =>
        posicao === indice
          ? {
              ...item,
              partes: item.partes.filter((_, posicaoParte) => posicaoParte !== parte)
            }
          : item
      )
    }))
  }

  function adicionarIndice(): void {
    setEstrutura((atual) => ({
      ...atual,
      indices: [...atual.indices, criarIndicePadrao(atual.indices, atual.colunas)]
    }))
  }

  function mudarChave(indice: number, mudanca: Partial<ChaveEstrangeiraDesign>): void {
    setEstrutura((atual) => ({
      ...atual,
      chaves: atual.chaves.map((item, posicao) =>
        posicao === indice ? { ...item, ...mudanca } : item
      )
    }))
  }

  function adicionarChave(): void {
    setEstrutura((atual) => ({
      ...atual,
      chaves: [
        ...atual.chaves,
        {
          nome: `fk_${atual.chaves.length + 1}`,
          colunas: atual.colunas[0] ? [atual.colunas[0].nome] : [],
          tabelaRef: '',
          colunasRef: [],
          aoDeletar: 'RESTRICT',
          aoAtualizar: 'RESTRICT'
        }
      ]
    }))
  }

  async function aplicar(): Promise<void> {
    if (aplicando) return

    const codigos = validarDesign(original, estrutura, versaoServidor)
    if (codigos.length > 0) {
      setErro(codigos.map((codigo) => t(ERROS[codigo] ?? 'designer.err.noColumns')).join(' '))
      setAba('sql')
      return
    }

    // Pré-validação dos tipos: evita mandar DDL inválido ao servidor.
    for (const coluna of estrutura.colunas) {
      if (!coluna.nome.trim()) continue
      const { base, parametro } = separarTipo(coluna.tipo)
      const problema = validarTipo(base, parametro)
      if (problema) {
        setErro(`${coluna.nome}: ${problema}`)
        setAba('colunas')
        return
      }
    }

    const script = original ? gerarAlter(original, estrutura) : gerarCreate(estrutura)
    if (!script) {
      setErro(t('designer.err.noChanges'))
      return
    }

    setAplicando(true)
    setErro(null)

    try {
      await desembrulhar(
        window.ohMySql.consulta.executar({
          perfilId,
          sql: script,
          banco
        })
      )

      aoConcluir(estrutura.tabela)
    } catch (falha) {
      setErro(mensagemDe(falha))
      setAplicando(false)
    }
  }

  const abas: Array<{ id: Aba; rotulo: ChaveI18n; icone: typeof Columns3 }> = [
    { id: 'colunas', rotulo: 'designer.tabColumns', icone: Columns3 },
    { id: 'indices', rotulo: 'designer.tabIndexes', icone: KeyRound },
    { id: 'chaves', rotulo: 'designer.tabForeignKeys', icone: KeyRound },
    { id: 'opcoes', rotulo: 'designer.tabOptions', icone: Settings2 },
    { id: 'sql', rotulo: 'designer.tabSql', icone: Code2 }
  ]

  const cabecalho = 'text-[9px] font-semibold uppercase tracking-wide text-suave/70'

  if (carregando) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/60">
        <div className="flex items-center gap-2 rounded-lg border border-borda bg-painel px-4 py-3 text-xs text-suave">
          <Loader2 size={14} className="animate-spin text-marca" />
          {t('designer.loading')}
        </div>
      </div>
    )
  }

  if (erro && !tabela) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6">
        <div className="w-full max-w-md rounded-lg border border-erro/40 bg-painel p-4 text-xs text-erro">
          {erro}
        </div>
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !aplicando) aoFechar()
      }}
    >
      <div className="flex h-[min(94vh,760px)] w-[min(96vw,72rem)] flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-5 py-3">
          <Columns3 size={16} className="text-marca" />
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold">
              {tabela ? t('designer.titleEdit') : t('designer.titleNew')}
            </h2>
            <div className="flex min-w-0 items-center gap-1 text-[11px] text-suave">
              <span className="shrink-0">{banco}.</span>
              {tabela ? (
                <span className="truncate">{tabela}</span>
              ) : (
                <input
                  autoFocus
                  value={estrutura.tabela}
                  onChange={(evento) =>
                    setEstrutura((atual) => ({ ...atual, tabela: evento.target.value }))
                  }
                  placeholder={t('designer.tableName')}
                  className="h-6 min-w-0 flex-1 rounded border border-borda bg-fundo px-1.5 text-[11px] text-texto outline-none focus:border-marca"
                />
              )}
            </div>
          </div>
          <button
            onClick={aoFechar}
            disabled={aplicando}
            className="rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('form.cancel')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex shrink-0 items-stretch gap-px border-b border-borda bg-painel2/40 px-2">
          {abas.map(({ id, rotulo, icone: Icone }) => (
            <button
              key={id}
              onClick={() => setAba(id)}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-[11px] transition ${
                aba === id
                  ? 'border-marca text-texto'
                  : 'border-transparent text-suave hover:text-texto'
              }`}
            >
              <Icone size={12} />
              {t(rotulo)}
              {id === 'sql' && problemas.length > 0 && (
                <AlertTriangle size={11} className="text-alerta" />
              )}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {aba === 'colunas' && (
            <div className="min-w-[760px]">
              <div className="mb-2 flex items-center gap-2">
                <div className="relative w-64">
                  <Search
                    size={11}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-suave/70"
                  />
                  <input
                    ref={filtroColunasRef}
                    value={filtroColunas}
                    onChange={(evento) => {
                      setFiltroColunas(evento.target.value)
                      setIndiceFocado(null)
                    }}
                    onFocus={() => setIndiceFocado(null)}
                    onKeyDown={(evento) => {
                      if (evento.key !== 'Escape' || !filtroColunas) return
                      evento.preventDefault()
                      evento.stopPropagation()
                      setFiltroColunas('')
                    }}
                    placeholder={t('designer.filterColumns')}
                    className="h-7 w-full rounded-md border border-borda bg-fundo py-1 pl-7 pr-7 text-[11px] text-texto outline-none transition focus:border-marca"
                  />
                  {filtroColunas && (
                    <button
                      onClick={() => {
                        setFiltroColunas('')
                        filtroColunasRef.current?.focus()
                      }}
                      className="absolute right-1.5 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded text-suave/70 transition hover:bg-painel2 hover:text-texto"
                      title={t('tree.clearFilter')}
                      aria-label={t('tree.clearFilter')}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
                {termoColunas && (
                  <span className="text-[10px] text-suave">
                    {colunasVisiveis.length}/{estrutura.colunas.length}
                  </span>
                )}
              </div>

              <div className="mb-1 grid grid-cols-[1.25rem_1.3fr_2.4fr_0.4fr_1.1fr_0.4fr_0.4fr_1.2fr_4.25rem] gap-1.5 px-1">
                <span />
                <span className={cabecalho}>{t('designer.colName')}</span>
                <span className={cabecalho}>{t('designer.colType')}</span>
                <span className={cabecalho}>{t('designer.colNull')}</span>
                <span className={cabecalho}>{t('designer.colDefault')}</span>
                <span className={cabecalho}>{t('designer.colAuto')}</span>
                <span className={cabecalho}>{t('designer.colPk')}</span>
                <span className={cabecalho}>{t('designer.colComment')}</span>
                <span />
              </div>

              <div className="space-y-1">
                {colunasVisiveis.map(({ coluna, indice }) => (
                  <div
                    key={indice}
                    data-coluna={indice}
                    onFocus={() => setIndiceFocado(indice)}
                    onDragOver={(evento) => {
                      if (arrastandoColunaRef.current === null) return
                      evento.preventDefault()
                      evento.dataTransfer.dropEffect = 'move'
                      if (colunaSobre !== indice) setColunaSobre(indice)
                    }}
                    onDragLeave={() => {
                      if (colunaSobre === indice) setColunaSobre(null)
                    }}
                    onDrop={(evento) => {
                      evento.preventDefault()
                      const origem =
                        arrastandoColunaRef.current ??
                        Number(evento.dataTransfer.getData('text/plain'))
                      arrastandoColunaRef.current = null
                      setArrastandoColuna(null)
                      setColunaSobre(null)
                      if (Number.isInteger(origem)) moverColunaPara(origem, indice)
                    }}
                    className={`grid grid-cols-[1.25rem_1.3fr_2.4fr_0.4fr_1.1fr_0.4fr_0.4fr_1.2fr_4.25rem] items-center gap-1.5 rounded ${
                      arrastandoColuna === indice ? 'opacity-40' : ''
                    } ${
                      colunaSobre === indice && arrastandoColuna !== null && arrastandoColuna !== indice
                        ? 'bg-marca/10 ring-1 ring-inset ring-marca/50'
                        : ''
                    }`}
                  >
                    <span
                      draggable
                      data-alca-coluna={indice}
                      onDragStart={(evento) => {
                        arrastandoColunaRef.current = indice
                        setArrastandoColuna(indice)
                        evento.dataTransfer.effectAllowed = 'move'
                        evento.dataTransfer.setData('text/plain', String(indice))
                      }}
                      onDragEnd={() => {
                        arrastandoColunaRef.current = null
                        setArrastandoColuna(null)
                        setColunaSobre(null)
                      }}
                      title={t('designer.dragColumn')}
                      aria-label={t('designer.dragColumn')}
                      className="grid size-5 cursor-grab place-items-center rounded text-suave/50 transition hover:bg-painel2 hover:text-texto active:cursor-grabbing"
                    >
                      <GripVertical size={13} />
                    </span>
                    <input
                      value={coluna.nome}
                      onChange={(evento) => mudarColuna(indice, { nome: evento.target.value })}
                      className={entrada}
                    />
                    <CampoTipo
                      valor={coluna.tipo}
                      base={coluna.tipoBase}
                      parametro={coluna.tipoParametro}
                      modificador={coluna.tipoModificador}
                      versao={versaoServidor}
                      aoMudar={(tipo) => {
                        const partes = separarTipo(tipo)
                        mudarColuna(indice, {
                          tipo,
                          tipoBase: partes.base,
                          tipoParametro: partes.parametro,
                          tipoModificador: partes.modificador
                        })
                      }}
                    />
                    <input
                      type="checkbox"
                      checked={coluna.nulo && !coluna.chavePrimaria}
                      disabled={coluna.chavePrimaria}
                      onChange={(evento) => mudarColuna(indice, { nulo: evento.target.checked })}
                      className="mx-auto size-3.5 accent-[var(--marca)]"
                      title={t('designer.colNull')}
                    />
                    <input
                      value={coluna.padrao}
                      onChange={(evento) => mudarColuna(indice, { padrao: evento.target.value })}
                      placeholder={t('designer.defaultPlaceholder')}
                      className={`${entrada} font-mono`}
                    />
                    <input
                      type="checkbox"
                      checked={coluna.autoIncremento}
                      onChange={(evento) =>
                        mudarColuna(indice, { autoIncremento: evento.target.checked })
                      }
                      className="mx-auto size-3.5 accent-[var(--marca)]"
                      title={t('designer.colAuto')}
                    />
                    <input
                      type="checkbox"
                      checked={coluna.chavePrimaria}
                      onChange={(evento) =>
                        mudarColuna(indice, { chavePrimaria: evento.target.checked })
                      }
                      className="mx-auto size-3.5 accent-[var(--marca)]"
                      title={t('designer.colPk')}
                    />
                    <input
                      value={coluna.comentario}
                      onChange={(evento) =>
                        mudarColuna(indice, { comentario: evento.target.value })
                      }
                      className={entrada}
                    />
                    <div className="flex items-center gap-0.5">
                      <button
                        onClick={() => moverColuna(indice, -1)}
                        disabled={indice === 0}
                        className="grid size-6 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-texto disabled:opacity-30 disabled:hover:bg-transparent"
                        title={t('designer.moveUp')}
                        aria-label={t('designer.moveUp')}
                      >
                        <ChevronUp size={12} />
                      </button>
                      <button
                        onClick={() => moverColuna(indice, 1)}
                        disabled={indice === estrutura.colunas.length - 1}
                        className="grid size-6 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-texto disabled:opacity-30 disabled:hover:bg-transparent"
                        title={t('designer.moveDown')}
                        aria-label={t('designer.moveDown')}
                      >
                        <ChevronDown size={12} />
                      </button>
                      <button
                        onClick={() => removerColuna(indice)}
                        className="grid size-6 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-erro"
                        title={t('designer.removeColumn')}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
                {termoColunas && colunasVisiveis.length === 0 && (
                  <p className="px-1 py-2 text-[11px] text-suave">{t('tree.noColumns')}</p>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  onClick={adicionarColuna}
                  className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
                >
                  <Plus size={12} /> {t('designer.addColumn')}
                </button>
                <button
                  onClick={ordenarColunas}
                  className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
                  title={t('designer.sortColumns')}
                >
                  <ArrowDownAZ size={12} /> {t('designer.sortColumns')}
                </button>
              </div>
            </div>
          )}

          {aba === 'indices' && (
            <div className="min-w-[640px] space-y-2">
              <p className="text-[10px] leading-relaxed text-suave/70">
                {t('designer.indexPartsHint')}
              </p>

              {estrutura.indices.map((indice, posicao) => (
                <div
                  key={posicao}
                  data-indice={posicao}
                  className={`w-fit max-w-full rounded-md border border-borda bg-painel/40 p-2 ${
                    indice.nome === opcoes?.indiceFoco
                      ? 'ring-1 ring-marca/60'
                      : ''
                  }`}
                >
                  <div className="grid grid-cols-[18rem_16rem_1.75rem] items-center gap-1.5">
                    <input
                      value={indice.nome}
                      onChange={(evento) =>
                        mudarIndice(posicao, { nome: evento.target.value })
                      }
                      className={`${entrada} font-mono`}
                      aria-label={t('designer.indexName')}
                    />
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-suave">
                      <input
                        type="checkbox"
                        checked={indice.unico}
                        onChange={(evento) =>
                          mudarIndice(posicao, { unico: evento.target.checked })
                        }
                        className="size-3.5 accent-[var(--marca)]"
                      />
                      {t('designer.indexUnique')}
                    </label>
                    <button
                      onClick={() =>
                        setEstrutura((atual) => ({
                          ...atual,
                          indices: atual.indices.filter(
                            (_, item) => item !== posicao
                          )
                        }))
                      }
                      className="grid size-6 place-items-center justify-self-end rounded text-suave/60 transition hover:bg-painel2 hover:text-erro"
                      title={t('designer.removeIndex')}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <div className="mt-1.5 space-y-1">
                    {indice.partes.map((parte, posicaoParte) => {
                      const expressao = parte.expressao !== undefined
                      return (
                        <div
                          key={posicaoParte}
                          data-parte={posicaoParte}
                          className="grid grid-cols-[18rem_16rem_1.75rem] items-center gap-1.5"
                        >
                          <select
                            value={expressao ? '__expressao__' : (parte.coluna ?? '')}
                            onChange={(evento) => {
                              const valor = evento.target.value
                              mudarParteIndice(posicao, posicaoParte, {
                                coluna:
                                  valor === '__expressao__' || !valor
                                    ? undefined
                                    : valor,
                                expressao:
                                  valor === '__expressao__' ? '' : undefined,
                                prefixo: undefined
                              })
                            }}
                            className={`${entrada}`}
                            aria-label={t('designer.indexColumn')}
                          >
                            <option value="">—</option>
                            {nomesColunas.map((nome) => (
                              <option key={nome} value={nome}>
                                {nome}
                              </option>
                            ))}
                            <option value="__expressao__">
                              {t('designer.indexExpression')}
                            </option>
                          </select>

                          {expressao ? (
                            <input
                              value={parte.expressao ?? ''}
                              onChange={(evento) =>
                                mudarParteIndice(posicao, posicaoParte, {
                                  expressao: evento.target.value
                                })
                              }
                              placeholder={t('designer.indexExpressionPlaceholder')}
                              className={`${entrada} font-mono`}
                              aria-label={t('designer.indexExpression')}
                            />
                          ) : (
                            <label className="flex items-center gap-1.5 text-[10px] text-suave/80">
                              {t('designer.indexPrefix')}
                              <input
                                type="number"
                                min={1}
                                value={parte.prefixo ?? ''}
                                onChange={(evento) => {
                                  const valor = evento.target.value.trim()
                                  mudarParteIndice(posicao, posicaoParte, {
                                    prefixo: valor ? Math.max(1, Number(valor)) : undefined
                                  })
                                }}
                                placeholder="—"
                                className={`${entrada} w-16 text-center`}
                                aria-label={t('designer.indexPrefix')}
                              />
                            </label>
                          )}

                          <button
                            onClick={() => removerParteIndice(posicao, posicaoParte)}
                            className="grid size-6 place-items-center justify-self-end rounded text-suave/60 transition hover:bg-painel2 hover:text-erro"
                            title={t('designer.indexRemovePart')}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      )
                    })}
                  </div>

                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      onClick={() =>
                        adicionarParteIndice(posicao, false)
                      }
                      className="flex items-center gap-1 rounded border border-borda px-2 py-0.5 text-[10px] text-suave transition hover:border-marca hover:text-texto"
                    >
                      <Plus size={10} /> {t('designer.indexAddColumn')}
                    </button>
                    <button
                      onClick={() => adicionarParteIndice(posicao, true)}
                      className="flex items-center gap-1 rounded border border-borda px-2 py-0.5 text-[10px] text-suave transition hover:border-marca hover:text-texto"
                    >
                      <Plus size={10} /> {t('designer.indexAddExpression')}
                    </button>
                  </div>
                </div>
              ))}

              {estrutura.indices.length === 0 && (
                <p className="text-[11px] text-suave/70">
                  {t('designer.indexEmpty')}
                </p>
              )}

              <button
                onClick={adicionarIndice}
                className="mt-1 flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
              >
                <Plus size={12} /> {t('designer.addIndex')}
              </button>
            </div>
          )}

          {aba === 'chaves' && (
            <div className="min-w-[900px]">
              <div className="mb-1 grid grid-cols-[1.3fr_1.1fr_1.1fr_1.1fr_0.9fr_0.9fr_2rem] gap-1.5 px-1">
                <span className={cabecalho}>{t('designer.fkName')}</span>
                <span className={cabecalho}>{t('designer.fkColumns')}</span>
                <span className={cabecalho}>{t('designer.fkRefTable')}</span>
                <span className={cabecalho}>{t('designer.fkRefColumns')}</span>
                <span className={cabecalho}>{t('designer.fkOnDelete')}</span>
                <span className={cabecalho}>{t('designer.fkOnUpdate')}</span>
                <span />
              </div>

              <div className="space-y-1">
                {estrutura.chaves.map((chave, posicao) => (
                  <div
                    key={posicao}
                    className="grid grid-cols-[1.3fr_1.1fr_1.1fr_1.1fr_0.9fr_0.9fr_2rem] items-center gap-1.5"
                  >
                    <input
                      value={chave.nome}
                      onChange={(evento) =>
                        mudarChave(posicao, { nome: evento.target.value })
                      }
                      className={entrada}
                    />
                    <input
                      value={chave.colunas.join(', ')}
                      list="colunas-tabela-fk"
                      onChange={(evento) =>
                        mudarChave(posicao, {
                          colunas: evento.target.value
                            .split(',')
                            .map((coluna) => coluna.trim())
                            .filter(Boolean)
                        })
                      }
                      className={`${entrada} font-mono`}
                    />
                    <input
                      value={chave.tabelaRef}
                      list="tabelas-ref"
                      onChange={(evento) =>
                        mudarChave(posicao, { tabelaRef: evento.target.value })
                      }
                      className={`${entrada} font-mono`}
                    />
                    <input
                      value={chave.colunasRef.join(', ')}
                      list={`colunas-ref-${posicao}`}
                      onChange={(evento) =>
                        mudarChave(posicao, {
                          colunasRef: evento.target.value
                            .split(',')
                            .map((coluna) => coluna.trim())
                            .filter(Boolean)
                        })
                      }
                      className={`${entrada} font-mono`}
                    />
                    <select
                      value={chave.aoDeletar}
                      onChange={(evento) =>
                        mudarChave(posicao, {
                          aoDeletar: evento.target.value as AcaoReferencial
                        })
                      }
                      className={entrada}
                    >
                      {(['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'] as const).map(
                        (acao) => (
                          <option key={acao} value={acao}>
                            {acao}
                          </option>
                        )
                      )}
                    </select>
                    <select
                      value={chave.aoAtualizar}
                      onChange={(evento) =>
                        mudarChave(posicao, {
                          aoAtualizar: evento.target.value as AcaoReferencial
                        })
                      }
                      className={entrada}
                    >
                      {(['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'] as const).map(
                        (acao) => (
                          <option key={acao} value={acao}>
                            {acao}
                          </option>
                        )
                      )}
                    </select>
                    <button
                      onClick={() =>
                        setEstrutura((atual) => ({
                          ...atual,
                          chaves: atual.chaves.filter((_, item) => item !== posicao)
                        }))
                      }
                      className="grid size-6 place-items-center rounded text-suave/60 transition hover:bg-painel2 hover:text-erro"
                      title={t('designer.removeForeignKey')}
                    >
                      <Trash2 size={12} />
                    </button>

                    <datalist id={`colunas-ref-${posicao}`}>
                      {(esquema[chave.tabelaRef] ?? []).map((coluna) => (
                        <option key={coluna} value={coluna} />
                      ))}
                    </datalist>
                  </div>
                ))}
              </div>

              <datalist id="colunas-tabela-fk">
                {nomesColunas.map((nome) => (
                  <option key={nome} value={nome} />
                ))}
              </datalist>

              <datalist id="tabelas-ref">
                {Object.keys(esquema).map((nome) => (
                  <option key={nome} value={nome} />
                ))}
              </datalist>

              <button
                onClick={adicionarChave}
                className="mt-2 flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto"
              >
                <Plus size={12} /> {t('designer.addForeignKey')}
              </button>
            </div>
          )}

          {aba === 'opcoes' && (
            <div className="grid max-w-2xl grid-cols-2 gap-3">
              <div>
                <label className={cabecalho}>{t('designer.engine')}</label>
                <select
                  value={estrutura.opcoes.motor}
                  onChange={(evento) =>
                    setEstrutura((atual) => ({
                      ...atual,
                      opcoes: { ...atual.opcoes, motor: evento.target.value }
                    }))
                  }
                  className={`${entrada} mt-1`}
                >
                  {['InnoDB', 'MyISAM', 'MEMORY', 'ARCHIVE', 'CSV'].map((motor) => (
                    <option key={motor} value={motor}>
                      {motor}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={cabecalho}>{t('designer.charset')}</label>
                <select
                  value={estrutura.opcoes.charset}
                  onChange={(evento) =>
                    setEstrutura((atual) => ({
                      ...atual,
                      opcoes: { ...atual.opcoes, charset: evento.target.value }
                    }))
                  }
                  className={`${entrada} mt-1`}
                >
                  {[
                    'utf8mb4',
                    'utf8',
                    'utf8mb3',
                    'latin1',
                    'ascii',
                    'binary'
                  ].map((charset) => (
                    <option key={charset} value={charset}>
                      {charset}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={cabecalho}>{t('designer.collation')}</label>
                <input
                  value={estrutura.opcoes.collation}
                  onChange={(evento) =>
                    setEstrutura((atual) => ({
                      ...atual,
                      opcoes: { ...atual.opcoes, collation: evento.target.value }
                    }))
                  }
                  className={`${entrada} mt-1`}
                />
              </div>

              <div className="col-span-2">
                <label className={cabecalho}>{t('designer.tableComment')}</label>
                <input
                  value={estrutura.opcoes.comentario}
                  onChange={(evento) =>
                    setEstrutura((atual) => ({
                      ...atual,
                      opcoes: { ...atual.opcoes, comentario: evento.target.value }
                    }))
                  }
                  className={`${entrada} mt-1`}
                />
              </div>
            </div>
          )}

          {aba === 'sql' && (
            <div className="space-y-2">
              {problemas.length > 0 && (
                <div className="rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-[11px] text-erro">
                  <ul className="list-disc pl-4">
                    {problemas.map((problema, posicao) => (
                      <li key={posicao}>{problema}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="relative">
                <button
                  onClick={() => void navigator.clipboard.writeText(sql)}
                  className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded border border-borda bg-painel px-1.5 py-1 text-[10px] text-suave transition hover:border-marca hover:text-texto"
                >
                  <Copy size={10} /> {t('designer.copySql')}
                </button>
                <pre className="min-h-[220px] overflow-auto rounded-md border border-borda bg-fundo p-3 font-mono text-[11px] leading-relaxed text-texto">
                  {sql || t('designer.noChanges')}
                </pre>
              </div>
            </div>
          )}
        </div>

        {erro && (
          <div className="shrink-0 border-t border-erro/30 bg-erro/10 px-5 py-2 text-[11px] text-erro">
            {erro}
          </div>
        )}

        <footer className="flex shrink-0 items-center justify-between border-t border-borda bg-painel2/40 px-5 py-3">
          <p className="flex items-center gap-1.5 text-[10px] text-suave/70">
            <ChevronDown size={11} /> {t('designer.hint')}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={aoFechar}
              disabled={aplicando}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
            >
              {t('form.cancel')}
            </button>
            <button
              onClick={() => void aplicar()}
              disabled={aplicando || problemas.length > 0}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
              title={problemas.length > 0 ? t('designer.fixErrors') : undefined}
            >
              {aplicando ? <Loader2 size={13} className="animate-spin" /> : null}
              {aplicando ? t('designer.applying') : t('designer.apply')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
