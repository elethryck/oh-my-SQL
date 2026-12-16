import { useEffect, useState, type JSX } from 'react'
import { Copy, Image as ImageIcon, Loader2, Type, X } from 'lucide-react'
import { formatarHexDump, hexParaTextoLegivel } from '@shared/hex-dump'
import { detectarImagem, hexParaDataUrl } from '@shared/imagem-blob'
import { useI18n } from '../i18n'

interface Props {
  /** Nome da coluna (título). */
  coluna: string
  /** Tipo MySQL da coluna, quando conhecido. */
  tipo?: string
  /** Valor atual como texto (prévia do BLOB binário quando `binario`). */
  valor: string
  /** O valor atual é NULL (a caixa vem vazia com este aviso). */
  valorNulo?: boolean
  editavel: boolean
  /** Coluna BLOB: aba de texto mostra dump hexadecimal em vez de editor. */
  binario?: boolean
  /** Hex completo buscado no banco; `null` enquanto busca ou sem linhas. */
  hexCompleto?: string | null
  buscandoHex?: boolean
  /** A coluna aceita NULL (botão Definir como NULL no rodapé). */
  permiteNull?: boolean
  aoFechar: () => void
  aoConfirmar?: (texto: string) => void
  aoDefinirNull?: () => void
}

type Aba = 'texto' | 'imagem'

/**
 * Janela de conteúdo de uma célula memo/texto/blob (tamanho fixo, o mesmo do
 * diálogo de atualizações): aba **Texto** com o conteúdo multilinha editável
 * (ou o dump hexadecimal, para binário) e, quando o BLOB é uma imagem
 * conhecida, aba **Imagem** com a pré-visualização.
 */
export default function DialogoConteudoCelula({
  coluna,
  tipo,
  valor,
  valorNulo = false,
  editavel,
  binario = false,
  hexCompleto,
  buscandoHex = false,
  permiteNull = false,
  aoFechar,
  aoConfirmar,
  aoDefinirNull
}: Props): JSX.Element {
  const { t } = useI18n()

  // Binário pelo conteúdo, não só pelo tipo da coluna: BLOB com texto
  // guardado (a grade já mostra o texto decodificado) abre como editor de
  // texto; imagem e binário de verdade seguem no dump hexadecimal.
  const ehPreviewHex = /^0x[0-9a-fA-F]+(…(\[\d+\])?)?$/.test(valor.trim())
  const hex =
    hexCompleto ??
    (ehPreviewHex ? valor.replace(/^0x/i, '').replace(/…(\[\d+\])?$/, '') : '')
  const bytes = Math.floor(hex.replace(/[^0-9a-fA-F]/g, '').length / 2)
  const imagem = binario && !valorNulo ? detectarImagem(hex) : null
  const textoDoHex =
    binario && !valorNulo && !imagem ? hexParaTextoLegivel(hex) : null
  const textoLegivel = valorNulo
    ? ''
    : !binario
      ? null
      : imagem
        ? null
        : (textoDoHex ?? (!ehPreviewHex ? valor : null))
  const binarioEfetivo =
    binario && !valorNulo && (imagem !== null || textoLegivel === null)

  const [texto, setTexto] = useState(textoLegivel ?? valor)
  const [dimensoes, setDimensoes] = useState<{ largura: number; altura: number } | null>(null)
  // A imagem carrega no tamanho real (com rolagem se passar da janela);
  // clicar alterna para caber na janela e vice-versa.
  const [tamanhoReal, setTamanhoReal] = useState(true)
  const [imagemQuebrou, setImagemQuebrou] = useState(false)

  useEffect(() => {
    setTexto(textoLegivel ?? valor)
  }, [valor, textoLegivel])

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent): void {
      if (evento.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  // Aba inicial: imagem quando o BLOB já é detectado como imagem (a prévia
  // da grade traz os magic bytes), senão texto.
  const [aba, setAba] = useState<Aba>(() => (imagem ? 'imagem' : 'texto'))

  const fonteImagem =
    imagem && !imagemQuebrou ? hexParaDataUrl(hex, imagem.mime) : null

  useEffect(() => {
    setDimensoes(null)
    setImagemQuebrou(false)
  }, [fonteImagem])

  async function copiarHex(): Promise<void> {
    await window.ohMySql.areaTransferencia
      .escreverTexto(hex)
      .catch(() => undefined)
  }

  const botaoAba = (id: Aba, rotulo: string, Icone: typeof Type) => (
    <button
      type="button"
      onClick={() => setAba(id)}
      aria-pressed={aba === id}
      className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-[11px] font-medium transition ${
        aba === id
          ? 'border-marca text-texto'
          : 'border-transparent text-suave hover:text-texto'
      }`}
    >
      <Icone size={13} /> {rotulo}
    </button>
  )

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={coluna}
        className="flex h-[min(90vh,860px)] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-borda bg-painel shadow-2xl"
      >
        <header className="flex items-center gap-2.5 border-b border-borda px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate font-mono text-sm font-semibold">{coluna}</h3>
            <p className="text-[10px] text-suave/80">
              {tipo ? `${tipo} · ` : ''}
              {valorNulo
                ? t('cellContent.nullValue')
                : binarioEfetivo
                  ? buscandoHex
                    ? t('cellContent.loading')
                    : t('cellContent.bytes', { n: bytes })
                  : t('cellContent.chars', { n: texto.length })}
            </p>
          </div>
          <button
            onClick={aoFechar}
            className="ml-auto rounded-md p-1.5 text-suave transition hover:bg-painel2 hover:text-texto"
            aria-label={t('form.cancel')}
          >
            <X size={15} />
          </button>
        </header>

        <div className="flex shrink-0 items-center gap-1 border-b border-borda px-3">
          {imagem && botaoAba('imagem', t('cellContent.tabImage'), ImageIcon)}
          {botaoAba('texto', t('cellContent.tabText'), Type)}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {aba === 'imagem' && fonteImagem ? (
            <div className="flex h-full min-h-0 flex-col gap-2">
              <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-borda bg-fundo">
                <img
                  src={fonteImagem}
                  alt={coluna}
                  onLoad={(evento) => {
                    const img = evento.currentTarget
                    if (img.naturalWidth > 0) {
                      setDimensoes({
                        largura: img.naturalWidth,
                        altura: img.naturalHeight
                      })
                    }
                  }}
                  onError={() => setImagemQuebrou(true)}
                  onClick={() => setTamanhoReal((atual) => !atual)}
                  title={t(tamanhoReal ? 'cellContent.fitHint' : 'cellContent.actualHint')}
                  style={
                    tamanhoReal && dimensoes
                      ? { width: dimensoes.largura, height: dimensoes.altura }
                      : !tamanhoReal
                        ? { width: '100%', height: '100%' }
                        : undefined
                  }
                  className={`m-auto block ${
                    tamanhoReal
                      ? 'cursor-zoom-out'
                      : 'max-h-full max-w-full cursor-zoom-in object-contain'
                  }`}
                />
              </div>
              <p className="text-center text-[10px] text-suave/80">
                {imagem?.mime}
                {dimensoes ? ` · ${dimensoes.largura} × ${dimensoes.altura}` : ''}
                {` · ${t(tamanhoReal ? 'cellContent.fitHint' : 'cellContent.actualHint')}`}
              </p>
            </div>
          ) : binarioEfetivo ? (
            buscandoHex ? (
              <p className="flex items-center gap-2 text-[11px] text-suave">
                <Loader2 size={13} className="animate-spin text-marca" />
                {t('cellContent.loading')}
              </p>
            ) : valorNulo ? (
              <p className="text-[11px] text-suave">{t('cellContent.nullValue')}</p>
            ) : (
              <>
                <pre className="whitespace-pre overflow-auto rounded-lg border border-borda bg-fundo/60 p-3 font-mono text-[11px] leading-relaxed text-texto">
                  {formatarHexDump(hex)}
                </pre>
                <p className="mt-2 text-[10px] leading-relaxed text-suave/80">
                  {t('cellContent.binaryHint')}
                </p>
              </>
            )
          ) : (
            <textarea
              autoFocus
              value={texto}
              disabled={!editavel}
              onChange={(evento) => setTexto(evento.target.value)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey)) {
                  evento.preventDefault()
                  aoConfirmar?.(texto)
                }
              }}
              className="h-full min-h-[40vh] w-full resize-y rounded-lg border border-borda bg-fundo/60 p-3 font-mono text-[12px] leading-relaxed text-texto outline-none focus:border-marca disabled:text-suave"
              wrap="soft"
            />
          )}
        </div>

        <footer className="flex shrink-0 items-center gap-2 border-t border-borda px-4 py-2.5">
          {binarioEfetivo && !valorNulo && (
            <button
              onClick={() => void copiarHex()}
              className="flex items-center gap-1.5 rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-marca hover:text-texto"
            >
              <Copy size={12} /> {t('cellContent.copyHex')}
            </button>
          )}
          {editavel && permiteNull && !binarioEfetivo && aba === 'texto' && (
            <button
              onClick={aoDefinirNull}
              className="rounded-md border border-borda px-3 py-1.5 text-xs text-suave transition hover:border-erro hover:text-erro"
            >
              {t('grid.setNull')}
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={aoFechar}
              className="rounded-md px-3 py-1.5 text-xs text-suave transition hover:text-texto"
            >
              {editavel && !binarioEfetivo && aba === 'texto' ? t('form.cancel') : t('update.close')}
            </button>
            {editavel && !binarioEfetivo && aba === 'texto' && (
              <button
                onClick={() => aoConfirmar?.(texto)}
                className="rounded-md bg-marca px-3.5 py-1.5 text-xs font-medium text-[var(--texto-marca)] transition hover:bg-marca-forte"
              >
                {t('cellContent.confirm')}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  )
}
