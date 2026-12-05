import { expect, test, type Page } from '@playwright/test'

// In development the landing page is at /site/ and the app at /. On the website they are at / and /app/
// (scripts/web-layout.mjs); the development server sends /app/ to /.
const FILES = (v: string, msiLocale = 'en-US') => [
  `Mindroot_${v}_aarch64.dmg`, `Mindroot_${v}_x64.dmg`, `Mindroot_${v}_x64-setup.exe`, `Mindroot_${v}_x64_${msiLocale}.msi`,
  `Mindroot_${v}_amd64.AppImage`, `Mindroot_${v}_amd64.deb`, `Mindroot-${v}-1.x86_64.rpm`,
]

async function open(page: Page, opts: { release?: string | null; windows?: boolean; macOnly?: boolean; msiLocale?: 'en-US' | 'zh-CN' } = {}) {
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
  const release = opts.release === undefined ? '9.8.7' : opts.release
  const files = release ? FILES(release, opts.msiLocale) : []
  const assets = (opts.macOnly ? files.slice(0, 2) : files).map((name) => ({ name }))
  await page.route('https://api.github.com/**', (route) => release
    ? route.fulfill({ json: { tag_name: `v${release}`, draft: false, prerelease: false, assets } })
    : route.abort())
  await page.goto('/site/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('用键盘快速绘制')
  return errors
}

test('the landing page says what Mindroot is and leads to the app', async ({ page }) => {
  const errors = await open(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page).toHaveTitle(/Mindroot · 快捷键优先的思维导图/)
  for (const name of ['用思维导图整理思路', '用自己的 Git 仓库同步导图', '下载 Mindroot 桌面版', '使用与安装常见问题']) {
    await expect(page.getByRole('heading', { name })).toBeAttached()
  }
  const cta = page.getByRole('link', { name: '在浏览器中打开' })
  await expect(cta).toHaveAttribute('href', '/app/')
  await cta.click()
  await expect(page.getByRole('banner').getByRole('button', { name: '新建导图' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the download buttons offer the installer of the newest release for this computer', async ({ page }) => {
  await open(page, { windows: true })
  const main = page.locator('#download [data-download-main]')
  await expect(main).toContainText('下载 Windows 版')
  await expect(main).toHaveAttribute('href', 'https://github.com/CodexSpaceSafe-Projects/mindroot/releases/download/v9.8.7/Mindroot_9.8.7_x64-setup.exe')
  await expect(page.locator('.platform[data-os="windows"]')).toHaveClass(/here/)
  await expect(page.locator('[data-files="linux"] a')).toHaveCount(3)
  await expect(page.locator('[data-files="mac"] a').first()).toHaveAttribute('href', /Mindroot_9\.8\.7_aarch64\.dmg$/)
  await expect(page.locator('#download')).toContainText('版本 9.8.7')
  // The install steps come from the same list as the dialog in the app.
  await page.locator('.platform[data-os="windows"] summary').click()
  await expect(page.locator('[data-steps-for="windows"]')).toContainText('仍要运行')
})

test('the Chinese MSI link is cached when changing from the landing page to the app', async ({ page }) => {
  await open(page, { windows: true, msiLocale: 'zh-CN' })
  const expected = 'https://github.com/CodexSpaceSafe-Projects/mindroot/releases/download/v9.8.7/Mindroot_9.8.7_x64_zh-CN.msi'
  await expect(page.locator('[data-files="windows"]').getByRole('link', { name: /MSI 安装包/ })).toHaveAttribute('href', expected)
  await page.route('https://api.github.com/**', (route) => route.abort())
  await page.getByRole('link', { name: '在浏览器中打开' }).click()
  await page.getByRole('banner').getByRole('button', { name: '下载桌面版' }).click()
  const dialog = page.getByRole('dialog', { name: '下载桌面版' })
  await expect(dialog.getByTestId('download-win-msi')).toHaveAttribute('href', expected)
})

test('a macOS-only release has no Windows or Linux asset links on the site or in the app', async ({ page }) => {
  await open(page, { windows: true, macOnly: true })
  await expect(page.locator('[data-files="mac"] a')).toHaveCount(2)
  await expect(page.locator('[data-files="windows"] a, [data-files="linux"] a')).toHaveCount(0)
  await expect(page.locator('.platform[data-os="windows"], .platform[data-os="linux"]')).toHaveCount(2)
  await expect(page.locator('.platform[data-os="windows"]')).toBeHidden()
  await expect(page.locator('.platform[data-os="linux"]')).toBeHidden()
  await page.route('https://api.github.com/**', (route) => route.abort())
  await page.getByRole('link', { name: '在浏览器中打开' }).click()
  await page.getByRole('banner').getByRole('button', { name: '下载桌面版' }).click()
  const dialog = page.getByRole('dialog', { name: '下载桌面版' })
  await expect(dialog.getByTestId('download-mac-arm')).toHaveAttribute('href', /Mindroot_9\.8\.7_aarch64\.dmg$/)
  await expect(dialog.getByTestId('download-mac-intel')).toHaveAttribute('href', /Mindroot_9\.8\.7_x64\.dmg$/)
  await expect(dialog.getByRole('tab')).toHaveCount(1)
  await expect(dialog.getByTestId('download-main')).toHaveCount(0)
})

test('without an answer from GitHub the page links to the release listing', async ({ page }) => {
  await open(page, { release: null })
  await expect(page.locator('#download [data-download-main]')).toHaveAttribute('href', 'https://github.com/CodexSpaceSafe-Projects/mindroot/releases')
  await expect(page.locator('[data-files] a')).toHaveCount(0)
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
