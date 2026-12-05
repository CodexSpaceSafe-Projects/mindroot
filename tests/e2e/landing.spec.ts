import { expect, test, type Page } from '@playwright/test'

// In development the landing page is at /site/ and the app at /. On the website they are at / and /app/
// (scripts/web-layout.mjs); the development server sends /app/ to /.
async function open(page: Page, opts: { windows?: boolean } = {}) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  if (opts.windows) {
    await page.addInitScript(() => {
      const def = (name: string, value: unknown) => Object.defineProperty(Navigator.prototype, name, { get: () => value, configurable: true })
      def('platform', 'Win32')
      def('userAgent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36')
      def('userAgentData', undefined)
    })
  }
  await page.goto('/site/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('用键盘快速绘制')
  return errors
}

test('the landing page says what Mindroot is and leads to the app', async ({ page }) => {
  const errors = await open(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page).toHaveTitle(/Mindroot · 快捷键优先的思维导图/)
  for (const name of ['用思维导图整理思路', '下载 Mindroot 桌面版', '使用与安装常见问题']) {
    await expect(page.getByRole('heading', { name })).toBeAttached()
  }
  const cta = page.getByRole('link', { name: '在浏览器中打开' })
  await expect(cta).toHaveAttribute('href', '/app/')
  await cta.click()
  await expect(page.getByRole('banner').getByRole('button', { name: '新建导图' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the landing page offers manual release links without querying GitHub', async ({ page, context }) => {
  const external: string[] = []
  await context.route('https://**/*', (route) => {
    external.push(route.request().url())
    return route.fulfill({ contentType: 'text/plain', body: 'Release listing' })
  })
  await open(page, { windows: true })
  const mac = page.locator('.platform[data-os="mac"]')
  const win = page.locator('.platform[data-os="windows"]')
  const linux = page.locator('.platform[data-os="linux"]')
  const link = mac.getByRole('link', { name: /查看 macOS 发行版本/ })
  const releases = 'https://github.com/CodexSpaceSafe-Projects/mindroot/releases'
  const upstream = 'https://github.com/falhad/mindroot/releases'
  await expect(link).toHaveAttribute('href', releases)
  await expect(win.getByRole('link', { name: /查看 Windows 历史版本/ })).toHaveAttribute('href', upstream)
  await expect(linux.getByRole('link', { name: /查看 Linux 历史版本/ })).toHaveAttribute('href', upstream)
  await expect(win).toHaveClass(/here/)
  await win.locator('summary').click()
  await expect(win.locator('ol')).toContainText('仍要运行')
  expect(external).toEqual([])
  const opened = context.waitForEvent('page')
  await link.click()
  const popup = await opened
  await expect(popup.locator('body')).toContainText('Release listing')
  expect(external).toEqual([releases])
})

test('the tour shows the screenshot of the chosen view', async ({ page }) => {
  await open(page)
  const tab = page.getByRole('tab', { name: /大纲/ })
  await tab.scrollIntoViewIfNeeded()
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#shot-1')).toHaveClass(/on/)
  await expect(page.locator('#shot-0')).not.toHaveClass(/on/)
  await tab.press('ArrowDown')
  await expect(page.getByRole('tab', { name: /笔记/ })).toBeFocused()
  await expect(page.locator('#shot-2')).toHaveClass(/on/)
})

test('a question opens, and the theme button changes the theme for the app too', async ({ page }) => {
  await open(page)
  const q = page.locator('.faq details').first()
  await q.locator('summary').click()
  await expect(q.locator('p')).toBeVisible()
  const before = await page.evaluate(() => document.documentElement.dataset.theme)
  await page.getByRole('button', { name: '切换浅色与深色主题' }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).not.toBe(before)
  expect(await page.evaluate(() => localStorage.getItem('mr.theme'))).toBe(before === 'dark' ? 'light' : 'dark')
})

test('with reduced motion the map in the hero is complete at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await expect(page.locator('[data-demo] .nd')).toHaveCount(13)
  await expect(page.locator('[data-demo] .edge')).toHaveCount(12)
})

test('the page fits a phone without a sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await expect(page.getByRole('link', { name: '打开应用' })).toBeVisible()
})

test('the install steps fit inside their card: no text is cut off', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await open(page)
    for (const os of ['mac', 'windows', 'linux']) {
      const card = page.locator(`.platform[data-os="${os}"]`)
      await card.locator('summary').click()
      await expect(card.locator('ol li').first()).toBeVisible()
      await page.waitForTimeout(450) // the box slides open
      const cut = await card.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const bad: string[] = []
        for (const item of el.querySelectorAll<HTMLElement>('details li, details code')) {
          const r = item.getBoundingClientRect()
          if (r.right > box.right - 8 || r.bottom > box.bottom - 8) bad.push(`outside the card: ${item.textContent?.slice(0, 40)}`)
          if (item.scrollWidth > item.clientWidth + 1) bad.push(`needs a sideways scroll: ${item.textContent?.slice(0, 40)}`)
        }
        return bad
      })
      expect(cut, `${os} at ${width}px`).toEqual([])
    }
  }
})
