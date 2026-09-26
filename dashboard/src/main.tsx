import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/App'
import { TooltipProvider } from '@/components/ui/tooltip'
import './index.css'

// shadcn's dark theme keys off a `.dark` class; follow the OS setting.
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const syncTheme = () => document.documentElement.classList.toggle('dark', dark.matches)
syncTheme()
dark.addEventListener('change', syncTheme)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </StrictMode>,
)
