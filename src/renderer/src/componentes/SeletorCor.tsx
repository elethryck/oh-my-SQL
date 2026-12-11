import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type JSX
} from 'react'
import { Pipette, X } from 'lucide-react'
import { normalizarHex } from '@shared/cores'
import { marca } from '../marca'
import { useI18n } from '../i18n'
import {
  adicionarCorPersonalizada,
  assinarCoresPersonalizadas,
  coresPersonalizadas,
  coresPersonalizadasVazias,
  removerCorPersonalizada
} from '../cores-personalizadas'

interface Props {
  valor: string
  aoMudar: (cor: string) => void
  /** Rótulo usado nos aria-labels; padrão: cor da conexão. */
  rotulo?: string
  /** `sm` para o seletor compacto de pasta. */
  tamanho?: 'sm' | 'md'
}

interface ContaGotas {
  open(): Promise<{ sRGBHex: string }>
}

type ContaGotasCtor = new () => ContaGotas

function obterContaGotas(): ContaGotasCtor | null {
  const janela = window as unknown as { EyeDropper?: ContaGotasCtor }
  return typeof janela.EyeDropper === 'function' ? janela.EyeDropper : null
}

function posicionarPopover(elemento: HTMLElement): { left: number; top: number } {
  const retangulo = elemento.getBoundingClientRect()
  const largura = 248
  const altura = 190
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
  rotulo,
  tamanho = 'md'
}: Props): JSX.Element {
  const { t } = useI18n()
  const cores = marca.cores
  const atual = normalizarHex(valor) ?? cores[0]
  const salvas = useSyncExternalStore(
    assinarCoresPersonalizadas,
    coresPersonalizadas,
    coresPersonalizadasVazias
  )
  const extras = salvas.filter(
    (cor) => !cores.some((base) => base.toLowerCase() === cor)
  )
  const atualSalva = extras.includes(atual)
  const personalizada =
    !cores.some((cor) => cor.toLowerCase() === atual) && !atualSalva
  const classe = tamanho === 'sm' ? 'size-3.5' : 'size-5'
  const espaco = tamanho === 'sm' ? 'gap-1.5' : 'gap-2'
  const gradiente = `conic-gradient(${[...cores, cores[0]].join(', ')})`
  const rotuloCor = rotulo ?? t('form.color')

  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState(atual)
  const [posicao, setPosicao] = useState({ left: 0, top: 0 })
  const [erro, setErro] = useState<string | null>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  const temContaGotas = obterContaGotas() !== null

  const previa = normalizarHex(texto) ?? atual

  function abrir(): void {
    const elemento = gatilho.current
    if (!elemento) return
    setPosicao(posicionarPopover(elemento))
    setTexto(atual)
    setErro(null)
    setAberto(true)
  }

  function fechar(devolverFoco = false): void {
    setAberto(false)
    if (devolverFoco) gatilho.current?.focus()
  }

  function aplicar(cor: string, fecharApos = false): void {
    const normalizada = normalizarHex(cor)
    if (!normalizada) return
    aoMudar(normalizada)
    if (!cores.some((base) => base.toLowerCase() === normalizada)) {
      adicionarCorPersonalizada(normalizada)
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
      const nova = posicionarPopover(elemento)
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
  }, [aberto])

  return (
    <div className={`flex flex-wrap items-center ${espaco}`}>
      {personalizada && (
        <button
          type="button"
          onClick={abrir}
          className={`${classe} shrink-0 rounded-full border-2 transition hover:scale-110`}
          style={{
            backgroundColor: atual,
            borderColor: 'var(--texto)'
          }}
          title={atual}
          aria-label={`${rotuloCor} ${atual}`}
          data-cor-custom="true"
        />
      )}

      {cores.map((cor) => {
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

      {extras.map((cor) => {
        const selecionada = cor === atual
        return (
          <button
            key={cor}
            type="button"
            onClick={() => aplicar(cor)}
            onContextMenu={(evento) => {
              evento.preventDefault()
              removerCorPersonalizada(cor)
            }}
            className={`${classe} shrink-0 rounded-full border-2 transition hover:scale-110`}
            style={{
              backgroundColor: cor,
              borderColor: selecionada ? 'var(--texto)' : 'var(--borda)'
            }}
            title={`${cor} — ${t('form.removeColorHint')}`}
            aria-label={`${rotuloCor} ${cor}`}
            data-cor-salva={cor}
          />
        )
      })}

      <button
        ref={gatilho}
        type="button"
        onClick={() => (aberto ? fechar() : abrir())}
        className={`${classe} shrink-0 rounded-full border-2 transition hover:scale-110`}
        style={{
          background: gradiente,
          borderColor: aberto ? 'var(--texto)' : 'transparent'
        }}
        title={t('form.customColor')}
        aria-label={t('form.customColor')}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        data-seletor-cor-abrir="true"
      />

      {aberto && (
        <div
          ref={painel}
          role="dialog"
          aria-label={t('form.customColor')}
          className="fixed z-[80] w-[248px] rounded-lg border border-borda bg-painel p-3 text-texto shadow-2xl"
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

          <p className="mt-2 text-[10px] leading-relaxed text-suave">
            {t('form.savedColorsHint')}
          </p>
        </div>
      )}
    </div>
  )
}
