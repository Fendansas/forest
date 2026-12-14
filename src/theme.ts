export type ThemeMode = 'light' | 'dark' | 'system'

const KEY = 'forest-theme'

export function getTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
  } catch {
    return 'system'
  }
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function applyTheme(mode: ThemeMode = getTheme()): void {
  const dark = mode === 'dark' || (mode === 'system' && systemPrefersDark())
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', dark ? '#0f1511' : '#1f6b3b')
}

export function saveTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // Настройка не критична.
  }
  applyTheme(mode)
}

export function initTheme(): void {
  applyTheme()
  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!media) return
  media.addEventListener('change', () => {
    if (getTheme() === 'system') applyTheme('system')
  })
}
