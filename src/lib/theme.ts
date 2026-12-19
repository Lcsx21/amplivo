import { useSyncExternalStore } from 'react'

// O modo fica guardado neste navegador. O index.html aplica antes de desenhar, para a tela não piscar.
const KEY = 'amplivo-tema'
const listeners = new Set<() => void>()
const isDark = () => document.documentElement.dataset.theme === 'dark'

function apply(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111215' : '#ffffff')
  listeners.forEach((l) => l())
}
// Mudou em outra aba: acompanha.
addEventListener('storage', (e) => { if (e.key === KEY) apply(e.newValue === 'dark') })

export function useTheme() {
  const dark = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, isDark)
  return { dark, toggle: () => { const next = !isDark(); try { localStorage.setItem(KEY, next ? 'dark' : 'light') } catch { /* sem armazenamento: vale só nesta página */ } apply(next) } }
}
