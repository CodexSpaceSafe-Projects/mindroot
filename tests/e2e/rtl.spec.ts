import { expect, test } from '@playwright/test'
import { newMap, node, shoot } from './helpers'

test('right-to-left: the map mirrors, Persian text reads right to left, the font changes, the palette is editable', async ({ page }) => {
  await newMap(page, '# مرکز\n- شاخه اول\n- شاخه دوم')
  await page.getByRole('button', { name: '切换侧边栏' }).evaluate((b) => { if (b.getAttribute('aria-pressed') !== 'true') (b as HTMLElement).click() })
  await page.getByRole('button', { name: '导图', exact: true }).click()
  const rootBefore = await node(page, 'مرکز').boundingBox()
  const firstBefore = await node(page, 'شاخه اول').boundingBox()
  await page.getByRole('button', { name: '向右树状图' }).click()
  const ltrX = (await node(page, 'شاخه اول').boundingBox())!.x
  const ltrRoot = (await node(page, 'مرکز').boundingBox())!.x
  expect(ltrX).toBeGreaterThan(ltrRoot) // children on the right
  await page.getByRole('button', { name: '从右到左' }).click()
  await page.waitForTimeout(500)
  const rtlX = (await node(page, 'شاخه اول').boundingBox())!.x
  const rtlRoot = (await node(page, 'مرکز').boundingBox())!.x
  expect(rtlX).toBeLessThan(rtlRoot) // now on the left
  expect(rootBefore && firstBefore).toBeTruthy()

  await page.getByLabel('导图字体').selectOption('serif')
  await expect(node(page, 'مرکز').locator('.node-text').first()).toBeVisible()
  const family = await node(page, 'شاخه اول').evaluate((el) => getComputedStyle(el).fontFamily)
  expect(family).toMatch(/Georgia|serif/)

  await page.getByRole('button', { name: '编辑八种颜色' }).click()
  await expect(page.getByRole('group', { name: '自定义调色板' }).locator('input')).toHaveCount(8)
  await shoot(page, 'rtl')
  // survives a reload
  await page.waitForTimeout(900)
  await page.reload()
  await page.getByRole('button', { name: '切换侧边栏' }).evaluate((b) => { if (b.getAttribute('aria-pressed') !== 'true') (b as HTMLElement).click() })
  await page.getByRole('button', { name: '导图', exact: true }).click()
  await expect(page.getByRole('button', { name: '从右到左' })).toHaveClass(/on/)
})
