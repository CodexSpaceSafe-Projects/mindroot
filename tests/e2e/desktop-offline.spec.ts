import { expect, test } from '@playwright/test'

test('desktop startup stays local even with old online settings', async ({ page, baseURL }) => {
  const appOrigin = new URL(baseURL!).origin
  const outbound: string[] = []
  await page.route((url) => /^https?:$/.test(url.protocol) && url.origin !== appOrigin, async (route) => {
    outbound.push(route.request().url())
    await route.abort()
  })
  await page.addInitScript(() => {
    const commands: string[] = []
    Object.assign(window, {
      desktopCommands: commands,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback: () => 1,
        invoke: async (command: string, args?: { id?: string }) => {
          commands.push(command)
          if (command === 'list_maps') return []
          if (command === 'plugin_settings_get' && args?.id === 'mindroot.cloud') return '{"enabled":true}'
          return null
        },
      },
    })
  })
  await page.clock.install()
  await page.goto('/')
  await page.waitForFunction(() => (window as Window & { desktopCommands?: string[] }).desktopCommands?.includes('plugin:global-shortcut|register'))
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '设置' })
  await expect(settings.getByRole('button', { name: 'AI 助手' })).toBeVisible()
  await expect(settings.getByRole('button', { name: '检查更新' })).toHaveCount(0)
  await page.clock.fastForward(15_000)

  const commands = await page.evaluate(() => (window as Window & { desktopCommands?: string[] }).desktopCommands)
  expect(commands?.filter((command) => /^(?:plugin:updater\||cloud_request$|net_request$)/.test(command))).toEqual([])
  expect(outbound).toEqual([])
})
