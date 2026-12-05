import { expect, test } from '@playwright/test'
import { newMap, node, openApp } from './helpers'

test('create a map, add a child with Tab, rename it, reload, the text persists', async ({ page }) => {
  await newMap(page)
  await node(page, 'B').click()
  await page.keyboard.press('Tab')
  await page.keyboard.type('Child of B')
  await page.keyboard.press('Escape')
  await expect(node(page, 'Child of B')).toBeVisible()
  await page.waitForTimeout(900) // autosave is debounced 600 ms
  await page.reload()
  await expect(node(page, 'Child of B')).toBeVisible()
})

test('double-click a node edits its text; it does not create a new floating node', async ({ page }) => {
  await newMap(page, '# Root\n- Alpha\n- Beta')
  const before = await page.locator('[data-node-id]').count()
  await node(page, 'Beta').dblclick()
  await page.keyboard.type('Beta changed')
  await page.keyboard.press('Escape')
  await expect(node(page, 'Beta changed')).toBeVisible()
  await expect(node(page, 'Beta')).toHaveCount(0) // renamed, not duplicated
  expect(await page.locator('[data-node-id]').count()).toBe(before)
})

test('the dashboard keeps Chinese input open while choosing an IME candidate', async ({ page }) => {
  await newMap(page, '# 项目计划\n- 第一阶段')
  await page.getByRole('button', { name: '全部导图' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')

  const map = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: '打开“项目计划”' }) })
  await map.getByRole('button', { name: '更多操作' }).click()
  await map.getByRole('menuitem', { name: '重命名' }).click()
  const input = map.getByRole('textbox', { name: '导图名称' })
  await input.fill('项目进度')
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(input).toBeFocused()

  await input.press('Enter')
  await expect(page.getByRole('button', { name: '打开“项目进度”' })).toBeVisible()
})

test('settings expose the AI assistant without cloud sync controls', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '设置' })
  await settings.getByRole('button', { name: '内置功能' }).click()
  await expect(settings.getByRole('switch')).toHaveCount(1)
  await expect(settings.getByRole('switch', { name: '启用 AI 助手' })).toBeChecked()
  await expect(settings.getByRole('button', { name: '云同步' })).toHaveCount(0)
  await expect(settings.getByRole('region', { name: '插件库' })).toHaveCount(0)
})
