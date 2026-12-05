export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n
  let i = -1
  do {
    v /= 1024
    i++
  } while (v >= 1024 && i < units.length - 1)
  return `${Number.isInteger(v) ? v : v.toFixed(1).replace(/\.0$/, '')} ${units[i]}`
}

/** `unlimited` comes from the server (a private deployment may have none); the number it sends then means nothing. */
export function formatLimit(limit: number, fmt: (n: number) => string, unlimited?: boolean): string {
  return unlimited ? '不限' : fmt(limit)
}

export function formatPlan(plan: string): string {
  if (plan === 'free') return '免费套餐'
  if (plan === 'paid') return '付费套餐'
  return `${plan} 套餐`
}

export function percent(used: number, limit: number, unlimited?: boolean): number {
  if (unlimited || !(limit > 0)) return 0
  return Math.max(0, Math.min(100, Math.round((used / limit) * 100)))
}
