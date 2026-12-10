import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ProvedorIdioma } from './i18n'
import JanelaDebug from './JanelaDebug'
import './index.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProvedorIdioma>
      <JanelaDebug />
    </ProvedorIdioma>
  </StrictMode>
)
