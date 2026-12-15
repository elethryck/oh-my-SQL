import { Fragment, useEffect, useState, type JSX } from 'react'
import { ChevronDown, ChevronRight, ListTree, X } from 'lucide-react'
import type { NoExplain } from '@shared/explain'
import { useI18n } from '../i18n'

interface Props {
  aoFechar: () => void
  carregando: boolean
  erro: string | null
  arvore: NoExplain | null
  /** Consulta realmente explicada, quando difere da digitada (DML → SELECT). */
  consultaExplicada: string | null
  /** Aviso de modo (ex.: EXPLAIN nativo da instrução original). */
  avisoTexto: string | null
  tabular: boolean
}

interface EntradaTabela {
  no: NoExplain
  profundidade: number
  caminho: string
}

function ehAcesso(no: NoExplain): boolean {
  return (
    Boolean(no.mensagem) ||
    no.detalhes.some((item) => item.chave === 'access_type' || item.chave === 'type')
  )
}

/** Acessos na ordem do plano (a mesma do EXPLAIN tabular), com profundidade. */
function entradasTabela(no: NoExplain, profundidade = 0, caminho = ''): EntradaTabela[] {
  const entradas: EntradaTabela[] = []
  if (ehAcesso(no)) entradas.push({ no, profundidade, caminho })
  no.filhos.forEach((filho, indice) =>
    entradas.push(
      ...entradasTabela(filho, profundidade + (ehAcesso(no) ? 1 : 0), `${caminho}/${indice}`)
    )
  )
  return entradas
}

function primeiraMensagem(no: NoExplain): string | undefined {
  if (no.mensagem) return no.mensagem
  for (const filho of no.filhos) {
    const achada = primeiraMensagem(filho)
    if (achada) return achada
  }
  return undefined
}

function cartesianos(no: NoExplain, saida: NoExplain[] = []): NoExplain[] {
  if (no.cartesianSuspeito) saida.push(no)
  for (const filho of no.filhos) cartesianos(filho, saida)
  return saida
}

function detalhe(no: NoExplain, chave: string): string {
  return no.detalhes.find((item) => item.chave === chave)?.valor ?? ''
}

function seloAcesso(no: NoExplain): { texto: string; classe: string } | null {
  const acesso = detalhe(no, 'access_type') || detalhe(no, 'type')
  if (!acesso) return null
  if (no.severidade === 'critica') return { texto: acesso, classe: 'bg-erro/15 text-erro' }
  if (no.severidade === 'alerta') return { texto: acesso, classe: 'bg-alerta/15 text-alerta' }
  if (no.severidade === 'ok') return { texto: acesso, classe: 'bg-marca/15 text-marca' }
  return { texto: acesso, classe: 'bg-painel2 text-suave' }
}

/** Chaves já representadas nas colunas da tabela (não repetir no detalhe). */
const CHAVES_TABELA = new Set([
  'table_name',
  'table',
  'alias',
  'access_type',
  'type',
  'key',
  'possible_keys',
  'key_length',
  'loops',
  'filtered',
  'ref',
  'cost',
  'using_index',
  'using_filesort',
  'using_temporary_table',
  'Extra',
  'select_type',
  'message'
])

/**
 * Detalhes que a tabela não mostrou: só estes vão para a linha escondida
 * expansível. As variantes de linhas/condição que perderam a vaga na
 * coluna (ex.: `rows_produced_per_join` quando `rows` foi exibido) ficam.
 */
function detalhesOcultos(no: NoExplain): NoExplain['detalhes'] {
  const usadas = new Set(CHAVES_TABELA)
  const chaveLinhas = ['rows', 'rows_produced_per_join', 'rows_examined_per_scan'].find(
    (chave) => detalhe(no, chave)
  )
  if (chaveLinhas) usadas.add(chaveLinhas)
  const chaveCondicao = ['attached_condition', 'index_condition', 'condition'].find(
    (chave) => detalhe(no, chave)
  )
  if (chaveCondicao) usadas.add(chaveCondicao)
  return no.detalhes.filter((item) => !usadas.has(item.chave))
}

function temJoinBuffer(no: NoExplain): boolean {
  return no.detalhes.some(
    (item) =>
      (item.chave === 'join_type' && item.valor === 'BNL') ||
      (item.chave === 'using_join_buffer' && item.valor !== '')
  )
}

/** Coluna Extra derivada dos detalhes, no espírito do EXPLAIN tabular. */
function extras(no: NoExplain): string[] {
  const lista: string[] = [...(no.operacoesExtra ?? [])]
  const flag = (chave: string): boolean => {
    const valor = detalhe(no, chave)
    return valor === 'true' || valor === '1'
  }
  if (detalhe(no, 'index_condition')) lista.push('Using index condition')
  else if (detalhe(no, 'attached_condition')) lista.push('Using where')
  if (flag('using_index')) lista.push('Using index')
  if (flag('using_filesort') || detalhe(no, 'using_filesort') === 'true') lista.push('Using filesort')
  if (flag('using_temporary_table')) lista.push('Using temporary')
  if (no.detalhes.some((item) => item.chave === 'Extra' && item.valor)) {
    // No tabular o Extra vem junto ("Using temporary; Using filesort"):
    // separa para os selos coloridos funcionarem igual ao JSON.
    lista.push(
      ...detalhe(no, 'Extra')
        .split(';')
        .map((item) => item.trim())
        .filter(Boolean)
    )
  }
  // Dedupica e ordena como o EXPLAIN tabular (temporary antes de filesort).
  const ordem = [
    'Using index condition',
    'Using where',
    'Using temporary',
    'Using filesort',
    'Using index'
  ]
  return [...new Set(lista)].sort((a, b) => {
    const ia = ordem.indexOf(a)
    const ib = ordem.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
}

function NoArvore({ no, profundidade }: { no: NoExplain; profundidade: number }): JSX.Element {
  const { t } = useI18n()
  const selo = seloAcesso(no)
  return (
    <li>
      <div
        className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1"
        style={{ paddingLeft: profundidade * 18 }}
      >
        <span className="font-mono text-[12px] font-semibold text-texto">{no.rotulo}</span>
        {no.subtitulo && <span className="font-mono text-[0.88em] text-suave">({no.subtitulo})</span>}
        {selo && (
          <span className={`rounded px-1.5 py-px font-mono text-[0.78em] font-semibold ${selo.classe}`}>
            {selo.texto}
          </span>
        )}
        {temJoinBuffer(no) && (
          <span className="rounded bg-alerta/15 px-1.5 py-px text-[0.78em] font-semibold text-alerta">
            {t('explain.joinBuffer')}
          </span>
        )}
        {no.cartesianSuspeito && (
          <span className="rounded bg-erro/15 px-1.5 py-px text-[0.78em] font-semibold text-erro">
            {t('explain.cartesian')}
          </span>
        )}
        <span className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[0.88em] text-suave">
          {no.detalhes
            .filter((item) => item.chave !== 'access_type' && item.chave !== 'type' && item.chave !== 'table_name' && item.chave !== 'table' && item.chave !== 'alias')
            .map((item, indice) => (
              <span key={indice}>
                <span className="text-suave/70">{item.chave}=</span>
                {item.valor}
              </span>
            ))}
        </span>
      </div>
      {no.filhos.length > 0 && (
        <ul className="border-l border-borda/50">
          {no.filhos.map((filho, indice) => (
            <NoArvore key={indice} no={filho} profundidade={profundidade + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

export default function DialogoExplain({
  aoFechar,
  carregando,
  erro,
  arvore,
  consultaExplicada,
  avisoTexto,
  tabular
}: Props): JSX.Element {
  const { t } = useI18n()
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  const entradas = arvore ? entradasTabela(arvore) : []
  const custoTotal =
    arvore?.detalhes.find((item) => item.chave === 'query_cost')?.valor ?? ''

  function alternar(caminho: string): void {
    setAbertos((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(caminho)) {
        proximo.delete(caminho)
      } else {
        proximo.add(caminho)
      }
      return proximo
    })
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
      role="dialog"
      aria-label={t('explain.title')}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl">
        <header className="flex shrink-0 items-center gap-2.5 border-b border-borda px-4 py-2.5">
          <ListTree size={15} className="text-marca" />
          <h2 className="text-[13px] font-semibold">{t('explain.title')}</h2>
          {tabular && !carregando && (
            <span className="rounded bg-alerta/15 px-2 py-0.5 text-[0.88em] font-semibold text-alerta">
              {t('explain.tabular')}
            </span>
          )}
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('common.close')}
          >
            <X size={16} />
          </button>
        </header>

        {consultaExplicada && (
          <div className="shrink-0 border-b border-borda/60 px-5 py-2 text-[0.88em] text-suave">
            <span className="font-semibold text-alerta">{t('explain.converted')}</span>{' '}
            <span className="font-mono break-all">{consultaExplicada}</span>
          </div>
        )}
        {avisoTexto && !consultaExplicada && (
          <div className="shrink-0 border-b border-borda/60 px-5 py-2 text-[0.88em] text-suave">
            <span className="font-semibold">{avisoTexto}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
          {carregando ? (
            <p className="text-[12px] text-suave">{t('explain.loading')}</p>
          ) : erro ? (
            <p className="text-[12px] text-erro">{erro}</p>
          ) : arvore ? (
            <>
              {cartesianos(arvore).length > 0 && (
                <div className="mb-2 rounded-md border border-erro/40 bg-erro/10 px-3 py-1.5 text-[0.88em] text-erro">
                  <span className="font-semibold">
                    {t('explain.cartesianTables', {
                      tables: cartesianos(arvore).map((item) => item.rotulo).join(', ')
                    })}
                  </span>
                </div>
              )}
              {primeiraMensagem(arvore) && (
                <div className="mb-2 rounded-md border border-alerta/40 bg-alerta/10 px-3 py-1.5 text-[0.88em] text-alerta">
                  <span className="font-semibold">{primeiraMensagem(arvore)}</span>{' '}
                  <span>{t('explain.impossible')}</span>
                </div>
              )}
              {custoTotal && (
                <p className="mb-1.5 text-[0.78em] text-suave">
                  {t('explain.totalCost', { cost: custoTotal })}
                </p>
              )}
              {entradas.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-borda">
                  <table
                    className="w-full border-collapse"
                    style={{ fontSize: 'var(--tamanho-ui)' }}
                  >
                    <thead>
                      <tr className="bg-painel2 text-left text-suave">
                        <th className="w-6 px-1 py-1" aria-label={t('explain.details')} />
                        <th className="px-1.5 py-1 font-semibold">{t('explain.colTable')}</th>
                        <th className="px-1.5 py-1 font-semibold">{t('explain.colAccess')}</th>
                        <th className="px-1.5 py-1 font-semibold">{t('explain.colKey')}</th>
                        <th className="px-1.5 py-1 text-right font-semibold">{t('explain.colRows')}</th>
                        <th className="px-1.5 py-1 text-right font-semibold">{t('explain.colLoops')}</th>
                        <th className="px-1.5 py-1 text-right font-semibold">{t('explain.colFiltered')}</th>
                        <th className="px-1.5 py-1 font-semibold">{t('explain.colRef')}</th>
                        <th className="px-1.5 py-1 text-right font-semibold">{t('explain.colCost')}</th>
                        <th className="px-1.5 py-1 font-semibold">{t('explain.colCondition')}</th>
                        <th className="px-1.5 py-1 font-semibold">{t('explain.colExtra')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entradas.map(({ no, profundidade, caminho }) => {
                        const selo = seloAcesso(no)
                        const chave = detalhe(no, 'key')
                        const possiveis = detalhe(no, 'possible_keys')
                        const linhas =
                          detalhe(no, 'rows') ||
                          detalhe(no, 'rows_produced_per_join') ||
                          detalhe(no, 'rows_examined_per_scan')
                        const extrasLinha = extras(no)
                        const keyLen = detalhe(no, 'key_length')
                        const filtrado = detalhe(no, 'filtered')
                        const condicao =
                          detalhe(no, 'attached_condition') ||
                          detalhe(no, 'index_condition') ||
                          detalhe(no, 'condition')
                        const aberto = abertos.has(caminho)
                        const ocultos = detalhesOcultos(no)
                        return (
                          <Fragment key={caminho || no.rotulo}>
                          <tr className="border-t border-borda/50 align-top">
                            <td className="px-1 py-1.5">
                              {ocultos.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => alternar(caminho)}
                                  aria-expanded={aberto}
                                  aria-label={t('explain.details')}
                                  className="rounded p-0.5 text-suave transition hover:bg-painel2 hover:text-texto"
                                >
                                  {aberto ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                </button>
                              )}
                            </td>
                            <td
                              className="px-1.5 py-1"
                              style={{ paddingLeft: 6 + profundidade * 14 }}
                            >
                              <span className="font-mono font-semibold text-texto">{no.rotulo}</span>
                              {no.subtitulo && (
                                <span className="ml-1 font-mono text-suave">({no.subtitulo})</span>
                              )}
                            </td>
                            <td className="px-1.5 py-1">
                              {selo ? (
                                <span
                                  className={`inline-block rounded px-1.5 py-px font-mono text-[0.78em] font-semibold ${selo.classe}`}
                                >
                                  {selo.texto}
                                </span>
                              ) : (
                                <span className="text-suave/50">—</span>
                              )}
                              {temJoinBuffer(no) && (
                                <span className="mt-0.5 block rounded bg-alerta/15 px-1.5 py-px text-[0.78em] font-semibold text-alerta">
                                  {t('explain.joinBuffer')}
                                </span>
                              )}
                              {no.cartesianSuspeito && (
                                <span className="mt-0.5 block rounded bg-erro/15 px-1.5 py-px text-[0.78em] font-semibold text-erro">
                                  {t('explain.cartesian')}
                                </span>
                              )}
                            </td>
                            <td className="px-1.5 py-1 font-mono">
                              {chave && chave !== 'NULL' ? (
                                chave
                              ) : (
                                <span className="text-suave/50">—</span>
                              )}
                              {possiveis && (
                                <span className="block text-[0.72em] text-suave/80">
                                  ({possiveis})
                                </span>
                              )}
                              {keyLen && (
                                <span className="block text-[0.72em] text-suave/70">
                                  len {keyLen}
                                </span>
                              )}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono">
                              {linhas || <span className="text-suave/50">—</span>}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono">
                              {detalhe(no, 'loops') || <span className="text-suave/50">—</span>}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono">
                              {filtrado ? `${filtrado}%` : <span className="text-suave/50">—</span>}
                            </td>
                            <td className="max-w-[180px] px-1.5 py-1 font-mono break-all">
                              {detalhe(no, 'ref') || <span className="text-suave/50">—</span>}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono">
                              {detalhe(no, 'cost') || <span className="text-suave/50">—</span>}
                            </td>
                            <td
                              className="max-w-[200px] truncate px-1.5 py-1 font-mono"
                              title={condicao || undefined}
                            >
                              {condicao || <span className="text-suave/50">—</span>}
                            </td>
                            <td className="px-1.5 py-1 text-suave">
                              {no.mensagem ? (
                                'Impossible WHERE…'
                              ) : extrasLinha.length > 0 ? (
                                <span className="flex flex-wrap gap-1">
                                  {extrasLinha.map((item, indice) =>
                                    item === 'Using filesort' ? (
                                      <span
                                        key={indice}
                                        className="rounded bg-erro/15 px-1 py-px font-semibold text-erro"
                                      >
                                        {item}
                                      </span>
                                    ) : item === 'Using temporary' ? (
                                      <span
                                        key={indice}
                                        className="rounded bg-alerta/15 px-1 py-px font-semibold text-alerta"
                                      >
                                        {item}
                                      </span>
                                    ) : (
                                      <span key={indice}>{item}</span>
                                    )
                                  )}
                                </span>
                              ) : (
                                <span className="text-suave/50">—</span>
                              )}
                            </td>
                          </tr>,
                          {aberto && (
                                <tr className="border-t border-borda/30 bg-painel2/40">
                                  <td colSpan={11} className="px-2.5 py-2">
                                    <dl className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-4 gap-y-1.5">
                                      {ocultos.map((item, indice) => (
                                          <div key={indice} className="min-w-0">
                                            <dt className="inline font-mono text-[0.78em] text-suave">
                                              {item.chave}
                                            </dt>{' '}
                                            <dd className="inline font-mono text-[0.88em] break-all text-texto">
                                              {item.valor || '—'}
                                            </dd>
                                          </div>
                                        ))}
                                    </dl>
                                  </td>
                                </tr>
                          )}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul>
                  <NoArvore no={arvore} profundidade={0} />
                </ul>
              )}
            </>
          ) : (
            <p className="text-[12px] text-suave">{t('explain.empty')}</p>
          )}
        </div>
      </div>
    </div>
  )
}
