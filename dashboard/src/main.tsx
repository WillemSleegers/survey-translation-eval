import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/App'
import { TooltipProvider } from '@/components/ui/tooltip'
import { initTheme } from '@/theme'
import './index.css'

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </StrictMode>,
)
