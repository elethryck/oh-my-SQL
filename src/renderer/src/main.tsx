import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ProvedorIdioma } from './i18n'
import ProvedorMensagem from './componentes/ProvedorMensagem'
import ProvedorSeletorArquivo from './componentes/DialogoArquivo'
import './index.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProvedorIdioma>
      <ProvedorMensagem>
        <ProvedorSeletorArquivo>
          <App />
        </ProvedorSeletorArquivo>
      </ProvedorMensagem>
    </ProvedorIdioma>
  </StrictMode>
)
