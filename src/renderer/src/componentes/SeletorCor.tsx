import {
  useEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as EventoTeclado,
  type PointerEvent as EventoPonteiro
} from 'react'
import { Pipette, RefreshCw, Trash2, X } from 'lucide-react'
import {
  adicionarCorNaLista,
  hexParaHsv,
  hsvParaHex,
  LIMITE_CORES_PERSONALIZADAS,
  normalizarHex,
  normalizarListaCores,
  removerCorDaLista,
  substituirCorNaLista
} from '@shared/cores'
import { marca } from '../marca'
import { useI18n } from '../i18n'

interface Props {
  valor: string
  aoMudar: (cor: string) => void
  coresPersonalizadas: string[]
  aoMudarCoresPersonalizadas: (cores: string[]) => void
  /** Rótulo usado nos aria-labels; padrão: cor da conexão. */
  rotulo?: string
  /** `sm` para o seletor compacto de pasta. */
  tamanho?: 'sm' | 'md'
  /** `campo` mostra só o swatch que abre o popover (editor de temas). */
  variante?: 'linha' | 'campo'
}

interface ContaGotas {
  open(): Promise<{ sRGBHex: string }>
}

type ContaGotasCtor = new () => ContaGotas
type AbaCor = 'hex' | 'mixer'

const ALTURA_HEX = 380
const ALTURA_MIXER = 500

function obterContaGotas(): ContaGotasCtor | null {
  const janela = window as unknown as { EyeDropper?: ContaGotasCtor }
  return typeof janela.EyeDropper === 'function' ? janela.EyeDropper : null
}

function alturaPopover(aba: AbaCor): number {
  return aba === 'mixer' ? ALTURA_MIXER : ALTURA_HEX
}

function posicionarPopover(
  elemento: HTMLElement,
  altura: number
): { left: number; top: number } {
  const retangulo = elemento.getBoundingClientRect()
  const largura = 248
  let left = retangulo.left
  let top = retangulo.bottom + 8
  if (left + largura > window.innerWidth - 8) {
    left = window.innerWidth - largura - 8
  }
  if (left < 8) left = 8
  if (top + altura > window.innerHeight - 8) {
    top = Math.max(8, retangulo.top - altura - 8)
  }
  return { left, top }
}

export default function SeletorCor({
  valor,
  aoMudar,
  coresPersonalizadas,
  aoMudarCoresPersonalizadas,
  rotulo,
  tamanho = 'md',
  variante = 'linha'
}: Props): JSX.Element {
  const { t } = useI18n()
  const cores = marca.cores
  const atual = normalizarHex(valor) ?? cores[0]
  const salvas = normalizarListaCores(coresPersonalizadas)
  const extras = salvas.filter(
    (cor) => !cores.some((base) => base.toLowerCase() === cor)
  )
  const atualSalva = salvas.includes(atual)
  const personalizada =
    !cores.some((cor) => cor.toLowerCase() === atual) && !atualSalva
  const classe = tamanho === 'sm' ? 'size-3.5' : 'size-5'
  const espaco = tamanho === 'sm' ? 'gap-1.5' : 'gap-2'
  const indicador = tamanho === 'sm' ? 'size-1' : 'size-1.5'
  const gradiente = `conic-gradient(${[...cores, cores[0]].join(', ')})`
  const rotuloCor = rotulo ?? t('form.color')

  const [aberto, setAberto] = useState(false)
  const [aba, setAba] = useState<AbaCor>('hex')
  const [texto, setTexto] = useState(atual)
  const [matiz, setMatiz] = useState(() => hexParaHsv(atual)?.h ?? 0)
  const [posicao, setPosicao] = useState({ left: 0, top: 0 })
  const [erro, setErro] = useState<string | null>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  const ajusteMixer = useRef(false)
  const temContaGotas = obterContaGotas() !== null

  const previa = normalizarHex(texto) ?? atual
  const hsv =
    hexParaHsv(texto) ?? hexParaHsv(atual) ?? { h: matiz, s: 0, v: 0 }

  useEffect(() => {
    if (ajusteMixer.current) {
      ajusteMixer.current = false
      return
    }
    const novo = hexParaHsv(texto)
    if (novo && novo.s > 0.0001) setMatiz(novo.h)
  }, [texto])

  function abrir(): void {
    const elemento = gatilho.current
    if (!elemento) return
    setPosicao(posicionarPopover(elemento, alturaPopover(aba)))
    setTexto(atual)
    setMatiz(hexParaHsv(atual)?.h ?? 0)
    setErro(null)
    setAberto(true)
  }

  function fechar(devolverFoco = false): void {
    setAberto(false)
    if (devolverFoco) gatilho.current?.focus()
  }

  function mudarAba(nova: AbaCor): void {
    setAba(nova)
    setErro(null)
    const elemento = gatilho.current
    if (elemento && aberto) {
      setPosicao(posicionarPopover(elemento, alturaPopover(nova)))
    }
  }

  function guardarSalva(cor: string): void {
    const proxima = adicionarCorNaLista(salvas, cor)
    if (proxima !== salvas) aoMudarCoresPersonalizadas(proxima)
  }

  function aplicar(cor: string, fecharApos = false): void {
    const normalizada = normalizarHex(cor)
    if (!normalizada) return
    aoMudar(normalizada)
    if (!cores.some((base) => base.toLowerCase() === normalizada)) {
      guardarSalva(normalizada)
    }
    if (fecharApos) fechar(true)
  }

  function confirmar(): void {
    const cor = normalizarHex(texto)
    if (!cor) {
      setErro(t('form.invalidHex'))
      return
    }
    aplicar(cor, true)
  }

  function removerSalva(cor: string): void {
    aoMudarCoresPersonalizadas(removerCorDaLista(salvas, cor))
  }

  function substituirSalva(cor: string): void {
    const nova = normalizarHex(texto)
    if (!nova || nova === cor) return
    aoMudarCoresPersonalizadas(substituirCorNaLista(salvas, cor, nova))
  }

  function mudarSv(s: number, v: number): void {
    const cor = hsvParaHex(matiz, s, v)
    if (cor === texto) return
    ajusteMixer.current = true
    setTexto(cor)
    setErro(null)
  }

  function mudarMatiz(novo: number): void {
    const h = Math.min(360, Math.max(0, novo))
    setMatiz(h)
    const base = hexParaHsv(texto) ?? hexParaHsv(atual) ?? { s: 1, v: 1 }
    const cor = hsvParaHex(h, base.s, base.v)
    if (cor === texto) return
    ajusteMixer.current = true
    setTexto(cor)
    setErro(null)
  }

  function atualizarSv(evento: EventoPonteiro<HTMLDivElement>): void {
    const retangulo = evento.currentTarget.getBoundingClientRect()
    const x = (evento.clientX - retangulo.left) / retangulo.width
    const y = (evento.clientY - retangulo.top) / retangulo.height
    mudarSv(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, 1 - y)))
  }

  function aoIniciarSv(evento: EventoPonteiro<HTMLDivElement>): void {
    evento.preventDefault()
    try {
      evento.currentTarget.setPointerCapture(evento.pointerId)
    } catch {
      // Ponteiro sintético (testes) pode não estar ativo.
    }
    atualizarSv(evento)
  }

  function aoMoverSv(evento: EventoPonteiro<HTMLDivElement>): void {
    if (evento.buttons !== 1) return
    atualizarSv(evento)
  }

  function atualizarMatiz(evento: EventoPonteiro<HTMLDivElement>): void {
    const retangulo = evento.currentTarget.getBoundingClientRect()
    const x = (evento.clientX - retangulo.left) / retangulo.width
    mudarMatiz(Math.min(1, Math.max(0, x)) * 360)
  }

  function aoIniciarMatiz(evento: EventoPonteiro<HTMLDivElement>): void {
    evento.preventDefault()
    try {
      evento.currentTarget.setPointerCapture(evento.pointerId)
    } catch {
      // idem
    }
    atualizarMatiz(evento)
  }

  function aoMoverMatiz(evento: EventoPonteiro<HTMLDivElement>): void {
    if (evento.buttons !== 1) return
    atualizarMatiz(evento)
  }

  function aoTeclarMatiz(evento: EventoTeclado<HTMLDivElement>): void {
    const passo = evento.shiftKey ? 15 : 3
    if (evento.key === 'ArrowLeft' || evento.key === 'ArrowDown') {
      evento.preventDefault()
      mudarMatiz(matiz - passo)
    } else if (evento.key === 'ArrowRight' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      mudarMatiz(matiz + passo)
    } else if (evento.key === 'Home') {
      evento.preventDefault()
      mudarMatiz(0)
    } else if (evento.key === 'End') {
      evento.preventDefault()
      mudarMatiz(360)
    }
  }

  async function usarContaGotas(): Promise<void> {
    const Ctor = obterContaGotas()
    if (!Ctor) {
      setErro(t('form.eyedropperUnavailable'))
      return
    }
    try {
      const resultado = await new Ctor().open()
      const cor = normalizarHex(resultado.sRGBHex)
      if (cor) aplicar(cor, true)
    } catch (erro) {
      // Cancelar o conta-gotas não é um erro; falha da API é avisada.
      const nome = erro instanceof Error ? erro.name : ''
      if (nome !== 'AbortError') setErro(t('form.eyedropperUnavailable'))
    }
  }

  useEffect(() => {
    if (!aberto) return

    function aoClicar(evento: MouseEvent): void {
      const alvo = evento.target as Node
      if (painel.current?.contains(alvo) || gatilho.current?.contains(alvo)) {
        return
      }
      setAberto(false)
    }

    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key !== 'Escape') return
      evento.preventDefault()
      evento.stopPropagation()
      fechar(true)
    }

    function aoMover(): void {
      const elemento = gatilho.current
      if (!elemento) return
      const nova = posicionarPopover(elemento, alturaPopover(aba))
      setPosicao((atual) =>
        atual.left === nova.left && atual.top === nova.top ? atual : nova
      )
    }

    document.addEventListener('mousedown', aoClicar, true)
    document.addEventListener('keydown', aoTeclar, true)
    window.addEventListener('resize', aoMover)
    window.addEventListener('scroll', aoMover, true)
    return () => {
      document.removeEventListener('mousedown', aoClicar, true)
      document.removeEventListener('keydown', aoTeclar, true)
      window.removeEventListener('resize', aoMover)
      window.removeEventListener('scroll', aoMover, true)
    }
  }, [aba, aberto])

  const botaoCampo = (
    <button
      ref={gatilho}
      type="button"
      onClick={() => (aberto ? fechar() : abrir())}
      className={
        variante === 'campo'
          ? `relative h-6 w-8 shrink-0 rounded border transition hover:border-marca ${
              aberto ? 'border-marca' : 'border-borda'
            }`
          : `${classe} shrink-0 rounded-full border-2 transition hover:scale-110`
      }
      style={
        variante === 'campo'
          ? { backgroundColor: atual }
          : {
              background: gradiente,
              borderColor: aberto ? 'var(--texto)' : 'transparent'
            }
      }
      title={t('form.customColor')}
      aria-label={
        variante === 'campo' ? `${rotuloCor} ${atual}` : t('form.customColor')
      }
      aria-haspopup="dialog"
      aria-expanded={aberto}
      data-seletor-cor-abrir="true"
    >
      {variante === 'campo' && atualSalva && (
        <span
          className={`pointer-events-none absolute -right-0.5 -top-0.5 ${indicador} rounded-full border border-painel bg-texto`}
        />
      )}
    </button>
  )

  return (
    <div
      className={
        variante === 'campo'
          ? 'inline-flex'
          : `flex flex-wrap items-center ${espaco}`
      }
    >
      {variante === 'linha' && personalizada && (
        <button
          type="button"
          onClick={abrir}
          className={`${classe} relative shrink-0 rounded-full border-2 transition hover:scale-110`}
          style={{
            backgroundColor: atual,
            borderColor: 'var(--texto)'
          }}
          title={`${atual} — ${t('form.customColorNotSaved')}`}
          aria-label={`${rotuloCor} ${atual}`}
          data-cor-custom="true"
        >
          <span
            className={`pointer-events-none absolute -right-0.5 -top-0.5 ${indicador} rounded-full border border-painel bg-texto`}
          />
        </button>
      )}

      {variante === 'linha' &&
        cores.map((cor) => {
          const selecionada = cor.toLowerCase() === atual
          return (
            <button
              key={cor}
              type="button"
              onClick={() => aplicar(cor)}
              className={`${classe} shrink-0 rounded-full border-2 transition hover:scale-110`}
              style={{
                backgroundColor: cor,
                borderColor: selecionada ? 'var(--texto)' : 'transparent'
              }}
              aria-label={`${rotuloCor} ${cor}`}
            />
          )
        })}

      {variante === 'linha' &&
        extras.map((cor) => {
          const selecionada = cor === atual
          return (
            <button
              key={cor}
              type="button"
              onClick={() => aplicar(cor)}
              className={`${classe} relative shrink-0 rounded-full border-2 transition hover:scale-110`}
              style={{
                backgroundColor: cor,
                borderColor: selecionada ? 'var(--texto)' : 'var(--borda)'
              }}
              title={`${cor} — ${t('form.customColorHint')}`}
              aria-label={`${rotuloCor} ${cor}`}
              data-cor-salva={cor}
            >
              <span
                className={`pointer-events-none absolute -right-0.5 -top-0.5 ${indicador} rounded-full border border-painel bg-texto`}
              />
            </button>
          )
        })}

      {botaoCampo}

      {aberto && (
        <div
          ref={painel}
          role="dialog"
          aria-label={t('form.customColor')}
          className="fixed z-[80] max-h-[calc(100vh-16px)] w-[248px] overflow-y-auto rounded-lg border border-borda bg-painel p-3 text-texto shadow-2xl"
          style={{ left: posicao.left, top: posicao.top }}
          data-seletor-cor="true"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium uppercase tracking-wide text-suave">
              {t('form.customColor')}
            </span>
            <button
              type="button"
              onClick={() => fechar(true)}
              className="grid size-5 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-texto"
              aria-label={t('form.close')}
            >
              <X size={11} />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-0.5 rounded-md bg-painel2 p-0.5">
            {(['hex', 'mixer'] as const).map((opcao) => (
              <button
                key={opcao}
                type="button"
                onClick={() => mudarAba(opcao)}
                aria-pressed={aba === opcao}
                data-aba-cor={opcao}
                className={`h-6 rounded text-[10px] font-medium transition ${
                  aba === opcao
                    ? 'bg-painel text-texto shadow-sm'
                    : 'text-suave hover:text-texto'
                }`}
              >
                {t(
                  opcao === 'hex' ? 'form.colorTabHex' : 'form.colorTabMixer'
                )}
              </button>
            ))}
          </div>

          {aba === 'hex' ? (
            <div className="mt-2 flex items-center gap-2">
              <span
                className="size-8 shrink-0 rounded border border-borda"
                style={{ backgroundColor: previa }}
                aria-hidden="true"
              />
              <input
                autoFocus
                value={texto}
                onChange={(evento) => {
                  setTexto(evento.target.value)
                  setErro(null)
                }}
                onKeyDown={(evento) => {
                  if (evento.key !== 'Enter') return
                  evento.preventDefault()
                  confirmar()
                }}
                spellCheck={false}
                maxLength={7}
                placeholder="#RRGGBB"
                aria-label={t('form.hexColor')}
                className="h-8 min-w-0 flex-1 rounded border border-borda bg-fundo px-2 font-mono text-[11px] uppercase tracking-wide outline-none focus:border-marca"
              />
            </div>
          ) : (
            <div className="mt-2">
              <div
                className="relative h-28 w-full cursor-crosshair touch-none select-none overflow-hidden rounded-md border border-borda"
                style={{
                  background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${matiz} 100% 50%))`
                }}
                onPointerDown={aoIniciarSv}
                onPointerMove={aoMoverSv}
                aria-label={t('form.colorMixer')}
                data-mixer-sv="true"
              >
                <span
                  className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                  style={{
                    left: `${hsv.s * 100}%`,
                    top: `${(1 - hsv.v) * 100}%`
                  }}
                />
              </div>

              <div
                className="relative mt-2 h-3 w-full cursor-pointer touch-none rounded-full border border-borda/60 outline-none focus-visible:ring-2 focus-visible:ring-marca"
                style={{
                  background:
                    'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)'
                }}
                onPointerDown={aoIniciarMatiz}
                onPointerMove={aoMoverMatiz}
                onKeyDown={aoTeclarMatiz}
                role="slider"
                tabIndex={0}
                aria-label={t('form.hue')}
                aria-valuemin={0}
                aria-valuemax={360}
                aria-valuenow={Math.round(matiz)}
                data-mixer-matiz="true"
              >
                <span
                  className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                  style={{
                    left: `${(matiz / 360) * 100}%`,
                    backgroundColor: hsvParaHex(matiz, 1, 1)
                  }}
                />
              </div>

              <div className="mt-2 flex items-center gap-2">
                <span
                  className="size-5 shrink-0 rounded border border-borda"
                  style={{ backgroundColor: previa }}
                  aria-hidden="true"
                />
                <span
                  className="font-mono text-[10px] uppercase tracking-wide text-suave"
                  data-mixer-hex="true"
                >
                  {normalizarHex(texto) ?? '—'}
                </span>
                <span className="ml-auto text-[9px] uppercase tracking-wide text-suave/70">
                  {t('form.hue')}
                </span>
              </div>
            </div>
          )}

          {erro && <p className="mt-1 text-[10px] text-erro">{erro}</p>}

          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              onClick={confirmar}
              disabled={!normalizarHex(texto)}
              className="flex h-7 flex-1 items-center justify-center rounded bg-marca text-[11px] font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('form.apply')}
            </button>
            <button
              type="button"
              onClick={() => void usarContaGotas()}
              disabled={!temContaGotas}
              title={
                temContaGotas
                  ? t('form.eyedropper')
                  : t('form.eyedropperUnavailable')
              }
              className="flex h-7 items-center gap-1 rounded border border-borda px-2 text-[11px] text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Pipette size={12} />
              <span>{t('form.eyedropper')}</span>
            </button>
          </div>

          <div className="mt-2 border-t border-borda pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[9px] uppercase tracking-wide text-suave/70">
                {t('form.savedColors')}
              </span>
              <span className="text-[9px] tabular-nums text-suave/50">
                {salvas.length}/{LIMITE_CORES_PERSONALIZADAS}
              </span>
            </div>

            {salvas.length === 0 ? (
              <p className="mt-1 text-[10px] leading-relaxed text-suave">
                {t('form.noSavedColors')}
              </p>
            ) : (
              <>
                <div className="mt-1.5 max-h-24 space-y-1 overflow-y-auto pr-0.5">
                  {salvas.map((cor) => {
                    const corTexto = normalizarHex(texto)
                    const selecionada = corTexto === cor
                    const podeSubstituir =
                      corTexto !== null && corTexto !== cor
                    return (
                      <div
                        key={cor}
                        className="flex items-center gap-1 rounded border border-borda/50 px-1 py-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => aplicar(cor, true)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-0.5 py-0.5 text-left transition hover:bg-painel2"
                          title={t('form.applySavedColor')}
                        >
                          <span
                            className="size-3.5 shrink-0 rounded-full border"
                            style={{
                              backgroundColor: cor,
                              borderColor: selecionada
                                ? 'var(--texto)'
                                : 'var(--borda)'
                            }}
                          />
                          <span className="truncate font-mono text-[10px] uppercase text-suave">
                            {cor}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => substituirSalva(cor)}
                          disabled={!podeSubstituir}
                          title={
                            podeSubstituir
                              ? `${t('form.replaceSavedColor')} ${corTexto}`
                              : t('form.replaceSavedColor')
                          }
                          aria-label={t('form.replaceSavedColor')}
                          className="grid size-5 shrink-0 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-texto disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <RefreshCw size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removerSalva(cor)}
                          title={t('form.deleteSavedColor')}
                          aria-label={t('form.deleteSavedColor')}
                          className="grid size-5 shrink-0 place-items-center rounded text-suave transition hover:bg-painel2 hover:text-erro"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )
                  })}
                </div>
                <p className="mt-1.5 text-[9px] leading-relaxed text-suave/70">
                  {t('form.savedColorsHint')}
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
