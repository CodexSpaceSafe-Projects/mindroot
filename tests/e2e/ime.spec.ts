import { expect, test } from '@playwright/test'
import { newMap, node } from './helpers'

test('confirming an IME candidate in the outline keeps editing the same node', async ({ page }) => {
  await newMap(page, '# 中心主题\n- 计划')
  await page.getByRole('button', { name: '切换大纲' }).click()
  const outline = page.getByRole('complementary', { name: '大纲' })
  const rows = outline.locator('[data-outline-row]')
  const idea = rows.nth(1).locator('input')
  await idea.fill('项目计划')

  await idea.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await idea.dispatchEvent('keydown', { key: 'Enter', keyCode: 229 })
  await expect(idea).toBeFocused()
  await expect(rows).toHaveCount(2)
  await expect(node(page, '项目计划')).toBeVisible()

  await idea.press('Enter')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(2).locator('input')).toBeFocused()
})

test('IME candidate keys neither run a command nor close the command palette', async ({ page }) => {
  await newMap(page, '# 中心主题')
  await page.getByRole('button', { name: '命令面板' }).click()
  const palette = page.getByRole('dialog', { name: '命令面板' })
  const search = palette.getByRole('textbox', { name: '搜索命令' })
  await search.fill('快捷键')
  await expect(palette.getByRole('button').first()).toContainText('键盘快捷键')

  await search.dispatchEvent('keydown', { key: 'Escape', isComposing: true })
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(search).toBeFocused()
  await expect(palette).toBeVisible()

  await search.press('Enter')
  await expect(page.getByRole('dialog', { name: '键盘快捷键' })).toBeVisible()
})
