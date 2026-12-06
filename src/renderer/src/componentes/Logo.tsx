import type { JSX } from 'react'

interface Props {
  tamanho?: number
  className?: string
}

export default function Logo({ tamanho = 22, className }: Props): JSX.Element {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M2.5 9h19M2.5 15h19M8.5 2.5v19" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
      <rect x="9.5" y="10" width="5" height="4" rx="1" fill="currentColor" opacity="0.9" />
    </svg>
  )
}
