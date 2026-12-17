import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ProvedorIdioma } from './i18n'
import ProvedorMensagem from './componentes/ProvedorMensagem'
import './index.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProvedorIdioma>
      <ProvedorMensagem>
        <App />
      </ProvedorMensagem>
    </ProvedorIdioma>
  </StrictMode>
)
