import { expect, test } from '@playwright/test'
import { newMap, node, shoot } from './helpers'

test('tag a node, filter by the tag, other nodes dim, clearing restores them', async ({ page }) => {
  await newMap(page, '# Root\n- A\n  - A1\n- B\n- C')
  await node(page, 'A1').click()
  await page.getByRole('button', { name: '切换侧边栏' }).evaluate((b) => {
    if (b.getAttribute('aria-pressed') !== 'true') (b as HTMLElement).click()
  })
  await page.getByLabel('添加标签').fill('Urgent')
  await page.getByLabel('添加标签').press('Enter')
  await page.getByLabel('添加标签').fill('کار')
  await page.getByLabel('添加标签').press('Enter')
  await expect(page.locator('[data-tag="urgent"]')).toBeVisible()
  await expect(page.locator('[data-tag="کار"]')).toBeVisible()
  await page.getByLabel('添加标签').fill('项目，待办，')
  await expect(page.locator('[data-tag="项目"]')).toBeVisible()
  await expect(page.locator('[data-tag="待办"]')).toBeVisible()

  await page.getByRole('button', { name: '按标签筛选' }).click()
  await page.getByRole('menuitemcheckbox', { name: /#urgent/ }).click()
  await page.keyboard.press('Escape')
  await expect(node(page, 'B')).toHaveClass(/dim/)
  await expect(node(page, 'C')).toHaveClass(/dim/)
  await expect(node(page, 'A')).toHaveClass(/soft/)
  await expect(node(page, 'A1')).not.toHaveClass(/dim|soft/)
  await shoot(page, 'tags')

  await page.getByRole('button', { name: '按标签筛选' }).click()
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(node(page, 'B')).not.toHaveClass(/dim/)
})
