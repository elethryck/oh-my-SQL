import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Loader2, Palette, RotateCcw, X } from 'lucide-react'
import type { Paleta, PaletaEditor, Tema } from '@shared/temas'
import type { ChaveI18n } from '@shared/i18n'
import { mensagemDe } from '../lib/api'
import { useI18n } from '../i18n'
import SeletorCor from './SeletorCor'

interface Props {
  temaInicial: Tema
  temas: Tema[]
  aoMudarPrevia: (tema: Tema | null) => void
  aoSalvar: (tema: Tema) => Promise<void>
  aoFechar: () => void
  coresPersonalizadas: string[]
  aoMudarCoresPersonalizadas: (cores: string[]) => void
}

const COR_VALIDA = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

const CAMPOS_UI: Array<{ chave: keyof Paleta; rotulo: ChaveI18n }> = [
  { chave: 'fundo', rotulo: 'theme.color.ui.fundo' },
  { chave: 'painel', rotulo: 'theme.color.ui.painel' },
  { chave: 'painel2', rotulo: 'theme.color.ui.painel2' },
  { chave: 'borda', rotulo: 'theme.color.ui.borda' },
  { chave: 'texto', rotulo: 'theme.color.ui.texto' },
  { chave: 'suave', rotulo: 'theme.color.ui.suave' },
  { chave: 'marca', rotulo: 'theme.color.ui.marca' },
  { chave: 'marcaForte', rotulo: 'theme.color.ui.marcaForte' },
  { chave: 'textoMarca', rotulo: 'theme.color.ui.textoMarca' },
  { chave: 'ok', rotulo: 'theme.color.ui.ok' },
  { chave: 'alerta', rotulo: 'theme.color.ui.alerta' },
  { chave: 'erro', rotulo: 'theme.color.ui.erro' },
  { chave: 'selecao', rotulo: 'theme.color.ui.selecao' }
]

const CAMPOS_EDITOR: Array<{ chave: keyof PaletaEditor; rotulo: ChaveI18n }> = [
  { chave: 'fundo', rotulo: 'theme.color.editor.fundo' },
  { chave: 'texto', rotulo: 'theme.color.editor.texto' },
  { chave: 'selecao', rotulo: 'theme.color.editor.selecao' },
  { chave: 'linhaAtiva', rotulo: 'theme.color.editor.linhaAtiva' },
  { chave: 'comentario', rotulo: 'theme.color.editor.comentario' },
  { chave: 'palavraChave', rotulo: 'theme.color.editor.palavraChave' },
  { chave: 'textoString', rotulo: 'theme.color.editor.textoString' },
  { chave: 'numero', rotulo: 'theme.color.editor.numero' },
  { chave: 'funcao', rotulo: 'theme.color.editor.funcao' },
  { chave: 'operador', rotulo: 'theme.color.editor.operador' },
  { chave: 'variavel', rotulo: 'theme.color.editor.variavel' },
  { chave: 'tipo', rotulo: 'theme.color.editor.tipo' },
  { chave: 'gutter', rotulo: 'theme.color.editor.gutter' }
]

/** Valor aceito por <input type="color"> (#rrggbb); alfa é preservado no texto. */
function corHex6(cor: string): string {
  const valor = String(cor ?? '').trim()

  if (/^#[0-9a-f]{6}$/i.test(valor)) return valor
  if (/^#[0-9a-f]{8}$/i.test(valor)) return valor.slice(0, 7)
  if (/^#[0-9a-f]{3}$/i.test(valor)) {
    return `#${valor
      .slice(1)
      .split('')
      .map((letra) => letra + letra)
      .join('')}`
  }
  if (/^#[0-9a-f]{4}$/i.test(valor)) {
    return `#${valor
      .slice(1, 4)
      .split('')
      .map((letra) => letra + letra)
      .join('')}`
  }
  return '#000000'
}

/** Mantém o alfa do valor original ao trocar apenas o RGB pelo popover. */
function comAlfa(original: string, rgb: string): string {
  const valor = String(original ?? '').trim()
  if (/^#[0-9a-f]{8}$/i.test(valor)) return `${rgb}${valor.slice(7)}`
  if (/^#[0-9a-f]{4}$/i.test(valor)) {
    const alfa = valor.slice(4)
    return `${rgb}${alfa}${alfa}`
  }
  return rgb
}

function ehClaro(cor: string): boolean {
  const hex = corHex6(cor).slice(1)
  const canais = [0, 2, 4].map((inicio) => parseInt(hex.slice(inicio, inicio + 2), 16) / 255)
  const linear = canais.map((canal) =>
    canal <= 0.03928 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4
  )
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2] > 0.45
}

export default function DialogoEditorTema({
  temaInicial,
  temas,
  aoMudarPrevia,
  aoSalvar,
  aoFechar,
  coresPersonalizadas,
  aoMudarCoresPersonalizadas
}: Props): JSX.Element {
  const { t } = useI18n()
  const editando = Boolean(temaInicial.personalizado)
  const [baseId, setBaseId] = useState(temaInicial.id)
  const [nome, setNome] = useState(
    editando
      ? temaInicial.nome
      : `${temaInicial.nome} ${t('theme.customSuffix')}`
  )
  const [paleta, setPaleta] = useState<Paleta>({ ...temaInicial.paleta })
  const [editor, setEditor] = useState<PaletaEditor>({ ...temaInicial.editor })
  const [aba, setAba] = useState<'interface' | 'sintaxe'>('interface')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const salvarRef = useRef(false)

  const base = temas.find((tema) => tema.id === baseId) ?? temaInicial

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape' || salvando) return
      evento.preventDefault()
      evento.stopPropagation()
      aoFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [aoFechar, salvando])

  const previa = useMemo<Tema>(
    () => ({
      id: 'previa:tema',
      nome: nome.trim() || t('theme.customSuffix'),
      origem: t('theme.customOrigin'),
      tipo: ehClaro(paleta.fundo) ? 'claro' : 'escuro',
      paleta,
      editor,
      personalizado: true,
      base: baseId
    }),
    [baseId, editor, nome, paleta, t]
  )

  useEffect(() => {
    aoMudarPrevia(previa)
  }, [aoMudarPrevia, previa])

  function usarBase(id: string): void {
    const escolhida = temas.find((tema) => tema.id === id)
    if (!escolhida) return

    setBaseId(id)
    setPaleta({ ...escolhida.paleta })
    setEditor({ ...escolhida.editor })
    setNome(editando ? nome : `${escolhida.nome} ${t('theme.customSuffix')}`)
    setErro(null)
  }

  function restaurar(): void {
    setPaleta({ ...base.paleta })
    setEditor({ ...base.editor })
    setErro(null)
  }

  async function salvar(novo = false): Promise<void> {
    if (salvarRef.current) return

    const titulo = nome.trim()
    if (!titulo) {
      setErro(t('theme.invalidName'))
      return
    }

    for (const campo of CAMPOS_UI) {
      if (!COR_VALIDA.test(paleta[campo.chave])) {
        setErro(t('theme.invalidColor', { color: paleta[campo.chave] }))
        return
      }
    }
    for (const campo of CAMPOS_EDITOR) {
      if (!COR_VALIDA.test(editor[campo.chave])) {
        setErro(t('theme.invalidColor', { color: editor[campo.chave] }))
        return
      }
    }

    salvarRef.current = true
    setSalvando(true)
    setErro(null)

    try {
      await aoSalvar({
        ...previa,
        id: novo || !editando ? '' : temaInicial.id,
        nome: titulo
      })
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      salvarRef.current = false
      setSalvando(false)
    }
  }

  const campo =
    'w-full rounded border border-borda bg-fundo px-2 py-1 text-xs text-texto outline-none transition focus:border-marca'
  const rotulo = 'mb-1 block text-[10px] font-medium uppercase tracking-wide text-suave'

  return (
    <aside className="fixed inset-y-0 right-0 z-[70] flex w-[min(460px,94vw)] flex-col border-l border-borda bg-painel shadow-2xl">
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <Palette size={16} className="text-marca" />
          <h2 className="text-sm font-semibold">{t('theme.editorTitle')}</h2>
          <button
            onClick={aoFechar}
            disabled={salvando}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto disabled:opacity-40"
            aria-label={t('settings.close')}
          >
            <X size={16} />
          </button>
        </header>

        <div className="grid shrink-0 grid-cols-1 gap-3 border-b border-borda px-4 py-3">
          <div>
            <label className={rotulo} htmlFor="tema-base">
              {t('theme.base')}
            </label>
            <select
              id="tema-base"
              value={baseId}
              onChange={(evento) => usarBase(evento.target.value)}
              className={campo}
            >
              {temas.map((tema) => (
                <option key={tema.id} value={tema.id}>
                  {tema.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={rotulo} htmlFor="tema-nome">
              {t('theme.name')}
            </label>
            <input
              id="tema-nome"
              value={nome}
              onChange={(evento) => setNome(evento.target.value)}
              className={campo}
              maxLength={80}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 border-b border-borda px-3 pt-2">
          {(['interface', 'sintaxe'] as const).map((valor) => (
            <button
              key={valor}
              onClick={() => setAba(valor)}
              className={`rounded-t-md border-b-2 px-3 py-1.5 text-xs transition ${
                aba === valor
                  ? 'border-marca text-texto'
                  : 'border-transparent text-suave hover:text-texto'
              }`}
            >
              {valor === 'interface' ? t('theme.interface') : t('theme.syntax')}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="grid grid-cols-1 gap-1.5">
            {(aba === 'interface' ? CAMPOS_UI : CAMPOS_EDITOR).map((campoAtual) => {
              const valor =
                aba === 'interface'
                  ? paleta[campoAtual.chave as keyof Paleta]
                  : editor[campoAtual.chave as keyof PaletaEditor]

              return (
                <div
                  key={`${aba}:${campoAtual.chave}`}
                  className="flex items-center gap-2 rounded-md border border-borda/60 px-2 py-1.5"
                >
                  <SeletorCor
                    variante="campo"
                    valor={corHex6(valor)}
                    aoMudar={(cor) => {
                      const nova = comAlfa(valor, cor)
                      if (aba === 'interface') {
                        setPaleta((atual) => ({ ...atual, [campoAtual.chave]: nova }))
                      } else {
                        setEditor((atual) => ({ ...atual, [campoAtual.chave]: nova }))
                      }
                    }}
                    coresPersonalizadas={coresPersonalizadas}
                    aoMudarCoresPersonalizadas={aoMudarCoresPersonalizadas}
                    rotulo={t(campoAtual.rotulo)}
                  />
                  <span className="min-w-0 flex-1 truncate text-[11px]">
                    {t(campoAtual.rotulo)}
                  </span>
                  <input
                    value={valor}
                    onChange={(evento) => {
                      const cor = evento.target.value
                      if (aba === 'interface') {
                        setPaleta((atual) => ({ ...atual, [campoAtual.chave]: cor }))
                      } else {
                        setEditor((atual) => ({ ...atual, [campoAtual.chave]: cor }))
                      }
                    }}
                    spellCheck={false}
                    aria-label={t(campoAtual.rotulo)}
                    className="w-24 shrink-0 rounded border border-borda bg-fundo px-1.5 py-0.5 font-mono text-[10px] text-texto outline-none transition focus:border-marca"
                  />
                </div>
              )
            })}
          </div>

          {erro && (
            <p className="mt-3 rounded-md border border-erro/40 bg-erro/10 px-3 py-2 text-xs text-erro">
              {erro}
            </p>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-borda bg-painel2/40 px-4 py-2.5">
          <button
            onClick={restaurar}
            disabled={salvando}
            className="flex items-center gap-1.5 rounded-md border border-borda px-2.5 py-1.5 text-[11px] text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
          >
            <RotateCcw size={12} /> {t('theme.reset')}
          </button>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {editando && (
              <button
                onClick={() => void salvar(true)}
                disabled={salvando}
                className="rounded-md border border-borda px-2.5 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto disabled:opacity-40"
              >
                {t('theme.saveAsNew')}
              </button>
            )}
            <button
              onClick={aoFechar}
              disabled={salvando}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto disabled:opacity-40"
            >
              {t('form.cancel')}
            </button>
            <button
              onClick={() => void salvar()}
              disabled={salvando}
              className="flex items-center gap-1.5 rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:opacity-60"
            >
              {salvando && <Loader2 size={12} className="animate-spin" />}
              {salvando
                ? t('theme.saving')
                : editando
                  ? t('theme.saveChanges')
                  : t('theme.save')}
            </button>
          </div>
        </footer>
      </div>
    </aside>
  )
}
