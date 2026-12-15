export type ThemeMode = 'light' | 'dark' | 'system' | 'sun'

const KEY = 'forest-theme'
const FIELD_KEY = 'forest-field'

export function getTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' || value === 'system' || value === 'sun' ? value : 'system'
  } catch {
    return 'system'
  }
}

export function getFieldMode(): boolean {
  try {
    return localStorage.getItem(FIELD_KEY) === '1'
  } catch {
    return false
  }
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function applyTheme(mode: ThemeMode = getTheme()): void {
  const field = getFieldMode()
  const effective: ThemeMode = field ? 'sun' : mode
  const dark = effective === 'dark' || (effective === 'system' && systemPrefersDark())
  const resolved = effective === 'sun' ? 'sun' : dark ? 'dark' : 'light'
  document.documentElement.dataset.theme = resolved
  if (field) document.documentElement.dataset.field = '1'
  else delete document.documentElement.dataset.field
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute(
      'content',
      resolved === 'dark' ? '#0f1511' : resolved === 'sun' ? '#fff8d6' : '#1f6b3b',
    )
  }
}

export function saveTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // Настройка не критична.
  }
  applyTheme(mode)
}

export function saveFieldMode(enabled: boolean): void {
  try {
    localStorage.setItem(FIELD_KEY, enabled ? '1' : '0')
  } catch {
    // Настройка не критична.
  }
  applyTheme(getTheme())
}

export function initTheme(): void {
  applyTheme()
  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!media) return
  media.addEventListener('change', () => {
    if (getTheme() === 'system' && !getFieldMode()) applyTheme('system')
  })
}
