import type { JSX } from 'react'
import { marca } from '../marca'
import { useI18n } from '../i18n'

interface Props {
  valor: string
  aoMudar: (cor: string) => void
  /** Rótulo usado nos aria-labels; padrão: cor da conexão. */
  rotulo?: string
  /** `sm` para o seletor compacto de pasta. */
  tamanho?: 'sm' | 'md'
}

const HEX = /^#[0-9a-f]{6}$/i

function normalizar(valor: string, padrao: string): string {
  return HEX.test(valor) ? valor : padrao
}

export default function SeletorCor({
  valor,
  aoMudar,
  rotulo,
  tamanho = 'md'
}: Props): JSX.Element {
  const { t } = useI18n()
  const cores = marca.cores
  const atual = normalizar(valor, cores[0])
  const personalizada = !cores.some(
    (cor) => cor.toLowerCase() === atual.toLowerCase()
  )
  const classe = tamanho === 'sm' ? 'size-3.5' : 'size-5'
  const gradiente = `conic-gradient(${[...cores, cores[0]].join(', ')})`
  const rotuloCor = rotulo ?? t('form.color')

  return (
    <div className="flex items-center gap-2">
      {personalizada && (
        <label
          className={`${classe} relative block shrink-0 cursor-pointer rounded-full border-2 transition hover:scale-110`}
          style={{
            backgroundColor: atual,
            borderColor: 'var(--texto)'
          }}
          title={atual}
          aria-label={`${rotuloCor} ${atual}`}
          data-cor-custom="true"
        >
          <input
            type="color"
            value={atual}
            onChange={(evento) => aoMudar(evento.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={`${rotuloCor} ${atual}`}
          />
        </label>
      )}

      {cores.map((cor) => {
        const selecionada = cor.toLowerCase() === atual.toLowerCase()
        return (
          <button
            key={cor}
            type="button"
            onClick={() => aoMudar(cor)}
            className={`${classe} shrink-0 rounded-full border-2 transition hover:scale-110`}
            style={{
              backgroundColor: cor,
              borderColor: selecionada ? 'var(--texto)' : 'transparent'
            }}
            aria-label={`${rotuloCor} ${cor}`}
          />
        )
      })}

      <label
        className={`${classe} relative block shrink-0 cursor-pointer rounded-full border-2 transition hover:scale-110`}
        style={{
          background: gradiente,
          borderColor: 'transparent'
        }}
        title={t('form.customColor')}
        aria-label={t('form.customColor')}
      >
        <input
          type="color"
          value={atual}
          onChange={(evento) => aoMudar(evento.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label={t('form.customColor')}
        />
      </label>
    </div>
  )
}
