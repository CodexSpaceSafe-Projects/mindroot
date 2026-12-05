import { expect, test, type Page } from '@playwright/test'
import { openApp, shoot } from './helpers'

interface Computer { platform: string; userAgent: string; touch?: number; mobile?: boolean }

const MAC: Computer = { platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' }
const WINDOWS: Computer = { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36' }
const PHONE: Computer = { platform: 'Linux armv81', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36', touch: 5, mobile: true }

/** Web client platform detection uses only local browser data. */
async function setUp(page: Page, c: Computer) {
  await page.addInitScript((c) => {
    const def = (name: string, value: unknown) => Object.defineProperty(Navigator.prototype, name, { get: () => value, configurable: true })
    def('platform', c.platform)
    def('userAgent', c.userAgent)
    def('maxTouchPoints', c.touch ?? 0)
    def('userAgentData', c.mobile ? { platform: '', mobile: true } : undefined)
  }, c)
  await openApp(page)
}

const openDialog = async (page: Page) => {
  await page.getByRole('banner').getByRole('button', { name: '下载桌面版' }).click()
  const dialog = page.getByRole('dialog', { name: '下载桌面版' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('macOS offers a manual release link and offline installation guidance', async ({ page, context }) => {
  const external: string[] = []
  await context.route('https://**/*', (route) => {
    external.push(route.request().url())
    return route.fulfill({ contentType: 'text/plain', body: 'Release listing' })
  })
  await setUp(page, MAC)
  const dialog = await openDialog(page)
  const releases = 'https://github.com/CodexSpaceSafe-Projects/mindroot/releases'
  const link = dialog.getByRole('link', { name: '在 GitHub 查看 macOS 发行版本' })
  await expect(link).toHaveAttribute('href', releases)
  await expect(dialog).toContainText('Apple 芯片')
  await expect(dialog).toContainText('Intel 芯片')
  await expect(dialog.getByRole('tab', { name: /macOS/ })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.getByTestId('install-steps')).toContainText('仍要打开')
  expect(external).toEqual([])
  const opened = context.waitForEvent('page')
  await link.click()
  const popup = await opened
  await expect(popup.locator('body')).toContainText('Release listing')
  expect(external).toEqual([releases])
  await shoot(page, 'download-mac')
})

test('Windows and Linux can open their historical release listing', async ({ page }) => {
  await setUp(page, WINDOWS)
  const dialog = await openDialog(page)
  const releases = 'https://github.com/falhad/mindroot/releases'
  await expect(dialog.getByRole('tab', { name: /Windows/ })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.getByRole('link', { name: '在 GitHub 查看 Windows 历史版本' })).toHaveAttribute('href', releases)
  await expect(dialog.getByTestId('install-steps')).toContainText('仍要运行')
  await dialog.getByRole('tab', { name: 'Linux' }).click()
  await expect(dialog.getByRole('link', { name: '在 GitHub 查看 Linux 历史版本' })).toHaveAttribute('href', releases)
  await expect(dialog.getByTestId('install-steps')).toContainText('chmod +x')
})

test('a phone has no download button on the library', async ({ page }) => {
  await setUp(page, PHONE)
  await expect(page.getByRole('banner').getByRole('button', { name: '新建导图' })).toBeVisible()
  await expect(page.getByRole('banner').getByRole('button', { name: '下载桌面版' })).toHaveCount(0)
})

test('the command palette finds the download with the Chinese term "安装"', async ({ page }) => {
  await setUp(page, MAC)
  await page.getByRole('banner').getByRole('button', { name: '新建导图' }).click()
  await expect(page.locator('[data-node-id]').first()).toBeVisible()
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+k`)
  await page.getByPlaceholder(/输入命令/).fill('安装')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: '下载桌面版' })).toBeVisible()
})
