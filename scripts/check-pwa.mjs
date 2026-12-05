#!/usr/bin/env node
// Checks that the web version installs its service worker and starts with no network.
// Run it against a website build (`pnpm build:web && pnpm preview`) or the live site:
//   node scripts/check-pwa.mjs [base-url]        default: http://localhost:4173
// Exit code 0 = every check passed.
import { chromium } from '@playwright/test'

const base = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '')
const failures = []
const check = (ok, what) => { console.log(`${ok ? '通过' : '失败'} ${what}`); if (!ok) failures.push(what) }

const browser = await chromium.launch()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' })
  const page = await ctx.newPage()
  await page.goto(`${base}/app/`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker 已控制页面')

  const kept = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((k) => k.startsWith('mindroot-'))
    return { names, count: names.length ? (await (await caches.open(names[0])).keys()).length : 0 }
  })
  check(kept.names.length === 1, `单个缓存（${kept.names.join('、') || '无'}）`)
  check(kept.count > 20, `已缓存 ${kept.count} 个文件`)

  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json())
  check(manifest.display === 'standalone' && manifest.start_url === '/app/', '应用按照清单配置在独立窗口中打开 /app/')
  check(manifest.lang === 'zh-CN', '应用清单使用简体中文')

  await ctx.setOffline(true)
  await page.reload()
  await page.waitForSelector('#root *', { timeout: 10_000 })
  check(await page.evaluate(() => document.querySelectorAll('#root button').length > 0), '离线时可打开应用并显示按钮')

  // A map must open and keep a new idea offline: everything the editor needs is in the kept files.
  await page.getByLabel('新建导图', { exact: true }).click()
  await page.getByText('中心主题').first().waitFor({ timeout: 10_000 })
  check(true, '离线时可新建导图')
} catch (e) {
  check(false, `异常：${e.message.split('\n')[0]}`)
} finally {
  await browser.close()
}
process.exit(failures.length ? 1 : 0)
