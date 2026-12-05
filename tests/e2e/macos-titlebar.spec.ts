import { expect, test, type Locator, type Page } from '@playwright/test'

const minimumWindow = { width: 720, height: 520 }
const toolbarHeight = 56
const controlsInset = 104

async function setMacPlatform(page: Page, desktop: boolean) {
  await page.addInitScript((desktop) => {
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel' })
    if (!desktop) return

    const maps = new Map<string, string>()
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback: () => 1,
        async invoke(command: string, args?: { id: string; text?: string }) {
          if (command === 'list_maps' || command === 'template_list') return []
          if (command === 'load_map' && args) return maps.get(args.id) ?? null
          if (command === 'save_map' && args?.text) maps.set(args.id, args.text)
          return null
        },
      },
    })
  }, desktop)
}

async function expectDesktopToolbar(toolbar: Locator, width: number) {
  await expect.poll(() => toolbar.boundingBox()).toMatchObject({ x: 0, y: 0, width, height: toolbarHeight })
  const controls = await toolbar.locator('button:visible, input:visible, a:visible, img:visible').all()
  expect(controls.length).toBeGreaterThan(0)
  for (const control of controls) {
    const box = (await control.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(controlsInset)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(toolbarHeight)
  }
}

test('macOS desktop toolbars reserve space for the window buttons without clipping app controls', async ({ page }) => {
  await setMacPlatform(page, true)
  await page.setViewportSize(minimumWindow)
  await page.goto('/')

  const toolbar = page.getByRole('banner')
  const create = toolbar.getByRole('button', { name: '新建导图', exact: true })
  const back = toolbar.getByRole('button', { name: '全部导图', exact: true })
  await expect(create).toBeVisible()
  await expectDesktopToolbar(toolbar, minimumWindow.width)
  await toolbar.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('dialog', { name: '设置' }).getByRole('button', { name: '关闭', exact: true }).click()
  await create.click()

  await expect(toolbar.getByRole('textbox', { name: '导图标题' })).toBeVisible()
  await expectDesktopToolbar(toolbar, minimumWindow.width)
  await toolbar.getByRole('button', { name: '切换侧边栏' }).click()
  await expect(page.getByRole('complementary', { name: '侧边栏' })).toBeVisible()
  await back.click()

  const wideWindow = { width: 1360, height: 860 }
  await page.setViewportSize(wideWindow)
  await page.getByRole('navigation', { name: '导图库' }).getByRole('button', { name: '任务', exact: true }).click()
  await expect(toolbar.getByRole('heading', { name: '任务', exact: true })).toBeVisible()
  await expectDesktopToolbar(toolbar, wideWindow.width)
  await page.setViewportSize(minimumWindow)
  await expectDesktopToolbar(toolbar, minimumWindow.width)
  await back.click()
  await expect(create).toBeVisible()
})

test('a macOS browser keeps its ordinary toolbar geometry', async ({ page }) => {
  await setMacPlatform(page, false)
  await page.setViewportSize(minimumWindow)
  await page.goto('/')

  const toolbar = page.getByRole('banner')
  const create = toolbar.getByRole('button', { name: '新建导图', exact: true })
  const back = toolbar.getByRole('button', { name: '全部导图', exact: true })
  await expect(create).toBeVisible()
  expect((await toolbar.locator('img').boundingBox())!.x).toBeLessThan(controlsInset)
  await create.click()

  await expect(back).toBeVisible()
  await expect.poll(() => toolbar.boundingBox()).toMatchObject({ x: 12, y: 12, height: 44 })
  expect((await back.boundingBox())!.x).toBeLessThan(controlsInset)
  await back.click()
  await expect(create).toBeVisible()

  await page.goto('/#/tasks')
  await expect(toolbar.getByRole('heading', { name: '任务', exact: true })).toBeVisible()
  expect((await back.boundingBox())!.x).toBeLessThan(controlsInset)
  await back.click()
  await expect(create).toBeVisible()
})
