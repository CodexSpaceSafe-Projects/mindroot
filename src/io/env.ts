export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const isMacDesktop = isTauri && typeof navigator !== 'undefined' && navigator.platform.startsWith('Mac') && (navigator.maxTouchPoints ?? 0) < 2
export const modKey = isMac ? '⌘' : 'Ctrl'
