import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Theme = 'light' | 'dark'

const KEY = 'theme'
const system = window.matchMedia('(prefers-color-scheme: dark)')

const stored = (): Theme | null => {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

const current = (): Theme => stored() ?? (system.matches ? 'dark' : 'light')

// shadcn's dark theme keys off a `.dark` class.
const apply = (theme: Theme) => document.documentElement.classList.toggle('dark', theme === 'dark')

// Follow the OS setting until the user picks a theme.
export function initTheme() {
  apply(current())
  system.addEventListener('change', () => {
    if (!stored()) apply(current())
  })
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(current)
  const next = theme === 'dark' ? 'light' : 'dark'

  const toggle = () => {
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Storage unavailable: the choice just won't persist.
    }
    apply(next)
    setTheme(next)
  }

  return (
    <Button variant="ghost" size="icon-lg" onClick={toggle} aria-label={`Switch to ${next} theme`}>
      {theme === 'dark' ? <Sun /> : <Moon />}
    </Button>
  )
}
