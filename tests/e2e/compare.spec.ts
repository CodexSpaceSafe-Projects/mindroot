import { expect, test } from '@playwright/test'
import { newMap, node, shoot } from './helpers'

test('compare a map with its copy: changed and added ideas are outlined, and both sides pan together', async ({ page }) => {
  await newMap(page, '# Original\n- Alpha\n- Beta\n- Gamma')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '全部导图' }).click()
  await page.getByRole('button', { name: '更多操作' }).first().click()
  await page.getByRole('menuitem', { name: '创建副本' }).click()
  await page.getByRole('button', { name: '打开“Original（副本）”' }).click()

  // change one idea and add another in the copy
  await node(page, 'Beta').dblclick()
  await page.keyboard.type('Beta changed')
  await page.keyboard.press('Escape')
  await node(page, 'Gamma').click()
  await page.keyboard.press('Tab')
  await page.keyboard.type('Delta')
  await page.keyboard.press('Escape')

  await page.keyboard.press('Control+k')
  await page.getByRole('dialog', { name: '命令面板' }).getByRole('textbox').fill('与另一个导图比较')
  await page.keyboard.press('Enter')
  await page.getByRole('list', { name: '导图列表' }).getByRole('button', { name: 'Original', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: '版本比较' })
  await expect(dialog.locator('img')).toHaveCount(2)
  await expect(dialog.locator('[data-count="added"]')).toHaveText('新增 1 项')
  await expect(dialog.locator('[data-count="changed"]')).toHaveText('修改 2 项')
  await expect(dialog.locator('[data-count="removed"]')).toHaveText('移除 0 项')
  await expect(dialog.locator('img')).toHaveCount(2)
  await shoot(page, 'compare')

  const left = dialog.locator('[data-compare-pane="a"]')
  const imgs = dialog.locator('img')
  const t0 = await imgs.nth(1).evaluate((el) => (el as HTMLElement).style.transform)
  const box = (await left.boundingBox())!
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 180, box.y + 150, { steps: 4 })
  await page.mouse.up()
  const [a, b] = await Promise.all([imgs.nth(0).evaluate((el) => (el as HTMLElement).style.transform), imgs.nth(1).evaluate((el) => (el as HTMLElement).style.transform)])
  expect(b).not.toBe(t0) // the right side moved too
  expect(a).toBe(b)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('history needs Git sync: the browser build says so instead of failing', async ({ page }) => {
  await newMap(page, '# One\n- A')
  await page.keyboard.press('Control+k')
  await page.getByRole('dialog', { name: '命令面板' }).getByRole('textbox').fill('查看此导图的历史记录')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: '导图历史' })).toContainText('请在桌面应用的设置中启用 Git 同步')
})
