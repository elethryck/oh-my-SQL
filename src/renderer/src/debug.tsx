import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ProvedorIdioma } from './i18n'
import ProvedorMensagem from './componentes/ProvedorMensagem'
import JanelaDebug from './JanelaDebug'
import './index.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProvedorIdioma>
      <ProvedorMensagem>
        <JanelaDebug />
      </ProvedorMensagem>
    </ProvedorIdioma>
  </StrictMode>
)
